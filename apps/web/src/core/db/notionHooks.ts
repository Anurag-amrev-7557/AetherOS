import { useCallback, useEffect, useState } from 'react';
import {
  AutomationActionSchema,
  CustomPropertyTypeSchema,
  DatabaseAutomationSchema,
  DatabaseConditionalColorSchema,
  DatabaseFilterGroupSchema,
  DatabaseLayoutSchema,
  DatabasePropertySchema,
  DatabaseSortRuleSchema,
  DatabaseTemplateSchema,
  DatabaseViewSchema,
  InboxNotificationKindSchema,
  InboxNotificationSchema,
  PageVersionSchema,
  type AutomationAction,
  type AutomationTriggerType,
  type CustomPropertyType,
  type DatabaseAutomation,
  type DatabaseConditionalColor,
  type DatabaseFilterGroup,
  type DatabaseLayout,
  type DatabaseProperty,
  type DatabaseSortRule,
  type DatabaseTemplate,
  type DatabaseView,
  type InboxNotification,
  type InboxNotificationKind,
  type PageVersion,
} from '@aether/shared';
import { useDatabase } from './hooks';

interface RawDatabaseViewRow {
  id: string;
  database_id: string;
  name: string;
  layout: string;
  property_visibility: string | null;
  filters: string | null;
  sorts: string | null;
  group_by: string | null;
  conditional_colors: string | null;
  position: number | null;
  updated_at: string;
}

interface RawDatabaseTemplateRow {
  id: string;
  database_id: string;
  title: string;
  icon: string | null;
  default_properties: string | null;
  body_markdown: string | null;
  created_at: string;
}

interface RawPageVersionRow {
  id: string;
  object_id: string;
  title: string;
  yjs_snapshot_base64: string;
  created_at: string;
}

interface RawInboxNotificationRow {
  id: string;
  kind: string;
  object_id: string | null;
  title: string;
  body: string;
  is_read: number;
  created_at: string;
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function parseDatabaseViewRow(row: RawDatabaseViewRow): DatabaseView | null {
  const layoutResult = DatabaseLayoutSchema.safeParse(row.layout);
  const visibility = safeJsonParse<Record<string, boolean>>(
    row.property_visibility,
    {},
  );
  const filtersParsed = DatabaseFilterGroupSchema.safeParse(
    safeJsonParse(row.filters, { conjunction: 'and', rules: [] }),
  );
  const sortsParsed = safeJsonParse<unknown[]>(row.sorts, [])
    .map((s) => DatabaseSortRuleSchema.safeParse(s))
    .filter((r) => r.success)
    .map((r) => r.data);
  const colorsParsed = safeJsonParse<unknown[]>(row.conditional_colors, [])
    .map((c) => DatabaseConditionalColorSchema.safeParse(c))
    .filter((r) => r.success)
    .map((r) => r.data);

  const candidate = {
    id: row.id,
    database_id: row.database_id,
    name: row.name,
    layout: layoutResult.success ? layoutResult.data : 'table',
    property_visibility: visibility,
    filters: filtersParsed.success
      ? filtersParsed.data
      : { conjunction: 'and' as const, rules: [] },
    sorts: sortsParsed,
    group_by: row.group_by || null,
    conditional_colors: colorsParsed,
    position: row.position ?? 0,
    updated_at: row.updated_at,
  };

  const validated = DatabaseViewSchema.safeParse(candidate);
  return validated.success ? validated.data : null;
}

export interface SaveDatabaseViewInput {
  id?: string;
  database_id: string;
  name: string;
  layout: DatabaseLayout;
  property_visibility?: Record<string, boolean>;
  filters?: DatabaseFilterGroup;
  sorts?: DatabaseSortRule[];
  group_by?: string | null;
  conditional_colors?: DatabaseConditionalColor[];
  position?: number;
}

export function useDatabaseViews(databaseId: string) {
  const { db, isReady } = useDatabase();
  const [views, setViews] = useState<DatabaseView[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isReady || !databaseId) return;
    const abortController = new AbortController();

    const run = async () => {
      try {
        for await (const result of db.watch(
          'SELECT * FROM database_views WHERE database_id = ? ORDER BY position ASC, updated_at ASC',
          [databaseId],
          { signal: abortController.signal },
        )) {
          const rows = (result.rows?._array ?? []) as RawDatabaseViewRow[];
          const parsed = rows
            .map(parseDatabaseViewRow)
            .filter((v): v is DatabaseView => v !== null);
          setViews(parsed);
          setLoading(false);
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          console.error('[useDatabaseViews] watch error:', err);
          setLoading(false);
        }
      }
    };

    void run();
    return () => abortController.abort();
  }, [db, isReady, databaseId]);

  const saveDatabaseView = useCallback(
    async (input: SaveDatabaseViewInput): Promise<DatabaseView> => {
      const id = input.id ?? crypto.randomUUID();
      const now = new Date().toISOString();
      const validated = DatabaseViewSchema.parse({
        id,
        database_id: input.database_id,
        name: input.name,
        layout: input.layout,
        property_visibility: input.property_visibility ?? {},
        filters: input.filters ?? { conjunction: 'and', rules: [] },
        sorts: input.sorts ?? [],
        group_by: input.group_by ?? null,
        conditional_colors: input.conditional_colors ?? [],
        position: input.position ?? 0,
        updated_at: now,
      });

      const existing = await db.getOptional<{ id: string }>(
        'SELECT id FROM database_views WHERE id = ?',
        [validated.id],
      );

      if (existing) {
        await db.execute(
          `UPDATE database_views
           SET name = ?, layout = ?, property_visibility = ?, filters = ?, sorts = ?, group_by = ?, conditional_colors = ?, position = ?, updated_at = ?
           WHERE id = ?`,
          [
            validated.name,
            validated.layout,
            JSON.stringify(validated.property_visibility),
            JSON.stringify(validated.filters),
            JSON.stringify(validated.sorts),
            validated.group_by,
            JSON.stringify(validated.conditional_colors),
            validated.position,
            validated.updated_at,
            validated.id,
          ],
        );
      } else {
        await db.execute(
          `INSERT INTO database_views (
            id, database_id, name, layout, property_visibility, filters, sorts, group_by, conditional_colors, position, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            validated.id,
            validated.database_id,
            validated.name,
            validated.layout,
            JSON.stringify(validated.property_visibility),
            JSON.stringify(validated.filters),
            JSON.stringify(validated.sorts),
            validated.group_by,
            JSON.stringify(validated.conditional_colors),
            validated.position,
            validated.updated_at,
          ],
        );
      }

      return validated;
    },
    [db],
  );

  const deleteDatabaseView = useCallback(
    async (viewId: string): Promise<void> => {
      await db.execute('DELETE FROM database_views WHERE id = ?', [viewId]);
    },
    [db],
  );

  return {
    views,
    loading,
    saveDatabaseView,
    deleteDatabaseView,
  };
}

export interface CreateDatabaseTemplateInput {
  database_id: string;
  title: string;
  icon?: string;
  default_properties?: Record<string, unknown>;
  body_markdown?: string;
}

export function useDatabaseTemplates(databaseId: string) {
  const { db, isReady } = useDatabase();
  const [templates, setTemplates] = useState<DatabaseTemplate[]>([]);

  useEffect(() => {
    if (!isReady || !databaseId) return;
    const abortController = new AbortController();

    const run = async () => {
      try {
        for await (const result of db.watch(
          'SELECT * FROM database_templates WHERE database_id = ? ORDER BY created_at DESC',
          [databaseId],
          { signal: abortController.signal },
        )) {
          const rows = (result.rows?._array ?? []) as RawDatabaseTemplateRow[];
          const parsed = rows
            .map((row) => {
              const res = DatabaseTemplateSchema.safeParse({
                id: row.id,
                database_id: row.database_id,
                title: row.title,
                icon: row.icon ?? undefined,
                default_properties: safeJsonParse<Record<string, unknown>>(
                  row.default_properties,
                  {},
                ),
                body_markdown: row.body_markdown ?? '',
                created_at: row.created_at,
              });
              return res.success ? res.data : null;
            })
            .filter((t): t is DatabaseTemplate => t !== null);
          setTemplates(parsed);
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          console.error('[useDatabaseTemplates] watch error:', err);
        }
      }
    };

    void run();
    return () => abortController.abort();
  }, [db, isReady, databaseId]);

  const createDatabaseTemplate = useCallback(
    async (input: CreateDatabaseTemplateInput): Promise<DatabaseTemplate> => {
      const validated = DatabaseTemplateSchema.parse({
        id: crypto.randomUUID(),
        database_id: input.database_id,
        title: input.title.trim() || 'Untitled Template',
        icon: input.icon,
        default_properties: input.default_properties ?? {},
        body_markdown: input.body_markdown ?? '',
        created_at: new Date().toISOString(),
      });

      await db.execute(
        `INSERT INTO database_templates (
          id, database_id, title, icon, default_properties, body_markdown, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          validated.id,
          validated.database_id,
          validated.title,
          validated.icon ?? null,
          JSON.stringify(validated.default_properties),
          validated.body_markdown,
          validated.created_at,
        ],
      );

      return validated;
    },
    [db],
  );

  const deleteDatabaseTemplate = useCallback(
    async (templateId: string): Promise<void> => {
      await db.execute('DELETE FROM database_templates WHERE id = ?', [
        templateId,
      ]);
    },
    [db],
  );

  return {
    templates,
    createDatabaseTemplate,
    deleteDatabaseTemplate,
  };
}

export function usePageVersions(objectId: string | null) {
  const { db, isReady } = useDatabase();
  const [versions, setVersions] = useState<PageVersion[]>([]);

  useEffect(() => {
    if (!isReady || !objectId) {
      setVersions([]);
      return;
    }
    const abortController = new AbortController();

    const run = async () => {
      try {
        for await (const result of db.watch(
          'SELECT * FROM page_versions WHERE object_id = ? ORDER BY created_at DESC LIMIT 30',
          [objectId],
          { signal: abortController.signal },
        )) {
          const rows = (result.rows?._array ?? []) as RawPageVersionRow[];
          const parsed = rows
            .map((row) => {
              const res = PageVersionSchema.safeParse(row);
              return res.success ? res.data : null;
            })
            .filter((v): v is PageVersion => v !== null);
          setVersions(parsed);
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          console.error('[usePageVersions] watch error:', err);
        }
      }
    };

    void run();
    return () => abortController.abort();
  }, [db, isReady, objectId]);

  const createPageVersion = useCallback(
    async (params: {
      objectId: string;
      title: string;
      yjsSnapshotBase64: string;
    }): Promise<PageVersion> => {
      const validated = PageVersionSchema.parse({
        id: crypto.randomUUID(),
        object_id: params.objectId,
        title: params.title || 'Untitled',
        yjs_snapshot_base64: params.yjsSnapshotBase64,
        created_at: new Date().toISOString(),
      });

      await db.execute(
        `INSERT INTO page_versions (id, object_id, title, yjs_snapshot_base64, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [
          validated.id,
          validated.object_id,
          validated.title,
          validated.yjs_snapshot_base64,
          validated.created_at,
        ],
      );

      return validated;
    },
    [db],
  );

  return {
    versions,
    createPageVersion,
  };
}

export function useInboxNotifications() {
  const { db, isReady } = useDatabase();
  const [notifications, setNotifications] = useState<InboxNotification[]>([]);

  useEffect(() => {
    if (!isReady) return;
    const abortController = new AbortController();

    const run = async () => {
      try {
        for await (const result of db.watch(
          'SELECT * FROM inbox_notifications ORDER BY created_at DESC LIMIT 60',
          [],
          { signal: abortController.signal },
        )) {
          const rows = (result.rows?._array ?? []) as RawInboxNotificationRow[];
          const parsed = rows
            .map((row) => {
              const kindParsed = InboxNotificationKindSchema.safeParse(row.kind);
              const res = InboxNotificationSchema.safeParse({
                id: row.id,
                kind: kindParsed.success ? kindParsed.data : 'automation',
                object_id: row.object_id,
                title: row.title,
                body: row.body,
                is_read: Boolean(row.is_read),
                created_at: row.created_at,
              });
              return res.success ? res.data : null;
            })
            .filter((n): n is InboxNotification => n !== null);
          setNotifications(parsed);
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          console.error('[useInboxNotifications] watch error:', err);
        }
      }
    };

    void run();
    return () => abortController.abort();
  }, [db, isReady]);

  const createNotification = useCallback(
    async (params: {
      kind: InboxNotificationKind;
      objectId?: string | null;
      title: string;
      body: string;
    }): Promise<InboxNotification> => {
      const validated = InboxNotificationSchema.parse({
        id: crypto.randomUUID(),
        kind: params.kind,
        object_id: params.objectId ?? null,
        title: params.title,
        body: params.body,
        is_read: false,
        created_at: new Date().toISOString(),
      });

      await db.execute(
        `INSERT INTO inbox_notifications (id, kind, object_id, title, body, is_read, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          validated.id,
          validated.kind,
          validated.object_id ?? null,
          validated.title,
          validated.body,
          0,
          validated.created_at,
        ],
      );

      return validated;
    },
    [db],
  );

  const markNotificationRead = useCallback(
    async (id: string, isRead = true): Promise<void> => {
      await db.execute(
        'UPDATE inbox_notifications SET is_read = ? WHERE id = ?',
        [isRead ? 1 : 0, id],
      );
    },
    [db],
  );

  const markAllNotificationsRead = useCallback(async (): Promise<void> => {
    await db.execute('UPDATE inbox_notifications SET is_read = 1 WHERE is_read = 0');
  }, [db]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  return {
    notifications,
    unreadCount,
    createNotification,
    markNotificationRead,
    markAllNotificationsRead,
  };
}

interface RawDatabasePropertyRow {
  id: string;
  database_id: string;
  name: string;
  type: string;
  config: string | null;
  position: number | null;
  created_at: string;
  updated_at: string;
}

export function useDatabaseProperties(databaseId: string) {
  const { db, isReady } = useDatabase();
  const [properties, setProperties] = useState<DatabaseProperty[]>([]);

  useEffect(() => {
    if (!isReady || !databaseId) return;
    const abortController = new AbortController();

    const run = async () => {
      try {
        for await (const result of db.watch(
          `SELECT id, database_id, name, type, config, position, created_at, updated_at
           FROM database_properties
           WHERE database_id = ?
           ORDER BY position ASC, created_at ASC`,
          [databaseId],
          { signal: abortController.signal },
        )) {
          const rows = (result.rows?._array ?? []) as RawDatabasePropertyRow[];
          const parsed = rows
            .map((row) => {
              const typeRes = CustomPropertyTypeSchema.safeParse(row.type);
              if (!typeRes.success) return null;
              const check = DatabasePropertySchema.safeParse({
                id: row.id,
                database_id: row.database_id,
                name: row.name,
                type: typeRes.data,
                config: safeJsonParse<Record<string, unknown>>(row.config, {}),
                position: row.position ?? 0,
                created_at: row.created_at,
                updated_at: row.updated_at,
              });
              return check.success ? check.data : null;
            })
            .filter((p): p is DatabaseProperty => p !== null);
          setProperties(parsed);
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          console.error('[useDatabaseProperties] watch error:', err);
        }
      }
    };

    void run();
    return () => abortController.abort();
  }, [db, isReady, databaseId]);

  const createProperty = useCallback(
    async (input: {
      name: string;
      type: CustomPropertyType;
      config?: Record<string, unknown>;
    }): Promise<DatabaseProperty> => {
      const now = new Date().toISOString();
      const validated = DatabasePropertySchema.parse({
        id: crypto.randomUUID(),
        database_id: databaseId,
        name: input.name.trim() || 'Property',
        type: input.type,
        config: input.config ?? {},
        position: properties.length,
        created_at: now,
        updated_at: now,
      });

      await db.execute(
        `INSERT INTO database_properties (id, database_id, name, type, config, position, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          validated.id,
          validated.database_id,
          validated.name,
          validated.type,
          JSON.stringify(validated.config),
          validated.position,
          validated.created_at,
          validated.updated_at,
        ],
      );

      // Two-way relation mirror property on target database
      if (
        validated.type === 'relation' &&
        validated.config.twoWay !== false &&
        typeof validated.config.targetDatabaseId === 'string' &&
        validated.config.targetDatabaseId &&
        validated.config.targetDatabaseId !== databaseId
      ) {
        const reverseId = crypto.randomUUID();
        const reverseName =
          typeof validated.config.reversePropertyName === 'string' &&
          validated.config.reversePropertyName.trim()
            ? validated.config.reversePropertyName.trim()
            : `Related (${databaseId})`;
        await db.execute(
          `INSERT INTO database_properties (id, database_id, name, type, config, position, created_at, updated_at)
           VALUES (?, ?, ?, 'relation', ?, 99, ?, ?)`,
          [
            reverseId,
            validated.config.targetDatabaseId,
            reverseName,
            JSON.stringify({
              targetDatabaseId: databaseId,
              twoWay: true,
              reversePropertyId: validated.id,
            }),
            now,
            now,
          ],
        );
      }

      return validated;
    },
    [db, databaseId, properties.length],
  );

  const updateProperty = useCallback(
    async (
      id: string,
      patch: {
        name?: string;
        config?: Record<string, unknown>;
        position?: number;
      },
    ): Promise<void> => {
      const existing = properties.find((p) => p.id === id);
      if (!existing) return;
      const now = new Date().toISOString();
      const nextName = patch.name !== undefined ? patch.name : existing.name;
      const nextConfig = patch.config !== undefined ? patch.config : existing.config;
      const nextPos = patch.position !== undefined ? patch.position : existing.position;

      await db.execute(
        `UPDATE database_properties
         SET name = ?, config = ?, position = ?, updated_at = ?
         WHERE id = ?`,
        [nextName, JSON.stringify(nextConfig), nextPos, now, id],
      );
    },
    [db, properties],
  );

  const deleteProperty = useCallback(
    async (id: string): Promise<void> => {
      await db.execute('DELETE FROM database_properties WHERE id = ?', [id]);
    },
    [db],
  );

  return {
    properties,
    createProperty,
    updateProperty,
    deleteProperty,
  };
}

interface RawDatabaseAutomationRow {
  id: string;
  database_id: string;
  name: string;
  is_enabled: number;
  trigger_type: string;
  trigger_config: string | null;
  actions: string | null;
  run_count: number | null;
  last_run_at: string | null;
  created_at: string;
  updated_at: string;
}

export function useDatabaseAutomations(databaseId: string) {
  const { db, isReady } = useDatabase();
  const [automations, setAutomations] = useState<DatabaseAutomation[]>([]);

  useEffect(() => {
    if (!isReady || !databaseId) return;
    const abortController = new AbortController();

    const run = async () => {
      try {
        for await (const result of db.watch(
          `SELECT id, database_id, name, is_enabled, trigger_type, trigger_config, actions, run_count, last_run_at, created_at, updated_at
           FROM database_automations
           WHERE database_id = ?
           ORDER BY created_at DESC`,
          [databaseId],
          { signal: abortController.signal },
        )) {
          const rows = (result.rows?._array ?? []) as RawDatabaseAutomationRow[];
          const parsed = rows
            .map((row) => {
              const actions = safeJsonParse<unknown[]>(row.actions, [])
                .map((a) => AutomationActionSchema.safeParse(a))
                .filter((r) => r.success)
                .map((r) => r.data);
              const check = DatabaseAutomationSchema.safeParse({
                id: row.id,
                database_id: row.database_id,
                name: row.name,
                is_enabled: row.is_enabled === 1,
                trigger_type: row.trigger_type,
                trigger_config: safeJsonParse<Record<string, unknown>>(
                  row.trigger_config,
                  {},
                ),
                actions,
                run_count: row.run_count ?? 0,
                last_run_at: row.last_run_at,
                created_at: row.created_at,
                updated_at: row.updated_at,
              });
              return check.success ? check.data : null;
            })
            .filter((a): a is DatabaseAutomation => a !== null);
          setAutomations(parsed);
        }
      } catch (err) {
        if (!abortController.signal.aborted) {
          console.error('[useDatabaseAutomations] watch error:', err);
        }
      }
    };

    void run();
    return () => abortController.abort();
  }, [db, isReady, databaseId]);

  const createAutomation = useCallback(
    async (input: {
      name: string;
      trigger_type: AutomationTriggerType;
      trigger_config?: Record<string, unknown>;
      actions: AutomationAction[];
    }): Promise<DatabaseAutomation> => {
      const now = new Date().toISOString();
      const validated = DatabaseAutomationSchema.parse({
        id: crypto.randomUUID(),
        database_id: databaseId,
        name: input.name.trim() || 'Untitled automation',
        is_enabled: true,
        trigger_type: input.trigger_type,
        trigger_config: input.trigger_config ?? {},
        actions: input.actions,
        run_count: 0,
        last_run_at: null,
        created_at: now,
        updated_at: now,
      });

      await db.execute(
        `INSERT INTO database_automations (id, database_id, name, is_enabled, trigger_type, trigger_config, actions, run_count, last_run_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          validated.id,
          validated.database_id,
          validated.name,
          1,
          validated.trigger_type,
          JSON.stringify(validated.trigger_config),
          JSON.stringify(validated.actions),
          0,
          null,
          validated.created_at,
          validated.updated_at,
        ],
      );

      return validated;
    },
    [db, databaseId],
  );

  const toggleAutomation = useCallback(
    async (id: string, isEnabled: boolean): Promise<void> => {
      await db.execute(
        `UPDATE database_automations SET is_enabled = ?, updated_at = ? WHERE id = ?`,
        [isEnabled ? 1 : 0, new Date().toISOString(), id],
      );
    },
    [db],
  );

  const deleteAutomation = useCallback(
    async (id: string): Promise<void> => {
      await db.execute('DELETE FROM database_automations WHERE id = ?', [id]);
    },
    [db],
  );

  return {
    automations,
    createAutomation,
    toggleAutomation,
    deleteAutomation,
  };
}
