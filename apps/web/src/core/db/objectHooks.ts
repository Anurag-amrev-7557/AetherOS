import { useEffect, useState } from 'react';
import type { ObjectType, TypedAetherObject } from '@aether/shared';
import { useDatabase } from './context';
import { hydrateObjectRow } from './hydration';
import type { ObjectRow } from './schema';

export interface UseObjectsOptions {
  includeArchived?: boolean;
  pinnedOnly?: boolean;
  searchQuery?: string;
}

export function useObjects<T extends ObjectType = ObjectType>(
  type?: T,
  options: UseObjectsOptions = {},
): { data: TypedAetherObject<T>[]; loading: boolean } {
  const { db, isReady, userId } = useDatabase();
  const [data, setData] = useState<TypedAetherObject<T>[]>([]);
  const [loading, setLoading] = useState(true);
  const includeArchived = options.includeArchived ?? false;
  const pinnedOnly = options.pinnedOnly ?? false;
  const searchQuery = options.searchQuery?.trim() ?? '';

  useEffect(() => {
    if (!isReady) return;
    const controller = new AbortController();
    const conditions = ['user_id = ?', 'deleted_at IS NULL'];
    const params: (string | number)[] = [userId];
    if (type) {
      conditions.push('type = ?');
      params.push(type);
    }
    if (!includeArchived) conditions.push('archived = 0');
    if (pinnedOnly) conditions.push('pinned = 1');
    if (searchQuery) {
      conditions.push('(title LIKE ? OR content LIKE ?)');
      params.push(`%${searchQuery}%`, `%${searchQuery}%`);
    }
    const sql = `SELECT * FROM objects WHERE ${conditions.join(' AND ')} ORDER BY pinned DESC, updated_at DESC`;

    void (async () => {
      try {
        for await (const result of db.watch(sql, params, { signal: controller.signal })) {
          if (controller.signal.aborted) break;
          const rows = (result.rows?._array ?? []) as ObjectRow[];
          setData(rows.map((row) => hydrateObjectRow<T>(row)).filter((row): row is TypedAetherObject<T> => row !== null));
          setLoading(false);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('[Aether DB] useObjects watch error', error);
          setLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, [db, isReady, userId, type, includeArchived, pinnedOnly, searchQuery]);

  return { data, loading };
}

export function useObjectById(id: string | null): {
  data: TypedAetherObject | null;
  loading: boolean;
} {
  const { db, isReady, userId } = useDatabase();
  const [data, setData] = useState<TypedAetherObject | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isReady) return;
    if (!id) {
      setData(null);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    void (async () => {
      try {
        for await (const result of db.watch(
          'SELECT * FROM objects WHERE id = ? AND user_id = ? AND deleted_at IS NULL LIMIT 1',
          [id, userId],
          { signal: controller.signal },
        )) {
          if (controller.signal.aborted) break;
          const row = (result.rows?._array?.[0] ?? null) as ObjectRow | null;
          setData(row ? hydrateObjectRow(row) : null);
          setLoading(false);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('[Aether DB] useObjectById watch error', error);
          setLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, [db, isReady, id, userId]);

  return { data, loading };
}

export function useTrashedObjects(): {
  data: TypedAetherObject[];
  loading: boolean;
} {
  const { db, isReady, userId } = useDatabase();
  const [data, setData] = useState<TypedAetherObject[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isReady) return;
    const controller = new AbortController();
    void (async () => {
      try {
        for await (const result of db.watch(
          'SELECT * FROM objects WHERE user_id = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC',
          [userId],
          { signal: controller.signal },
        )) {
          if (controller.signal.aborted) break;
          const rows = (result.rows?._array ?? []) as ObjectRow[];
          setData(
            rows
              .map((row) => hydrateObjectRow(row))
              .filter((row): row is TypedAetherObject => row !== null),
          );
          setLoading(false);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('[Aether DB] useTrashedObjects watch error', error);
          setLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, [db, isReady, userId]);

  return { data, loading };
}
