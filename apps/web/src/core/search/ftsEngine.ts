import type { AbstractPowerSyncDatabase } from '@powersync/web';

export type SearchableObjectType = 'note' | 'bookmark' | 'highlight';

export interface LocalFtsHit {
  objectId: string;
  objectType: SearchableObjectType;
  title: string;
  snippet: string;
  bm25Rank: number;
}

export interface PendingSemanticIndex {
  object_id: string;
  object_type: SearchableObjectType;
  title: string;
  body: string;
  content_hash: string;
}

export async function ensureFtsSchema(
  db: AbstractPowerSyncDatabase,
): Promise<void> {
  await db.execute(`
    CREATE VIRTUAL TABLE IF NOT EXISTS fts_objects USING fts5(
      object_id UNINDEXED,
      object_type UNINDEXED,
      title,
      body,
      tokenize = 'porter unicode61 remove_diacritics 2'
    );
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS fts_index_state (
      object_id TEXT PRIMARY KEY,
      content_hash TEXT NOT NULL,
      indexed_at TEXT NOT NULL
    );
  `);

  await db.execute(`
    CREATE TABLE IF NOT EXISTS semantic_index_queue (
      object_id TEXT PRIMARY KEY,
      object_type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      content_hash TEXT NOT NULL,
      queued_at TEXT NOT NULL
    );
  `);
}

export async function enqueueSemanticIndex(
  db: AbstractPowerSyncDatabase,
  doc: {
    objectId: string;
    objectType: SearchableObjectType;
    title: string;
    body: string;
    contentHash: string;
  },
): Promise<void> {
  await db.execute(
    `INSERT INTO semantic_index_queue
       (object_id, object_type, title, body, content_hash, queued_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(object_id) DO UPDATE SET
       object_type = excluded.object_type,
       title = excluded.title,
       body = excluded.body,
       content_hash = excluded.content_hash,
       queued_at = excluded.queued_at`,
    [
      doc.objectId,
      doc.objectType,
      doc.title,
      doc.body,
      doc.contentHash,
      new Date().toISOString(),
    ],
  );
}

export function getPendingSemanticIndex(
  db: AbstractPowerSyncDatabase,
): Promise<PendingSemanticIndex[]> {
  return db.getAll<PendingSemanticIndex>(
    `SELECT object_id, object_type, title, body, content_hash
     FROM semantic_index_queue
     ORDER BY queued_at ASC
     LIMIT 10`,
  );
}

export async function removePendingSemanticIndex(
  db: AbstractPowerSyncDatabase,
  objectId: string,
  contentHash: string,
): Promise<void> {
  await db.execute(
    'DELETE FROM semantic_index_queue WHERE object_id = ? AND content_hash = ?',
    [objectId, contentHash],
  );
}

export function buildSafeFtsQuery(rawInput: string): string | null {
  const tokens = rawInput
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter((t) => t.length > 0);

  if (tokens.length === 0) return null;

  return tokens
    .map((token, idx) =>
      idx === tokens.length - 1 ? `"${token}"*` : `"${token}"`,
    )
    .join(' AND ');
}

export async function upsertFtsDocument(
  db: AbstractPowerSyncDatabase,
  doc: {
    objectId: string;
    objectType: SearchableObjectType;
    title: string;
    body: string;
    contentHash: string;
  },
): Promise<boolean> {
  const existing = await db.getOptional<{ content_hash: string }>(
    'SELECT content_hash FROM fts_index_state WHERE object_id = ?',
    [doc.objectId],
  );

  if (existing?.content_hash === doc.contentHash) {
    return false;
  }

  await db.writeTransaction(async (tx) => {
    await tx.execute('DELETE FROM fts_objects WHERE object_id = ?', [
      doc.objectId,
    ]);
    await tx.execute(
      'INSERT INTO fts_objects (object_id, object_type, title, body) VALUES (?, ?, ?, ?)',
      [doc.objectId, doc.objectType, doc.title, doc.body],
    );
    await tx.execute(
      `INSERT INTO fts_index_state (object_id, content_hash, indexed_at)
       VALUES (?, ?, ?)
       ON CONFLICT(object_id) DO UPDATE SET
         content_hash = excluded.content_hash,
         indexed_at = excluded.indexed_at`,
      [doc.objectId, doc.contentHash, new Date().toISOString()],
    );
  });

  return true;
}

export async function removeFtsDocument(
  db: AbstractPowerSyncDatabase,
  objectId: string,
): Promise<void> {
  await db.writeTransaction(async (tx) => {
    await tx.execute('DELETE FROM fts_objects WHERE object_id = ?', [objectId]);
    await tx.execute('DELETE FROM fts_index_state WHERE object_id = ?', [
      objectId,
    ]);
    await tx.execute('DELETE FROM semantic_index_queue WHERE object_id = ?', [
      objectId,
    ]);
  });
}

export async function queryLocalFts(
  db: AbstractPowerSyncDatabase,
  rawQuery: string,
  userId: string,
  types: SearchableObjectType[] = ['note', 'bookmark', 'highlight'],
  limit = 25,
): Promise<LocalFtsHit[]> {
  const ftsMatch = buildSafeFtsQuery(rawQuery);
  if (!ftsMatch || types.length === 0) return [];

  const placeholders = types.map(() => '?').join(', ');
  const sql = `
    SELECT
      object_id AS objectId,
      object_type AS objectType,
      title,
      snippet(fts_objects, 3, '[[', ']]', '…', 24) AS snippet,
      bm25(fts_objects, 5.0, 1.0) AS bm25Rank
    FROM fts_objects
    JOIN objects ON objects.id = fts_objects.object_id
    WHERE fts_objects MATCH ?
      AND object_type IN (${placeholders})
      AND objects.user_id = ?
      AND objects.deleted_at IS NULL
      AND objects.archived = 0
    ORDER BY bm25Rank ASC
    LIMIT ?;
  `;

  return db.getAll<LocalFtsHit>(sql, [ftsMatch, ...types, userId, limit]);
}
