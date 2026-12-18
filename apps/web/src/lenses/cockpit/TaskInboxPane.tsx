import { useMemo } from 'react';
import type { TaskProperties, TypedAetherObject } from '@aether/shared';
import { CheckSquare } from 'lucide-react';
import { useObjectMutations, useObjects } from '@/core/db';
import {
  NotionDatabaseView,
  type NotionColumnDef,
} from '@/design/primitives';

export interface TaskInboxPaneProps {
  onNotify: (message: string) => void;
  onRequestSchedule?: (task: TypedAetherObject<'task'>) => void;
}

function parseTaskTokens(raw: string): {
  title: string;
  priority: TaskProperties['priority'];
  estimatedMinutes: number;
} {
  let priority: TaskProperties['priority'] = 'medium';
  let estimatedMinutes = 30;

  let cleaned = raw;
  const prioMatch = /\B!(high|med|medium|low)\b/i.exec(cleaned);
  if (prioMatch) {
    const token = (prioMatch[1] ?? '').toLowerCase();
    priority = token === 'med' ? 'medium' : (token as TaskProperties['priority']);
    cleaned = cleaned.replace(prioMatch[0], '');
  }

  const timeMatch = /\B~(\d+)\s*(m|min|h|hr)\b/i.exec(cleaned);
  if (timeMatch) {
    const value = Number(timeMatch[1]);
    const unit = (timeMatch[2] ?? 'm').toLowerCase();
    estimatedMinutes = unit.startsWith('h') ? value * 60 : value;
    cleaned = cleaned.replace(timeMatch[0], '');
  }

  return {
    title: cleaned.replace(/\s+/g, ' ').trim() || 'Untitled Task',
    priority,
    estimatedMinutes: Math.max(15, estimatedMinutes),
  };
}

export function TaskInboxPane({ onNotify, onRequestSchedule }: TaskInboxPaneProps) {
  const { data: tasks } = useObjects('task');
  const { createObject, updateObject } = useObjectMutations();

  const columns = useMemo<NotionColumnDef<TypedAetherObject<'task'>>[]>(
    () => [
      {
        id: 'done',
        label: 'Done',
        type: 'checkbox',
        width: '56px',
        accessor: (t) => t.properties.status === 'done',
        onUpdate: (t, next) =>
          updateObject({
            id: t.id,
            type: 'task',
            properties: {
              ...t.properties,
              status: next ? 'done' : 'inbox',
            },
          }),
      },
      {
        id: 'title',
        label: 'Task',
        type: 'title',
        width: 'minmax(200px, 2fr)',
        accessor: (t) => t.title,
      },
      {
        id: 'status',
        label: 'Status',
        type: 'select',
        width: '124px',
        options: [
          { value: 'inbox', label: 'Inbox', color: 'gray' },
          { value: 'scheduled', label: 'Scheduled', color: 'blue' },
          { value: 'done', label: 'Done', color: 'green' },
        ],
        accessor: (t) => t.properties.status ?? 'inbox',
        onUpdate: (t, next) =>
          updateObject({
            id: t.id,
            type: 'task',
            properties: {
              ...t.properties,
              status: String(next) as TaskProperties['status'],
            },
          }),
      },
      {
        id: 'priority',
        label: 'Priority',
        type: 'select',
        width: '116px',
        options: [
          { value: 'high', label: 'High', color: 'red' },
          { value: 'medium', label: 'Medium', color: 'yellow' },
          { value: 'low', label: 'Low', color: 'gray' },
        ],
        accessor: (t) => t.properties.priority ?? 'medium',
        onUpdate: (t, next) =>
          updateObject({
            id: t.id,
            type: 'task',
            properties: {
              ...t.properties,
              priority: String(next) as TaskProperties['priority'],
            },
          }),
      },
      {
        id: 'estimatedMinutes',
        label: 'Min',
        type: 'number',
        width: '88px',
        accessor: (t) => t.properties.estimatedMinutes ?? 30,
      },
    ],
    [updateObject],
  );

  const handleCreateTask = async (rawTitle: string) => {
    const trimmed = rawTitle.trim();
    if (!trimmed) return;
    const parsed = parseTaskTokens(trimmed);
    const created = await createObject({
      type: 'task',
      title: parsed.title,
      content: '',
      properties: {
        status: 'inbox',
        priority: parsed.priority,
        estimatedMinutes: parsed.estimatedMinutes,
      },
    });
    onNotify(`Added "${created.title}" (${parsed.estimatedMinutes}m)`);
  };

  return (
    <section
      aria-label="Task and Triage Inbox"
      className="flex h-full w-full flex-col overflow-y-auto border-r border-[var(--border-hairline)] bg-[var(--bg-canvas)] md:w-[480px] md:shrink-0 lg:w-[540px]"
    >
      <NotionDatabaseView
        compact
        title="Tasks"
        icon={<CheckSquare className="h-5 w-5" strokeWidth={1.6} />}
        items={tasks}
        columns={columns}
        defaultView="table"
        newButtonLabel="New Task"
        inlinePlaceholder="Task title (use !high, !med, ~30m)…"
        emptyHeadline="Inbox zero"
        emptyDescription="Add a task and drag any row onto the 24-hour timeline to block time."
        onCreateItem={handleCreateTask}
        onOpenItem={(task) => {
          if (onRequestSchedule) {
            onRequestSchedule(task);
          } else {
            onNotify(
              `Drag "${task.title || 'Task'}" onto the timeline to schedule (${task.properties.estimatedMinutes ?? 30}m)`,
            );
          }
        }}
        onRowDragStart={(task, e) => {
          e.dataTransfer.setData(
            'application/aether-task',
            JSON.stringify({
              id: task.id,
              title: task.title,
              estimatedMinutes: task.properties.estimatedMinutes ?? 30,
            }),
          );
          e.dataTransfer.effectAllowed = 'move';
        }}
      />
    </section>
  );
}
