import { useMemo, useState, type FormEvent } from 'react';
import { BookOpen, Library } from 'lucide-react';
import type { TypedAetherObject } from '@aether/shared';
import { useDatabase, useObjectMutations, useObjects } from '@/core/db';
import { archiveUrlToVault } from '@/core/ingestion';
import {
  NotionDatabaseView,
  type NotionColumnDef,
  type NotionPillColor,
  type NotionSelectOption,
} from '@/design/primitives';
import { ReaderView } from './ReaderView';

export type VaultFilter = 'all' | 'unread' | 'reading' | 'finished' | 'highlighted';

export interface VaultViewProps {
  selectedBookmarkId?: string | null;
  onSelectBookmarkId?: (id: string | null) => void;
  onOpenCommandPalette: () => void;
  onSendHighlightToCanvas: (highlightId: string) => void;
  onNotify: (message: string) => void;
}

const TAG_COLORS: readonly NotionPillColor[] = [
  'purple',
  'pink',
  'orange',
  'blue',
  'green',
];

function hashString(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function VaultDomainPattern({ domain }: { domain: string }) {
  const seed = hashString(domain);
  const offsetA = 24 + (seed % 48);
  const offsetB = 45 + ((seed >> 6) % 70);
  const radius = 18 + ((seed >> 12) % 22);

  return (
    <svg
      viewBox="0 0 320 128"
      className="h-full w-full"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <line
        x1="0"
        y1={offsetA}
        x2="320"
        y2={offsetA}
        stroke="var(--border-hairline)"
        strokeWidth="1"
      />
      <line
        x1={offsetB * 2}
        y1="0"
        x2={offsetB * 2}
        y2="128"
        stroke="var(--border-hairline)"
        strokeWidth="1"
      />
      <circle
        cx={64 + (seed % 180)}
        cy="64"
        r={radius}
        fill="none"
        stroke="var(--accent-primary)"
        strokeOpacity="0.35"
        strokeWidth="1.25"
      />
      <rect
        x={180 - (seed % 90)}
        y="28"
        width={48 + (seed % 44)}
        height={48 + ((seed >> 4) % 30)}
        rx="4"
        fill="none"
        stroke="var(--text-muted)"
        strokeOpacity="0.22"
        strokeWidth="1"
      />
    </svg>
  );
}

export function VaultView({
  selectedBookmarkId,
  onSelectBookmarkId,
  onSendHighlightToCanvas,
  onNotify,
}: VaultViewProps) {
  const { db, session, userId } = useDatabase();
  const { data: bookmarks } = useObjects('bookmark');
  const { createObject, updateObject } = useObjectMutations();

  const [urlInput, setUrlInput] = useState('');
  const [internalBookmarkId, setInternalBookmarkId] = useState<string | null>(
    null,
  );

  const activeBookmarkId =
    selectedBookmarkId !== undefined ? selectedBookmarkId : internalBookmarkId;
  const setActiveBookmarkId = onSelectBookmarkId ?? setInternalBookmarkId;

  const activeBookmark =
    bookmarks.find((b) => b.id === activeBookmarkId) ?? null;

  const tagOptions = useMemo<NotionSelectOption[]>(() => {
    const uniqueTags = new Set<string>();
    for (const bookmark of bookmarks) {
      for (const tag of bookmark.properties.tags ?? []) {
        if (tag.trim()) uniqueTags.add(tag.trim());
      }
    }
    return Array.from(uniqueTags).map((tag) => ({
      value: tag,
      label: tag,
      color: TAG_COLORS[hashString(tag) % TAG_COLORS.length] ?? 'purple',
    }));
  }, [bookmarks]);

  const columns = useMemo<NotionColumnDef<TypedAetherObject<'bookmark'>>[]>(
    () => [
      {
        id: 'title',
        label: 'Article',
        type: 'title',
        width: 'minmax(280px, 2.4fr)',
        accessor: (b) => b.title,
      },
      {
        id: 'readingStatus',
        label: 'Status',
        type: 'select',
        width: '140px',
        options: [
          { value: 'unread', label: 'Unread', color: 'blue' },
          { value: 'reading', label: 'Reading', color: 'yellow' },
          { value: 'finished', label: 'Finished', color: 'green' },
        ],
        accessor: (b) => b.properties.readingStatus ?? 'unread',
        onUpdate: (b, next) => {
          const status = String(next) as 'unread' | 'reading' | 'finished';
          return updateObject({
            id: b.id,
            type: 'bookmark',
            properties: {
              ...b.properties,
              readingStatus: status,
            },
          });
        },
      },
      {
        id: 'tags',
        label: 'Tags',
        type: 'multi_select',
        width: 'minmax(160px, 1.2fr)',
        options: tagOptions,
        accessor: (b) => b.properties.tags ?? [],
      },
      {
        id: 'url',
        label: 'Source',
        type: 'url',
        width: '180px',
        accessor: (b) => b.properties.url,
      },
      {
        id: 'readTimeMin',
        label: 'Read Min',
        type: 'number',
        width: '110px',
        accessor: (b) => b.properties.readTimeMin ?? null,
      },
    ],
    [tagOptions, updateObject],
  );

  const archiveUrl = async (rawUrl: string) => {
    const normalized = /^https?:\/\//i.test(rawUrl)
      ? rawUrl
      : `https://${rawUrl}`;
    try {
      new URL(normalized);
    } catch {
      onNotify('Please enter a valid URL');
      return;
    }

    const created = await archiveUrlToVault({
      url: normalized,
      db,
      userId,
      accessToken: session?.access_token,
      createObject,
      updateObject,
    });
    onNotify(`Saved "${created.title}" to Vault`);
  };

  const handleQuickArchiveSubmit = async (event: FormEvent) => {
    event.preventDefault();
    const raw = urlInput.trim();
    if (!raw) return;
    await archiveUrl(raw);
    setUrlInput('');
  };

  const handleCreateBookmark = async (rawInput: string) => {
    const trimmed = rawInput.trim();
    if (!trimmed) return;

    if (/^https?:\/\//i.test(trimmed)) {
      await archiveUrl(trimmed);
      return;
    }

    const slug = encodeURIComponent(
      trimmed.toLowerCase().replace(/\s+/g, '-') || 'article',
    );
    const created = await createObject({
      type: 'bookmark',
      title: trimmed,
      content: '',
      properties: {
        url: `https://aether.local/${slug}`,
        siteName: 'Manual Note',
        readingStatus: 'unread',
        scrollProgress: 0,
        tags: [],
      },
    });
    setActiveBookmarkId(created.id);
    onNotify(`Created "${created.title}" in Vault`);
  };

  if (activeBookmark) {
    return (
      <ReaderView
        bookmark={activeBookmark}
        onBack={() => setActiveBookmarkId(null)}
        onSendHighlightToCanvas={onSendHighlightToCanvas}
      />
    );
  }

  return (
    <NotionDatabaseView
      title="Vault"
      icon={<Library className="h-7 w-7" strokeWidth={1.6} />}
      items={bookmarks}
      columns={columns}
      defaultView="gallery"
      newButtonLabel="New Bookmark"
      inlinePlaceholder="Paste an article URL or enter a title…"
      emptyHeadline="Save articles for offline reading"
      emptyDescription="Archive any URL above or save links from Shelf to read in distraction-free Reader Mode, highlight passages offline, and send quotes straight to Studio Canvas."
      onOpenItem={(bookmark) => setActiveBookmarkId(bookmark.id)}
      onCreateItem={handleCreateBookmark}
      getItemIcon={(bookmark) =>
        bookmark.properties.favicon ? (
          <img
            src={bookmark.properties.favicon}
            alt=""
            className="h-4 w-4 rounded-[10px] object-contain"
          />
        ) : (
          <BookOpen className="h-4 w-4 text-[var(--text-secondary)]" />
        )
      }
      renderGalleryPreview={(bookmark) => {
        const progress = Math.max(
          0,
          Math.min(100, bookmark.properties.scrollProgress ?? 0),
        );
        const domain =
          bookmark.properties.siteName ||
          bookmark.properties.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0] ||
          'article';

        return (
          <div className="relative h-full w-full overflow-hidden bg-[var(--bg-subtle)]">
            {bookmark.properties.coverImage ? (
              <img
                src={bookmark.properties.coverImage}
                alt={bookmark.title}
                className="h-full w-full object-cover"
              />
            ) : (
              <VaultDomainPattern domain={domain} />
            )}
            <div className="absolute right-0 bottom-0 left-0 h-[2px] bg-[var(--border-hairline)]">
              <div
                className="h-full bg-[var(--accent-primary)] transition-[width] duration-200"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        );
      }}
      toolbarPrefixSlot={
        <form
          onSubmit={(e) => {
            void handleQuickArchiveSubmit(e);
          }}
          className="flex items-center"
        >
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="Paste URL to archive…"
            aria-label="Paste URL to archive"
            className="h-[36px] w-48 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[var(--border-strong)] focus:outline-none sm:w-60"
          />
        </form>
      }
    />
  );
}
