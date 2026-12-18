import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { TimeBlock, TypedAetherObject } from '@aether/shared';
import { ChevronLeft, ChevronRight, Focus, RefreshCw, Trash2 } from 'lucide-react';
import { useDatabase, useObjects, useTimeBlockMutations } from '@/core/db';
import {
  getGoogleCalendarStatus,
  isWorkerConfigured,
  startGoogleCalendarOAuth,
  triggerGoogleCalendarSync,
} from '@/core/ingestion';
import { IconButton } from '@/design/primitives';

export type TimelineZoom = 60 | 90 | 120;

export interface TimelinePaneProps {
  selectedDate: Date;
  blocks: readonly TimeBlock[];
  onChangeDate: (next: Date) => void;
  onJumpToday: () => void;
  onEnterFocus: (block: TimeBlock) => void;
  onNotify: (message: string) => void;
  onScheduleTask: (
    task: TypedAetherObject<'task'>,
    startAt: string,
    endAt: string,
  ) => Promise<void>;
}

const HOURS = Array.from({ length: 24 }, (_, i) => i);

function formatHourLabel(hour: number): string {
  const padded = hour.toString().padStart(2, '0');
  return `${padded}:00`;
}

function snapMinutesTo15(minutes: number): number {
  return Math.max(0, Math.min(24 * 60 - 15, Math.round(minutes / 15) * 15));
}

export function TimelinePane({
  selectedDate,
  blocks,
  onChangeDate,
  onJumpToday,
  onEnterFocus,
  onNotify,
  onScheduleTask,
}: TimelinePaneProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const [hourHeight, setHourHeight] = useState<TimelineZoom>(60);
  const [nowMinutes, setNowMinutes] = useState(() => {
    const d = new Date();
    return d.getHours() * 60 + d.getMinutes();
  });
  const [liveOverrides, setLiveOverrides] = useState<
    Record<string, { startMin: number; durationMin: number }>
  >({});

  const { session } = useDatabase();
  const { data: tasks } = useObjects('task');
  const { createTimeBlock, updateTimeBlock, deleteTimeBlock } =
    useTimeBlockMutations();
  const [calendarConnected, setCalendarConnected] = useState(false);
  const [syncingCalendar, setSyncingCalendar] = useState(false);

  useEffect(() => {
    void getGoogleCalendarStatus(session?.access_token).then(setCalendarConnected);
  }, [session]);

  const handleGoogleCalendarAction = async () => {
    const token = session?.access_token;
    if (!isWorkerConfigured()) {
      onNotify('Set VITE_WORKER_URL to enable Google Calendar sync');
      return;
    }
    if (!token) {
      onNotify('Sign in via Sync pill to connect Google Calendar');
      return;
    }
    if (!calendarConnected) {
      const started = await startGoogleCalendarOAuth(token);
      if (!started) onNotify('Could not start Google Calendar authorization');
      return;
    }
    setSyncingCalendar(true);
    try {
      const ok = await triggerGoogleCalendarSync(token);
      onNotify(ok ? 'Google Calendar synced' : 'Google Calendar sync failed');
    } finally {
      setSyncingCalendar(false);
    }
  };

  const taskById = useMemo(() => {
    const map = new Map<string, TypedAetherObject<'task'>>();
    for (const t of tasks) map.set(t.id, t);
    return map;
  }, [tasks]);

  // Update live current-time line every 30s
  useEffect(() => {
    const interval = window.setInterval(() => {
      const d = new Date();
      setNowMinutes(d.getHours() * 60 + d.getMinutes());
    }, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  // Scroll to 08:00 on mount
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = 8 * hourHeight - 24;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Day navigation shortcuts: [ prev, ] next, T today
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (event.key === '[') {
        event.preventDefault();
        const prev = new Date(selectedDate);
        prev.setDate(prev.getDate() - 1);
        onChangeDate(prev);
      } else if (event.key === ']') {
        event.preventDefault();
        const next = new Date(selectedDate);
        next.setDate(next.getDate() + 1);
        onChangeDate(next);
      } else if (event.key.toLowerCase() === 't' && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        onJumpToday();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedDate, onChangeDate, onJumpToday]);

  const dayStartMs = useMemo(() => {
    const d = new Date(selectedDate);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }, [selectedDate]);

  const getMinutesFromClientY = (clientY: number): number => {
    const rect = gridRef.current?.getBoundingClientRect();
    if (!rect) return 9 * 60;
    const offsetY = Math.max(0, clientY - rect.top);
    const rawMinutes = (offsetY / hourHeight) * 60;
    return snapMinutesTo15(rawMinutes);
  };

  const handleDropTask = async (event: ReactDragEvent<HTMLDivElement>) => {
    event.preventDefault();
    const raw = event.dataTransfer.getData('application/aether-task');
    if (!raw) return;

    let taskId: unknown;
    try {
      const payload: unknown = JSON.parse(raw);
      if (typeof payload !== 'object' || payload === null || !('id' in payload)) {
        onNotify('Could not read the dragged task.');
        return;
      }
      taskId = payload.id;
    } catch (error) {
      if (error instanceof SyntaxError) {
        onNotify('Could not read the dragged task.');
        return;
      }
      throw error;
    }

    if (typeof taskId !== 'string') {
      onNotify('Could not read the dragged task.');
      return;
    }
    const task = taskById.get(taskId);
    if (!task) {
      onNotify('This task is no longer available.');
      return;
    }

    const startMin = getMinutesFromClientY(event.clientY);
    const durationMin = Math.min(
      12 * 60,
      Math.max(15, task.properties.estimatedMinutes ?? 30),
    );
    const clampedStartMin = Math.min(startMin, 1425);
    const clampedDuration = Math.min(durationMin, 1440 - clampedStartMin);
    const startAt = new Date(dayStartMs + clampedStartMin * 60_000).toISOString();
    const endAt = new Date(
      dayStartMs + (clampedStartMin + clampedDuration) * 60_000,
    ).toISOString();

    try {
      await onScheduleTask(task, startAt, endAt);
    } catch (error) {
      onNotify(
        error instanceof Error
          ? `Could not schedule "${task.title}": ${error.message}`
          : `Could not schedule "${task.title}".`,
      );
    }
  };

  const handleDoubleClickSlot = async (
    event: ReactMouseEvent<HTMLDivElement>,
  ) => {
    const target = event.target as HTMLElement;
    if (target.closest('[data-time-block-id]')) return;

    const startMin = getMinutesFromClientY(event.clientY);
    const clampedStartMin = Math.min(startMin, 1425);
    const startAt = new Date(dayStartMs + clampedStartMin * 60_000).toISOString();
    const endAt = new Date(dayStartMs + (clampedStartMin + 45) * 60_000).toISOString();

    await createTimeBlock({
      title: 'Focus Block',
      startAt,
      endAt,
    });
    onNotify('Created 45m Focus Block');
  };

  const handleBlockDragStart = (
    event: ReactPointerEvent<HTMLDivElement>,
    block: TimeBlock,
    startMin: number,
    durationMin: number,
  ) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('button') || target.dataset.resize) return;

    event.stopPropagation();
    const startClientY = event.clientY;
    let latestStartMin = startMin;

    const handleMove = (moveEvent: PointerEvent) => {
      const dy = moveEvent.clientY - startClientY;
      const deltaMin = (dy / hourHeight) * 60;
      latestStartMin = snapMinutesTo15(startMin + deltaMin);
      setLiveOverrides((prev) => ({
        ...prev,
        [block.id]: { startMin: latestStartMin, durationMin },
      }));
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setLiveOverrides((prev) =>
        Object.fromEntries(
          Object.entries(prev).filter(([id]) => id !== block.id),
        ),
      );
      if (latestStartMin !== startMin) {
        void updateTimeBlock({
          id: block.id,
          startAt: new Date(dayStartMs + latestStartMin * 60_000).toISOString(),
          endAt: new Date(
            dayStartMs + (latestStartMin + durationMin) * 60_000,
          ).toISOString(),
        });
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleBlockResizeStart = (
    event: ReactPointerEvent<HTMLDivElement>,
    block: TimeBlock,
    startMin: number,
    durationMin: number,
  ) => {
    event.stopPropagation();
    const startClientY = event.clientY;
    let latestDuration = durationMin;

    const handleMove = (moveEvent: PointerEvent) => {
      const dy = moveEvent.clientY - startClientY;
      const deltaMin = (dy / hourHeight) * 60;
      latestDuration = Math.max(15, Math.round((durationMin + deltaMin) / 15) * 15);
      setLiveOverrides((prev) => ({
        ...prev,
        [block.id]: { startMin, durationMin: latestDuration },
      }));
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setLiveOverrides((prev) =>
        Object.fromEntries(
          Object.entries(prev).filter(([id]) => id !== block.id),
        ),
      );
      if (latestDuration !== durationMin) {
        void updateTimeBlock({
          id: block.id,
          endAt: new Date(
            dayStartMs + (startMin + latestDuration) * 60_000,
          ).toISOString(),
        });
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const isToday =
    selectedDate.toDateString() === new Date().toDateString();
  const nowTopPx = (nowMinutes / 60) * hourHeight;

  return (
    <section
      aria-label="24-Hour Calendar Timeline"
      className="flex min-w-0 flex-1 flex-col bg-[var(--bg-canvas)]"
    >
      {/* Timeline header */}
      <div className="flex shrink-0 flex-col gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 sm:h-11 sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:px-4 sm:py-0">
        <div className="flex shrink-0 items-center gap-2">
          <IconButton
            label="Previous day ([)"
            onClick={() => {
              const prev = new Date(selectedDate);
              prev.setDate(prev.getDate() - 1);
              onChangeDate(prev);
            }}
          >
            <ChevronLeft className="h-4 w-4" />
          </IconButton>

          <button
            type="button"
            onClick={onJumpToday}
            className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            {isToday
              ? 'Today'
              : selectedDate.toLocaleDateString(undefined, {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                })}
          </button>

          <IconButton
            label="Next day (])"
            onClick={() => {
              const next = new Date(selectedDate);
              next.setDate(next.getDate() + 1);
              onChangeDate(next);
            }}
          >
            <ChevronRight className="h-4 w-4" />
          </IconButton>
        </div>

        <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start">
          <button
            type="button"
            disabled={syncingCalendar}
            onClick={() => {
              void handleGoogleCalendarAction();
            }}
            className="inline-flex h-7 min-w-0 flex-1 items-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 text-[13px] font-medium text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)] disabled:opacity-40 sm:flex-none"
          >
            <RefreshCw
              className={`h-3 w-3 shrink-0 text-[var(--accent-primary)] ${syncingCalendar ? 'animate-spin' : ''}`}
            />
            <span className="truncate">{calendarConnected ? 'Sync Now' : 'Connect Google Calendar'}</span>
          </button>

          <div className="flex shrink-0 items-center gap-0.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5 sm:gap-1">
          {([60, 90, 120] as const).map((zoom) => (
            <button
              key={zoom}
              type="button"
              onClick={() => setHourHeight(zoom)}
              className={`rounded-[10px] px-1.5 py-0.5 font-mono text-[12px] transition-colors sm:px-2 sm:text-[13px] ${
                hourHeight === zoom
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
              }`}
            >
              {zoom}px
            </button>
          ))}
          </div>
        </div>
      </div>

      {/* Scrollable 24h grid */}
      <div ref={containerRef} className="relative flex-1 overflow-y-auto">
        <div
          ref={gridRef}
          onDragOver={(e) => {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
          }}
          onDrop={(e) => {
            void handleDropTask(e);
          }}
          onDoubleClick={(e) => {
            void handleDoubleClickSlot(e);
          }}
          style={{ height: `${24 * hourHeight}px` }}
          className="relative w-full select-none"
        >
          {HOURS.map((hour) => (
            <div
              key={hour}
              style={{ height: `${hourHeight}px` }}
              className="flex border-b border-[var(--border-hairline)]/70"
            >
              <div className="w-16 shrink-0 border-r border-[var(--border-hairline)] pr-2 pt-1 text-right font-mono text-[13px] text-[var(--text-muted)]">
                {formatHourLabel(hour)}
              </div>
              <div className="flex-1" />
            </div>
          ))}

          {/* Current-time indicator */}
          {isToday && (
            <div
              style={{ transform: `translate3d(0, ${nowTopPx}px, 0)` }}
              className="pointer-events-none absolute right-0 left-16 top-0 z-20 flex items-center"
            >
              <span className="-ml-1 h-2 w-2 rounded-full bg-[var(--accent-primary)]" />
              <div className="h-px flex-1 bg-[var(--accent-primary)]" />
            </div>
          )}

          {/* Time Blocks */}
          {blocks.map((block) => {
            const startMs = Date.parse(block.start_at);
            const endMs = Date.parse(block.end_at);
            const baseStartMin = Math.max(
              0,
              Math.round((startMs - dayStartMs) / 60_000),
            );
            const baseDurationMin = Math.max(
              15,
              Math.round((endMs - startMs) / 60_000),
            );

            const override = liveOverrides[block.id];
            const startMin = override ? override.startMin : baseStartMin;
            const durationMin = override
              ? override.durationMin
              : baseDurationMin;

            const topPx = (startMin / 60) * hourHeight;
            const heightPx = Math.max(24, (durationMin / 60) * hourHeight - 2);
            const linkedTask = block.task_id
              ? taskById.get(block.task_id)
              : undefined;
            const isDone = linkedTask?.properties.status === 'done';

            return (
              <div
                key={block.id}
                data-time-block-id={block.id}
                onPointerDown={(e) =>
                  handleBlockDragStart(e, block, startMin, durationMin)
                }
                style={{
                  transform: `translate3d(0, ${topPx}px, 0)`,
                  height: `${heightPx}px`,
                }}
                className={`group absolute right-3 left-[72px] top-0 z-10 flex cursor-grab flex-col justify-between rounded-[14px] border px-3 py-1.5 ${
                  isDone
                    ? 'border-[var(--pill-green-fg)] bg-[var(--bg-subtle)] opacity-75'
                    : 'border-[var(--accent-primary)] bg-[var(--bg-subtle)] hover:border-[var(--accent-primary)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 overflow-hidden">
                  <div className="flex min-w-0 items-center gap-2">
                    <span
                      className={`truncate text-xs font-medium ${
                        isDone
                          ? 'text-[var(--pill-green-fg)] line-through'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {block.title}
                    </span>
                    <span className="shrink-0 font-mono text-[13px] text-[var(--text-muted)]">
                      {durationMin}m
                    </span>
                  </div>

                  <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => onEnterFocus(block)}
                      className="inline-flex h-6 items-center gap-1 rounded-[10px] border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-2 text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
                    >
                      <Focus className="h-3 w-3 text-[var(--accent-text)]" />
                      <span>Enter Focus</span>
                    </button>
                    <IconButton
                      label={`Delete ${block.title}`}
                      onClick={() => {
                        void deleteTimeBlock(block.id);
                      }}
                      className="h-6 w-6"
                    >
                      <Trash2 className="h-3 w-3" />
                    </IconButton>
                  </div>
                </div>

                {/* Bottom 15-min rubber-band resize handle */}
                <div
                  data-resize="true"
                  onPointerDown={(e) =>
                    handleBlockResizeStart(e, block, startMin, durationMin)
                  }
                  aria-label="Resize time block"
                  className="absolute right-2 bottom-0 left-2 h-2 cursor-ns-resize"
                />
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
