import { useEffect, useMemo, useState } from 'react';
import * as Y from 'yjs';
import {
  Awareness,
  applyAwarenessUpdate,
  encodeAwarenessUpdate,
  removeAwarenessStates,
} from 'y-protocols/awareness';
import { IndexeddbPersistence } from 'y-indexeddb';
import {
  getYjsDatabaseName,
  getYjsTabChannelName,
  REMOTE_REALTIME_ORIGIN,
  SupabaseYjsProvider,
  TAB_BROADCAST_ORIGIN,
  type CrdtSyncState,
} from '@/core/crdt';
import { useDatabase } from '@/core/db';

export interface CursorUserIdentity {
  name: string;
  color: string;
}

const CURSOR_PALETTE = [
  '#6E7BF2', // Indigo Accent
  '#34D399', // Emerald
  '#FBBF24', // Amber
  '#F472B6', // Rose
  '#38BDF8', // Sky
  '#A78BFA', // Violet
] as const;

function detectDeviceIdentity(clientId: number): CursorUserIdentity {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = /iPhone|iPad/.test(ua)
    ? 'iOS'
    : /Android/.test(ua)
      ? 'Android'
      : /Mac/.test(ua)
        ? 'Mac'
        : /Win/.test(ua)
          ? 'Windows'
          : 'Linux';

  const shortTag = (clientId % 900) + 100;
  const color = CURSOR_PALETTE[clientId % CURSOR_PALETTE.length] ?? '#6E7BF2';
  return {
    name: `${platform} #${shortTag}`,
    color,
  };
}

type TabChannelMessage =
  | { kind: 'doc'; update: Uint8Array }
  | { kind: 'awareness'; update: Uint8Array }
  | { kind: 'request-awareness' };

const destroyTimers = new WeakMap<Y.Doc, number>();

export interface UseYjsDocumentResult {
  ydoc: Y.Doc;
  awareness: Awareness;
  cursorUser: CursorUserIdentity;
  idbSynced: boolean;
  syncState: CrdtSyncState;
  activePeerCount: number;
}

export function useYjsDocument(noteId: string | null): UseYjsDocumentResult {
  const { connector, session, userId } = useDatabase();
  const { ydoc, awareness, cursorUser } = useMemo(() => {
    const doc = new Y.Doc({ guid: `${userId}:${noteId ?? 'no-note'}` });
    const aw = new Awareness(doc);
    const identity = detectDeviceIdentity(doc.clientID);
    aw.setLocalStateField('user', identity);
    return { ydoc: doc, awareness: aw, cursorUser: identity };
  }, [noteId, userId]);

  const [idbSynced, setIdbSynced] = useState(false);
  const [syncState, setSyncState] = useState<CrdtSyncState>('local');
  const [activePeerCount, setActivePeerCount] = useState(1);

  const supabase = connector?.client ?? null;
  const authUserId = session?.user.id ?? null;

  useEffect(() => {
    const pendingDestroy = destroyTimers.get(ydoc);
    if (pendingDestroy !== undefined) {
      window.clearTimeout(pendingDestroy);
      destroyTimers.delete(ydoc);
    }

    if (!noteId) {
      setIdbSynced(false);
      setSyncState('local');
      setActivePeerCount(1);
      return;
    }

    setIdbSynced(false);

    // 1. IndexedDB local persistence
    const idb = new IndexeddbPersistence(
      getYjsDatabaseName(noteId, userId),
      ydoc,
    );
    idb.once('synced', () => setIdbSynced(true));

    // 2. Same-machine tab sync for both document edits and cursor presence
    const tabChannel =
      typeof BroadcastChannel !== 'undefined'
        ? new BroadcastChannel(getYjsTabChannelName(noteId, userId))
        : null;

    const handleDocForTabs = (update: Uint8Array, origin: unknown) => {
      if (!tabChannel || origin === TAB_BROADCAST_ORIGIN || origin === 'indexeddb') {
        return;
      }
      tabChannel.postMessage({ kind: 'doc', update } satisfies TabChannelMessage);
    };

    const handleAwarenessForTabs = (
      changes: { added: number[]; updated: number[]; removed: number[] },
      origin: unknown,
    ) => {
      const states = awareness.getStates();
      setActivePeerCount(Math.max(1, states.size));

      if (!tabChannel || origin === TAB_BROADCAST_ORIGIN || origin === REMOTE_REALTIME_ORIGIN) {
        return;
      }
      const changed = [...changes.added, ...changes.updated, ...changes.removed];
      if (changed.length > 0) {
        tabChannel.postMessage({
          kind: 'awareness',
          update: encodeAwarenessUpdate(awareness, changed),
        } satisfies TabChannelMessage);
      }
    };

    const handleTabMessage = (event: MessageEvent<TabChannelMessage>) => {
      if (event.data.kind === 'doc') {
        Y.applyUpdate(ydoc, new Uint8Array(event.data.update), TAB_BROADCAST_ORIGIN);
      } else if (event.data.kind === 'awareness') {
        applyAwarenessUpdate(
          awareness,
          new Uint8Array(event.data.update),
          TAB_BROADCAST_ORIGIN,
        );
      } else if (event.data.kind === 'request-awareness' && tabChannel) {
        tabChannel.postMessage({
          kind: 'awareness',
          update: encodeAwarenessUpdate(awareness, [ydoc.clientID]),
        } satisfies TabChannelMessage);
      }
    };

    ydoc.on('update', handleDocForTabs);
    awareness.on('update', handleAwarenessForTabs);
    tabChannel?.addEventListener('message', handleTabMessage);

    // Announce local presence and request existing tabs' presence
    if (tabChannel) {
      tabChannel.postMessage({
        kind: 'awareness',
        update: encodeAwarenessUpdate(awareness, [ydoc.clientID]),
      } satisfies TabChannelMessage);
      tabChannel.postMessage({
        kind: 'request-awareness',
      } satisfies TabChannelMessage);
    }

    const handleBeforeUnload = () => {
      removeAwarenessStates(awareness, [ydoc.clientID], 'local');
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    // 3. Remote device sync over Supabase Realtime + Postgres snapshots
    let remoteProvider: SupabaseYjsProvider | null = null;
    if (supabase && authUserId) {
      remoteProvider = new SupabaseYjsProvider({
        supabase,
        userId: authUserId,
        objectId: noteId,
        doc: ydoc,
        awareness,
        onStatusChange: setSyncState,
      });
    } else {
      setSyncState('local');
    }

    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      removeAwarenessStates(awareness, [ydoc.clientID], 'local');
      ydoc.off('update', handleDocForTabs);
      awareness.off('update', handleAwarenessForTabs);
      tabChannel?.removeEventListener('message', handleTabMessage);
      tabChannel?.close();
      void remoteProvider?.destroy();
      void idb.destroy();
      const pendingDestroy = window.setTimeout(() => {
        destroyTimers.delete(ydoc);
        awareness.destroy();
        ydoc.destroy();
      }, 250);
      destroyTimers.set(ydoc, pendingDestroy);
    };
  }, [ydoc, awareness, noteId, supabase, authUserId, userId]);

  return { ydoc, awareness, cursorUser, idbSynced, syncState, activePeerCount };
}
