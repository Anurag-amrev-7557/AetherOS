import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  CheckSquare,
  ExternalLink,
  FilePlus2,
  Inbox,
  Pin,
} from 'lucide-react';
import {
  useObjectMutations,
  useTimeBlockMutations,
  useTimeBlocks,
} from '@/core/db';
import { getBlobUrl } from '@/core/storage';
import { useTriageQueue, type TriageItem } from './useTriageQueue';

export interface TriageViewProps {
  onOpenInStudio: (noteId: string) => void;
  onGoToToday: () => void;
  onNotify: (
    message: string,
    cta?: { label: string; onClick: () => void },
  ) => void;
}

function formatRelativeAge(iso: string): string {
  const diffMin = Math.max(
    0,
    Math.round((Date.now() - new Date(iso).getTime()) / 60_000),
  );
  if (diffMin < 1) return 'now';
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.round(diffHr / 24)}d`;
}

function getTodayRange() {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

export function TriageView({
  onOpenInStudio,
  onGoToToday,
  onNotify,
}: TriageViewProps) {
  const { items, loading } = useTriageQueue();
  const { createObject, updateObject, createEdge } =
    useObjectMutations();
  const { startIso, endIso } = useMemo(() => getTodayRange(), []);
  const { data: todayBlocks } = useTimeBlocks(startIso, endIso);
  const { createTimeBlock } = useTimeBlockMutations();

  const [sourceFilter, setSourceFilter] = useState<'all' | TriageItem['type']>('all');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const lastArchivedRef = useRef<{
    id: string;
    type: TriageItem['type'];
    title: string;
  } | null>(null);

  const visibleItems = useMemo(
    () =>
      sourceFilter === 'all'
        ? items
        : items.filter((item) => item.type === sourceFilter),
    [items, sourceFilter],
  );

  const clampedIndex =
    visibleItems.length === 0 ? 0 : Math.min(selectedIndex, visibleItems.length - 1);
  const activeItem = visibleItems[clampedIndex] ?? null;

  useEffect(() => {
    let active = true;
    if (
      activeItem?.type === 'shelf_item' &&
      activeItem.properties.kind === 'image' &&
      activeItem.properties.storageKey
    ) {
      void getBlobUrl(activeItem.properties.storageKey).then((url) => {
        if (active) setImageUrl(url);
      });
    } else {
      setImageUrl(null);
    }
    return () => {
      active = false;
    };
  }, [activeItem]);

  const handleScheduleToday = useCallback(
    async (item: TriageItem) => {
      const now = new Date();
      let candidateStart = new Date(now);
      candidateStart.setMinutes(Math.ceil(now.getMinutes() / 15) * 15, 0, 0);
      if (candidateStart.getHours() < 9) {
        candidateStart.setHours(9, 0, 0, 0);
      }

      const sortedBlocks = [...todayBlocks].sort((a, b) =>
        a.start_at.localeCompare(b.start_at),
      );
      for (const blk of sortedBlocks) {
        const blkStart = new Date(blk.start_at).getTime();
        const blkEnd = new Date(blk.end_at).getTime();
        const candEnd = candidateStart.getTime() + 45 * 60_000;
        if (candidateStart.getTime() < blkEnd && candEnd > blkStart) {
          candidateStart = new Date(blkEnd);
        }
      }
      const candidateEnd = new Date(candidateStart.getTime() + 45 * 60_000);

      let taskId = item.id;
      if (item.type === 'task') {
        await updateObject({
          id: item.id,
          type: 'task',
          properties: { ...item.properties, status: 'scheduled' },
        });
      } else {
        const createdTask = await createObject({
          type: 'task',
          title: item.title || 'Follow up',
          content: item.content,
          properties: {
            status: 'scheduled',
            priority: 'medium',
            estimatedMinutes: 45,
          },
        });
        taskId = createdTask.id;
        await updateObject({
          id: item.id,
          type: item.type,
          archived: true,
        });
      }

      const block = await createTimeBlock({
        taskId,
        title: item.title || 'Scheduled block',
        startAt: candidateStart.toISOString(),
        endAt: candidateEnd.toISOString(),
      });

      await createEdge({
        sourceId: taskId,
        targetId: block.id,
        relationType: 'scheduled_for',
        metadata: { timeBlockId: block.id },
      });

      onNotify(`Scheduled "${item.title || 'Item'}" for 45m today`);
    },
    [todayBlocks, updateObject, createObject, createTimeBlock, createEdge, onNotify],
  );

  const handlePromoteToNote = useCallback(
    async (item: TriageItem) => {
      const noteBody =
        item.type === 'bookmark'
          ? `${item.properties.url}\n\n${item.content}`
          : item.content || item.title;

      const note = await createObject({
        type: 'note',
        title: item.title || 'Untitled Note',
        content: noteBody.slice(0, 280),
        properties: { wordCount: noteBody.split(/\s+/).filter(Boolean).length },
      });

      await createEdge({
        sourceId: note.id,
        targetId: item.id,
        relationType: 'derived_from',
        metadata: {
          contextSnippet: item.title,
          derivedAt: new Date().toISOString(),
        },
      });

      if (item.type === 'shelf_item') {
        await updateObject({ id: item.id, type: 'shelf_item', archived: true });
      } else if (item.type === 'bookmark') {
        await updateObject({
          id: item.id,
          type: 'bookmark',
          properties: { ...item.properties, readingStatus: 'reading' },
        });
      } else {
        await updateObject({
          id: item.id,
          type: 'task',
          properties: { ...item.properties, status: 'scheduled' },
        });
      }

      onNotify(`Promoted "${item.title || 'Item'}" to Studio`);
      onOpenInStudio(note.id);
    },
    [createObject, createEdge, updateObject, onNotify, onOpenInStudio],
  );

  const handlePinOrKeep = useCallback(
    async (item: TriageItem) => {
      if (item.type === 'shelf_item') {
        await updateObject({
          id: item.id,
          type: 'shelf_item',
          pinned: true,
          properties: { ...item.properties, expiresAt: null },
        });
        onNotify(`Pinned "${item.title || 'Capture'}"`);
      } else if (item.type === 'bookmark') {
        await updateObject({
          id: item.id,
          type: 'bookmark',
          properties: { ...item.properties, readingStatus: 'reading' },
        });
        onNotify(`Moved "${item.title || 'Bookmark'}" to Reading`);
      } else {
        await updateObject({
          id: item.id,
          type: 'task',
          pinned: true,
          properties: { ...item.properties, status: 'scheduled' },
        });
        onNotify(`Kept task "${item.title || 'Task'}"`);
      }
    },
    [updateObject, onNotify],
  );

  const handleArchiveDismiss = useCallback(
    async (item: TriageItem) => {
      lastArchivedRef.current = {
        id: item.id,
        type: item.type,
        title: item.title || 'Item',
      };
      await updateObject({
        id: item.id,
        type: item.type,
        archived: true,
      });
      onNotify(`Archived "${item.title || 'Item'}"`, {
        label: 'Undo',
        onClick: () => {
          const last = lastArchivedRef.current;
          if (!last) return;
          void updateObject({
            id: last.id,
            type: last.type,
            archived: false,
          });
        },
      });
    },
    [updateObject, onNotify],
  );

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable ||
        target?.closest('[role="dialog"]')
      ) {
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        const last = lastArchivedRef.current;
        if (last) {
          event.preventDefault();
          lastArchivedRef.current = null;
          void updateObject({
            id: last.id,
            type: last.type,
            archived: false,
          });
          onNotify(`Restored "${last.title}"`);
        }
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey || !activeItem) return;

      const k = event.key.toLowerCase();
      if (k === 'j') {
        event.preventDefault();
        setSelectedIndex((prev) => Math.min(visibleItems.length - 1, prev + 1));
      } else if (k === 'k') {
        event.preventDefault();
        setSelectedIndex((prev) => Math.max(0, prev - 1));
      } else if (event.key === '1') {
        event.preventDefault();
        void handleScheduleToday(activeItem);
      } else if (event.key === '2') {
        event.preventDefault();
        void handlePromoteToNote(activeItem);
      } else if (event.key === '3') {
        event.preventDefault();
        void handlePinOrKeep(activeItem);
      } else if (event.key === 'Backspace' || k === 'e') {
        event.preventDefault();
        void handleArchiveDismiss(activeItem);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    activeItem,
    visibleItems.length,
    handleScheduleToday,
    handlePromoteToNote,
    handlePinOrKeep,
    handleArchiveDismiss,
    updateObject,
    onNotify,
  ]);

  if (!loading && items.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-[var(--bg-canvas)] px-6 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--pill-green-bg)] text-[var(--pill-green-fg)]">
          <CheckCircle2 className="h-7 w-7" />
        </div>
        <h1 className="mt-5 text-[28px] font-bold tracking-[-0.02em] text-[var(--text-primary)]">
          Triage Clear
        </h1>
        <p className="mt-2 max-w-md text-[15px] text-[var(--text-secondary)]">
          Every Shelf capture, inbox task, and unread Vault article has been triaged.
        </p>
        <button
          type="button"
          onClick={onGoToToday}
          className="notion-btn-editorial mt-6"
        >
          <span>Open Today (⌘0)</span>
        </button>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--bg-canvas)] lg:flex-row">
      {/* Left Queue List (360px) */}
      <aside className="flex w-full shrink-0 flex-col border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] lg:w-[360px] lg:border-r lg:border-b-0">
        <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-4">
          <span className="text-[14px] font-semibold text-[var(--text-primary)]">
            Triage Queue
          </span>
          <span className="rounded-full bg-[var(--bg-active)] px-2 py-0.5 tabular-nums text-[12px] text-[var(--text-secondary)]">
            {visibleItems.length}
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1 border-b border-[var(--border-hairline)] px-2.5 py-1.5">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'shelf_item', label: 'Shelf' },
              { id: 'task', label: 'Tasks' },
              { id: 'bookmark', label: 'Vault' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setSourceFilter(tab.id);
                setSelectedIndex(0);
              }}
              className={`h-7 flex-1 rounded-[10px] text-[12px] font-medium transition-colors ${
                sourceFilter === tab.id
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-1.5">
          {visibleItems.map((item, idx) => {
            const isSelected = idx === clampedIndex;
            const TypeIcon =
              item.type === 'shelf_item'
                ? Inbox
                : item.type === 'task'
                  ? CheckSquare
                  : BookOpen;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedIndex(idx)}
                className={`flex h-[44px] w-full items-center justify-between gap-2.5 rounded-[10px] px-2.5 text-left transition-colors ${
                  isSelected
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <TypeIcon className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                  <span className="truncate text-[14px] font-medium">
                    {item.title || item.content || 'Untitled'}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-[12px] text-[var(--text-muted)]">
                  {formatRelativeAge(item.created_at)}
                </span>
              </button>
            );
          })}
        </div>
      </aside>

      {/* Right Live Preview & Single-Key Action Bar */}
      <section className="flex min-w-0 flex-1 flex-col">
        {activeItem && (
          <>
            <div className="flex-1 overflow-y-auto px-6 py-8 sm:px-10">
              <div className="mx-auto max-w-2xl">
                <div className="mb-3 flex items-center gap-2 text-[12.5px] font-medium uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  <span>
                    {activeItem.type === 'shelf_item'
                      ? 'Shelf Capture'
                      : activeItem.type === 'task'
                        ? 'Cockpit Inbox Task'
                        : 'Vault Unread'}
                  </span>
                  <span>·</span>
                  <span>{formatRelativeAge(activeItem.created_at)} ago</span>
                </div>

                <h2 className="text-[26px] font-bold leading-snug text-[var(--text-primary)]">
                  {activeItem.title || 'Untitled'}
                </h2>

                {activeItem.type === 'bookmark' && (
                  <a
                    href={activeItem.properties.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1.5 text-[14px] text-[var(--accent-text)] hover:underline"
                  >
                    <span>{activeItem.properties.url}</span>
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}

                {imageUrl && (
                  <img
                    src={imageUrl}
                    alt={activeItem.title || 'Shelf preview'}
                    className="mt-4 max-h-80 rounded-[10px] border border-[var(--border-hairline)] object-contain"
                  />
                )}

                {activeItem.content && (
                  <div className="mt-4 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-[15px] leading-[1.6] whitespace-pre-wrap text-[var(--text-primary)]">
                    {activeItem.content}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Tactile 44px Action Bar */}
            <div className="flex h-[56px] shrink-0 flex-wrap items-center justify-between gap-2 border-t border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleScheduleToday(activeItem)}
                  className="inline-flex h-[36px] items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <kbd className="font-mono text-[11.5px] text-[var(--text-muted)]">1</kbd>
                  <CalendarPlus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  <span>Schedule Today</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handlePromoteToNote(activeItem)}
                  className="inline-flex h-[36px] items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <kbd className="font-mono text-[11.5px] text-[var(--text-muted)]">2</kbd>
                  <FilePlus2 className="h-3.5 w-3.5 text-[#9A6DD7]" />
                  <span>Promote to Note</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handlePinOrKeep(activeItem)}
                  className="inline-flex h-[36px] items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[13.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <kbd className="font-mono text-[11.5px] text-[var(--text-muted)]">3</kbd>
                  <Pin className="h-3.5 w-3.5 text-[#4DAB9A]" />
                  <span>Pin / Keep</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleArchiveDismiss(activeItem)}
                  className="inline-flex h-[36px] items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[13.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <kbd className="font-mono text-[11.5px] text-[var(--text-muted)]">E</kbd>
                  <Archive className="h-3.5 w-3.5" />
                  <span>Archive</span>
                </button>
              </div>

              <span className="hidden font-mono text-[12px] text-[var(--text-muted)] sm:inline">
                J / K to navigate
              </span>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
