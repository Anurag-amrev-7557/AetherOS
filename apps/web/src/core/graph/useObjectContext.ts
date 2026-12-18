import { useEffect, useMemo, useState } from 'react';
import { useDatabase } from '@/core/db';
import { queryLocalFts } from '@/core/search/ftsEngine';
import { environment } from '@/core/config/environment';

export interface IncomingMentionItem {
  edgeId: string;
  sourceId: string;
  sourceType: string;
  sourceTitle: string;
  relationType: string;
  contextSnippet: string;
  updatedAt: string;
}

export interface VaultSourceItem {
  bookmarkId: string;
  title: string;
  url: string;
  siteName: string;
  readTimeMin: number | null;
  highlightQuote: string | null;
}

export interface RelatedObjectItem {
  objectId: string;
  objectType: 'note' | 'bookmark' | 'highlight';
  title: string;
  snippet: string;
  score: number;
  mode: 'semantic' | 'lexical';
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'from', 'are', 'was',
  'were', 'have', 'has', 'had', 'not', 'but', 'what', 'all', 'can',
  'when', 'there', 'use', 'each', 'which', 'their', 'will', 'other',
]);

function extractDistinctiveTerms(text: string, maxTerms = 5): string {
  const counts = new Map<string, number>();
  const words = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !STOP_WORDS.has(w));

  for (const w of words) {
    counts.set(w, (counts.get(w) ?? 0) + 1);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxTerms)
    .map(([word]) => word)
    .join(' ');
}

interface RawMentionRow {
  edgeId: string;
  sourceId: string;
  sourceType: string;
  sourceTitle: string;
  relationType: string;
  metadataJson: string;
  updatedAt: string;
}

interface RawVaultSourceRow {
  bookmarkId: string;
  title: string;
  propertiesJson: string;
  highlightQuote: string | null;
}

export function useObjectContext(params: {
  objectId: string | null;
  title: string;
  excerpt: string;
  accessToken?: string;
}) {
  const { objectId, title, excerpt, accessToken } = params;
  const { db, isReady, userId } = useDatabase();

  const [rawMentions, setRawMentions] = useState<RawMentionRow[]>([]);
  const [rawVaultRows, setRawVaultRows] = useState<RawVaultSourceRow[]>([]);
  const [relatedNotes, setRelatedNotes] = useState<RelatedObjectItem[]>([]);
  const [isLoadingRelated, setIsLoadingRelated] = useState(false);

  // 1. Reactive Incoming Mentions & Backlinks (SQLite)
  useEffect(() => {
    if (!isReady || !objectId) {
      setRawMentions([]);
      setRelatedNotes([]);
      setIsLoadingRelated(false);
      return;
    }

    const controller = new AbortController();
    const sql = `
      SELECT
        e.id AS edgeId,
        o.id AS sourceId,
        o.type AS sourceType,
        o.title AS sourceTitle,
        e.relation_type AS relationType,
        e.metadata AS metadataJson,
        o.updated_at AS updatedAt
      FROM edges e
      JOIN objects o ON o.id = e.source_id
      WHERE e.user_id = ?
        AND o.user_id = ?
        AND e.target_id = ?
        AND e.relation_type IN ('mentions', 'references', 'canvas_node')
        AND o.deleted_at IS NULL
        AND o.archived = 0
      ORDER BY o.updated_at DESC
    `;

    const run = async () => {
      try {
        for await (const result of db.watch(sql, [userId, userId, objectId], {
          signal: controller.signal,
        })) {
          if (controller.signal.aborted) break;
          setRawMentions((result.rows?._array ?? []) as RawMentionRow[]);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error('[Aether Graph] incomingMentions watch error', err);
        }
      }
    };

    void run();
    return () => controller.abort();
  }, [db, isReady, userId, objectId]);

  const incomingMentions = useMemo<IncomingMentionItem[]>(
    () =>
      rawMentions.map((row) => {
        let contextSnippet = '';
        try {
          const parsed = JSON.parse(row.metadataJson) as {
            contextSnippet?: string;
          };
          contextSnippet = parsed.contextSnippet ?? '';
        } catch {
          contextSnippet = '';
        }
        return {
          edgeId: row.edgeId,
          sourceId: row.sourceId,
          sourceType: row.sourceType,
          sourceTitle: row.sourceTitle || 'Untitled',
          relationType: row.relationType,
          contextSnippet,
          updatedAt: row.updatedAt,
        };
      }),
    [rawMentions],
  );

  // 2. Reactive Source Vault Articles (Direct 1-hop + 2-hop via Highlights)
  useEffect(() => {
    if (!isReady || !objectId) {
      setRawVaultRows([]);
      setRelatedNotes([]);
      setIsLoadingRelated(false);
      return;
    }

    const controller = new AbortController();
    const sql = `
      SELECT
        b.id AS bookmarkId,
        b.title AS title,
        b.properties AS propertiesJson,
        NULL AS highlightQuote
      FROM edges e
      JOIN objects b ON b.id = e.target_id
      WHERE e.user_id = ?
        AND b.user_id = ?
        AND e.source_id = ?
        AND e.relation_type IN ('references', 'derived_from')
        AND b.type = 'bookmark'
        AND b.deleted_at IS NULL
        AND b.archived = 0
      UNION
      SELECT
        b.id AS bookmarkId,
        b.title AS title,
        b.properties AS propertiesJson,
        json_extract(h.properties, '$.quote') AS highlightQuote
      FROM edges e1
      JOIN objects h ON h.id = e1.target_id AND h.type = 'highlight' AND h.deleted_at IS NULL AND h.archived = 0
      JOIN edges e2 ON e2.source_id = h.id AND e2.relation_type = 'highlight_of'
      JOIN objects b ON b.id = e2.target_id AND b.type = 'bookmark'
      WHERE e1.user_id = ?
        AND e2.user_id = ?
        AND h.user_id = ?
        AND b.user_id = ?
        AND e1.source_id = ?
        AND e1.relation_type IN ('references', 'derived_from')
        AND b.deleted_at IS NULL
        AND b.archived = 0
    `;

    const run = async () => {
      try {
        for await (const result of db.watch(
          sql,
          [
            userId,
            userId,
            objectId,
            userId,
            userId,
            userId,
            userId,
            objectId,
          ],
          {
            signal: controller.signal,
          },
        )) {
          if (controller.signal.aborted) break;
          setRawVaultRows((result.rows?._array ?? []) as RawVaultSourceRow[]);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error('[Aether Graph] vaultSources watch error', err);
        }
      }
    };

    void run();
    return () => controller.abort();
  }, [db, isReady, userId, objectId]);

  const vaultSources = useMemo<VaultSourceItem[]>(
    () =>
      rawVaultRows
        .filter((r) => Boolean(r.bookmarkId))
        .map((row) => {
          let url = '';
          let siteName = '';
          let readTimeMin: number | null = null;
          try {
            const props = JSON.parse(row.propertiesJson) as {
              url?: string;
              siteName?: string;
              readTimeMin?: number;
            };
            url = props.url ?? '';
            siteName =
              props.siteName ||
              (url ? new URL(url).hostname.replace(/^www\./, '') : 'Vault');
            readTimeMin = props.readTimeMin ?? null;
          } catch {
            siteName = 'Vault';
          }
          return {
            bookmarkId: row.bookmarkId,
            title: row.title || url || 'Archived Article',
            url,
            siteName,
            readTimeMin,
            highlightQuote: row.highlightQuote,
          };
        }),
    [rawVaultRows],
  );

  // 3. Related Notes (Cloud pgvector with Offline FTS5 Fallback)
  useEffect(() => {
    if (!isReady || !objectId) {
      setRelatedNotes([]);
      return;
    }

    let cancelled = false;
    const abortController = new AbortController();

    const loadRelated = async () => {
      setIsLoadingRelated(true);

      const workerUrl = environment.workerUrl;
      if (workerUrl && navigator.onLine && accessToken) {
        try {
          const res = await fetch(
            `${workerUrl.replace(/\/$/, '')}/api/search/related`,
            {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${accessToken}`,
              },
              body: JSON.stringify({
                objectId,
                types: ['note', 'bookmark', 'highlight'],
                limit: 6,
              }),
              signal: abortController.signal,
            },
          );

          if (res.ok && !cancelled) {
            const payload = (await res.json()) as {
              results: Array<{
                object_id: string;
                object_type: 'note' | 'bookmark' | 'highlight';
                chunk_text: string;
                similarity: number;
              }>;
            };

            if ((payload.results ?? []).length > 0) {
              const semanticHits = payload.results;
              const semanticIds = [
                ...new Set(semanticHits.map((hit) => hit.object_id)),
              ];
              const placeholders = semanticIds.map(() => '?').join(', ');
              const titleRows = await db.getAll<{ id: string; title: string }>(
                `SELECT id, title FROM objects WHERE user_id = ? AND deleted_at IS NULL AND archived = 0 AND id IN (${placeholders})`,
                [userId, ...semanticIds],
              );
              const titleMap = new Map(
                titleRows.map((row) => [row.id, row.title]),
              );
              if (cancelled) return;
              setRelatedNotes(
                semanticHits.map((hit) => ({
                  objectId: hit.object_id,
                  objectType: hit.object_type,
                  title: titleMap.get(hit.object_id) || 'Untitled',
                  snippet: hit.chunk_text.slice(0, 140),
                  score: hit.similarity,
                  mode: 'semantic',
                })),
              );
              setIsLoadingRelated(false);
              return;
            }
          }
        } catch {
          // Fall through to local FTS5 lexical similarity
        }
      }

      // Offline / Local-Only Fallback via FTS5 keyword overlap
      const seedTerms = extractDistinctiveTerms(`${title} ${excerpt}`, 5);
      if (!seedTerms) {
        if (!cancelled) {
          setRelatedNotes([]);
          setIsLoadingRelated(false);
        }
        return;
      }

      try {
        const ftsHits = await queryLocalFts(
          db,
          seedTerms,
          userId,
          ['note', 'bookmark', 'highlight'],
          8,
        );

        if (!cancelled) {
          setRelatedNotes(
            ftsHits
              .filter((h) => h.objectId !== objectId)
              .slice(0, 6)
              .map((h) => ({
                objectId: h.objectId,
                objectType: h.objectType,
                title: h.title || 'Untitled',
                snippet: h.snippet.replace(/\[\[|\]\]/g, ''),
                score: Math.abs(h.bm25Rank),
                mode: 'lexical',
              })),
          );
        }
      } catch (error) {
        if (!cancelled) {
          console.error('[Aether Graph] local related-object search failed', error);
          setRelatedNotes([]);
        }
      } finally {
        if (!cancelled) setIsLoadingRelated(false);
      }
    };

    const timer = window.setTimeout(() => {
      void loadRelated();
    }, 250);

    return () => {
      cancelled = true;
      abortController.abort();
      window.clearTimeout(timer);
    };
  }, [db, isReady, userId, objectId, title, excerpt, accessToken]);

  return {
    incomingMentions,
    vaultSources,
    relatedNotes,
    isLoadingRelated,
  };
}
