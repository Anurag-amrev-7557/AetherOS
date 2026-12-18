import {
  AbstractPowerSyncDatabase,
  CrudEntry,
  PowerSyncBackendConnector,
  UpdateType,
} from '@powersync/web';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const JSON_COLUMNS = new Set(['properties', 'metadata']);

function serializeRowForPostgres(
  record: Record<string, unknown>,
  userId: string,
): Record<string, unknown> {
  const payload: Record<string, unknown> = { ...record, user_id: userId };
  for (const col of JSON_COLUMNS) {
    if (typeof payload[col] === 'string') {
      try {
        payload[col] = JSON.parse(payload[col] as string);
      } catch (error) {
        throw new Error(`Invalid JSON in PowerSync ${col} column`, {
          cause: error,
        });
      }
    }
  }
  return payload;
}

export class SupabaseConnector implements PowerSyncBackendConnector {
  readonly client: SupabaseClient;
  private readonly powersyncUrl: string;

  constructor(
    supabaseUrl: string,
    supabaseAnonKey: string,
    powersyncUrl: string,
  ) {
    this.powersyncUrl = powersyncUrl;
    this.client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: true, autoRefreshToken: true },
    });
  }

  async fetchCredentials() {
    const { data, error } = await this.client.auth.getSession();
    if (error || !data.session) {
      throw new Error('No active Supabase session for PowerSync.');
    }
    return {
      endpoint: this.powersyncUrl,
      token: data.session.access_token,
      expiresAt: data.session.expires_at
        ? new Date(data.session.expires_at * 1000)
        : undefined,
    };
  }

  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    const transaction = await database.getNextCrudTransaction();
    if (!transaction) return;

    const { data: sessionData, error: sessionError } =
      await this.client.auth.getSession();
    if (sessionError) throw sessionError;
    const userId = sessionData.session?.user.id;
    if (!userId) {
      throw new Error('Cannot upload PowerSync changes without an active user.');
    }

    try {
      for (const op of transaction.crud) {
        await this.applyOperation(op, userId);
      }
      await transaction.complete();
    } catch (err) {
      console.error('[PowerSync] Upload batch failed, will retry:', err);
      throw err;
    }
  }

  private async applyOperation(op: CrudEntry, userId: string): Promise<void> {
    const table = op.table;

    if (op.op === UpdateType.PUT) {
      const row = serializeRowForPostgres({ id: op.id, ...op.opData }, userId);
      if (table === 'time_blocks') row.sync_origin = 'aether';
      const { error } = await this.client.from(table).upsert(row);
      if (error) throw error;
    } else if (op.op === UpdateType.PATCH) {
      const patch = serializeRowForPostgres({ ...op.opData }, userId);
      if (table === 'time_blocks') patch.sync_origin = 'aether';
      const { error } = await this.client
        .from(table)
        .update(patch)
        .eq('id', op.id)
        .eq('user_id', userId);
      if (error) throw error;
    } else if (op.op === UpdateType.DELETE) {
      const { error } = await this.client
        .from(table)
        .delete()
        .eq('id', op.id)
        .eq('user_id', userId);
      if (error) throw error;
    }
  }
}
