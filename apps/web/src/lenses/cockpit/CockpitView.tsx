import { useEffect, useMemo, useState } from 'react';
import type { TimeBlock, TypedAetherObject } from '@aether/shared';
import { AnimatePresence } from 'motion/react';
import { Focus, MoonStar } from 'lucide-react';
import {
  useEdgesByRelation,
  useObjectMutations,
  useObjects,
  useTimeBlockMutations,
  useTimeBlocks,
} from '@/core/db';
import { KbdShortcut } from '@/design/primitives';
import { FocusModeView } from './FocusModeView';
import { ScheduleTaskModal } from './ScheduleTaskModal';
import { ShutdownModal } from './ShutdownModal';
import { TaskInboxPane } from './TaskInboxPane';
import { TimelinePane } from './TimelinePane';

export interface CockpitViewProps {
  focusTriggerTick?: number;
  onNotify: (message: string) => void;
}

export function CockpitView({
  focusTriggerTick = 0,
  onNotify,
}: CockpitViewProps) {
  const [selectedDate, setSelectedDate] = useState(() => new Date());
  const [focusBlock, setFocusBlock] = useState<TimeBlock | null>(null);
  const [shutdownOpen, setShutdownOpen] = useState(false);
  const [schedulingTask, setSchedulingTask] =
    useState<TypedAetherObject<'task'> | null>(null);

  const { startIso, endIso } = useMemo(() => {
    const start = new Date(selectedDate);
    start.setHours(0, 0, 0, 0);
    const end = new Date(selectedDate);
    end.setHours(23, 59, 59, 999);
    return {
      startIso: start.toISOString(),
      endIso: end.toISOString(),
    };
  }, [selectedDate]);

  const { data: blocks } = useTimeBlocks(startIso, endIso);
  const { data: tasks } = useObjects('task');
  const { data: scheduledForEdges } = useEdgesByRelation('scheduled_for');
  const { updateObject, createEdge, updateEdgeMetadata } = useObjectMutations();
  const { createTimeBlock } = useTimeBlockMutations();

  const handleScheduleTask = async (
    task: TypedAetherObject<'task'>,
    startAt: string,
    endAt: string,
  ) => {
    const block = await createTimeBlock({
      taskId: task.id,
      title: task.title,
      startAt,
      endAt,
    });

    await updateObject({
      id: task.id,
      type: 'task',
      properties: {
        ...task.properties,
        status: 'scheduled',
      },
    });

    const scheduledForEdge = scheduledForEdges.find(
      (edge) => edge.source_id === task.id && edge.target_id === task.id,
    );
    if (scheduledForEdge) {
      await updateEdgeMetadata(scheduledForEdge.id, 'scheduled_for', {
        timeBlockId: block.id,
      });
    } else {
      await createEdge({
        sourceId: task.id,
        targetId: task.id,
        relationType: 'scheduled_for',
        metadata: { timeBlockId: block.id },
      });
    }

    setSelectedDate(new Date(startAt));
    const durationMinutes = Math.round(
      (Date.parse(endAt) - Date.parse(startAt)) / 60_000,
    );
    onNotify(`Scheduled "${task.title}" (${durationMinutes}m)`);
  };

  const launchNextFocus = () => {
    const nowMs = Date.now();
    const activeOrNext =
      blocks.find((b) => Date.parse(b.end_at) > nowMs) ?? blocks[0] ?? null;
    if (activeOrNext) {
      setFocusBlock(activeOrNext);
    } else {
      onNotify('Schedule a block on the timeline to enter Focus Mode');
    }
  };

  useEffect(() => {
    if (focusTriggerTick > 0) {
      launchNextFocus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTriggerTick]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden">
      {/* Cockpit sub-header */}
      <div className="flex shrink-0 flex-col gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 sm:h-[48px] sm:flex-row sm:items-center sm:justify-between sm:gap-2 sm:px-5 sm:py-0">
        <span className="truncate text-[13px] font-semibold tracking-tight text-[var(--text-primary)] sm:text-[15px]">
          Cockpit — Time-Blocking & Execution
        </span>

        <div className="flex w-full items-center gap-2 sm:w-auto sm:shrink-0">
          <button
            type="button"
            onClick={launchNextFocus}
            className="notion-btn-blue flex-1 sm:flex-none"
          >
            <Focus className="h-4 w-4" />
            <span>Focus Mode</span>
            <span className="hidden sm:inline-flex">
              <KbdShortcut keys={['⌘', '⇧', 'F']} />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setShutdownOpen(true)}
            className="notion-btn-secondary flex-1 sm:flex-none"
          >
            <MoonStar className="h-4 w-4 text-[var(--pill-yellow-fg)]" />
            <span>Shutdown</span>
          </button>
        </div>
      </div>

      {/* Split-Screen Inbox + 24h Timeline */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <TaskInboxPane
          onNotify={onNotify}
          onRequestSchedule={setSchedulingTask}
        />
        <TimelinePane
          selectedDate={selectedDate}
          blocks={blocks}
          onChangeDate={setSelectedDate}
          onJumpToday={() => setSelectedDate(new Date())}
          onEnterFocus={setFocusBlock}
          onNotify={onNotify}
          onScheduleTask={handleScheduleTask}
        />
      </div>

      {schedulingTask && (
        <ScheduleTaskModal
          task={schedulingTask}
          selectedDate={selectedDate}
          onSchedule={(startAt, endAt) =>
            handleScheduleTask(schedulingTask, startAt, endAt)
          }
          onClose={() => setSchedulingTask(null)}
        />
      )}

      <AnimatePresence>
        {focusBlock && (
          <FocusModeView
            key={focusBlock.id}
            block={focusBlock}
            onExit={() => setFocusBlock(null)}
            onNotify={onNotify}
          />
        )}
      </AnimatePresence>

      <ShutdownModal
        open={shutdownOpen}
        blocks={blocks}
        tasks={tasks}
        onClose={() => setShutdownOpen(false)}
        onNotify={onNotify}
      />
    </div>
  );
}
