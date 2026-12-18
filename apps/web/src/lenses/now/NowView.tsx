import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TimeBlock, TypedAetherObject } from '@aether/shared';
import {
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Focus,
  Layers,
  Pencil,
  Plus,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  useObjectMutations,
  useObjects,
  useTimeBlockMutations,
  useTimeBlocks,
} from '@/core/db';
import { computeAutoSchedulePlan } from '@/core/pipelines';
import { FocusModeView } from '@/lenses/cockpit/FocusModeView';
import { TimelinePane } from '@/lenses/cockpit/TimelinePane';
import { StudioEditor } from '@/lenses/studio/StudioEditor';
import { TriageView } from '@/lenses/triage/TriageView';
import { useTriageQueue } from '@/lenses/triage/useTriageQueue';

export interface NowViewProps {
  focusTriggerTick?: number;
  onOpenInStudio: (noteId: string) => void;
  onNotify: (message: string) => void;
}

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function NowView({
  focusTriggerTick = 0,
  onOpenInStudio,
  onNotify,
}: NowViewProps) {
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [triageDrawerOpen, setTriageDrawerOpen] = useState(false);
  const [focusBlock, setFocusBlock] = useState<TimeBlock | null>(null);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [editingTaskTitle, setEditingTaskTitle] = useState('');

  const dateKey = useMemo(() => formatDateKey(selectedDate), [selectedDate]);
  const dayStartIso = useMemo(() => {
    const start = new Date(selectedDate);
    start.setHours(0, 0, 0, 0);
    return start.toISOString();
  }, [selectedDate]);
  const dayEndIso = useMemo(() => {
    const end = new Date(selectedDate);
    end.setHours(23, 59, 59, 999);
    return end.toISOString();
  }, [selectedDate]);

  const { data: dailyNotes, loading: dailyLoading } = useObjects('daily_note');
  const { data: tasks } = useObjects('task');
  const { data: blocks } = useTimeBlocks(dayStartIso, dayEndIso);
  const { createObject, updateObject, deleteObject, createEdge } = useObjectMutations();
  const { createTimeBlock } = useTimeBlockMutations();
  const { count: triageCount } = useTriageQueue();

  const creatingForDateRef = useRef<string | null>(null);

  const activeDailyNote = useMemo(
    () => dailyNotes.find((n) => n.properties.dateKey === dateKey) ?? null,
    [dailyNotes, dateKey],
  );

  useEffect(() => {
    if (dailyLoading || activeDailyNote) return;
    if (creatingForDateRef.current === dateKey) return;
    creatingForDateRef.current = dateKey;
    void createObject({
      type: 'daily_note',
      title: selectedDate.toLocaleDateString('en-US', {
        weekday: 'long',
        month: 'short',
        day: 'numeric',
      }),
      properties: { dateKey },
    }).finally(() => {
      if (creatingForDateRef.current === dateKey) {
        creatingForDateRef.current = null;
      }
    });
  }, [dailyLoading, activeDailyNote, dateKey, selectedDate, createObject]);

  // Cmd+Shift+F focus trigger
  useEffect(() => {
    if (focusTriggerTick <= 0) return;
    const nowMs = Date.now();
    const candidate =
      blocks.find((b) => Date.parse(b.end_at) > nowMs) ?? blocks[0] ?? null;
    if (candidate) {
      setFocusBlock(candidate);
    }
  }, [focusTriggerTick, blocks]);

  const noteCompat = useMemo<TypedAetherObject<'note'> | null>(() => {
    if (!activeDailyNote) return null;
    return {
      ...activeDailyNote,
      type: 'note',
      properties: {
        icon: activeDailyNote.properties.icon,
        cover: activeDailyNote.properties.cover,
        subtitle: activeDailyNote.properties.subtitle,
        font: activeDailyNote.properties.font,
        smallText: activeDailyNote.properties.smallText,
        fullWidth: true,
        wordCount: activeDailyNote.properties.wordCount,
        locked: activeDailyNote.properties.locked,
      },
    };
  }, [activeDailyNote]);

  const activeTasks = useMemo(
    () =>
      tasks
        .filter((t) => !t.archived)
        .sort((a, b) => {
          const doneA = a.properties.status === 'done' ? 1 : 0;
          const doneB = b.properties.status === 'done' ? 1 : 0;
          if (doneA !== doneB) return doneA - doneB;
          return b.created_at.localeCompare(a.created_at);
        }),
    [tasks],
  );

  const unscheduledTasks = useMemo(
    () => activeTasks.filter((t) => t.properties.status === 'inbox'),
    [activeTasks],
  );

  const handleScheduleTask = useCallback(
    async (
      task: TypedAetherObject<'task'>,
      startAt: string,
      endAt: string,
    ) => {
      const block = await createTimeBlock({
        taskId: task.id,
        title: task.title || 'Scheduled block',
        startAt,
        endAt,
      });
      await updateObject({
        id: task.id,
        type: 'task',
        properties: { ...task.properties, status: 'scheduled' },
      });
      await createEdge({
        sourceId: task.id,
        targetId: block.id,
        relationType: 'scheduled_for',
        metadata: { timeBlockId: block.id },
      });
    },
    [createTimeBlock, updateObject, createEdge],
  );

  const handleAutoScheduleDay = useCallback(async () => {
    if (unscheduledTasks.length === 0) {
      onNotify('No unscheduled inbox tasks to place');
      return;
    }

    const proposals = computeAutoSchedulePlan({
      tasks: unscheduledTasks.map((t) => ({
        id: t.id,
        title: t.title || 'Task',
        priority: t.properties.priority ?? 'medium',
        estimatedMinutes: t.properties.estimatedMinutes ?? 30,
        dueDate: t.properties.dueDate,
      })),
      existingBlocks: blocks.map((b) => ({
        startMs: Date.parse(b.start_at),
        endMs: Date.parse(b.end_at),
      })),
      dayDate: selectedDate,
    });

    if (proposals.length === 0) {
      onNotify('No open time slots remaining today');
      return;
    }

    for (const p of proposals) {
      const task = unscheduledTasks.find((t) => t.id === p.taskId);
      if (!task) continue;
      await handleScheduleTask(task, p.startIso, p.endIso);
    }

    onNotify(`Auto-scheduled ${proposals.length} tasks into today’s calendar`);
  }, [unscheduledTasks, blocks, selectedDate, handleScheduleTask, onNotify]);

  const editorialDateTitle = selectedDate.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });

  const nextFocusCandidate = useMemo(() => {
    const nowMs = Date.now();
    return blocks.find((b) => Date.parse(b.end_at) > nowMs) ?? blocks[0] ?? null;
  }, [blocks]);

  const plannedMinutes = useMemo(() => {
    return blocks.reduce((acc, b) => {
      const mins = Math.max(
        0,
        Math.round((Date.parse(b.end_at) - Date.parse(b.start_at)) / 60_000),
      );
      return acc + mins;
    }, 0);
  }, [blocks]);

  const shiftDay = (delta: number) => {
    setSelectedDate((prev) => {
      const next = new Date(prev);
      next.setDate(next.getDate() + delta);
      return next;
    });
  };

  return (
    <div className="relative flex h-full min-h-0 flex-col bg-[var(--bg-canvas)] lg:flex-row">
      {/* Left Column: Today's Stream & Active Tasks */}
      <section className="flex min-h-0 min-w-0 flex-1 flex-col border-b border-[var(--border-hairline)] lg:border-r lg:border-b-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] px-6 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-[28px] font-bold leading-tight tracking-[-0.02em] text-[var(--text-primary)] sm:text-[32px]">
              {editorialDateTitle}
            </h1>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => shiftDay(-1)}
                aria-label="Previous day"
                className="flex h-7 w-7 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSelectedDate(new Date())}
                className="h-7 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => shiftDay(1)}
                aria-label="Next day"
                className="flex h-7 w-7 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {triageCount > 0 && (
              <button
                type="button"
                onClick={() => setTriageDrawerOpen((prev) => !prev)}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                <Layers className="h-3.5 w-3.5 text-[#FFA344]" />
                <span>Review {triageCount} {triageCount === 1 ? 'item' : 'items'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Today's Yjs Stream Editor */}
        <div className="min-h-[260px] flex-1 overflow-y-auto">
          {noteCompat && (
            <StudioEditor
              key={noteCompat.id}
              note={noteCompat}
              hideHeaderTitle
            />
          )}
        </div>

        {/* Compact Today's Tasks & Auto-Schedule Day */}
        <div className="shrink-0 border-t border-[var(--border-hairline)] bg-[var(--bg-surface)] px-6 py-3.5">
          <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
              Today’s Tasks ({unscheduledTasks.length} inbox ·{' '}
              {activeTasks.filter((t) => t.properties.status === 'done').length} done)
            </span>

            <button
              type="button"
              onClick={() => void handleAutoScheduleDay()}
              className="notion-btn-blue !h-8 !px-3 !text-[13px]"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Auto-Schedule Day</span>
            </button>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTaskTitle.trim()) return;
              void createObject({
                type: 'task',
                title: newTaskTitle.trim(),
                properties: {
                  status: 'inbox',
                  priority: 'medium',
                  estimatedMinutes: 30,
                },
              });
              setNewTaskTitle('');
            }}
            className="mb-2 flex items-center gap-2"
          >
            <Plus className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
            <input
              type="text"
              value={newTaskTitle}
              onChange={(e) => setNewTaskTitle(e.target.value)}
              placeholder="Add a task directly (press Enter)…"
              className="h-8 flex-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </form>

          {activeTasks.length === 0 ? (
            <p className="text-[13px] text-[var(--text-secondary)]">
              Type <code className="font-mono">- [ ]</code> in the stream above or press{' '}
              <kbd className="font-mono">C</kbd> to capture tasks.
            </p>
          ) : (
            <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
              {activeTasks.slice(0, 12).map((task) => {
                const isDone = task.properties.status === 'done';
                const prio = task.properties.priority ?? 'medium';
                const mins = task.properties.estimatedMinutes ?? 30;
                const nextPrio =
                  prio === 'low' ? 'medium' : prio === 'medium' ? 'high' : 'low';
                const nextMins =
                  mins === 15 ? 30 : mins === 30 ? 45 : mins === 45 ? 60 : 15;

                return (
                  <div
                    key={task.id}
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-aether-task-id', task.id);
                    }}
                    className="group flex h-8 items-center justify-between gap-2 rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void updateObject({
                            id: task.id,
                            type: 'task',
                            properties: {
                              ...task.properties,
                              status: isDone ? 'inbox' : 'done',
                            },
                          });
                        }}
                        aria-label={`Toggle ${task.title || 'task'}`}
                        className="shrink-0"
                      >
                        {isDone ? (
                          <CheckSquare className="h-4 w-4 text-[#4DAB9A]" />
                        ) : (
                          <Square className="h-4 w-4 text-[var(--text-muted)]" />
                        )}
                      </button>

                      {editingTaskId === task.id ? (
                        <input
                          type="text"
                          autoFocus
                          value={editingTaskTitle}
                          onChange={(e) => setEditingTaskTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              void updateObject({
                                id: task.id,
                                type: 'task',
                                title: editingTaskTitle.trim() || 'Untitled task',
                              });
                              setEditingTaskId(null);
                            } else if (e.key === 'Escape') {
                              setEditingTaskId(null);
                            }
                          }}
                          onBlur={() => {
                            void updateObject({
                              id: task.id,
                              type: 'task',
                              title: editingTaskTitle.trim() || 'Untitled task',
                            });
                            setEditingTaskId(null);
                          }}
                          className="h-6 flex-1 rounded-[10px] border border-[var(--accent-primary)] bg-[var(--bg-canvas)] px-1.5 text-[13.5px] focus:outline-none"
                        />
                      ) : (
                        <span
                          onDoubleClick={() => {
                            setEditingTaskTitle(task.title || '');
                            setEditingTaskId(task.id);
                          }}
                          className={`truncate text-[14px] ${
                            isDone
                              ? 'line-through text-[var(--text-muted)]'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {task.title || 'Untitled task'}
                        </span>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          void updateObject({
                            id: task.id,
                            type: 'task',
                            properties: { ...task.properties, priority: nextPrio },
                          });
                        }}
                        title="Cycle priority"
                        className={`rounded-[10px] px-1.5 py-0.5 text-[11px] font-medium capitalize ${
                          prio === 'high'
                            ? 'bg-[var(--pill-red-bg)] text-[var(--pill-red-fg)]'
                            : prio === 'medium'
                              ? 'bg-[var(--pill-yellow-bg)] text-[var(--pill-yellow-fg)]'
                              : 'bg-[var(--bg-subtle)] text-[var(--text-muted)]'
                        }`}
                      >
                        {prio}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          void updateObject({
                            id: task.id,
                            type: 'task',
                            properties: {
                              ...task.properties,
                              estimatedMinutes: nextMins,
                            },
                          });
                        }}
                        title="Cycle duration"
                        className="font-mono text-[11.5px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                      >
                        {mins}m
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setEditingTaskTitle(task.title || '');
                          setEditingTaskId(task.id);
                        }}
                        aria-label={`Rename ${task.title || 'task'}`}
                        className="flex h-6 w-6 items-center justify-center rounded-[10px] text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>

                      <button
                        type="button"
                        onClick={() => void deleteObject(task.id, 'soft')}
                        aria-label={`Delete ${task.title || 'task'}`}
                        className="flex h-6 w-6 items-center justify-center rounded-[10px] text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--bg-active)] hover:text-[#E255A1]"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Right Column: Live 24-Hour Timeline & Start Focus */}
      <section className="flex min-h-0 w-full shrink-0 flex-col lg:w-[440px] xl:w-[480px]">
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-4">
          <span className="truncate text-[13px] text-[var(--text-secondary)]">
            {nextFocusCandidate ? (
              <>
                Next: <strong className="text-[var(--text-primary)]">{nextFocusCandidate.title}</strong>
              </>
            ) : (
              <span>
                {blocks.length} blocks · {Math.round((plannedMinutes / 60) * 10) / 10}h planned
              </span>
            )}
          </span>
          {nextFocusCandidate && (
            <button
              type="button"
              onClick={() => setFocusBlock(nextFocusCandidate)}
              className="inline-flex h-7 items-center gap-1.5 rounded-[10px] bg-[var(--accent-soft)] px-2.5 text-[12.5px] font-medium text-[var(--accent-text)] hover:opacity-90"
            >
              <Focus className="h-3.5 w-3.5" />
              <span>Start Focus</span>
            </button>
          )}
        </div>

        <div className="min-h-0 flex-1">
          <TimelinePane
            selectedDate={selectedDate}
            blocks={blocks}
            onChangeDate={setSelectedDate}
            onJumpToday={() => setSelectedDate(new Date())}
            onEnterFocus={(blk) => setFocusBlock(blk)}
            onNotify={onNotify}
            onScheduleTask={handleScheduleTask}
          />
        </div>
      </section>

      {/* Inline Triage Drawer inside Now */}
      {triageDrawerOpen && (
        <div
          role="dialog"
          aria-label="Inline Triage"
          onClick={(e) => {
            if (e.target === e.currentTarget) setTriageDrawerOpen(false);
          }}
          className="fixed inset-0 z-40 flex items-center justify-center bg-black/45 p-4"
        >
          <div
            style={{ boxShadow: 'var(--shadow-modal)' }}
            className="flex h-[min(760px,88vh)] w-full max-w-5xl flex-col overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]"
          >
            <div className="flex h-11 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-4">
              <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                Triage Queue
              </span>
              <button
                type="button"
                onClick={() => setTriageDrawerOpen(false)}
                aria-label="Close Triage"
                className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <TriageView
                onOpenInStudio={(noteId) => {
                  setTriageDrawerOpen(false);
                  onOpenInStudio(noteId);
                }}
                onGoToToday={() => setTriageDrawerOpen(false)}
                onNotify={(msg) => onNotify(msg)}
              />
            </div>
          </div>
        </div>
      )}

      {focusBlock && (
        <FocusModeView
          block={focusBlock}
          onExit={() => setFocusBlock(null)}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
