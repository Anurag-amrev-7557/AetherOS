import { useState, type FormEvent } from 'react';
import type { TypedAetherObject } from '@aether/shared';
import { useDialogFocus } from '@/core/ui/useDialogFocus';

export interface ScheduleTaskModalProps {
  task: TypedAetherObject<'task'>;
  selectedDate: Date;
  onSchedule: (startAt: string, endAt: string) => Promise<void>;
  onClose: () => void;
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getDefaultSchedule(selectedDate: Date): {
  date: string;
  time: string;
} {
  const date = new Date(selectedDate);
  let startMinutes = 9 * 60;
  const now = new Date();

  if (date.toDateString() === now.toDateString()) {
    startMinutes =
      Math.ceil((now.getHours() * 60 + now.getMinutes() + 1) / 15) * 15;
    if (startMinutes >= 24 * 60) {
      date.setDate(date.getDate() + 1);
      startMinutes = 9 * 60;
    }
  }

  return {
    date: toDateInputValue(date),
    time: `${String(Math.floor(startMinutes / 60)).padStart(2, '0')}:${String(
      startMinutes % 60,
    ).padStart(2, '0')}`,
  };
}

export function ScheduleTaskModal({
  task,
  selectedDate,
  onSchedule,
  onClose,
}: ScheduleTaskModalProps) {
  const defaults = getDefaultSchedule(selectedDate);
  const [date, setDate] = useState(defaults.date);
  const [time, setTime] = useState(defaults.time);
  const [duration, setDuration] = useState(
    Math.max(
      15,
      Math.min(12 * 60, task.properties.estimatedMinutes ?? 30),
    ),
  );
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const dialogRef = useDialogFocus(true, () => {
    if (!saving) onClose();
  });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const start = new Date(`${date}T${time}`);
    if (
      Number.isNaN(start.getTime()) ||
      !Number.isInteger(duration) ||
      duration < 15 ||
      duration > 12 * 60
    ) {
      setErrorMessage('Choose a valid date, start time, and duration.');
      return;
    }

    setSaving(true);
    setErrorMessage(null);
    try {
      await onSchedule(
        start.toISOString(),
        new Date(start.getTime() + duration * 60_000).toISOString(),
      );
      onClose();
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Could not schedule this task. Please try again.',
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="schedule-task-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4"
    >
      <form
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="w-full max-w-md rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 shadow-2xl"
      >
        <h2
          id="schedule-task-title"
          className="text-base font-semibold text-[var(--text-primary)]"
        >
          Schedule task
        </h2>
        <p className="mt-1 truncate text-sm text-[var(--text-secondary)]">
          {task.title}
        </p>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Date
            <input
              type="date"
              required
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="notion-input min-w-0"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
            Start time
            <input
              type="time"
              required
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className="notion-input min-w-0"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-xs font-medium text-[var(--text-secondary)] sm:col-span-2">
            Duration (minutes)
            <input
              type="number"
              required
              min={15}
              max={12 * 60}
              step={1}
              value={duration}
              onChange={(event) => setDuration(Number(event.target.value))}
              className="notion-input"
            />
          </label>
        </div>

        {errorMessage && (
          <p role="alert" className="mt-3 text-xs text-[var(--aether-rose)]">
            {errorMessage}
          </p>
        )}

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="notion-btn-secondary"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="notion-btn-blue"
          >
            {saving ? 'Scheduling…' : 'Schedule'}
          </button>
        </div>
      </form>
    </div>
  );
}
