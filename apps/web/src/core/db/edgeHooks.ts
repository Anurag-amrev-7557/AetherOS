import { useEffect, useState } from 'react';
import type { EdgeRelationType, TypedAetherEdge } from '@aether/shared';
import { useDatabase } from './context';
import { hydrateEdgeRow } from './hydration';
import type { EdgeRow } from './schema';

export function useEdges(
  objectId: string,
  direction: 'outgoing' | 'incoming' | 'both' = 'both',
): { data: TypedAetherEdge[]; loading: boolean } {
  const { db, isReady, userId } = useDatabase();
  const [data, setData] = useState<TypedAetherEdge[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isReady || !objectId) return;
    const controller = new AbortController();
    let sql = '';
    let params: string[] = [];
    if (direction === 'outgoing') {
      sql = 'SELECT * FROM edges WHERE user_id = ? AND source_id = ? ORDER BY created_at DESC';
      params = [userId, objectId];
    } else if (direction === 'incoming') {
      sql = 'SELECT * FROM edges WHERE user_id = ? AND target_id = ? ORDER BY created_at DESC';
      params = [userId, objectId];
    } else {
      sql = 'SELECT * FROM edges WHERE user_id = ? AND (source_id = ? OR target_id = ?) ORDER BY created_at DESC';
      params = [userId, objectId, objectId];
    }

    void (async () => {
      try {
        for await (const result of db.watch(sql, params, { signal: controller.signal })) {
          if (controller.signal.aborted) break;
          const rows = (result.rows?._array ?? []) as EdgeRow[];
          setData(rows.map((row) => hydrateEdgeRow(row)).filter((row): row is TypedAetherEdge => row !== null));
          setLoading(false);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('[Aether DB] useEdges watch error', error);
          setLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, [db, isReady, userId, objectId, direction]);

  return { data, loading };
}

export function useEdgesByRelation<R extends EdgeRelationType>(
  relationType: R,
): { data: TypedAetherEdge<R>[]; loading: boolean } {
  const { db, isReady, userId } = useDatabase();
  const [data, setData] = useState<TypedAetherEdge<R>[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isReady) return;
    const controller = new AbortController();
    void (async () => {
      try {
        for await (const result of db.watch(
          'SELECT * FROM edges WHERE user_id = ? AND relation_type = ? ORDER BY created_at ASC',
          [userId, relationType],
          { signal: controller.signal },
        )) {
          if (controller.signal.aborted) break;
          const rows = (result.rows?._array ?? []) as EdgeRow[];
          setData(rows.map((row) => hydrateEdgeRow<R>(row)).filter((row): row is TypedAetherEdge<R> => row !== null && row.relation_type === relationType));
          setLoading(false);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('[Aether DB] useEdgesByRelation watch error', error);
          setLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, [db, isReady, userId, relationType]);

  return { data, loading };
}
