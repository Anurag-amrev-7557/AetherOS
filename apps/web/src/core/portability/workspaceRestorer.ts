import { strFromU8, unzip } from 'fflate';
import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import type { AbstractPowerSyncDatabase } from '@powersync/web';
import { getYjsDatabaseName } from '@/core/crdt';
import {
  AetherEdgeSchema,
  AetherObjectSchema,
  parseEdgeMetadata,
  parseObjectProperties,
  TimeBlockSchema,
} from '@aether/shared';
import {
  indexSearchableObject,
  reindexVaultBookmarkFromOpfs,
} from '@/core/search/searchIndexer';
import { saveBlobWithKey } from '@/core/storage/blobStore';
import type {
  BackupManifest,
  ExportedEdgeRow,
  ExportedObjectRow,
  ExportedTimeBlockRow,
} from './workspaceExporter';
import { exportNoteYjsStateAndMarkdown } from './yjsToMarkdown';

export type RestoreMode = 'merge' | 'replace';

type RestoreMutationStage =
  | 'writing restored media'
  | 'committing workspace records'
  | 'restoring note histories'
  | 'rebuilding search indexes';

function unzipAsync(bytes: Uint8Array): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    unzip(bytes, (err, data) => {
      if (err) reject(err);
      else resolve(data);
    });
  });
}

async function sha256Text(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function deleteIndexedDbDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error ?? new Error(`Failed to delete ${name}`));
    request.onblocked = () => reject(new Error(`Deletion blocked for ${name}`));
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseWorkspacePayload(value: unknown): {
  objects: ExportedObjectRow[];
  edges: ExportedEdgeRow[];
  timeBlocks: ExportedTimeBlockRow[];
} {
  if (
    !isRecord(value) ||
    !Array.isArray(value.objects) ||
    !Array.isArray(value.edges) ||
    !Array.isArray(value.timeBlocks)
  ) {
    throw new Error('Backup workspace payload has an invalid structure.');
  }

  const objects = value.objects.map((raw) => {
    const parsed = AetherObjectSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error('Backup contains an invalid object record.', {
        cause: parsed.error,
      });
    }
    return {
      id: parsed.data.id,
      user_id: parsed.data.user_id,
      type: parsed.data.type,
      title: parsed.data.title,
      content: parsed.data.content,
      properties: parseObjectProperties(
        parsed.data.type,
        parsed.data.properties,
      ),
      pinned: parsed.data.pinned,
      archived: parsed.data.archived,
      created_at: parsed.data.created_at,
      updated_at: parsed.data.updated_at,
    };
  });

  const edges = value.edges.map((raw) => {
    const parsed = AetherEdgeSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error('Backup contains an invalid graph edge.', {
        cause: parsed.error,
      });
    }
    return {
      id: parsed.data.id,
      user_id: parsed.data.user_id,
      source_id: parsed.data.source_id,
      target_id: parsed.data.target_id,
      relation_type: parsed.data.relation_type,
      metadata: parseEdgeMetadata(
        parsed.data.relation_type,
        parsed.data.metadata,
      ),
      created_at: parsed.data.created_at,
    };
  });

  const timeBlocks = value.timeBlocks.map((raw) => {
    const parsed = TimeBlockSchema.safeParse(raw);
    if (!parsed.success) {
      throw new Error('Backup contains an invalid time block.', {
        cause: parsed.error,
      });
    }
    if (Date.parse(parsed.data.start_at) >= Date.parse(parsed.data.end_at)) {
      throw new Error('Backup contains a time block with an invalid time range.');
    }
    return {
      id: parsed.data.id,
      user_id: parsed.data.user_id,
      task_id: parsed.data.task_id ?? null,
      title: parsed.data.title,
      start_at: parsed.data.start_at,
      end_at: parsed.data.end_at,
      created_at: parsed.data.created_at,
      updated_at: parsed.data.updated_at,
    };
  });

  const objectIds = new Set(objects.map((object) => object.id));
  const taskIds = new Set(
    objects.filter((object) => object.type === 'task').map((task) => task.id),
  );
  if (
    objectIds.size !== objects.length ||
    new Set(edges.map((edge) => edge.id)).size !== edges.length ||
    new Set(timeBlocks.map((block) => block.id)).size !== timeBlocks.length
  ) {
    throw new Error('Backup contains duplicate record IDs.');
  }
  if (
    edges.some(
      (edge) =>
        !objectIds.has(edge.source_id) || !objectIds.has(edge.target_id),
    ) ||
    timeBlocks.some(
      (block) => block.task_id !== null && !taskIds.has(block.task_id),
    )
  ) {
    throw new Error('Backup contains references to missing workspace records.');
  }

  return { objects, edges, timeBlocks };
}

function parseBlobIndex(
  value: unknown,
): Record<string, { mimeType: string; byteLength: number }> {
  if (!isRecord(value)) {
    throw new Error('Backup blob index has an invalid structure.');
  }
  const index: Record<string, { mimeType: string; byteLength: number }> = {};
  for (const [storageKey, rawMetadata] of Object.entries(value)) {
    if (
      !/^[A-Za-z0-9._-]{1,255}$/.test(storageKey) ||
      !isRecord(rawMetadata) ||
      typeof rawMetadata.mimeType !== 'string' ||
      rawMetadata.mimeType.length > 127 ||
      !Number.isSafeInteger(rawMetadata.byteLength) ||
      (rawMetadata.byteLength as number) < 0
    ) {
      throw new Error(`Backup blob metadata is invalid for ${storageKey}.`);
    }
    index[storageKey] = {
      mimeType: rawMetadata.mimeType,
      byteLength: rawMetadata.byteLength as number,
    };
  }
  return index;
}

async function assertNoCrossOwnerConflicts(
  db: AbstractPowerSyncDatabase,
  table: 'objects' | 'edges' | 'time_blocks',
  ids: string[],
  userId: string,
): Promise<void> {
  for (let offset = 0; offset < ids.length; offset += 400) {
    const batch = ids.slice(offset, offset + 400);
    const placeholders = batch.map(() => '?').join(', ');
    const conflicts = await db.getAll<{ id: string }>(
      `SELECT id FROM ${table} WHERE user_id != ? AND id IN (${placeholders})`,
      [userId, ...batch],
    );
    if (conflicts.length > 0) {
      throw new Error(
        `Backup ${table} contains IDs already owned by a different workspace.`,
      );
    }
  }
}

async function inspectBackupEntries(
  entries: Record<string, Uint8Array>,
): Promise<BackupManifest> {
  if (Object.keys(entries).length > 20_000) {
    throw new Error('Backup archive contains too many entries.');
  }
  const decompressedBytes = Object.values(entries).reduce(
    (sum, entry) => sum + entry.byteLength,
    0,
  );
  if (decompressedBytes > 500 * 1024 * 1024) {
    throw new Error('Backup archive exceeds the decompressed size limit.');
  }

  const manifestBytes = entries['manifest.json'];
  const workspaceBytes = entries['data/workspace.json'];
  if (!manifestBytes || !workspaceBytes) {
    throw new Error(
      'Invalid backup archive: missing manifest.json or workspace.json.',
    );
  }

  const manifestValue: unknown = JSON.parse(strFromU8(manifestBytes));
  if (!isRecord(manifestValue)) {
    throw new Error('Backup manifest has an invalid structure.');
  }
  const counts = manifestValue.counts;
  if (
    !isRecord(counts) ||
    !['objects', 'edges', 'timeBlocks', 'crdtDocs', 'blobs'].every(
      (key) =>
        Number.isSafeInteger(counts[key]) &&
        (counts[key] as number) >= 0,
    )
  ) {
    throw new Error('Backup manifest has invalid record counts.');
  }
  if (
    typeof manifestValue.exportedAt !== 'string' ||
    !Number.isFinite(Date.parse(manifestValue.exportedAt)) ||
    typeof manifestValue.workspaceSha256 !== 'string' ||
    !/^[a-f0-9]{64}$/i.test(manifestValue.workspaceSha256)
  ) {
    throw new Error('Backup manifest metadata is invalid.');
  }
  const manifest = manifestValue as unknown as BackupManifest;
  if (manifest.format !== 'aether-os-portable-backup') {
    throw new Error('Unsupported backup format.');
  }
  if (manifest.schemaVersion !== '1.0.0') {
    throw new Error(`Unsupported backup schema version: ${manifest.schemaVersion}`);
  }

  const workspaceText = strFromU8(workspaceBytes);
  const actualHash = await sha256Text(workspaceText);
  if (actualHash !== manifest.workspaceSha256) {
    throw new Error(
      'Backup integrity check failed: SHA-256 checksum mismatch.',
    );
  }

  const workspace = parseWorkspacePayload(JSON.parse(workspaceText));
  const crdtCount = Object.keys(entries).filter(
    (path) => path.startsWith('crdt/') && path.endsWith('.yjs'),
  ).length;
  const blobCount = Object.keys(entries).filter(
    (path) => path.startsWith('blobs/') && path !== 'blobs/index.json',
  ).length;
  if (
    manifest.counts.objects !== workspace.objects.length ||
    manifest.counts.edges !== workspace.edges.length ||
    manifest.counts.timeBlocks !== workspace.timeBlocks.length ||
    manifest.counts.crdtDocs !== crdtCount ||
    manifest.counts.blobs !== blobCount
  ) {
    throw new Error('Backup manifest counts do not match its contents.');
  }

  return manifest;
}

export async function inspectBackupZip(file: File): Promise<BackupManifest> {
  if (file.size > 100 * 1024 * 1024) {
    throw new Error('Backup archive exceeds the 100 MB size limit.');
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  return inspectBackupEntries(await unzipAsync(bytes));
}

export async function restoreWorkspaceFromZip(params: {
  file: File;
  db: AbstractPowerSyncDatabase;
  defaultUserId: string;
  mode: RestoreMode;
  onProgress?: (stage: string) => void;
}): Promise<BackupManifest> {
  let mutationStage: RestoreMutationStage | null = null;
  try {
    return await restoreWorkspaceFromZipInternal(params, (stage) => {
      mutationStage = stage;
    });
  } catch (error) {
    if (!mutationStage) throw error;
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `Restore was interrupted while ${mutationStage}. Some local data may already have changed. Retry the same backup with the same restore mode to complete the idempotent restore. Cause: ${reason}`,
      { cause: error },
    );
  }
}

async function restoreWorkspaceFromZipInternal(
  params: {
  file: File;
  db: AbstractPowerSyncDatabase;
  defaultUserId: string;
  mode: RestoreMode;
  onProgress?: (stage: string) => void;
  },
  onMutationStage: (stage: RestoreMutationStage) => void,
): Promise<BackupManifest> {
  const { file, db, defaultUserId, mode, onProgress } = params;
  if (file.size > 100 * 1024 * 1024) {
    throw new Error('Backup archive exceeds the 100 MB size limit.');
  }
  onProgress?.('Verifying archive integrity…');

  const bytes = new Uint8Array(await file.arrayBuffer());
  const entries = await unzipAsync(bytes);

  const manifest = await inspectBackupEntries(entries);
  const workspaceBytes = entries['data/workspace.json'];
  if (!workspaceBytes) {
    throw new Error('Missing data/workspace.json');
  }
  const workspace = parseWorkspacePayload(JSON.parse(strFromU8(workspaceBytes)));

  const blobIndexBytes = entries['blobs/index.json'];
  const blobIndexRaw = parseBlobIndex(
    blobIndexBytes ? JSON.parse(strFromU8(blobIndexBytes)) : {},
  );
  const archivedBlobKeys = new Set(
    Object.keys(entries)
      .filter(
        (path) => path.startsWith('blobs/') && path !== 'blobs/index.json',
      )
      .map((path) => path.slice('blobs/'.length)),
  );
  if (
    Object.keys(blobIndexRaw).some((key) => !archivedBlobKeys.has(key)) ||
    Array.from(archivedBlobKeys).some(
      (key) => blobIndexRaw[key]?.byteLength === undefined,
    )
  ) {
    throw new Error('Backup blob index does not match the archived blobs.');
  }

  const noteIds = new Set(
    workspace.objects
      .filter((object) => object.type === 'note')
      .map((note) => note.id),
  );
  for (const [path, fileBytes] of Object.entries(entries)) {
    if (path.startsWith('blobs/') && path !== 'blobs/index.json') {
      const storageKey = path.slice('blobs/'.length);
      if (!/^[A-Za-z0-9._-]{1,255}$/.test(storageKey)) {
        throw new Error(`Backup contains an invalid blob storage key: ${storageKey}`);
      }
      const metadata = blobIndexRaw[storageKey];
      if (!metadata || metadata.byteLength !== fileBytes.byteLength) {
        throw new Error(`Backup blob metadata does not match ${storageKey}.`);
      }
    }

    if (path.startsWith('crdt/') && path.endsWith('.yjs')) {
      const noteId = path.slice('crdt/'.length, -'.yjs'.length);
      if (!noteIds.has(noteId) || noteId.includes('/') || noteId.includes('\\')) {
        throw new Error(`Backup contains CRDT data for an unknown note: ${noteId}`);
      }
      const validationDoc = new Y.Doc();
      try {
        Y.applyUpdate(validationDoc, fileBytes);
      } finally {
        validationDoc.destroy();
      }
    }
  }

  await Promise.all([
    assertNoCrossOwnerConflicts(
      db,
      'objects',
      workspace.objects.map((object) => object.id),
      defaultUserId,
    ),
    assertNoCrossOwnerConflicts(
      db,
      'edges',
      workspace.edges.map((edge) => edge.id),
      defaultUserId,
    ),
    assertNoCrossOwnerConflicts(
      db,
      'time_blocks',
      workspace.timeBlocks.map((block) => block.id),
      defaultUserId,
    ),
  ]);

  let oldNotes: { id: string }[] = [];
  if (mode === 'replace') {
    onProgress?.('Clearing current local workspace…');
    oldNotes = await db.getAll<{ id: string }>(
      "SELECT id FROM objects WHERE user_id = ? AND type = 'note'",
      [defaultUserId],
    );
  }

  onProgress?.('Restoring local media & archived HTML blobs…');
  onMutationStage('writing restored media');
  for (const [path, fileBytes] of Object.entries(entries)) {
    if (!path.startsWith('blobs/') || path === 'blobs/index.json') continue;
    const storageKey = path.slice('blobs/'.length);
    const meta = blobIndexRaw[storageKey];
    const blob = new Blob([fileBytes.slice().buffer], {
      type: meta?.mimeType || 'application/octet-stream',
    });
    await saveBlobWithKey(storageKey, blob, defaultUserId);
  }

  onProgress?.('Restoring objects, graph edges & time blocks…');
  onMutationStage('committing workspace records');
  const restoredObjectIds = new Set(workspace.objects.map((obj) => obj.id));
  await db.writeTransaction(async (tx) => {
    if (mode === 'replace') {
      await tx.execute(
        `DELETE FROM fts_objects
         WHERE object_id IN (SELECT id FROM objects WHERE user_id = ?)`,
        [defaultUserId],
      );
      await tx.execute(
        `DELETE FROM fts_index_state
         WHERE object_id IN (SELECT id FROM objects WHERE user_id = ?)`,
        [defaultUserId],
      );
      await tx.execute(
        `DELETE FROM semantic_index_queue
         WHERE object_id IN (SELECT id FROM objects WHERE user_id = ?)`,
        [defaultUserId],
      );
      await tx.execute('DELETE FROM time_blocks WHERE user_id = ?', [
        defaultUserId,
      ]);
      await tx.execute('DELETE FROM edges WHERE user_id = ?', [defaultUserId]);
      await tx.execute('DELETE FROM objects WHERE user_id = ?', [defaultUserId]);
    }

    for (const obj of workspace.objects) {
      await tx.execute(
        `INSERT INTO objects (id, user_id, type, title, content, properties, pinned, archived, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
         ON CONFLICT(id) DO UPDATE SET
           type = CASE WHEN excluded.updated_at >= objects.updated_at THEN excluded.type ELSE objects.type END,
           title = CASE WHEN excluded.updated_at >= objects.updated_at THEN excluded.title ELSE objects.title END,
           content = CASE WHEN excluded.updated_at >= objects.updated_at THEN excluded.content ELSE objects.content END,
           properties = CASE WHEN excluded.updated_at >= objects.updated_at THEN excluded.properties ELSE objects.properties END,
           pinned = CASE WHEN excluded.updated_at >= objects.updated_at THEN excluded.pinned ELSE objects.pinned END,
           archived = CASE WHEN excluded.updated_at >= objects.updated_at THEN excluded.archived ELSE objects.archived END,
             updated_at = CASE
               WHEN excluded.updated_at > objects.updated_at THEN excluded.updated_at
               ELSE objects.updated_at
             END,
             deleted_at = CASE
                 WHEN excluded.updated_at > objects.updated_at THEN NULL
                 ELSE objects.deleted_at
               END
         WHERE objects.user_id = excluded.user_id`,
        [
          obj.id,
          defaultUserId,
          obj.type,
          obj.title,
          obj.content ?? '',
          JSON.stringify(obj.properties),
          obj.pinned ? 1 : 0,
          obj.archived ? 1 : 0,
          obj.created_at,
          obj.updated_at,
        ],
      );
    }

    for (const edge of workspace.edges) {
      if (
        !restoredObjectIds.has(edge.source_id) ||
        !restoredObjectIds.has(edge.target_id)
      ) {
        continue;
      }
      await tx.execute(
        `INSERT INTO edges (id, user_id, source_id, target_id, relation_type, metadata, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO NOTHING`,
        [
          edge.id,
          defaultUserId,
          edge.source_id,
          edge.target_id,
          edge.relation_type,
          JSON.stringify(edge.metadata),
          edge.created_at,
        ],
      );
    }

    for (const tb of workspace.timeBlocks) {
      await tx.execute(
        `INSERT INTO time_blocks (id, user_id, task_id, title, start_at, end_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           task_id = CASE WHEN excluded.updated_at >= time_blocks.updated_at THEN excluded.task_id ELSE time_blocks.task_id END,
           title = CASE WHEN excluded.updated_at >= time_blocks.updated_at THEN excluded.title ELSE time_blocks.title END,
           start_at = CASE WHEN excluded.updated_at >= time_blocks.updated_at THEN excluded.start_at ELSE time_blocks.start_at END,
           end_at = CASE WHEN excluded.updated_at >= time_blocks.updated_at THEN excluded.end_at ELSE time_blocks.end_at END,
           updated_at = CASE WHEN excluded.updated_at > time_blocks.updated_at THEN excluded.updated_at ELSE time_blocks.updated_at END
         WHERE time_blocks.user_id = excluded.user_id`,
        [
          tb.id,
          defaultUserId,
          tb.task_id,
          tb.title,
          tb.start_at,
          tb.end_at,
          tb.created_at || tb.updated_at,
          tb.updated_at,
        ],
      );
    }
  });

  for (const note of oldNotes) {
    await deleteIndexedDbDatabase(
      getYjsDatabaseName(note.id, defaultUserId),
    );
  }

  onProgress?.('Merging CRDT rich-text histories…');
  onMutationStage('restoring note histories');
  for (const [path, stateBytes] of Object.entries(entries)) {
    if (!path.startsWith('crdt/') || !path.endsWith('.yjs')) continue;
    const noteId = path.slice('crdt/'.length, -'.yjs'.length);
    const ydoc = new Y.Doc();
    const idb = new IndexeddbPersistence(
      getYjsDatabaseName(noteId, defaultUserId),
      ydoc,
    );

    await new Promise<void>((resolve) => {
      if (idb.synced) resolve();
      else idb.once('synced', () => resolve());
    });

    Y.applyUpdate(ydoc, stateBytes, 'backup-restore');
    await new Promise((r) => window.setTimeout(r, 30));
    await idb.destroy();
    ydoc.destroy();
  }

  onProgress?.('Rebuilding local FTS5 search index…');
  onMutationStage('rebuilding search indexes');
  for (const obj of workspace.objects) {
    if (obj.archived) continue;

    if (obj.type === 'note') {
      const { markdownBody } = await exportNoteYjsStateAndMarkdown(
        obj.id,
        defaultUserId,
      );
      await indexSearchableObject({
        db,
        objectId: obj.id,
        objectType: 'note',
        title: obj.title,
        plainBody: markdownBody || obj.content,
      });
    } else if (obj.type === 'bookmark') {
      await reindexVaultBookmarkFromOpfs({
        db,
        bookmarkId: obj.id,
        title: obj.title,
        excerpt: obj.content,
        userId: defaultUserId,
        archivedHtmlKey:
          typeof obj.properties.archivedHtmlKey === 'string'
            ? obj.properties.archivedHtmlKey
            : undefined,
      });
    } else if (obj.type === 'highlight') {
      const quote = String(obj.properties.quote ?? '');
      const annotation = String(obj.properties.annotation ?? '');
      await indexSearchableObject({
        db,
        objectId: obj.id,
        objectType: 'highlight',
        title: obj.title,
        plainBody: `${quote}\n${annotation}`.trim(),
      });
    }
  }

  return manifest;
}
