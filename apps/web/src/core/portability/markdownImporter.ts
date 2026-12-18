import { strFromU8, unzip } from 'fflate';
import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import { getYjsDatabaseName } from '@/core/crdt';
import type { AbstractPowerSyncDatabase } from '@powersync/web';
import { indexSearchableObject } from '@/core/search/searchIndexer';
import { saveBlob } from '@/core/storage/blobStore';
import {
  compileMarkdownIntoYjs,
  stripNotionIdSuffix,
  type ResolvedLinkTarget,
} from './markdownToYjs';

export type ImportDestination = 'studio' | 'vault';

export interface ParsedFrontmatter {
  title?: string;
  url?: string;
  tags: string[];
  icon?: string;
  createdAt?: string;
  raw: Record<string, string>;
}

export interface StagedImportDocument {
  id: string;
  sourcePath: string;
  rawFileName: string;
  title: string;
  bodyMarkdown: string;
  frontmatter: ParsedFrontmatter;
  destination: ImportDestination;
  isNotionDialect: boolean;
  wordCountEstimate: number;
}

export interface StagedImportAsset {
  sourcePath: string;
  baseName: string;
  mimeType: string;
  bytes: Uint8Array;
}

export interface ImportAnalysisPlan {
  documents: StagedImportDocument[];
  assets: StagedImportAsset[];
  detectedDialect: 'notion' | 'obsidian' | 'mixed';
}

const IMAGE_MIME_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

function unzipAsync(bytes: Uint8Array): Promise<Record<string, Uint8Array>> {
  return new Promise((resolve, reject) => {
    unzip(bytes, (err, data) => {
      if (err) reject(err);
      else resolve(data);
    });
  });
}

function parseYamlAndNotionMetadata(rawMarkdown: string): {
  frontmatter: ParsedFrontmatter;
  cleanBody: string;
  extractedHeadingTitle: string | null;
} {
  let working = rawMarkdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const rawFields: Record<string, string> = {};
  const tags: string[] = [];

  // 1. Parse YAML Frontmatter (--- ... ---)
  const yamlMatch = working.match(/^---\n([\s\S]*?)\n---\n?/);
  if (yamlMatch) {
    const yamlBlock = yamlMatch[1] ?? '';
    working = working.slice(yamlMatch[0].length);

    let inTagsList = false;
    for (const line of yamlBlock.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;

      if (inTagsList && trimmed.startsWith('- ')) {
        tags.push(trimmed.slice(2).replace(/^["']|["']$/g, '').trim());
        continue;
      }
      inTagsList = false;

      const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
      if (kv) {
        const key = (kv[1] ?? '').toLowerCase();
        const val = (kv[2] ?? '').replace(/^["']|["']$/g, '').trim();
        rawFields[key] = val;

        if (key === 'tags' || key === 'tag') {
          if (!val) {
            inTagsList = true;
          } else if (val.startsWith('[') && val.endsWith(']')) {
            val
              .slice(1, -1)
              .split(',')
              .map((t) => t.replace(/^["']|["']$/g, '').trim())
              .filter(Boolean)
              .forEach((t) => tags.push(t));
          } else {
            val
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
              .forEach((t) => tags.push(t));
          }
        }
      }
    }
  }

  // 2. Extract leading H1 (# Title) if present
  let extractedHeadingTitle: string | null = null;
  const h1Match = working.match(/^\s*#\s+(.+)\n+/);
  if (h1Match) {
    extractedHeadingTitle = (h1Match[1] ?? '').trim();
    working = working.slice(h1Match[0].length);
  }

  // 3. Parse Notion top-of-page property lines (e.g., "URL: https://...", "Tags: a, b")
  const lines = working.split('\n');
  let propEndIdx = 0;
  while (propEndIdx < lines.length && propEndIdx < 15) {
    const line = (lines[propEndIdx] ?? '').trim();
    if (!line) {
      propEndIdx++;
      break;
    }
    const notionProp = line.match(
      /^(URL|Source|Tags|Status|Created|Author):\s+(.+)$/i,
    );
    if (!notionProp) break;

    const k = (notionProp[1] ?? '').toLowerCase();
    const v = (notionProp[2] ?? '').trim();
    if (!rawFields[k]) rawFields[k] = v;
    if (k === 'tags') {
      v.split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .forEach((t) => tags.push(t));
    }
    propEndIdx++;
  }

  if (propEndIdx > 0 && Object.keys(rawFields).length > 0) {
    working = lines.slice(propEndIdx).join('\n');
  }

  const candidateUrl = rawFields.url || rawFields.source || rawFields.link;
  const validUrl =
    candidateUrl && /^https?:\/\//i.test(candidateUrl)
      ? candidateUrl
      : undefined;

  return {
    frontmatter: {
      title: rawFields.title,
      url: validUrl,
      tags: [...new Set(tags)],
      icon: rawFields.icon,
      createdAt: rawFields.created || rawFields.created_at || rawFields.date,
      raw: rawFields,
    },
    cleanBody: working.trim(),
    extractedHeadingTitle,
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function markdownToSimpleReaderHtml(markdown: string): string {
  return markdown
    .split(/\n{2,}/)
    .map((block) => {
      const t = block.trim();
      if (!t) return '';
      if (t.startsWith('### ')) return `<h3>${escapeHtml(t.slice(4))}</h3>`;
      if (t.startsWith('## ')) return `<h2>${escapeHtml(t.slice(3))}</h2>`;
      if (t.startsWith('# ')) return `<h1>${escapeHtml(t.slice(2))}</h1>`;
      if (t.startsWith('> ')) {
        return `<blockquote>${escapeHtml(t.replace(/^>\s?/gm, ''))}</blockquote>`;
      }
      return `<p>${escapeHtml(t)}</p>`;
    })
    .filter(Boolean)
    .join('\n');
}

export async function analyzeImportSources(
  files: File[],
): Promise<ImportAnalysisPlan> {
  const rawEntries: Array<{ path: string; bytes: Uint8Array }> = [];
  const totalInputBytes = files.reduce((sum, file) => sum + file.size, 0);
  if (totalInputBytes > 100 * 1024 * 1024) {
    throw new Error('Import archive exceeds the 100 MB size limit.');
  }

  for (const file of files) {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.zip')) {
      const outerBytes = new Uint8Array(await file.arrayBuffer());
      let unzipped = await unzipAsync(outerBytes);

      const keys = Object.keys(unzipped).filter((k) => !k.endsWith('/'));
      const firstKey = keys[0];
      if (keys.length === 1 && firstKey && firstKey.toLowerCase().endsWith('.zip')) {
        const innerBytes = unzipped[firstKey];
        if (innerBytes) {
          unzipped = await unzipAsync(innerBytes);
        }
      }

      if (Object.keys(unzipped).length > 20_000) {
        throw new Error('Import archive contains too many entries.');
      }
      const decompressedBytes = Object.values(unzipped).reduce(
        (sum, entry) => sum + entry.byteLength,
        0,
      );
      if (decompressedBytes > 500 * 1024 * 1024) {
        throw new Error('Import archive exceeds decompressed size limit.');
      }

      for (const [entryPath, entryBytes] of Object.entries(unzipped)) {
        if (entryPath.endsWith('/') || entryPath.startsWith('__MACOSX/')) {
          continue;
        }
        rawEntries.push({ path: entryPath, bytes: entryBytes });
      }
    } else {
      rawEntries.push({
        path: file.name,
        bytes: new Uint8Array(await file.arrayBuffer()),
      });
    }
  }

  const documents: StagedImportDocument[] = [];
  const assets: StagedImportAsset[] = [];
  let notionHits = 0;
  let obsidianHits = 0;

  for (const entry of rawEntries) {
    const fileName = entry.path.split('/').pop() ?? entry.path;
    if (fileName.startsWith('.')) continue;

    const ext = fileName.split('.').pop()?.toLowerCase() ?? '';

    if (ext === 'md' || ext === 'markdown') {
      const rawText = strFromU8(entry.bytes);
      const isNotionDialect = /\s+[0-9a-f]{32}\.md$/i.test(fileName);
      if (isNotionDialect) notionHits++;
      else obsidianHits++;

      const { frontmatter, cleanBody, extractedHeadingTitle } =
        parseYamlAndNotionMetadata(rawText);

      const cleanFileTitle = stripNotionIdSuffix(fileName);
      const title =
        frontmatter.title ||
        extractedHeadingTitle ||
        cleanFileTitle ||
        'Untitled';
      const words = cleanBody ? cleanBody.split(/\s+/).length : 0;
      const destination: ImportDestination = frontmatter.url ? 'vault' : 'studio';

      documents.push({
        id: crypto.randomUUID(),
        sourcePath: entry.path,
        rawFileName: fileName,
        title,
        bodyMarkdown: cleanBody,
        frontmatter,
        destination,
        isNotionDialect,
        wordCountEstimate: words,
      });
    } else if (IMAGE_MIME_BY_EXT[ext]) {
      assets.push({
        sourcePath: entry.path,
        baseName: fileName,
        mimeType: IMAGE_MIME_BY_EXT[ext],
        bytes: entry.bytes,
      });
    }
  }

  const detectedDialect =
    notionHits > 0 && obsidianHits > 0
      ? 'mixed'
      : notionHits > 0
        ? 'notion'
        : 'obsidian';

  return { documents, assets, detectedDialect };
}

export async function executeMarkdownImport(params: {
  plan: ImportAnalysisPlan;
  db: AbstractPowerSyncDatabase;
  userId: string;
  onProgress?: (stage: string, current: number, total: number) => void;
}): Promise<{
  importedNotes: number;
  importedBookmarks: number;
  importedAssets: number;
  createdLinks: number;
}> {
  const { plan, db, userId, onProgress } = params;
  const totalSteps = plan.assets.length + plan.documents.length;
  let completedSteps = 0;

  // 1. Pass 1A: Ingest Binary Assets into OPFS blobStore
  const assetByNormalizedPath = new Map<string, string>();
  const assetByBaseName = new Map<string, string>();

  for (const asset of plan.assets) {
    completedSteps++;
    onProgress?.(
      `Importing media (${asset.baseName})…`,
      completedSteps,
      totalSteps,
    );

    const blob = new Blob([asset.bytes.slice().buffer], { type: asset.mimeType });
    const storageKey = await saveBlob(blob, userId);

    assetByNormalizedPath.set(asset.sourcePath.toLowerCase(), storageKey);
    assetByBaseName.set(asset.baseName.toLowerCase(), storageKey);
  }

  // 2. Pass 1B: Build Target Lookup Table for [[WikiLinks]] & Notion Relative Links
  const targetLookup = new Map<string, ResolvedLinkTarget>();
  for (const doc of plan.documents) {
    const target: ResolvedLinkTarget = { targetId: doc.id, title: doc.title };
    targetLookup.set(doc.title.toLowerCase(), target);
    targetLookup.set(doc.rawFileName.toLowerCase(), target);
    targetLookup.set(
      stripNotionIdSuffix(doc.rawFileName).toLowerCase(),
      target,
    );
  }

  const resolvePageTarget = (rawTarget: string): ResolvedLinkTarget | null => {
    const cleaned = stripNotionIdSuffix(rawTarget).toLowerCase();
    return (
      targetLookup.get(rawTarget.toLowerCase()) ??
      targetLookup.get(cleaned) ??
      null
    );
  };

  const resolveAssetSrc = (rawPath: string): string | null => {
    const clean = rawPath.replace(/^\.?\//, '').toLowerCase();
    const base = clean.split('/').pop() ?? clean;
    const key = assetByNormalizedPath.get(clean) ?? assetByBaseName.get(base);
    return key ? `opfs://${key}` : null;
  };

  // 3. Pass 2: Hydrate Yjs CRDT Docs, SQLite Objects/Edges & Local FTS5 Index
  let importedNotes = 0;
  let importedBookmarks = 0;
  let createdLinks = 0;

  for (const doc of plan.documents) {
    completedSteps++;
    onProgress?.(`Importing "${doc.title}"…`, completedSteps, totalSteps);

    const nowIso = new Date().toISOString();
    let createdAt = nowIso;
    if (doc.frontmatter.createdAt) {
      const parsedDate = Date.parse(doc.frontmatter.createdAt);
      if (!Number.isNaN(parsedDate)) {
        createdAt = new Date(parsedDate).toISOString();
      }
    }

    if (doc.destination === 'vault' && doc.frontmatter.url) {
      const readerHtml = markdownToSimpleReaderHtml(doc.bodyMarkdown);
      const htmlKey = await saveBlob(
        new Blob([readerHtml], { type: 'text/html' }),
        userId,
      );

      let siteName = 'Imported';
      try {
        siteName = new URL(doc.frontmatter.url).hostname.replace(/^www\./, '');
      } catch {
        siteName = 'Imported';
      }

      const plainExcerpt = doc.bodyMarkdown
        .replace(/[#>*`[\]]/g, '')
        .slice(0, 220);
      const readTimeMin = Math.max(1, Math.round(doc.wordCountEstimate / 220));

      const properties = {
        url: doc.frontmatter.url,
        siteName,
        readTimeMin,
        archivedHtmlKey: htmlKey,
        readingStatus: 'unread',
        scrollProgress: 0,
        tags: doc.frontmatter.tags,
      };

      await db.execute(
        `INSERT INTO objects (id, user_id, type, title, content, properties, pinned, archived, created_at, updated_at, deleted_at)
         VALUES (?, ?, 'bookmark', ?, ?, ?, 0, 0, ?, ?, NULL)`,
        [
          doc.id,
          userId,
          doc.title,
          plainExcerpt,
          JSON.stringify(properties),
          createdAt,
          nowIso,
        ],
      );

      await indexSearchableObject({
        db,
        objectId: doc.id,
        objectType: 'bookmark',
        title: doc.title,
        plainBody: doc.bodyMarkdown,
      });

      importedBookmarks++;
    } else {
      const ydoc = new Y.Doc();
      const idb = new IndexeddbPersistence(
        getYjsDatabaseName(doc.id, userId),
        ydoc,
      );

      await new Promise<void>((resolve) => {
        if (idb.synced) resolve();
        else idb.once('synced', () => resolve());
      });

      const compiled = compileMarkdownIntoYjs(ydoc, doc.bodyMarkdown, {
        resolvePageTarget,
        resolveAssetSrc,
      });

      await new Promise((r) => window.setTimeout(r, 25));
      await idb.destroy();
      ydoc.destroy();

      const properties = {
        icon: doc.frontmatter.icon,
        wordCount: compiled.wordCount,
      };

      await db.writeTransaction(async (tx) => {
        await tx.execute(
          `INSERT INTO objects (id, user_id, type, title, content, properties, pinned, archived, created_at, updated_at, deleted_at)
           VALUES (?, ?, 'note', ?, ?, ?, 0, 0, ?, ?, NULL)`,
          [
            doc.id,
            userId,
            doc.title,
            compiled.plainText.slice(0, 220),
            JSON.stringify(properties),
            createdAt,
            nowIso,
          ],
        );

        const seenTargets = new Set<string>();
        for (const ref of compiled.references) {
          if (ref.targetId === doc.id || seenTargets.has(ref.targetId)) continue;
          seenTargets.add(ref.targetId);

          await tx.execute(
            `INSERT INTO edges (id, user_id, source_id, target_id, relation_type, metadata, created_at)
             VALUES (?, ?, ?, ?, 'references', ?, ?)`,
            [
              crypto.randomUUID(),
              userId,
              doc.id,
              ref.targetId,
              JSON.stringify({
                contextSnippet: ref.contextSnippet,
                linkedAt: nowIso,
              }),
              nowIso,
            ],
          );
          createdLinks++;
        }
      });

      await indexSearchableObject({
        db,
        objectId: doc.id,
        objectType: 'note',
        title: doc.title,
        plainBody: compiled.plainText,
      });

      importedNotes++;
    }
  }

  return {
    importedNotes,
    importedBookmarks,
    importedAssets: plan.assets.length,
    createdLinks,
  };
}
