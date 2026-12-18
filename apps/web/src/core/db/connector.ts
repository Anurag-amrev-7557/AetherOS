import type {
  AbstractPowerSyncDatabase,
  PowerSyncBackendConnector,
  PowerSyncCredentials,
} from '@powersync/web';
import { environment } from '@/core/config/environment';

export interface CloudConfig {
  powersyncUrl: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

export function getCloudConfig(): CloudConfig | null {
  const powersyncUrl = environment.powersyncUrl;
  const supabaseUrl = environment.supabaseUrl;
  const supabaseAnonKey = environment.supabaseAnonKey ?? '';

  if (!powersyncUrl || !supabaseUrl) {
    return null;
  }

  return {
    powersyncUrl,
    supabaseUrl,
    supabaseAnonKey,
  };
}

/**
 * PowerSync connector used only when cloud environment variables are configured.
 */
export class AetherPowerSyncConnector implements PowerSyncBackendConnector {
  private readonly config: CloudConfig;

  constructor(config: CloudConfig) {
    this.config = config;
  }

  async fetchCredentials(): Promise<PowerSyncCredentials | null> {
    return {
      endpoint: this.config.powersyncUrl,
      token: this.config.supabaseAnonKey,
    };
  }

  async uploadData(database: AbstractPowerSyncDatabase): Promise<void> {
    const transaction = await database.getNextCrudTransaction();
    if (!transaction) {
      return;
    }

    try {
      // Phase 2+ will dispatch CRUD batches to Supabase REST/RPC when authenticated.
      await transaction.complete();
    } catch (error) {
      console.error('[Aether DB] Failed to upload CRUD transaction', error);
      throw error;
    }
  }
}
