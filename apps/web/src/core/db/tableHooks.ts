import { useEffect, useState } from 'react';
import { useDatabase } from './context';

export interface TableCounts {
  objects: number;
  edges: number;
  timeBlocks: number;
}

export function useTableCounts(): TableCounts {
  const { db, isReady, userId } = useDatabase();
  const [counts, setCounts] = useState<TableCounts>({
    objects: 0,
    edges: 0,
    timeBlocks: 0,
  });

  useEffect(() => {
    if (!isReady) return;
    const controller = new AbortController();
    void (async () => {
      try {
        for await (const result of db.watch(
          `SELECT
             (SELECT COUNT(*) FROM objects WHERE user_id = ? AND deleted_at IS NULL) AS objects_count,
             (SELECT COUNT(*) FROM edges WHERE user_id = ?) AS edges_count,
             (SELECT COUNT(*) FROM time_blocks WHERE user_id = ?) AS time_blocks_count`,
          [userId, userId, userId],
          { signal: controller.signal },
        )) {
          if (controller.signal.aborted) break;
          const row = result.rows?._array?.[0] as
            | { objects_count?: number; edges_count?: number; time_blocks_count?: number }
            | undefined;
          if (row) {
            setCounts({
              objects: row.objects_count ?? 0,
              edges: row.edges_count ?? 0,
              timeBlocks: row.time_blocks_count ?? 0,
            });
          }
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('[Aether DB] useTableCounts watch error', error);
        }
      }
    })();
    return () => controller.abort();
  }, [db, isReady, userId]);

  return counts;
}
