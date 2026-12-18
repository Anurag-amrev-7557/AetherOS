import { useEffect, useRef } from 'react';
import type * as Y from 'yjs';
import {
  useEdgesByRelation,
  useObjectMutations,
  useObjects,
} from '@/core/db';
import {
  extractTasksFromYjsFragment,
  setYjsTaskCheckedState,
} from './pipelineEngine';

/**
 * Pipeline 2: Two-Way Doc <-> Task & Graph Sync.
 * Debounced (1200ms) on any Yjs edit in Studio or Today:
 * - Mirrors `- [ ]` task items into SQLite `task` objects linked via `extracted_from` edges.
 * - Mirrors task `status === 'done'` updates from Cockpit/Now back into the Yjs `taskItem`.
 */
export function useDocumentPipelines(params: {
  objectId: string;
  ydoc: Y.Doc;
  enabled?: boolean;
}) {
  const { objectId, ydoc, enabled = true } = params;
  const { data: extractedEdges } = useEdgesByRelation('extracted_from');
  const { data: tasks } = useObjects('task');
  const { createObject, updateObject, createEdge } = useObjectMutations();

  const timerRef = useRef<number | null>(null);
  const syncingRef = useRef(false);
  const lastTaskDoneRef = useRef<Map<string, boolean>>(new Map());

  const myEdgesRef = useRef(extractedEdges);
  myEdgesRef.current = extractedEdges.filter((e) => e.target_id === objectId);

  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  // 1. Doc -> SQLite Tasks (debounced 1200ms on Y.Doc updates)
  useEffect(() => {
    if (!enabled || !objectId) return;

    const syncDocToTasks = async () => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      try {
        const docTasks = extractTasksFromYjsFragment(ydoc);
        const existingEdges = myEdgesRef.current;
        const taskMap = new Map(tasksRef.current.map((t) => [t.id, t]));

        for (const dt of docTasks) {
          const edge = existingEdges.find(
            (e) => e.metadata.docTaskIndex === dt.index,
          );
          const targetStatus = dt.checked ? 'done' : 'inbox';

          if (edge) {
            const existingTask = taskMap.get(edge.source_id);
            if (existingTask) {
              const shouldUpdateTitle = existingTask.title !== dt.title;
              const isDoneInDb = existingTask.properties.status === 'done';
              if (shouldUpdateTitle || isDoneInDb !== dt.checked) {
                lastTaskDoneRef.current.set(existingTask.id, dt.checked);
                await updateObject({
                  id: existingTask.id,
                  type: 'task',
                  title: dt.title,
                  properties: {
                    ...existingTask.properties,
                    status: dt.checked
                      ? 'done'
                      : existingTask.properties.status === 'done'
                        ? 'inbox'
                        : existingTask.properties.status,
                  },
                });
              }
            }
          } else {
            const created = await createObject({
              type: 'task',
              title: dt.title,
              properties: {
                status: targetStatus,
                priority: 'medium',
                estimatedMinutes: 30,
              },
            });
            lastTaskDoneRef.current.set(created.id, dt.checked);
            await createEdge({
              sourceId: created.id,
              targetId: objectId,
              relationType: 'extracted_from',
              metadata: { docTaskIndex: dt.index },
            });
          }
        }
      } finally {
        syncingRef.current = false;
      }
    };

    const handleDocUpdate = (_update: Uint8Array, origin: unknown) => {
      if (origin === 'pipeline-task-sync') return;
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        void syncDocToTasks();
      }, 1200);
    };

    ydoc.on('update', handleDocUpdate);
    return () => {
      ydoc.off('update', handleDocUpdate);
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [enabled, objectId, ydoc, createObject, updateObject, createEdge]);

  // 2. SQLite Tasks -> Doc (only when a task's status genuinely changes in Cockpit/Now)
  useEffect(() => {
    if (!enabled || !objectId || syncingRef.current || timerRef.current !== null) return;
    const myEdges = extractedEdges.filter((e) => e.target_id === objectId);
    if (myEdges.length === 0) return;

    const taskMap = new Map(tasks.map((t) => [t.id, t]));
    for (const edge of myEdges) {
      const task = taskMap.get(edge.source_id);
      if (!task) continue;
      const isDone = task.properties.status === 'done';
      const prevDone = lastTaskDoneRef.current.get(task.id);
      if (prevDone === undefined) {
        lastTaskDoneRef.current.set(task.id, isDone);
        continue;
      }
      if (prevDone !== isDone) {
        lastTaskDoneRef.current.set(task.id, isDone);
        setYjsTaskCheckedState(ydoc, edge.metadata.docTaskIndex, isDone);
      }
    }
  }, [enabled, objectId, ydoc, extractedEdges, tasks]);
}
