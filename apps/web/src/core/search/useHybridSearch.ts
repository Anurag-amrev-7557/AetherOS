import { useEffect, useState } from 'react';
import { useDatabase } from '@/core/db';
import {
  queryLocalFts,
  type LocalFtsHit,
  type SearchableObjectType,
} from './ftsEngine';
import { environment } from '@/core/config/environment';

export type MatchSource = 'exact' | 'semantic' | 'hybrid';

export interface HybridSearchResult {
  objectId: string;
  objectType: SearchableObjectType;
  title: string;
  snippet: string;
  rrfScore: number;
  matchSource: MatchSource;
}

interface SemanticApiHit {
  object_id: string;
  object_type: SearchableObjectType;
  chunk_text: string;
  similarity: number;
}

const RRF_K = 60;

export function fuseRankings(
  localHits: LocalFtsHit[],
  semanticHits: SemanticApiHit[],
  titleLookup: Map<string, string>,
): HybridSearchResult[] {
  const fused = new Map<string, HybridSearchResult>();

  localHits.forEach((hit, idx) => {
    const score = 1 / (RRF_K + idx + 1);
    fused.set(hit.objectId, {
      objectId: hit.objectId,
      objectType: hit.objectType,
      title: hit.title || titleLookup.get(hit.objectId) || 'Untitled',
      snippet: hit.snippet,
      rrfScore: score,
      matchSource: 'exact',
    });
  });

  semanticHits.forEach((hit, idx) => {
    const vecScore = 1 / (RRF_K + idx + 1);
    const existing = fused.get(hit.object_id);

    if (existing) {
      existing.rrfScore += vecScore;
      existing.matchSource = 'hybrid';
      if (!existing.snippet && hit.chunk_text) {
        existing.snippet = hit.chunk_text.slice(0, 180);
      }
    } else {
      fused.set(hit.object_id, {
        objectId: hit.object_id,
        objectType: hit.object_type,
        title: titleLookup.get(hit.object_id) || 'Untitled',
        snippet: hit.chunk_text.slice(0, 180),
        rrfScore: vecScore,
        matchSource: 'semantic',
      });
    }
  });

  return Array.from(fused.values()).sort((a, b) => b.rrfScore - a.rrfScore);
}

export function useHybridSearch(params: {
  query: string;
  types?: SearchableObjectType[];
  accessToken?: string;
}) {
  const {
    query,
    types = ['note', 'bookmark', 'highlight'],
    accessToken,
  } = params;
  const { db, isReady, userId } = useDatabase();
  const [results, setResults] = useState<HybridSearchResult[]>([]);
  const [isSearchingSemantic, setIsSearchingSemantic] = useState(false);

  const typesKey = types.join(',');

  useEffect(() => {
    const trimmed = query.trim();
    if (!isReady || !trimmed) {
      setResults([]);
      setIsSearchingSemantic(false);
      return;
    }

    let cancelled = false;
    const abortController = new AbortController();
    const activeTypes = typesKey.split(',') as SearchableObjectType[];
    let semanticTimer: number | null = null;

    // Stage 1: Immediate local SQLite FTS5 query (0-15ms)
    const runLocalAndScheduleSemantic = async () => {
      const localHits = await queryLocalFts(
        db,
        trimmed,
        userId,
        activeTypes,
        25,
      );
      if (cancelled) return;

      const titleMap = new Map(
        localHits.map((hit) => [hit.objectId, hit.title]),
      );

      setResults(fuseRankings(localHits, [], titleMap));

      // Stage 2: Debounced (220ms) cloud pgvector semantic search
      const workerUrl = environment.workerUrl;
      if (!workerUrl || !navigator.onLine || !accessToken || trimmed.length < 3) {
        return;
      }

      semanticTimer = window.setTimeout(() => {
        if (cancelled) return;
        setIsSearchingSemantic(true);

        void (async () => {
          try {
            const res = await fetch(
              `${workerUrl.replace(/\/$/, '')}/api/search/semantic`,
              {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({
                  query: trimmed,
                  types: activeTypes,
                  limit: 20,
                }),
                signal: abortController.signal,
              },
            );

            if (!res.ok || cancelled) return;
            const data = (await res.json()) as { results: SemanticApiHit[] };
            if (cancelled) return;

            const semanticHits = data.results ?? [];
            const semanticIds = [...new Set(semanticHits.map((hit) => hit.object_id))];
            if (semanticIds.length > 0) {
              const placeholders = semanticIds.map(() => '?').join(', ');
              const titleRows = await db.getAll<{ id: string; title: string }>(
                `SELECT id, title FROM objects WHERE user_id = ? AND deleted_at IS NULL AND archived = 0 AND id IN (${placeholders})`,
                [userId, ...semanticIds],
              );
              for (const row of titleRows) titleMap.set(row.id, row.title);
            }
            if (!cancelled) {
              setResults(fuseRankings(localHits, semanticHits, titleMap));
            }
          } catch {
            // Keep local FTS5 results intact if semantic request fails
          } finally {
            if (!cancelled) setIsSearchingSemantic(false);
          }
        })();
      }, 220);
    };

    void runLocalAndScheduleSemantic();

    return () => {
      cancelled = true;
      abortController.abort();
      if (semanticTimer !== null) window.clearTimeout(semanticTimer);
    };
  }, [db, isReady, userId, query, typesKey, accessToken]);

  return { results, isSearchingSemantic };
}
