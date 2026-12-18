import { useEffect, useMemo, useState } from 'react';
import type { TypedAetherObject } from '@aether/shared';
import {
  BookmarkPlus,
  Check,
  Code2,
  Copy,
  FileOutput,
  FileText,
  Image as ImageIcon,
  Inbox,
  Link2,
  Pin,
  PinOff,
  Trash2,
} from 'lucide-react';
import { useDatabase, useObjectMutations, useObjects } from '@/core/db';
import { archiveUrlToVault } from '@/core/ingestion';
import { deleteBlob, getBlobUrl } from '@/core/storage';
import {
  NotionDatabaseView,
  type NotionColumnDef,
} from '@/design/primitives';
import {
  classifyTextPayload,
  createFortyEightHourExpiry,
} from './classifier';

export interface ShelfViewProps {
  onOpenCommandPalette: () => void;
  onPromoteToStudioNote: (noteId: string, initialContent: string) => void;
  onNotify: (message: string) => void;
}

function ShelfImagePreview({
  storageKey,
  alt,
}: {
  storageKey?: string;
  alt: string;
}) {
  const { userId } = useDatabase();
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!storageKey) {
      setImageUrl(null);
      return;
    }
    let cancelled = false;
    void getBlobUrl(storageKey, userId).then((url) => {
      if (!cancelled) setImageUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [storageKey, userId]);

  if (!imageUrl) {
    return (
      <div className="flex h-full w-full items-center justify-center text-[13px] text-[var(--text-muted)]">
        Loading image…
      </div>
    );
  }

  return (
    <img
      src={imageUrl}
      alt={alt}
      className="h-full w-full object-cover"
    />
  );
}

function getExpiryMeta(
  item: TypedAetherObject<'shelf_item'>,
  nowMs: number,
): { label: string; isPinned: boolean } {
  if (item.archived) return { label: 'Expired', isPinned: false };
  if (item.pinned || !item.properties.expiresAt) {
    return { label: 'Pinned', isPinned: true };
  }
  const diffMs = Date.parse(item.properties.expiresAt) - nowMs;
  if (diffMs <= 0) return { label: 'Expiring', isPinned: false };
  const hoursLeft = Math.floor(diffMs / (60 * 60 * 1000));
  if (hoursLeft >= 1) return { label: `${hoursLeft}h left`, isPinned: false };
  const minsLeft = Math.max(1, Math.ceil(diffMs / (60 * 1000)));
  return { label: `${minsLeft}m left`, isPinned: false };
}

export function ShelfView({
  onPromoteToStudioNote,
  onNotify,
}: ShelfViewProps) {
  const { db, session } = useDatabase();
  const { data: allItems } = useObjects('shelf_item', {
    includeArchived: true,
  });
  const { createObject, updateObject, deleteObject } = useObjectMutations();
  const [filter, setFilter] = useState<'active' | 'expired'>('active');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(interval);
  }, []);

  const visibleItems = useMemo(
    () =>
      allItems.filter((item) =>
        filter === 'active' ? !item.archived : item.archived,
      ),
    [allItems, filter],
  );
  const activeCount = useMemo(
    () => allItems.filter((item) => !item.archived).length,
    [allItems],
  );
  const expiredCount = allItems.length - activeCount;

  const handleTogglePin = async (item: TypedAetherObject<'shelf_item'>) => {
    const nextPinned = !item.pinned;
    await updateObject({
      id: item.id,
      type: 'shelf_item',
      pinned: nextPinned,
      archived: false,
      properties: {
        ...item.properties,
        expiresAt: nextPinned ? null : createFortyEightHourExpiry(),
      },
    });
  };

  const handlePromoteToNote = async (item: TypedAetherObject<'shelf_item'>) => {
    const noteContent =
      item.properties.kind === 'code'
        ? `\`\`\`${item.properties.language ?? ''}\n${item.content}\n\`\`\``
        : item.content || item.title;

    const wordCount = noteContent
      .trim()
      .split(/\s+/)
      .filter(Boolean).length;

    const createdNote = await createObject({
      type: 'note',
      title: item.title || 'Promoted Note',
      content: noteContent.slice(0, 240),
      properties: {
        icon: 'file-text',
        wordCount,
      },
    });

    await updateObject({
      id: item.id,
      type: 'shelf_item',
      archived: true,
    });

    onNotify(`Promoted "${createdNote.title}" to Studio`);
    onPromoteToStudioNote(createdNote.id, noteContent);
  };

  const handleSaveToVault = async (item: TypedAetherObject<'shelf_item'>) => {
    const url = item.content;
    await archiveUrlToVault({
      url,
      db,
      accessToken: session?.access_token,
      createObject,
      updateObject,
    });
    await updateObject({
      id: item.id,
      type: 'shelf_item',
      archived: true,
    });
    onNotify(`Saved "${item.title}" to Vault`);
  };

  const handleCopyItem = async (item: TypedAetherObject<'shelf_item'>) => {
    const textToCopy = item.content || item.title;
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedId(item.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === item.id ? null : prev));
      }, 1500);
    } catch {
      onNotify('Clipboard copy failed');
    }
  };

  const handleDeleteItem = async (item: TypedAetherObject<'shelf_item'>) => {
    if (item.properties.storageKey) {
      await deleteBlob(item.properties.storageKey);
    }
    await deleteObject(item.id, 'hard');
    onNotify('Removed from Shelf');
  };

  const handleCreateCapture = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const classified = classifyTextPayload(raw);
    await createObject({
      type: 'shelf_item',
      title: classified.title,
      content: classified.content,
      properties: classified.properties,
    });
    setFilter('active');
    onNotify(`Captured ${classified.properties.kind} to Shelf`);
  };

  const columns = useMemo<NotionColumnDef<TypedAetherObject<'shelf_item'>>[]>(
    () => [
      {
        id: 'title',
        label: 'Capture',
        type: 'title',
        width: 'minmax(240px, 2fr)',
        accessor: (item) =>
          item.title || item.content.split('\n')[0] || 'Untitled',
      },
      {
        id: 'kind',
        label: 'Kind',
        type: 'select',
        width: '120px',
        options: [
          { value: 'link', label: 'Link', color: 'blue' },
          { value: 'code', label: 'Code', color: 'purple' },
          { value: 'image', label: 'Image', color: 'pink' },
          { value: 'text', label: 'Text', color: 'gray' },
        ],
        accessor: (item) => item.properties.kind,
      },
      {
        id: 'expiry',
        label: 'Retention',
        type: 'custom',
        width: '130px',
        accessor: (item) => getExpiryMeta(item, nowMs).label,
        renderCustom: (item) => {
          const { label, isPinned } = getExpiryMeta(item, nowMs);
          return (
            <span
              className="notion-pill"
              style={
                isPinned
                  ? {
                      backgroundColor: 'var(--pill-green-bg)',
                      color: 'var(--pill-green-fg)',
                    }
                  : {
                      backgroundColor: 'var(--pill-yellow-bg)',
                      color: 'var(--pill-yellow-fg)',
                    }
              }
            >
              {label}
            </span>
          );
        },
      },
      {
        id: 'createdAt',
        label: 'Captured',
        type: 'date',
        width: '135px',
        accessor: (item) =>
          new Date(item.created_at).toISOString().slice(0, 10),
      },
      {
        id: 'actions',
        label: 'Actions',
        type: 'custom',
        width: '170px',
        accessor: () => '',
        renderCustom: (item) => (
          <div
            className="flex items-center gap-1"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              title={item.pinned ? 'Unpin' : 'Pin'}
              aria-label={item.pinned ? 'Unpin' : 'Pin'}
              onClick={() => void handleTogglePin(item)}
              className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
            >
              {item.pinned ? (
                <PinOff className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              ) : (
                <Pin className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              title="Promote to Studio Note"
              aria-label="Promote to Studio Note"
              onClick={() => void handlePromoteToNote(item)}
              className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
            >
              <FileOutput className="h-3.5 w-3.5" />
            </button>
            {item.properties.kind === 'link' && (
              <button
                type="button"
                title="Save to Vault"
                aria-label="Save to Vault"
                onClick={() => void handleSaveToVault(item)}
                className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              title="Copy"
              aria-label="Copy"
              onClick={() => void handleCopyItem(item)}
              className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
            >
              {copiedId === item.id ? (
                <Check className="h-3.5 w-3.5 text-[var(--pill-green-fg)]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
            <button
              type="button"
              title="Delete"
              aria-label="Delete"
              onClick={() => void handleDeleteItem(item)}
              className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--pill-red-fg)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [nowMs, copiedId],
  );

  return (
    <NotionDatabaseView
      title="Shelf"
      icon={<Inbox className="h-7 w-7" strokeWidth={1.6} />}
      items={visibleItems}
      columns={columns}
      defaultView="gallery"
      newButtonLabel="New Capture"
      inlinePlaceholder="Paste a URL, snippet, or quick thought…"
      emptyHeadline={
        filter === 'active'
          ? 'Your Shelf is clear'
          : 'No expired captures'
      }
      emptyDescription={
        filter === 'active'
          ? 'Press ⌘V anywhere or drag and drop images, links, and code snippets to capture them instantly. Pin what you want to keep; everything else clears after 48 hours.'
          : 'Unpinned items older than 48 hours automatically move here.'
      }
      onOpenItem={(item) => {
        if (item.properties.kind === 'link' && item.content) {
          window.open(item.content, '_blank', 'noopener,noreferrer');
          return;
        }
        void handlePromoteToNote(item);
      }}
      onCreateItem={handleCreateCapture}
      getItemIcon={(item) => {
        switch (item.properties.kind) {
          case 'link':
            return <Link2 className="h-4 w-4 text-[var(--accent-text)]" />;
          case 'code':
            return <Code2 className="h-4 w-4 text-[var(--pill-purple-fg)]" />;
          case 'image':
            return <ImageIcon className="h-4 w-4 text-[var(--pill-pink-fg)]" />;
          default:
            return <FileText className="h-4 w-4 text-[var(--text-secondary)]" />;
        }
      }}
      renderGalleryPreview={(item) => {
        if (item.properties.kind === 'image') {
          return (
            <ShelfImagePreview
              storageKey={item.properties.storageKey}
              alt={item.title || 'Captured image'}
            />
          );
        }
        if (item.properties.kind === 'code') {
          return (
            <pre className="h-full w-full overflow-hidden bg-[var(--bg-subtle)] p-3 font-mono text-[12px] leading-relaxed text-[var(--text-secondary)]">
              {item.content.slice(0, 260)}
            </pre>
          );
        }
        return (
          <div className="flex h-full w-full items-start bg-[var(--bg-subtle)] p-3.5 text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
            <p className="line-clamp-4 break-words">
              {item.content || item.title || 'Empty capture'}
            </p>
          </div>
        );
      }}
      toolbarPrefixSlot={
        <div
          role="group"
          aria-label="Shelf retention filter"
          className="inline-flex h-[36px] items-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] p-0.5"
        >
          <button
            type="button"
            onClick={() => setFilter('active')}
            className={`h-[30px] rounded-[10px] px-2.5 text-[13px] font-medium transition-colors ${
              filter === 'active'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Active ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setFilter('expired')}
            className={`h-[30px] rounded-[10px] px-2.5 text-[13px] font-medium transition-colors ${
              filter === 'expired'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Expired ({expiredCount})
          </button>
        </div>
      }
    />
  );
}
