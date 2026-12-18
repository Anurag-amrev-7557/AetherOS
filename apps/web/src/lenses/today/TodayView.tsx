import { useEffect, useMemo, useRef, useState } from 'react';
import type { TypedAetherObject } from '@aether/shared';
import {
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
} from 'lucide-react';
import { useObjectMutations, useObjects, useTimeBlocks } from '@/core/db';
import { StudioEditor } from '@/lenses/studio/StudioEditor';

function formatDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function shiftDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1);
  dt.setDate(dt.getDate() + deltaDays);
  return formatDateKey(dt);
}

function formatEditorialDayTitle(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1);
  return dt.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

export interface TodayViewProps {
  onNavigateLens: (lens: 'cockpit' | 'studio') => void;
}

export function TodayView({ onNavigateLens }: TodayViewProps) {
  const [activeDateKey, setActiveDateKey] = useState(() =>
    formatDateKey(new Date()),
  );
  const { data: dailyNotes, loading: dailyLoading } = useObjects('daily_note');
  const { data: tasks } = useObjects('task');
  const { createObject, updateObject } = useObjectMutations();
  const creatingForDateRef = useRef<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);

  const dayStartIso = `${activeDateKey}T00:00:00.000Z`;
  const dayEndIso = `${activeDateKey}T23:59:59.999Z`;
  const { data: timeBlocks } = useTimeBlocks(dayStartIso, dayEndIso);

  const activeDailyNote = useMemo(
    () =>
      dailyNotes.find((n) => n.properties.dateKey === activeDateKey) ?? null,
    [dailyNotes, activeDateKey],
  );

  // Auto-create today's daily_note in SQLite OPFS if it doesn't exist yet
  useEffect(() => {
    if (dailyLoading || activeDailyNote) return;
    if (creatingForDateRef.current === activeDateKey) return;
    creatingForDateRef.current = activeDateKey;

    void createObject({
      type: 'daily_note',
      title: formatEditorialDayTitle(activeDateKey),
      properties: {
        dateKey: activeDateKey,
      },
    }).finally(() => {
      if (creatingForDateRef.current === activeDateKey) {
        creatingForDateRef.current = null;
      }
    });
  }, [dailyLoading, activeDailyNote, activeDateKey, createObject]);

  const openTasks = useMemo(
    () => tasks.filter((t) => t.properties.status !== 'done').slice(0, 5),
    [tasks],
  );

  const recentDailyNotes = useMemo(
    () =>
      dailyNotes
        .filter((n) => n.properties.dateKey !== activeDateKey)
        .sort((a, b) =>
          b.properties.dateKey.localeCompare(a.properties.dateKey),
        )
        .slice(0, 7),
    [dailyNotes, activeDateKey],
  );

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
        fullWidth: activeDailyNote.properties.fullWidth,
        wordCount: activeDailyNote.properties.wordCount,
        locked: activeDailyNote.properties.locked,
      },
    };
  }, [activeDailyNote]);

  return (
    <div className="flex h-full flex-col overflow-y-auto bg-[var(--bg-canvas)]">
      {/* Editorial Day Header */}
      <div className="mx-auto w-full max-w-[var(--prose-max-width,740px)] px-6 pt-8 pb-2 sm:px-12">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <CalendarDays className="h-6 w-6 text-[var(--accent-primary)]" />
            <h1 className="text-[32px] font-bold leading-[1.2] tracking-[-0.02em] text-[var(--text-primary)]">
              {formatEditorialDayTitle(activeDateKey)}
            </h1>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                setActiveDateKey((prev) => shiftDateKey(prev, -1))
              }
              className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Yesterday</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveDateKey(formatDateKey(new Date()))}
              className="inline-flex h-8 items-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => setActiveDateKey((prev) => shiftDateKey(prev, 1))}
              className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <span>Tomorrow</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Compact Strip: Today's Time Blocks & Open Tasks */}
        {(timeBlocks.length > 0 || openTasks.length > 0) && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[13px]">
            {timeBlocks.map((block) => (
              <button
                key={block.id}
                type="button"
                onClick={() => onNavigateLens('cockpit')}
                className="inline-flex h-7 items-center gap-1.5 rounded-[10px] bg-[var(--accent-soft)] px-2.5 font-medium text-[var(--accent-text)]"
              >
                <Clock className="h-3.5 w-3.5" />
                <span>{block.title}</span>
              </button>
            ))}

            {openTasks.map((task) => (
              <button
                key={task.id}
                type="button"
                onClick={() => {
                  void updateObject({
                    id: task.id,
                    type: 'task',
                    properties: { ...task.properties, status: 'done' },
                  });
                }}
                className="inline-flex h-7 items-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span className="max-w-[180px] truncate">
                  {task.title || 'Untitled task'}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Instant Daily Stream Editor */}
      <div className="flex-1">
        {noteCompat && (
          <StudioEditor
            key={noteCompat.id}
            note={noteCompat}
            hideHeaderTitle
          />
        )}
      </div>

      {/* Collapsible Recent Daily Notes History Strip */}
      {recentDailyNotes.length > 0 && (
        <div className="mx-auto w-full max-w-[var(--prose-max-width,740px)] px-6 pb-8 sm:px-12">
          <button
            type="button"
            onClick={() => setHistoryOpen((prev) => !prev)}
            className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                historyOpen ? '' : '-rotate-90'
              }`}
            />
            <span>Recent daily notes ({recentDailyNotes.length})</span>
          </button>

          {historyOpen && (
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {recentDailyNotes.map((dn) => (
                <button
                  key={dn.id}
                  type="button"
                  onClick={() => setActiveDateKey(dn.properties.dateKey)}
                  className="flex flex-col rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-3 text-left transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                    {dn.title || formatEditorialDayTitle(dn.properties.dateKey)}
                  </span>
                  <span className="mt-0.5 line-clamp-1 text-[12.5px] text-[var(--text-secondary)]">
                    {dn.content || 'No entries recorded'}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
