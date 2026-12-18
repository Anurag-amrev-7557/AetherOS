import { useMemo, useState } from 'react';
import type { TimeBlock, TypedAetherObject } from '@aether/shared';
import { ArrowRight, Check, Inbox, X } from 'lucide-react';
import { useObjectMutations, useTimeBlockMutations } from '@/core/db';
import { EmptyStateIllustration } from '@/design/illustrations/EmptyStateIllustration';
import { Badge, IconButton, Surface } from '@/design/primitives';
import { useDialogFocus } from '@/core/ui/useDialogFocus';

export interface ShutdownModalProps {
  open: boolean;
  blocks: readonly TimeBlock[];
  tasks: readonly TypedAetherObject<'task'>[];
  onClose: () => void;
  onNotify: (message: string) => void;
}

export function ShutdownModal({
  open,
  blocks,
  tasks,
  onClose,
  onNotify,
}: ShutdownModalProps) {
  const dialogRef = useDialogFocus(open, onClose);
  const { updateObject } = useObjectMutations();
  const { updateTimeBlock, deleteTimeBlock, completeTimeBlock } =
    useTimeBlockMutations();
  const [handledIds, setHandledIds] = useState<Set<string>>(() => new Set());

  const taskById = useMemo(() => {
    const map = new Map<string, TypedAetherObject<'task'>>();
    for (const t of tasks) map.set(t.id, t);
    return map;
  }, [tasks]);

  const unfinishedBlocks = useMemo(() => {
    return blocks.filter((block) => {
      if (handledIds.has(block.id)) return false;
      if (!block.task_id) return true;
      const task = taskById.get(block.task_id);
      return task?.properties.status !== 'done';
    });
  }, [blocks, handledIds, taskById]);

  if (!open) return null;

  const currentBlock = unfinishedBlocks[0] ?? null;

  const markHandled = (id: string) => {
    setHandledIds((prev) => new Set(prev).add(id));
  };

  const handleRollOverTomorrow = async (block: TimeBlock) => {
    const nextStart = new Date(block.start_at);
    nextStart.setDate(nextStart.getDate() + 1);
    const nextEnd = new Date(block.end_at);
    nextEnd.setDate(nextEnd.getDate() + 1);
    await updateTimeBlock({
      id: block.id,
      startAt: nextStart.toISOString(),
      endAt: nextEnd.toISOString(),
    });
    markHandled(block.id);
    onNotify(`Rolled "${block.title}" to tomorrow`);
  };

  const handleMoveToInbox = async (block: TimeBlock) => {
    if (block.task_id) {
      const task = taskById.get(block.task_id);
      if (task) {
        await updateObject({
          id: task.id,
          type: 'task',
          properties: {
            ...task.properties,
            status: 'inbox',
          },
        });
      }
    }
    await deleteTimeBlock(block.id);
    markHandled(block.id);
    onNotify(`Moved "${block.title}" back to Inbox`);
  };

  const handleMarkDone = async (block: TimeBlock) => {
    await completeTimeBlock(block);
    markHandled(block.id);
    onNotify(`Marked "${block.title}" done`);
  };

  const completedTodayCount = tasks.filter(
    (t) => t.properties.status === 'done',
  ).length;

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="End-of-Day Shutdown Ritual"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-canvas)]/90 p-4"
    >
      <Surface
        variant="elevated"
        className="w-full max-w-md rounded-2xl p-6 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <Badge tone="accent">End-of-Day Shutdown</Badge>
          <IconButton label="Close shutdown" onClick={onClose}>
            <X className="h-4 w-4" />
          </IconButton>
        </div>

        {currentBlock ? (
          <div className="flex flex-col gap-4">
            <div>
              <div className="text-xs text-[var(--text-muted)]">
                {unfinishedBlocks.length} remaining item
                {unfinishedBlocks.length === 1 ? '' : 's'}
              </div>
              <h2 className="mt-1 text-lg font-semibold text-[var(--text-primary)]">
                {currentBlock.title}
              </h2>
              <div className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                {new Date(currentBlock.start_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}{' '}
                –{' '}
                {new Date(currentBlock.end_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  void handleRollOverTomorrow(currentBlock);
                }}
                className="flex h-9 items-center justify-between rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
              >
                <span>Roll Over to Tomorrow</span>
                <ArrowRight className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  void handleMoveToInbox(currentBlock);
                }}
                className="flex h-9 items-center justify-between rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-3 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
              >
                <span>Move to Inbox</span>
                <Inbox className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              </button>

              <button
                type="button"
                onClick={() => {
                  void handleMarkDone(currentBlock);
                }}
                className="flex h-9 items-center justify-between rounded-[14px] border border-[var(--pill-green-fg)] bg-[var(--pill-green-bg)] px-3 text-xs font-medium text-[var(--pill-green-fg)] hover:bg-[var(--pill-green-bg)]"
              >
                <span>Mark Done</span>
                <Check className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center py-4 text-center">
            <EmptyStateIllustration lens="cockpit" className="mb-3 h-28 w-28" />
            <h2 className="text-lg font-semibold text-[var(--text-primary)]">
              Day Complete
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
              All scheduled blocks for today have been triaged. {completedTodayCount} task
              {completedTodayCount === 1 ? '' : 's'} marked done.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-5 inline-flex h-9 items-center rounded-[14px] border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-4 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
            >
              Finish Shutdown
            </button>
          </div>
        )}
      </Surface>
    </div>
  );
}
