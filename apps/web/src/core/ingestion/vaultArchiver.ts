import type { BookmarkProperties, TypedAetherObject } from '@aether/shared';
import type { AbstractPowerSyncDatabase } from '@powersync/web';
import type { CreateObjectInput, UpdateObjectInput } from '@/core/db';
import { reindexVaultBookmarkFromOpfs } from '@/core/search';
import { getBlobText, saveBlob } from '@/core/storage';
import { environment } from '@/core/config/environment';

interface WorkerArchiveResponse {
  title: string;
  byline?: string;
  siteName?: string;
  excerpt?: string;
  coverImage?: string;
  readTimeMin?: number;
  cleanHtml: string;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeManualInputToHtml(rawTextOrHtml: string): {
  cleanHtml: string;
  plainText: string;
} {
  const trimmed = rawTextOrHtml.trim();
  const looksLikeHtml = /<\/?(p|article|section|div|h[1-6]|blockquote|ul|ol|li|pre|code|br)\b/i.test(
    trimmed,
  );

  if (looksLikeHtml) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(trimmed, 'text/html');
    const forbidden = doc.querySelectorAll('script, style, iframe, noscript');
    forbidden.forEach((el) => el.remove());

    doc.body.querySelectorAll('*').forEach((el) => {
      for (const attr of Array.from(el.attributes)) {
        if (attr.name === 'style' || attr.name.startsWith('on')) {
          el.removeAttribute(attr.name);
        }
        if (
          (attr.name === 'href' || attr.name === 'src') &&
          /^\s*(javascript|data|vbscript):/i.test(attr.value)
        ) {
          el.removeAttribute(attr.name);
        }
        if (attr.name === 'srcdoc') el.removeAttribute(attr.name);
      }
    });

    const cleanHtml = doc.body.innerHTML.trim();
    const plainText = (doc.body.textContent ?? '').trim();
    return { cleanHtml, plainText };
  }

  const paragraphs = trimmed
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const cleanHtml = paragraphs
    .map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br />')}</p>`)
    .join('\n');
  return { cleanHtml, plainText: trimmed };
}

export interface ArchiveUrlParams {
  url: string;
  userId?: string;
  db?: AbstractPowerSyncDatabase;
  accessToken?: string;
  createObject: (
    input: CreateObjectInput<'bookmark'>,
  ) => Promise<TypedAetherObject<'bookmark'>>;
  updateObject: (input: UpdateObjectInput<'bookmark'>) => Promise<void>;
}

/**
 * Optimistically saves a bookmark to SQLite, then archives clean HTML into OPFS
 * when VITE_WORKER_URL is configured and the browser is online.
 */
export async function archiveUrlToVault({
  url,
  userId,
  db,
  accessToken,
  createObject,
  updateObject,
}: ArchiveUrlParams): Promise<TypedAetherObject<'bookmark'>> {
  const parsed = new URL(url);
  if (!['http:', 'https:'].includes(parsed.protocol)) {
    throw new Error('Only HTTP and HTTPS URLs can be archived.');
  }
  const siteName = parsed.hostname.replace(/^www\./, '');

  const initialProperties: BookmarkProperties = {
    url: parsed.toString(),
    siteName,
    readingStatus: 'unread',
    scrollProgress: 0,
    tags: [],
  };

  const bookmark = await createObject({
    type: 'bookmark',
    title: siteName,
    content: parsed.toString(),
    properties: initialProperties,
  });

  const workerUrl = environment.workerUrl;
  if (!workerUrl || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return bookmark;
  }

  void (async () => {
    try {
      const endpoint = `${workerUrl.replace(/\/$/, '')}/api/archive`;
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
        body: JSON.stringify({ url: parsed.toString() }),
      });

      if (!response.ok) return;
      const payload = (await response.json()) as WorkerArchiveResponse;

      let archivedHtmlKey: string | undefined;
      if (payload.cleanHtml && payload.cleanHtml.trim().length > 0) {
        const htmlBlob = new Blob([payload.cleanHtml], { type: 'text/html' });
        archivedHtmlKey = await saveBlob(htmlBlob, userId);
      }

      await updateObject({
        id: bookmark.id,
        type: 'bookmark',
        title: payload.title || siteName,
        content: payload.excerpt || bookmark.content,
        properties: {
          ...initialProperties,
          siteName: payload.siteName ?? siteName,
          author: payload.byline,
          coverImage: payload.coverImage,
          readTimeMin: payload.readTimeMin,
          archivedHtmlKey,
        },
      });

      if (db) {
        await reindexVaultBookmarkFromOpfs({
          db,
          bookmarkId: bookmark.id,
          title: payload.title || siteName,
          excerpt: payload.excerpt || bookmark.content,
          archivedHtmlKey,
          userId,
          accessToken,
        });
      }
    } catch {
      // Graceful offline/local-only fallback: optimistic bookmark remains usable
    }
  })();

  return bookmark;
}

export interface SaveManualArticleParams {
  bookmark: TypedAetherObject<'bookmark'>;
  rawTextOrHtml: string;
  userId?: string;
  db?: AbstractPowerSyncDatabase;
  accessToken?: string;
  updateObject: (input: UpdateObjectInput<'bookmark'>) => Promise<void>;
}

/**
 * Stores user-pasted article text or HTML directly into OPFS blobStore for 100% offline Reader Mode.
 */
export async function saveManualArticleContent({
  bookmark,
  rawTextOrHtml,
  userId,
  db,
  accessToken,
  updateObject,
}: SaveManualArticleParams): Promise<string> {
  const { cleanHtml, plainText } = sanitizeManualInputToHtml(rawTextOrHtml);
  const wordCount = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;
  const readTimeMin = Math.max(1, Math.ceil(wordCount / 220));

  const blob = new Blob([cleanHtml], { type: 'text/html' });
  const archivedHtmlKey = await saveBlob(blob, userId);

  await updateObject({
    id: bookmark.id,
    type: 'bookmark',
    content: plainText.slice(0, 240) || bookmark.content,
    properties: {
      ...bookmark.properties,
      archivedHtmlKey,
      readTimeMin,
    },
  });

  if (db) {
    await reindexVaultBookmarkFromOpfs({
      db,
      bookmarkId: bookmark.id,
      title: bookmark.title,
      excerpt: plainText.slice(0, 240) || bookmark.content,
      archivedHtmlKey,
      userId,
      accessToken,
    });
  }

  return archivedHtmlKey;
}

export async function loadArchivedArticleHtml(
  archivedHtmlKey: string,
  userId?: string,
): Promise<string | null> {
  return await getBlobText(archivedHtmlKey, userId);
}
