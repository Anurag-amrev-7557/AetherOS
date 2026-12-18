import { strToU8, zip, type Zippable } from 'fflate';
import type { AbstractPowerSyncDatabase } from '@powersync/web';
import { stripHtmlToPlainText } from '@/core/search/searchIndexer';
import { getLocalBlob } from '@/core/storage/blobStore';
import { LOCAL_USER_ID } from '@/core/config/identity';
import { exportNoteYjsStateAndMarkdown } from './yjsToMarkdown';

export interface ExportedObjectRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  content: string;
  properties: Record<string, unknown>;
  pinned: boolean;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface ExportedEdgeRow {
  id: string;
  user_id: string;
  source_id: string;
  target_id: string;
  relation_type: string;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ExportedTimeBlockRow {
  id: string;
  user_id: string;
  task_id: string | null;
  title: string;
  start_at: string;
  end_at: string;
  created_at: string;
  updated_at: string;
}

export interface BackupManifest {
  format: 'aether-os-portable-backup';
  schemaVersion: '1.0.0';
  exportedAt: string;
  workspaceSha256: string;
  counts: {
    objects: number;
    edges: number;
    timeBlocks: number;
    crdtDocs: number;
    blobs: number;
  };
}

function slugify(input: string): string {
  const clean = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'untitled';
}

async function sha256Text(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function parseJsonObject(text: string, field: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text);
    if (typeof value === 'object' && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
  } catch (error) {
    throw new Error(`Cannot export invalid ${field} JSON.`, { cause: error });
  }
  throw new Error(`Cannot export invalid ${field} JSON.`);
}

function buildYamlFrontmatter(fields: Record<string, unknown>): string {
  const lines = ['---'];
  for (const [key, val] of Object.entries(fields)) {
    if (val === undefined || val === null || val === '') continue;
    lines.push(`${key}: ${JSON.stringify(val)}`);
  }
  lines.push('---', '');
  return lines.join('\n');
}

function zipAsync(files: Zippable): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    zip(files, { level: 6 }, (err, data) => {
      if (err) reject(err);
      else resolve(data);
    });
  });
}

export function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function exportSingleNoteMarkdown(
  noteId: string,
  db: AbstractPowerSyncDatabase,
  userId = LOCAL_USER_ID,
): Promise<{ markdown: string; filename: string }> {
  const row = await db.getOptional<{
    id: string;
    title: string;
    content: string;
    pinned: number;
    archived: number;
    created_at: string;
    updated_at: string;
  }>(
    "SELECT * FROM objects WHERE id = ? AND user_id = ? AND type = 'note' AND deleted_at IS NULL LIMIT 1",
    [
    noteId,
    userId,
    ],
  );

  if (!row) {
    throw new Error('Note not found');
  }

  const { markdownBody } = await exportNoteYjsStateAndMarkdown(noteId, userId);
  const frontmatter = buildYamlFrontmatter({
    id: row.id,
    title: row.title || 'Untitled',
    created_at: row.created_at,
    updated_at: row.updated_at,
    pinned: Boolean(row.pinned),
  });

  const body = markdownBody || row.content || '';
  const markdown = `${frontmatter}# ${row.title || 'Untitled'}\n\n${body}\n`;
  const filename = `${slugify(row.title)}.md`;
  return { markdown, filename };
}

export async function exportSingleNoteZip(
  noteId: string,
  db: AbstractPowerSyncDatabase,
  userId = LOCAL_USER_ID,
): Promise<{ blob: Blob; filename: string }> {
  const { markdown, filename } = await exportSingleNoteMarkdown(
    noteId,
    db,
    userId,
  );
  const { binaryState } = await exportNoteYjsStateAndMarkdown(noteId, userId);
  const tree: Zippable = {
    [filename]: strToU8(markdown),
  };
  if (binaryState.byteLength > 2) {
    tree[`${noteId}.yjs`] = binaryState;
  }
  const zipBytes = await zipAsync(tree);
  return {
    blob: new Blob([zipBytes.slice().buffer], { type: 'application/zip' }),
    filename: filename.replace(/\.md$/, '.zip'),
  };
}

export async function exportFullWorkspaceZip(
  db: AbstractPowerSyncDatabase,
  onProgress?: (stage: string) => void,
  userId = LOCAL_USER_ID,
): Promise<{ blob: Blob; filename: string; manifest: BackupManifest }> {
  onProgress?.('Reading local SQLite graph…');

  const rawObjects = await db.getAll<{
    id: string;
    user_id: string;
    type: string;
    title: string;
    content: string;
    properties: string;
    pinned: number;
    archived: number;
    created_at: string;
    updated_at: string;
  }>(
    'SELECT * FROM objects WHERE user_id = ? AND deleted_at IS NULL ORDER BY created_at ASC',
    [userId],
  );

  const rawEdges = await db.getAll<{
    id: string;
    user_id: string;
    source_id: string;
    target_id: string;
    relation_type: string;
    metadata: string;
    created_at: string;
  }>(
    'SELECT * FROM edges WHERE user_id = ? ORDER BY created_at ASC',
    [userId],
  );

  const rawTimeBlocks = await db.getAll<{
    id: string;
    user_id: string;
    task_id: string | null;
    title: string;
    start_at: string;
    end_at: string;
    created_at: string;
    updated_at: string;
  }>(
    'SELECT * FROM time_blocks WHERE user_id = ? ORDER BY start_at ASC',
    [userId],
  );

  const objects: ExportedObjectRow[] = rawObjects.map((o) => ({
    id: o.id,
    user_id: o.user_id,
    type: o.type,
    title: o.title,
    content: o.content,
    properties: parseJsonObject(o.properties, 'object properties'),
    pinned: Boolean(o.pinned),
    archived: Boolean(o.archived),
    created_at: o.created_at,
    updated_at: o.updated_at,
  }));

  const activeObjectIds = new Set(objects.map((object) => object.id));
  const edges: ExportedEdgeRow[] = rawEdges
    .filter(
      (edge) =>
        activeObjectIds.has(edge.source_id) &&
        activeObjectIds.has(edge.target_id),
    )
    .map((e) => ({
    id: e.id,
    user_id: e.user_id,
    source_id: e.source_id,
    target_id: e.target_id,
    relation_type: e.relation_type,
    metadata: parseJsonObject(e.metadata, 'edge metadata'),
    created_at: e.created_at,
    }));

  const activeTaskIds = new Set(
    objects.filter((object) => object.type === 'task').map((task) => task.id),
  );
  const timeBlocks: ExportedTimeBlockRow[] = rawTimeBlocks.map((tb) => ({
    ...tb,
    task_id:
      tb.task_id && activeTaskIds.has(tb.task_id) ? tb.task_id : null,
  }));
  const objectById = new Map(objects.map((o) => [o.id, o]));

  const archiveTree: Zippable = {};
  const blobIndex: Record<string, { mimeType: string; byteLength: number }> =
    {};
  let crdtCount = 0;
  let blobCount = 0;

  onProgress?.('Serializing notes & CRDT snapshots…');
  for (const obj of objects) {
    const shortId = obj.id.slice(0, 8);
    const slug = slugify(obj.title);

    if (obj.type === 'note') {
      const { binaryState, markdownBody } = await exportNoteYjsStateAndMarkdown(
        obj.id,
        userId,
      );
      if (binaryState.byteLength > 2) {
        archiveTree[`crdt/${obj.id}.yjs`] = binaryState;
        crdtCount++;
      }

      const incomingTitles = edges
        .filter((e) => e.target_id === obj.id)
        .map((e) => objectById.get(e.source_id)?.title)
        .filter((t): t is string => Boolean(t));

      const frontmatter = buildYamlFrontmatter({
        id: obj.id,
        title: obj.title || 'Untitled',
        created_at: obj.created_at,
        updated_at: obj.updated_at,
        pinned: obj.pinned,
        archived: obj.archived,
        backlinks: incomingTitles,
      });

      const body = markdownBody || obj.content || '';
      archiveTree[`markdown/notes/${slug}-${shortId}.md`] = strToU8(
        `${frontmatter}# ${obj.title || 'Untitled'}\n\n${body}\n`,
      );
    }

    if (obj.type === 'bookmark') {
      const props = obj.properties;
      const archivedHtmlKey =
        typeof props.archivedHtmlKey === 'string'
          ? props.archivedHtmlKey
          : undefined;

      let articlePlainText = obj.content;
      if (archivedHtmlKey) {
        const htmlBlob = await getLocalBlob(archivedHtmlKey, userId);
        if (htmlBlob) {
          const bytes = new Uint8Array(await htmlBlob.arrayBuffer());
          archiveTree[`blobs/${archivedHtmlKey}`] = bytes;
          blobIndex[archivedHtmlKey] = {
            mimeType: htmlBlob.type || 'text/html',
            byteLength: bytes.byteLength,
          };
          blobCount++;
          articlePlainText = stripHtmlToPlainText(
            new TextDecoder().decode(bytes),
          );
        }
      }

      const childHighlights = edges
        .filter(
          (e) => e.target_id === obj.id && e.relation_type === 'highlight_of',
        )
        .map((e) => objectById.get(e.source_id))
        .filter((h): h is ExportedObjectRow => Boolean(h));

      const highlightsSection =
        childHighlights.length > 0
          ? '\n## Highlights\n\n' +
            childHighlights
              .map((h) => {
                const quote = String(h.properties.quote ?? '');
                const note = h.properties.annotation
                  ? `\n  - *Note:* ${String(h.properties.annotation)}`
                  : '';
                return `> ${quote}${note}`;
              })
              .join('\n\n') +
            '\n'
          : '';

      const frontmatter = buildYamlFrontmatter({
        id: obj.id,
        title: obj.title,
        url: props.url,
        site: props.siteName,
        status: props.readingStatus,
        tags: props.tags,
        saved_at: obj.created_at,
      });

      archiveTree[`markdown/vault/${slug}-${shortId}.md`] = strToU8(
        `${frontmatter}# ${obj.title}\n${highlightsSection}\n## Archived Text\n\n${articlePlainText}\n`,
      );
    }

    if (obj.type === 'person') {
      const props = obj.properties;
      const interactions = edges
        .filter(
          (e) => e.target_id === obj.id && e.relation_type === 'mentions',
        )
        .map((e) => {
          const src = objectById.get(e.source_id);
          return src
            ? `- **${src.updated_at.slice(0, 10)}** — [[${src.title}]]`
            : null;
        })
        .filter((line): line is string => Boolean(line));

      const frontmatter = buildYamlFrontmatter({
        id: obj.id,
        name: obj.title,
        role: props.role,
        company: props.company,
        email: props.email,
        cadence_days: props.cadenceDays,
        last_contacted: props.lastContactedAt,
      });

      archiveTree[`markdown/people/${slug}-${shortId}.md`] = strToU8(
        `${frontmatter}# ${obj.title}\n\n## Interactions\n\n${
          interactions.length > 0
            ? interactions.join('\n')
            : '_No logged interactions yet._'
        }\n`,
      );
    }

    if (
      obj.type === 'shelf_item' &&
      typeof obj.properties.storageKey === 'string'
    ) {
      const key = obj.properties.storageKey;
      const blob = await getLocalBlob(key, userId);
      if (blob) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        archiveTree[`blobs/${key}`] = bytes;
        blobIndex[key] = {
          mimeType: blob.type || 'application/octet-stream',
          byteLength: bytes.byteLength,
        };
        blobCount++;
      }
    }
  }

  const taskLines = objects
    .filter((o) => o.type === 'task')
    .map((t) => {
      const done = t.properties.status === 'done' ? 'x' : ' ';
      return `- [${done}] ${t.title}`;
    });
  archiveTree['markdown/cockpit/schedule-and-tasks.md'] = strToU8(
    `# Cockpit Tasks & Time Blocks\n\n## Tasks\n\n${taskLines.join('\n') || '_No tasks._'}\n`,
  );

  onProgress?.('Compressing portable ZIP archive…');
  const workspaceJson = JSON.stringify({ objects, edges, timeBlocks }, null, 2);
  const workspaceSha256 = await sha256Text(workspaceJson);
  const exportedAt = new Date().toISOString();

  const manifest: BackupManifest = {
    format: 'aether-os-portable-backup',
    schemaVersion: '1.0.0',
    exportedAt,
    workspaceSha256,
    counts: {
      objects: objects.length,
      edges: edges.length,
      timeBlocks: timeBlocks.length,
      crdtDocs: crdtCount,
      blobs: blobCount,
    },
  };

  archiveTree['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2));
  archiveTree['data/workspace.json'] = strToU8(workspaceJson);
  archiveTree['blobs/index.json'] = strToU8(JSON.stringify(blobIndex, null, 2));

  const zipBytes = await zipAsync(archiveTree);
  const dateStamp = exportedAt.slice(0, 10);
  const filename = `aether-backup-${dateStamp}.aether.zip`;

  return {
    blob: new Blob([zipBytes.slice().buffer], { type: 'application/zip' }),
    filename,
    manifest,
  };
}
