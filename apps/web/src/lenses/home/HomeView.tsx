import { useMemo } from 'react';
import {
  BookOpen,
  Calendar,
  CalendarDays,
  Check,
  CheckSquare,
  Clock,
  FileText,
  Layers,
  Network,
  Plus,
  Users,
} from 'lucide-react';
import type { LensId, TypedAetherObject } from '@aether/shared';
import { useObjectMutations, useObjects, useTimeBlocks } from '@/core/db';

export interface HomeViewProps {
  onSelectLens: (lens: LensId) => void;
  onSelectNote: (noteId: string) => void;
  onSelectCanvas: (canvasId: string) => void;
  onCreateNote: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function HomeView({
  onSelectLens,
  onSelectNote,
  onSelectCanvas,
  onCreateNote,
}: HomeViewProps) {
  const { data: allObjects } = useObjects();
  const { data: tasks } = useObjects('task');
  const { updateObject } = useObjectMutations();

  const { dayStartIso, dayEndIso } = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return {
      dayStartIso: start.toISOString(),
      dayEndIso: end.toISOString(),
    };
  }, []);

  const { data: todayBlocks } = useTimeBlocks(dayStartIso, dayEndIso);

  const recentPages = useMemo(
    () =>
      allObjects
        .filter((obj) => obj.type === 'note' || obj.type === 'canvas')
        .slice(0, 6),
    [allObjects],
  );

  const pendingTasks = useMemo(
    () => tasks.filter((t) => t.properties.status !== 'done').slice(0, 8),
    [tasks],
  );

  const doneTaskCount = useMemo(
    () => tasks.filter((t) => t.properties.status === 'done').length,
    [tasks],
  );

  const unreadBookmarks = useMemo(
    () =>
      allObjects
        .filter(
          (obj): obj is TypedAetherObject<'bookmark'> =>
            obj.type === 'bookmark' &&
            (obj as TypedAetherObject<'bookmark'>).properties.readingStatus === 'unread',
        )
        .slice(0, 3),
    [allObjects],
  );

  const peopleCount = useMemo(
    () => allObjects.filter((obj) => obj.type === 'person').length,
    [allObjects],
  );

  const taskCompletionPct =
    tasks.length > 0 ? Math.round((doneTaskCount / tasks.length) * 100) : 100;

  const handleToggleTask = (task: TypedAetherObject<'task'>) => {
    const isDone = task.properties.status === 'done';
    void updateObject({
      id: task.id,
      type: 'task',
      properties: {
        ...task.properties,
        status: isDone ? 'inbox' : 'done',
      },
    });
  };

  return (
    <div className="min-h-full w-full bg-[var(--bg-canvas)] px-6 pt-10 pb-20 text-[var(--text-primary)] sm:px-10 lg:px-16">
      <div className="mx-auto max-w-4xl space-y-10">
        {/* Greeting */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="notion-db-title">{getGreeting()}</h1>
            <p className="mt-1 text-[15px] text-[var(--text-secondary)]">
              {new Date().toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
              })}{' '}
              · Your daily workspace pulse
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onSelectLens('now')}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 text-[13.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <CalendarDays className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>Open Now</span>
            </button>
            <button
              type="button"
              onClick={onCreateNote}
              className="notion-btn-blue shrink-0"
            >
              <Plus className="h-4 w-4" />
              <span>New Page</span>
            </button>
          </div>
        </header>

        {/* Workspace Pulse Strip */}
        <section
          aria-label="Workspace pulse"
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          <button
            type="button"
            onClick={() => onSelectLens('cockpit')}
            className="flex flex-col justify-between rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-left transition-colors hover:bg-[var(--bg-hover)]"
          >
            <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)]">
              <span>Tasks</span>
              <CheckSquare className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">
                {pendingTasks.length}
              </span>
              <span className="text-[12px] text-[var(--text-muted)]">
                open ({taskCompletionPct}%)
              </span>
            </div>
            <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
              <div
                style={{ width: `${taskCompletionPct}%` }}
                className="h-full rounded-full bg-[var(--accent-primary)] transition-all"
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectLens('now')}
            className="flex flex-col justify-between rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-left transition-colors hover:bg-[var(--bg-hover)]"
          >
            <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)]">
              <span>Time Blocks</span>
              <Calendar className="h-3.5 w-3.5 text-[#38BDF8]" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">
                {todayBlocks.length}
              </span>
              <span className="text-[12px] text-[var(--text-muted)]">today</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectLens('vault')}
            className="flex flex-col justify-between rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-left transition-colors hover:bg-[var(--bg-hover)]"
          >
            <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)]">
              <span>Unread Vault</span>
              <BookOpen className="h-3.5 w-3.5 text-[#4DAB9A]" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">
                {unreadBookmarks.length}
              </span>
              <span className="text-[12px] text-[var(--text-muted)]">to read</span>
            </div>
          </button>

          <button
            type="button"
            onClick={() => onSelectLens('library')}
            className="flex flex-col justify-between rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-left transition-colors hover:bg-[var(--bg-hover)]"
          >
            <div className="flex items-center justify-between text-[12px] font-medium text-[var(--text-secondary)]">
              <span>Knowledge</span>
              <Layers className="h-3.5 w-3.5 text-[#9A6DD7]" />
            </div>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-[20px] font-semibold tabular-nums text-[var(--text-primary)]">
                {allObjects.length}
              </span>
              <span className="text-[12px] text-[var(--text-muted)]">
                · {peopleCount} <Users className="inline h-3 w-3" />
              </span>
            </div>
          </button>
        </section>

        {/* Recently Visited */}
        <section aria-label="Recently visited">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-[0.06em] text-[var(--text-secondary)]">
              <Clock className="h-3.5 w-3.5" />
              <span>Recently visited</span>
            </h2>
          </div>

          {recentPages.length === 0 ? (
            <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-6 text-[14.5px] text-[var(--text-secondary)]">
              No pages yet. Click <strong className="text-[var(--text-primary)]">New Page</strong> to start writing.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {recentPages.map((page) => (
                <button
                  key={page.id}
                  type="button"
                  onClick={() => {
                    if (page.type === 'canvas') onSelectCanvas(page.id);
                    else onSelectNote(page.id);
                  }}
                  className="flex flex-col justify-between gap-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-left transition-colors hover:bg-[var(--bg-hover)] hover:shadow-[var(--shadow-card)]"
                >
                  <div className="flex items-center gap-2">
                    {page.type === 'canvas' ? (
                      <Network className="h-4 w-4 shrink-0 text-[var(--accent-text)]" />
                    ) : (
                      <FileText className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                    )}
                    <span className="truncate text-[14.5px] font-medium text-[var(--text-primary)]">
                      {page.title || 'Untitled'}
                    </span>
                  </div>
                  <span className="text-[12px] text-[var(--text-muted)]">
                    {new Date(page.updated_at).toLocaleDateString()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Two-Column: Upcoming Events & My Tasks */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Upcoming Events */}
          <section
            aria-label="Upcoming events"
            className="rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-[14px] font-semibold text-[var(--text-primary)]">
                <Calendar className="h-4 w-4 text-[var(--text-secondary)]" />
                <span>Upcoming events</span>
              </h2>
              <button
                type="button"
                onClick={() => onSelectLens('cockpit')}
                className="text-[13px] font-medium text-[var(--accent-text)] hover:underline"
              >
                Open Cockpit
              </button>
            </div>

            {todayBlocks.length === 0 ? (
              <p className="py-6 text-center text-[14px] text-[var(--text-secondary)]">
                No time blocks scheduled for today.
              </p>
            ) : (
              <div className="space-y-2">
                {todayBlocks.slice(0, 6).map((block) => (
                  <div
                    key={block.id}
                    className="flex items-center justify-between rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2"
                  >
                    <span className="truncate text-[14px] font-medium">
                      {block.title}
                    </span>
                    <span className="shrink-0 tabular-nums text-[12px] text-[var(--text-secondary)]">
                      {new Date(block.start_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* My Tasks */}
          <section
            aria-label="My tasks"
            className="rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">
                My tasks
              </h2>
              <button
                type="button"
                onClick={() => onSelectLens('cockpit')}
                className="text-[13px] font-medium text-[var(--accent-text)] hover:underline"
              >
                All tasks
              </button>
            </div>

            {pendingTasks.length === 0 ? (
              <p className="py-6 text-center text-[14px] text-[var(--text-secondary)]">
                All caught up on tasks.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {pendingTasks.map((task) => {
                  const isDone = task.properties.status === 'done';
                  return (
                    <div
                      key={task.id}
                      className="flex h-[38px] items-center justify-between gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleTask(task)}
                        className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                      >
                        <span
                          className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[10px] border ${
                            isDone
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
                              : 'border-[var(--border-strong)]'
                          }`}
                        >
                          {isDone && <Check className="h-3 w-3" />}
                        </span>
                        <span className="truncate text-[14px] text-[var(--text-primary)]">
                          {task.title}
                        </span>
                      </button>
                      <span className="shrink-0 tabular-nums text-[12px] text-[var(--text-muted)]">
                        {task.properties.estimatedMinutes ?? 30}m
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
