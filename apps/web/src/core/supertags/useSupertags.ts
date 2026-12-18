import { useCallback, useEffect, useState } from 'react';
import {
  SupertagPropertyFieldSchema,
  SupertagSchema,
  type Supertag,
  type SupertagPropertyField,
} from '@aether/shared';
import { useDatabase, useObjectMutations } from '@/core/db';

interface RawSupertagRow {
  id: string;
  name: string;
  icon: string;
  color: string;
  schema_properties: string | null;
  created_at: string;
}

const DEFAULT_SUPERTAGS: Array<{
  id: string;
  name: string;
  icon: string;
  color: Supertag['color'];
  schema_properties: SupertagPropertyField[];
}> = [
  {
    id: '00000000-0000-4000-8000-000000000101',
    name: 'book',
    icon: '📖',
    color: 'brown',
    schema_properties: [
      { key: 'author', label: 'Author', type: 'text' },
      { key: 'rating', label: 'Rating', type: 'number' },
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        options: ['Want to Read', 'Reading', 'Finished'],
      },
    ],
  },
  {
    id: '00000000-0000-4000-8000-000000000102',
    name: 'meeting',
    icon: '🤝',
    color: 'blue',
    schema_properties: [
      { key: 'attendees', label: 'Attendees', type: 'text' },
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'outcome', label: 'Outcome', type: 'text' },
    ],
  },
  {
    id: '00000000-0000-4000-8000-000000000103',
    name: 'project',
    icon: '🚀',
    color: 'purple',
    schema_properties: [
      {
        key: 'status',
        label: 'Status',
        type: 'select',
        options: ['Planning', 'Active', 'Shipped'],
      },
      { key: 'due_date', label: 'Due Date', type: 'date' },
      { key: 'lead', label: 'Lead', type: 'text' },
    ],
  },
  {
    id: '00000000-0000-4000-8000-000000000104',
    name: 'idea',
    icon: '💡',
    color: 'yellow',
    schema_properties: [
      {
        key: 'stage',
        label: 'Stage',
        type: 'select',
        options: ['Seed', 'Exploring', 'Ready'],
      },
      {
        key: 'impact',
        label: 'Impact',
        type: 'select',
        options: ['Low', 'Medium', 'High'],
      },
    ],
  },
];

let seededSupertagsOnce = false;

export function useSupertags() {
  const { db, isReady } = useDatabase();
  const { createEdge, updateEdgeMetadata, deleteEdge } = useObjectMutations();
  const [supertags, setSupertags] = useState<Supertag[]>([]);

  useEffect(() => {
    if (!isReady) return;
    const abortController = new AbortController();

    const seedDefaultsIfEmpty = async () => {
      if (seededSupertagsOnce) return;
      seededSupertagsOnce = true;
      try {
        const countRow = await db.getOptional<{ cnt: number }>(
          'SELECT COUNT(*) as cnt FROM supertags',
        );
        if ((countRow?.cnt ?? 0) === 0) {
          const now = new Date().toISOString();
          for (const tag of DEFAULT_SUPERTAGS) {
            await db.execute(
              `INSERT OR IGNORE INTO supertags (id, name, icon, color, schema_properties, created_at)
               VALUES (?, ?, ?, ?, ?, ?)`,
              [
                tag.id,
                tag.name,
                tag.icon,
                tag.color,
                JSON.stringify(tag.schema_properties),
                now,
              ],
            );
          }
        }
      } catch (err) {
        console.error('[useSupertags] seed error:', err);
      }
    };

    const run = async () => {
      await seedDefaultsIfEmpty();
      try {
        for await (const result of db.watch(
          `SELECT id, name, icon, color, schema_properties, created_at
           FROM supertags
           ORDER BY created_at ASC`,
          [],
          { signal: abortController.signal },
        )) {
          const rows = (result.rows?._array ?? []) as RawSupertagRow[];
          const parsed = rows
            .map((row) => {
              let fieldsRaw: unknown[] = [];
              try {
                fieldsRaw = row.schema_properties
                  ? (JSON.parse(row.schema_properties) as unknown[])
                  : [];
              } catch {
                fieldsRaw = [];
              }
              const fields = fieldsRaw
                .map((f) => SupertagPropertyFieldSchema.safeParse(f))
                .filter((r) => r.success)
                .map((r) => r.data);

              const res = SupertagSchema.safeParse({
                id: row.id,
                name: row.name,
                icon: row.icon,
                color: row.color,
                schema_properties: fields,
                created_at: row.created_at,
              });
              return res.success ? res.data : null;
            })
            .filter((s): s is Supertag => s !== null);
          setSupertags(parsed);
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          console.error('[useSupertags] watch error:', err);
        }
      }
    };

    void run();
    return () => abortController.abort();
  }, [db, isReady]);

  const createSupertag = useCallback(
    async (input: {
      name: string;
      icon?: string;
      color?: Supertag['color'];
      schema_properties?: SupertagPropertyField[];
    }): Promise<Supertag> => {
      const normalized = input.name.trim().replace(/^#/, '').toLowerCase();
      const existing = supertags.find((t) => t.name.toLowerCase() === normalized);
      if (existing) return existing;

      const validated = SupertagSchema.parse({
        id: crypto.randomUUID(),
        name: normalized || 'tag',
        icon: input.icon ?? '#',
        color: input.color ?? 'blue',
        schema_properties: input.schema_properties ?? [
          { key: 'status', label: 'Status', type: 'text' },
        ],
        created_at: new Date().toISOString(),
      });

      await db.execute(
        `INSERT INTO supertags (id, name, icon, color, schema_properties, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          validated.id,
          validated.name,
          validated.icon,
          validated.color,
          JSON.stringify(validated.schema_properties),
          validated.created_at,
        ],
      );

      return validated;
    },
    [db, supertags],
  );

  const attachSupertagToObject = useCallback(
    async (
      objectId: string,
      supertagId: string,
      values: Record<string, unknown> = {},
    ): Promise<void> => {
      const existing = await db.getOptional<{ id: string }>(
        `SELECT id FROM edges WHERE source_id = ? AND target_id = ? AND relation_type = 'has_supertag'`,
        [objectId, supertagId],
      );
      if (existing) return;

      await createEdge({
        sourceId: objectId,
        targetId: supertagId,
        relationType: 'has_supertag',
        metadata: { values },
      });
    },
    [db, createEdge],
  );

  const updateSupertagValues = useCallback(
    async (edgeId: string, values: Record<string, unknown>): Promise<void> => {
      await updateEdgeMetadata(edgeId, 'has_supertag', { values });
    },
    [updateEdgeMetadata],
  );

  const detachSupertag = useCallback(
    async (edgeId: string): Promise<void> => {
      await deleteEdge(edgeId);
    },
    [deleteEdge],
  );

  const renameSupertag = useCallback(
    async (id: string, nextName: string): Promise<void> => {
      const clean = nextName.trim().replace(/^#/, '').toLowerCase();
      if (!clean) return;
      await db.execute('UPDATE supertags SET name = ? WHERE id = ?', [clean, id]);
    },
    [db],
  );

  const deleteSupertag = useCallback(
    async (id: string): Promise<void> => {
      await db.execute(
        `DELETE FROM edges WHERE target_id = ? AND relation_type = 'has_supertag'`,
        [id],
      );
      await db.execute('DELETE FROM supertags WHERE id = ?', [id]);
    },
    [db],
  );

  return {
    supertags,
    createSupertag,
    renameSupertag,
    deleteSupertag,
    attachSupertagToObject,
    updateSupertagValues,
    detachSupertag,
  };
}
