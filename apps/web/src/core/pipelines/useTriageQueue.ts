import { useMemo } from 'react';
import type { TypedAetherObject } from '@aether/shared';
import { useObjects } from '@/core/db';

export type TriageItem =
  | TypedAetherObject<'shelf_item'>
  | TypedAetherObject<'task'>
  | TypedAetherObject<'bookmark'>;

export function useTriageQueue() {
  const { data: allObjects, loading } = useObjects();

  const items = useMemo<TriageItem[]>(() => {
    const queue: TriageItem[] = [];

    for (const obj of allObjects) {
      if (obj.archived) continue;
      if (obj.type === 'shelf_item') {
        if (!obj.pinned) {
          queue.push(obj as TypedAetherObject<'shelf_item'>);
        }
      } else if (obj.type === 'task') {
        const task = obj as TypedAetherObject<'task'>;
        if (task.properties.status === 'inbox') {
          queue.push(task);
        }
      } else if (obj.type === 'bookmark') {
        const bm = obj as TypedAetherObject<'bookmark'>;
        if (bm.properties.readingStatus === 'unread') {
          queue.push(bm);
        }
      }
    }

    return queue.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }, [allObjects]);

  return {
    items,
    count: items.length,
    loading,
  };
}
