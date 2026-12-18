import type { AbstractPowerSyncDatabase } from '@powersync/web';
import { getLocalBlob } from '@/core/storage/blobStore';
import {
  enqueueSemanticIndex,
  getPendingSemanticIndex,
  removeFtsDocument,
  removePendingSemanticIndex,
  upsertFtsDocument,
  type SearchableObjectType,
} from './ftsEngine';
import { environment } from '@/core/config/environment';
import { LOCAL_USER_ID } from '@/core/config/identity';

const semanticFlushesInProgress = new WeakSet<AbstractPowerSyncDatabase>();
const semanticFlushRequested = new WeakSet<AbstractPowerSyncDatabase>();
const semanticAccessTokens = new WeakMap<AbstractPowerSyncDatabase, string>();

export function stripHtmlToPlainText(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

async function computeSha256(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function indexSearchableObject(params: {
  db: AbstractPowerSyncDatabase;
  objectId: string;
  objectType: SearchableObjectType;
  title: string;
  plainBody: string;
  accessToken?: string;
}): Promise<void> {
  const { db, objectId, objectType, title, plainBody, accessToken } = params;
  const normalizedBody = plainBody.replace(/\s+/g, ' ').trim();
  const contentHash = await computeSha256(`${title}\n${normalizedBody}`);

  await upsertFtsDocument(db, {
    objectId,
    objectType,
    title,
    body: normalizedBody,
    contentHash,
  });

  const workerUrl = environment.workerUrl;
  if (!workerUrl || !accessToken) return;

  const semanticBody = normalizedBody.slice(0, 150_000);
  const semanticHash = await computeSha256(`${title}\n${semanticBody}`);
  await enqueueSemanticIndex(db, {
    objectId,
    objectType,
    title: title.slice(0, 500),
    body: semanticBody,
    contentHash: semanticHash,
  });
  if (typeof navigator !== 'undefined' && navigator.onLine) {
    void flushSemanticIndexQueue(db, accessToken).catch((error: unknown) => {
      console.warn('[Search Index] Failed to flush semantic index queue', error);
    });
  }
}

export async function flushSemanticIndexQueue(
  db: AbstractPowerSyncDatabase,
  accessToken: string,
): Promise<void> {
  semanticAccessTokens.set(db, accessToken);
  if (typeof navigator !== 'undefined' && !navigator.onLine) return;
  if (semanticFlushesInProgress.has(db)) {
    semanticFlushRequested.add(db);
    return;
  }
  semanticFlushesInProgress.add(db);

  try {
    const workerUrl = environment.workerUrl;
    if (!workerUrl) return;
    const endpoint = `${workerUrl.replace(/\/$/, '')}/api/search/index-object`;
    while (true) {
      semanticFlushRequested.delete(db);
      let madeProgress = false;
      const pending = await getPendingSemanticIndex(db);
      for (const document of pending) {
        try {
          const response = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${semanticAccessTokens.get(db) ?? accessToken}`,
            },
            body: JSON.stringify({
              objectId: document.object_id,
              objectType: document.object_type,
              title: document.title,
              body: document.body,
            }),
          });
          if (!response.ok) {
            console.warn(
              `[Search Index] Semantic indexing returned HTTP ${response.status} for ${document.object_id}`,
            );
            continue;
          }
          await removePendingSemanticIndex(
            db,
            document.object_id,
            document.content_hash,
          );
          madeProgress = true;
        } catch (error) {
          console.warn(
            `[Search Index] Semantic indexing failed for ${document.object_id}; it remains queued`,
            error,
          );
        }
      }
      const remaining = await getPendingSemanticIndex(db);
      if (semanticFlushRequested.has(db)) continue;
      if (remaining.length === 0 || !madeProgress) break;
    }
  } finally {
    semanticFlushesInProgress.delete(db);
    semanticFlushRequested.delete(db);
    semanticAccessTokens.delete(db);
  }
}

export async function reindexVaultBookmarkFromOpfs(params: {
  db: AbstractPowerSyncDatabase;
  bookmarkId: string;
  title: string;
  excerpt: string;
  userId?: string;
  archivedHtmlKey?: string;
  accessToken?: string;
}): Promise<void> {
  let fullBody = params.excerpt;

  if (params.archivedHtmlKey) {
    const htmlBlob = await getLocalBlob(
      params.archivedHtmlKey,
      params.userId,
    );
    if (htmlBlob) {
      const htmlText = await htmlBlob.text();
      const extracted = stripHtmlToPlainText(htmlText);
      if (extracted) fullBody = extracted;
    }
  }

  await indexSearchableObject({
    db: params.db,
    objectId: params.bookmarkId,
    objectType: 'bookmark',
    title: params.title,
    plainBody: fullBody,
    accessToken: params.accessToken,
  });
}

/**
 * Backfills FTS5 on app boot for any existing note, bookmark, or highlight rows
 * not yet recorded in fts_index_state.
 */
export async function backfillFtsIndex(
  db: AbstractPowerSyncDatabase,
  accessToken?: string,
  userId = LOCAL_USER_ID,
): Promise<void> {
  const missingRows = await db.getAll<{
    id: string;
    type: SearchableObjectType;
    title: string;
    content: string;
    properties: string;
  }>(
    `SELECT o.id, o.type, o.title, o.content, o.properties
     FROM objects o
     LEFT JOIN fts_index_state f ON f.object_id = o.id
     WHERE o.user_id = ?
       AND o.deleted_at IS NULL
       AND o.archived = 0
       AND o.type IN ('note', 'bookmark', 'highlight')
       AND f.object_id IS NULL`,
    [userId],
  );

  for (const row of missingRows) {
    let props: Record<string, unknown> = {};
    try {
      props = row.properties ? (JSON.parse(row.properties) as Record<string, unknown>) : {};
    } catch {
      props = {};
    }

    if (row.type === 'bookmark') {
      await reindexVaultBookmarkFromOpfs({
        db,
        bookmarkId: row.id,
        title: row.title,
        excerpt: row.content,
        userId,
        archivedHtmlKey:
          typeof props.archivedHtmlKey === 'string'
            ? props.archivedHtmlKey
            : undefined,
        accessToken,
      });
    } else if (row.type === 'highlight') {
      const quote = typeof props.quote === 'string' ? props.quote : '';
      const annotation =
        typeof props.annotation === 'string' ? props.annotation : '';
      await indexSearchableObject({
        db,
        objectId: row.id,
        objectType: 'highlight',
        title:
          typeof props.sourceTitle === 'string' && props.sourceTitle
            ? props.sourceTitle
            : row.title,
        plainBody: [quote, annotation].filter(Boolean).join(' — '),
        accessToken,
      });
    } else {
      await indexSearchableObject({
        db,
        objectId: row.id,
        objectType: 'note',
        title: row.title,
        plainBody: row.content,
        accessToken,
      });
    }
  }
}

export { removeFtsDocument };
