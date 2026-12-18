import type { AbstractPowerSyncDatabase } from '@powersync/web';
import {
  AutomationActionSchema,
  DatabaseAutomationSchema,
  type AutomationAction,
  type AutomationTriggerType,
  type DatabaseAutomation,
  type RollupAggregation,
} from '@aether/shared';

export function computeRollupAggregation(
  values: unknown[],
  aggregation: RollupAggregation,
): string | number {
  const total = values.length;
  if (aggregation === 'count_all') return total;

  const nonEmpty = values.filter(
    (v) => v !== null && v !== undefined && v !== '' && v !== false,
  );

  switch (aggregation) {
    case 'count_values':
      return nonEmpty.length;
    case 'count_unique':
      return new Set(nonEmpty.map((v) => JSON.stringify(v))).size;
    case 'count_empty':
      return total - nonEmpty.length;
    case 'percent_empty':
      return total === 0
        ? 0
        : Math.round(((total - nonEmpty.length) / total) * 100);
    case 'percent_not_empty':
      return total === 0 ? 0 : Math.round((nonEmpty.length / total) * 100);
    case 'sum':
      return nonEmpty.reduce<number>((acc, v) => acc + (Number(v) || 0), 0);
    case 'average': {
      if (nonEmpty.length === 0) return 0;
      const sum = nonEmpty.reduce<number>(
        (acc, v) => acc + (Number(v) || 0),
        0,
      );
      return Math.round((sum / nonEmpty.length) * 100) / 100;
    }
    case 'min': {
      const nums = nonEmpty
        .map((v) => Number(v))
        .filter((n) => !Number.isNaN(n));
      return nums.length === 0 ? 0 : Math.min(...nums);
    }
    case 'max': {
      const nums = nonEmpty
        .map((v) => Number(v))
        .filter((n) => !Number.isNaN(n));
      return nums.length === 0 ? 0 : Math.max(...nums);
    }
    case 'show_original':
      return nonEmpty.map((v) => String(v)).join(', ');
  }
}

interface RawAutomationRow {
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

interface RawObjectMiniRow {
  id: string;
  type: string;
  title: string;
  properties: string;
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function runDatabaseAutomations(params: {
  db: AbstractPowerSyncDatabase;
  userId: string;
  databaseId: string;
  triggerType: AutomationTriggerType;
  targetObjectId: string;
  automationId?: string;
  changedPropertyKey?: string;
  newValue?: unknown;
  depth?: number;
}): Promise<number> {
  const depth = params.depth ?? 0;
  if (depth > 2) return 0;

  const rows = await params.db.getAll<RawAutomationRow>(
    `SELECT id, database_id, name, is_enabled, trigger_type, trigger_config, actions, run_count, last_run_at, created_at, updated_at
     FROM database_automations
     WHERE database_id = ? AND trigger_type = ? AND is_enabled = 1`,
    [params.databaseId, params.triggerType],
  );

  let executed = 0;

  for (const row of rows) {
    if (params.automationId && row.id !== params.automationId) {
      continue;
    }

    const actionsRaw = safeParseJson<unknown[]>(row.actions, []);
    const actions: AutomationAction[] = actionsRaw
      .map((a) => AutomationActionSchema.safeParse(a))
      .filter((r) => r.success)
      .map((r) => r.data);

    const parsedAuto = DatabaseAutomationSchema.safeParse({
      id: row.id,
      database_id: row.database_id,
      name: row.name,
      is_enabled: row.is_enabled === 1,
      trigger_type: row.trigger_type,
      trigger_config: safeParseJson<Record<string, unknown>>(
        row.trigger_config,
        {},
      ),
      actions,
      run_count: row.run_count ?? 0,
      last_run_at: row.last_run_at,
      created_at: row.created_at,
      updated_at: row.updated_at,
    });

    if (!parsedAuto.success) continue;
    const auto: DatabaseAutomation = parsedAuto.data;

    if (
      params.triggerType === 'property_edited' &&
      typeof auto.trigger_config.propertyKey === 'string' &&
      auto.trigger_config.propertyKey &&
      params.changedPropertyKey &&
      auto.trigger_config.propertyKey !== params.changedPropertyKey
    ) {
      continue;
    }

    const targetObj = await params.db.getOptional<RawObjectMiniRow>(
      `SELECT id, type, title, properties FROM objects WHERE id = ? AND deleted_at IS NULL`,
      [params.targetObjectId],
    );
    if (!targetObj) continue;

    const nowIso = new Date().toISOString();
    const props = safeParseJson<Record<string, unknown>>(
      targetObj.properties,
      {},
    );

    for (const action of auto.actions) {
      if (action.type === 'set_property') {
        const nextProps = { ...props, [action.propertyKey]: action.value };
        await params.db.execute(
          `UPDATE objects SET properties = ?, updated_at = ? WHERE id = ?`,
          [JSON.stringify(nextProps), nowIso, targetObj.id],
        );
      } else if (action.type === 'create_task') {
        const taskId = crypto.randomUUID();
        const taskTitle = `${action.titleTemplate}: ${targetObj.title || 'Untitled'}`;
        await params.db.execute(
          `INSERT INTO objects (id, user_id, type, title, content, properties, pinned, archived, created_at, updated_at, deleted_at)
           VALUES (?, ?, 'task', ?, '', ?, 0, 0, ?, ?, NULL)`,
          [
            taskId,
            params.userId,
            taskTitle,
            JSON.stringify({
              status: 'inbox',
              priority: action.priority,
              estimatedMinutes: 30,
            }),
            nowIso,
            nowIso,
          ],
        );
        await params.db.execute(
          `INSERT INTO edges (id, user_id, source_id, target_id, relation_type, metadata, created_at)
           VALUES (?, ?, ?, ?, 'db_relation', ?, ?)`,
          [
            crypto.randomUUID(),
            params.userId,
            targetObj.id,
            taskId,
            JSON.stringify({ propertyId: auto.id }),
            nowIso,
          ],
        );
      } else if (action.type === 'create_notification') {
        await params.db.execute(
          `INSERT INTO inbox_notifications (id, kind, object_id, title, body, is_read, created_at)
           VALUES (?, 'automation', ?, ?, ?, 0, ?)`,
          [
            crypto.randomUUID(),
            targetObj.id,
            action.title || auto.name,
            action.body || `Triggered on "${targetObj.title || 'Untitled'}"`,
            nowIso,
          ],
        );
      }
    }

    await params.db.execute(
      `UPDATE database_automations SET run_count = COALESCE(run_count, 0) + 1, last_run_at = ?, updated_at = ? WHERE id = ?`,
      [nowIso, nowIso, auto.id],
    );
    executed += 1;
  }

  return executed;
}
