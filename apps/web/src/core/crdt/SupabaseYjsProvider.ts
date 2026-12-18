import * as Y from 'yjs';
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import {
  base64ToUint8,
  postgresHexToUint8,
  uint8ToBase64,
  uint8ToPostgresHex,
} from './binaryEncoding';

export const REMOTE_REALTIME_ORIGIN = 'supabase-realtime';
export const CLOUD_SNAPSHOT_ORIGIN = 'supabase-snapshot';
export const TAB_BROADCAST_ORIGIN = 'tab-broadcast';

export type CrdtSyncState = 'local' | 'connecting' | 'live' | 'offline';

interface SyncStep1Payload {
  senderId: string;
  sv: string;
}

interface SyncStep2Payload {
  senderId: string;
  targetId: string;
  update: string;
  sv: string;
}

interface SyncStep3Payload {
  targetId: string;
  update: string;
}

interface YjsUpdatePayload {
  senderId: string;
  update: string;
}

interface AwarenessPayload {
  senderId: string;
  update: string;
}

export interface SupabaseYjsProviderOptions {
  supabase: SupabaseClient;
  userId: string;
  objectId: string;
  doc: Y.Doc;
  awareness: Awareness;
  onStatusChange?: (status: CrdtSyncState) => void;
  snapshotDebounceMs?: number;
  awarenessThrottleMs?: number;
}

export class SupabaseYjsProvider {
  private readonly supabase: SupabaseClient;
  private readonly userId: string;
  private readonly objectId: string;
  private readonly doc: Y.Doc;
  readonly awareness: Awareness;
  private readonly clientId: string;
  private readonly onStatusChange?: (status: CrdtSyncState) => void;
  private readonly snapshotDebounceMs: number;
  private readonly awarenessThrottleMs: number;

  private channel: RealtimeChannel | null = null;
  private snapshotTimer: number | null = null;
  private snapshotRetryTimer: number | null = null;
  private cloudPullRetryTimer: number | null = null;
  private snapshotRetryAttempt = 0;
  private cloudPullRetryAttempt = 0;
  private awarenessTimer: number | null = null;
  private awarenessHeartbeatTimer: number | null = null;
  private pendingAwarenessClients = new Set<number>();
  private hasDirtyCloudState = false;
  private snapshotPushInProgress = false;
  private snapshotPushQueued = false;
  private isDestroyed = false;

  constructor(options: SupabaseYjsProviderOptions) {
    this.supabase = options.supabase;
    this.userId = options.userId;
    this.objectId = options.objectId;
    this.doc = options.doc;
    this.awareness = options.awareness;
    this.clientId = crypto.randomUUID();
    this.onStatusChange = options.onStatusChange;
    this.snapshotDebounceMs = options.snapshotDebounceMs ?? 2500;
    this.awarenessThrottleMs = options.awarenessThrottleMs ?? 50;

    this.doc.on('update', this.handleLocalDocUpdate);
    this.awareness.on('update', this.handleLocalAwarenessUpdate);
    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
    window.addEventListener('beforeunload', this.handleBeforeUnload);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    void this.initialize().catch((error: unknown) => {
      if (this.isDestroyed) return;
      console.error('[Yjs] Cloud initialization failed', error);
      this.onStatusChange?.('offline');
      this.scheduleCloudPullRetry();
    });
  }

  private async initialize(): Promise<void> {
    if (this.isDestroyed) return;
    this.onStatusChange?.(navigator.onLine ? 'connecting' : 'offline');

    const snapshotLoaded = await this.pullCloudSnapshot();
    if (snapshotLoaded) {
      this.hasDirtyCloudState = true;
      await this.pushCloudSnapshot();
    } else if (navigator.onLine) {
      this.scheduleCloudPullRetry();
    }
    if (this.isDestroyed) return;

    const topic = `yjs-doc:${this.userId}:${this.objectId}`;
    const channel = this.supabase.channel(topic, {
      config: {
        broadcast: { self: false, ack: false },
        private: true,
      },
    });

    channel
      .on('broadcast', { event: 'sync-step-1' }, ({ payload }) => {
        this.handleSyncStep1(payload as SyncStep1Payload);
      })
      .on('broadcast', { event: 'sync-step-2' }, ({ payload }) => {
        this.handleSyncStep2(payload as SyncStep2Payload);
      })
      .on('broadcast', { event: 'sync-step-3' }, ({ payload }) => {
        this.handleSyncStep3(payload as SyncStep3Payload);
      })
      .on('broadcast', { event: 'yjs-update' }, ({ payload }) => {
        this.handleRemoteUpdate(payload as YjsUpdatePayload);
      })
      .on('broadcast', { event: 'yjs-awareness' }, ({ payload }) => {
        this.handleRemoteAwareness(payload as AwarenessPayload);
      })
      .subscribe((status) => {
        if (this.isDestroyed) return;

        if (status === 'SUBSCRIBED') {
          this.onStatusChange?.('live');

          // 1. Reconcile document state vector with active peers
          void channel.send({
            type: 'broadcast',
            event: 'sync-step-1',
            payload: {
              senderId: this.clientId,
              sv: uint8ToBase64(Y.encodeStateVector(this.doc)),
            } satisfies SyncStep1Payload,
          });

          // 2. Broadcast local cursor/presence immediately to peers
          this.broadcastAwarenessClients([this.doc.clientID]);

          // 3. Keep local presence alive before y-protocols 30s expiration
          this.startAwarenessHeartbeat();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          this.onStatusChange?.(navigator.onLine ? 'connecting' : 'offline');
        } else if (status === 'CLOSED') {
          this.onStatusChange?.('offline');
        }
      });

    this.channel = channel;
  }

  private handleLocalDocUpdate = (update: Uint8Array, origin: unknown): void => {
    if (this.isDestroyed) return;
    if (origin === REMOTE_REALTIME_ORIGIN || origin === CLOUD_SNAPSHOT_ORIGIN) {
      return;
    }

    if (origin !== TAB_BROADCAST_ORIGIN && this.channel) {
      void this.channel.send({
        type: 'broadcast',
        event: 'yjs-update',
        payload: {
          senderId: this.clientId,
          update: uint8ToBase64(update),
        } satisfies YjsUpdatePayload,
      });
    }

    this.hasDirtyCloudState = true;
    this.scheduleCloudSnapshot();
  };

  private handleLocalAwarenessUpdate = (
    changes: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ): void => {
    if (this.isDestroyed) return;
    if (origin === REMOTE_REALTIME_ORIGIN || origin === TAB_BROADCAST_ORIGIN) {
      return;
    }

    const changedClients = [
      ...changes.added,
      ...changes.updated,
      ...changes.removed,
    ];
    for (const id of changedClients) {
      this.pendingAwarenessClients.add(id);
    }

    if (this.awarenessTimer === null) {
      this.awarenessTimer = window.setTimeout(() => {
        this.awarenessTimer = null;
        const clients = Array.from(this.pendingAwarenessClients);
        this.pendingAwarenessClients.clear();
        this.broadcastAwarenessClients(clients);
      }, this.awarenessThrottleMs);
    }
  };

  private broadcastAwarenessClients(clientIds: number[]): void {
    if (!this.channel || clientIds.length === 0) return;

    const encoded = encodeAwarenessUpdate(this.awareness, clientIds);
    void this.channel.send({
      type: 'broadcast',
      event: 'yjs-awareness',
      payload: {
        senderId: this.clientId,
        update: uint8ToBase64(encoded),
      } satisfies AwarenessPayload,
    });
  }

  private startAwarenessHeartbeat(): void {
    this.stopAwarenessHeartbeat();
    this.awarenessHeartbeatTimer = window.setInterval(() => {
      if (this.awareness.getLocalState() !== null) {
        this.broadcastAwarenessClients([this.doc.clientID]);
      }
    }, 15_000);
  }

  private stopAwarenessHeartbeat(): void {
    if (this.awarenessHeartbeatTimer !== null) {
      window.clearInterval(this.awarenessHeartbeatTimer);
      this.awarenessHeartbeatTimer = null;
    }
  }

  private handleSyncStep1(payload: SyncStep1Payload): void {
    if (!this.channel || payload.senderId === this.clientId) return;

    const remoteSv = base64ToUint8(payload.sv);
    const missingForPeer = Y.encodeStateAsUpdate(this.doc, remoteSv);

    void this.channel.send({
      type: 'broadcast',
      event: 'sync-step-2',
      payload: {
        senderId: this.clientId,
        targetId: payload.senderId,
        update: uint8ToBase64(missingForPeer),
        sv: uint8ToBase64(Y.encodeStateVector(this.doc)),
      } satisfies SyncStep2Payload,
    });

    // Reply with local awareness so the newly joined peer sees our cursor right away
    this.broadcastAwarenessClients([this.doc.clientID]);
  }

  private handleSyncStep2(payload: SyncStep2Payload): void {
    if (!this.channel || payload.targetId !== this.clientId) return;

    const incomingUpdate = base64ToUint8(payload.update);
    if (incomingUpdate.byteLength > 2) {
      Y.applyUpdate(this.doc, incomingUpdate, REMOTE_REALTIME_ORIGIN);
    }

    const remoteSv = base64ToUint8(payload.sv);
    const missingForResponder = Y.encodeStateAsUpdate(this.doc, remoteSv);

    if (missingForResponder.byteLength > 2) {
      void this.channel.send({
        type: 'broadcast',
        event: 'sync-step-3',
        payload: {
          targetId: payload.senderId,
          update: uint8ToBase64(missingForResponder),
        } satisfies SyncStep3Payload,
      });
    }
  }

  private handleSyncStep3(payload: SyncStep3Payload): void {
    if (payload.targetId !== this.clientId) return;

    const incomingUpdate = base64ToUint8(payload.update);
    if (incomingUpdate.byteLength > 2) {
      Y.applyUpdate(this.doc, incomingUpdate, REMOTE_REALTIME_ORIGIN);
    }
  }

  private handleRemoteUpdate(payload: YjsUpdatePayload): void {
    if (payload.senderId === this.clientId) return;
    Y.applyUpdate(this.doc, base64ToUint8(payload.update), REMOTE_REALTIME_ORIGIN);
  }

  private handleRemoteAwareness(payload: AwarenessPayload): void {
    if (payload.senderId === this.clientId) return;
    applyAwarenessUpdate(
      this.awareness,
      base64ToUint8(payload.update),
      REMOTE_REALTIME_ORIGIN,
    );
  }

  private scheduleCloudSnapshot(): void {
    if (this.snapshotTimer !== null) {
      window.clearTimeout(this.snapshotTimer);
    }
    this.snapshotTimer = window.setTimeout(() => {
      this.snapshotTimer = null;
      void this.pushCloudSnapshot();
    }, this.snapshotDebounceMs);
  }

  private async pullCloudSnapshot(): Promise<boolean> {
    if (!navigator.onLine) return false;

    try {
      const { data, error } = await this.supabase
        .from('crdt_documents')
        .select('state_vector')
        .eq('object_id', this.objectId)
        .eq('user_id', this.userId)
        .maybeSingle();
      if (error) throw error;

      if (data?.state_vector) {
        const remoteBytes = postgresHexToUint8(data.state_vector as string);
        if (remoteBytes.byteLength > 2) {
          Y.applyUpdate(this.doc, remoteBytes, CLOUD_SNAPSHOT_ORIGIN);
        }
      }
      return true;
    } catch (error) {
      console.error('[Yjs] Cloud snapshot pull failed', error);
      return false;
    }
  }

  async pushCloudSnapshot(): Promise<void> {
    if (!this.hasDirtyCloudState || !navigator.onLine) return;
    if (this.snapshotPushInProgress) {
      this.snapshotPushQueued = true;
      return;
    }
    this.snapshotPushInProgress = true;

    const fullState = Y.encodeStateAsUpdate(this.doc);
    if (fullState.byteLength <= 2) {
      this.snapshotPushInProgress = false;
      return;
    }

    this.hasDirtyCloudState = false;
    try {
      const { error } = await this.supabase.from('crdt_documents').upsert(
        {
          object_id: this.objectId,
          user_id: this.userId,
          state: uint8ToPostgresHex(fullState),
          state_vector: uint8ToPostgresHex(fullState),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'user_id,object_id' },
      );
      if (error) throw error;
      this.snapshotRetryAttempt = 0;
    } catch (error) {
      this.hasDirtyCloudState = true;
      console.error('[Yjs] Cloud snapshot push failed', error);
      this.scheduleCloudSnapshotRetry();
    } finally {
      this.snapshotPushInProgress = false;
      if (this.snapshotPushQueued) {
        this.snapshotPushQueued = false;
        void this.pushCloudSnapshot();
      }
    }
  }

  private scheduleCloudSnapshotRetry(): void {
    if (this.isDestroyed || !navigator.onLine || this.snapshotRetryTimer !== null) {
      return;
    }
    const delay = Math.min(30_000, 1_000 * 2 ** this.snapshotRetryAttempt);
    this.snapshotRetryAttempt += 1;
    this.snapshotRetryTimer = window.setTimeout(() => {
      this.snapshotRetryTimer = null;
      void this.pushCloudSnapshot();
    }, delay);
  }

  private scheduleCloudPullRetry(): void {
    if (this.isDestroyed || !navigator.onLine || this.cloudPullRetryTimer !== null) {
      return;
    }
    const delay = Math.min(30_000, 1_000 * 2 ** this.cloudPullRetryAttempt);
    this.cloudPullRetryAttempt += 1;
    this.cloudPullRetryTimer = window.setTimeout(() => {
      this.cloudPullRetryTimer = null;
      void this.refreshCloudSnapshot();
    }, delay);
  }

  private async refreshCloudSnapshot(): Promise<void> {
    const snapshotLoaded = await this.pullCloudSnapshot();
    if (!snapshotLoaded) {
      this.scheduleCloudPullRetry();
      return;
    }
    this.cloudPullRetryAttempt = 0;
    this.hasDirtyCloudState = true;
    await this.pushCloudSnapshot();
  }

  private handleOnline = (): void => {
    this.onStatusChange?.('connecting');
    void this.refreshCloudSnapshot();
  };

  private handleOffline = (): void => {
    this.onStatusChange?.('offline');
  };

  private handleBeforeUnload = (): void => {
    removeAwarenessStates(this.awareness, [this.doc.clientID], 'local');
  };

  private handleVisibilityChange = (): void => {
    if (document.visibilityState === 'hidden') {
      void this.pushCloudSnapshot();
    }
  };

  async destroy(): Promise<void> {
    this.isDestroyed = true;
    if (this.snapshotTimer !== null) window.clearTimeout(this.snapshotTimer);
    if (this.snapshotRetryTimer !== null) {
      window.clearTimeout(this.snapshotRetryTimer);
    }
    if (this.cloudPullRetryTimer !== null) {
      window.clearTimeout(this.cloudPullRetryTimer);
    }
    if (this.awarenessTimer !== null) window.clearTimeout(this.awarenessTimer);
    this.stopAwarenessHeartbeat();

    // Broadcast cursor removal before tearing down channel
    removeAwarenessStates(this.awareness, [this.doc.clientID], 'local');
    await this.pushCloudSnapshot();

    this.doc.off('update', this.handleLocalDocUpdate);
    this.awareness.off('update', this.handleLocalAwarenessUpdate);
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
    window.removeEventListener('beforeunload', this.handleBeforeUnload);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    if (this.channel) {
      await this.supabase.removeChannel(this.channel);
      this.channel = null;
    }
  }
}
