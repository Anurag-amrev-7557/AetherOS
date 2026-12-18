import {
  createContext,
  Fragment,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { SyncStatus } from '@aether/shared';
import { PowerSyncDatabase, WASQLiteVFS } from '@powersync/web';
import type { Session } from '@supabase/supabase-js';
import { getCloudConfig } from './connector';
import { AppSchema } from './schema';
import { SupabaseConnector } from './SupabaseConnector';
import {
  backfillFtsIndex,
  ensureFtsSchema,
  flushSemanticIndexQueue,
} from '@/core/search';
import { flushBlobUploadQueue, setR2AuthToken } from '@/core/storage/r2SyncQueue';
import { setBlobStorageUserId } from '@/core/storage/blobStore';
import { LOCAL_USER_ID } from '@/core/config/identity';
import { getDatabaseFilename, getDatabaseInstanceKey } from './databaseNames';

export interface DatabaseContextValue {
  db: PowerSyncDatabase;
  isReady: boolean;
  syncStatus: SyncStatus;
  userId: string;
  vfsName: string;
  error: Error | null;
  cloudConfigured: boolean;
  connector: SupabaseConnector | null;
  session: Session | null;
}

export const DatabaseContext = createContext<DatabaseContextValue | null>(null);

const databaseInstances = new Map<string, PowerSyncDatabase>();
const databaseInitPromises = new WeakMap<PowerSyncDatabase, Promise<void>>();

function getOrCreateDatabase(
  userId: string,
  localOnly: boolean,
): PowerSyncDatabase {
  const instanceKey = getDatabaseInstanceKey(userId, localOnly);
  const existing = databaseInstances.get(instanceKey);
  if (existing) return existing;

  const dbFilename = getDatabaseFilename(userId, localOnly);
  const db = new PowerSyncDatabase({
    schema: AppSchema,
    database: {
      dbFilename,
      vfs: WASQLiteVFS.OPFSCoopSyncVFS,
    },
  });
  databaseInstances.set(instanceKey, db);
  return db;
}

function initializeDatabase(db: PowerSyncDatabase): Promise<void> {
  let initPromise = databaseInitPromises.get(db);
  if (!initPromise) {
    initPromise = (async () => {
      await db.init();
      await ensureFtsSchema(db);
    })();
    databaseInitPromises.set(db, initPromise);
  }
  return initPromise;
}

export interface DatabaseProviderProps {
  children: ReactNode;
}

export function DatabaseProvider({ children }: DatabaseProviderProps) {
  const cloudConfig = useMemo(() => getCloudConfig(), []);
  const connector = useMemo(
    () =>
      cloudConfig
        ? new SupabaseConnector(
            cloudConfig.supabaseUrl,
            cloudConfig.supabaseAnonKey,
            cloudConfig.powersyncUrl,
          )
        : null,
    [cloudConfig],
  );

  const [error, setError] = useState<Error | null>(null);
  const syncWasBusy = useRef(true);
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(() => !connector);
  const userId = session?.user.id ?? LOCAL_USER_ID;
  const isLocalOnly = session === null;
  const db = useMemo(
    () => getOrCreateDatabase(userId, isLocalOnly),
    [userId, isLocalOnly],
  );
  const [readyDatabase, setReadyDatabase] =
    useState<PowerSyncDatabase | null>(null);
  const isReady = readyDatabase === db && authReady;
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(() =>
    cloudConfig ? (isOnline ? 'syncing' : 'offline') : 'local-only',
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!cloudConfig || !session) {
      setSyncStatus(isOnline ? 'local-only' : 'offline');
    }
  }, [cloudConfig, session, isOnline]);

  // Track Supabase auth session when cloud is configured
  useEffect(() => {
    if (!connector) return;
    let active = true;
    let receivedAuthEvent = false;

    const { data: sub } = connector.client.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (active) {
          receivedAuthEvent = true;
          setSession(nextSession);
          setAuthReady(true);
        }
      },
    );
    void connector.client.auth
      .getSession()
      .then(({ data, error: authError }) => {
        if (!active || receivedAuthEvent) return;
        if (authError) setError(authError);
        setSession(data.session ?? null);
        setAuthReady(true);
      })
      .catch((authError: unknown) => {
        if (!active || receivedAuthEvent) return;
        setError(
          authError instanceof Error
            ? authError
            : new Error(String(authError)),
        );
        setAuthReady(true);
      });

    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [connector]);

  // Keep the database boot independent from authentication state changes.
  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      try {
        if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
          void navigator.storage.persist().catch(() => {});
        }
        await initializeDatabase(db);
        if (cancelled) return;
        setReadyDatabase(db);
        void backfillFtsIndex(db, undefined, userId).catch((err: unknown) => {
          if (!cancelled) {
            setError(err instanceof Error ? err : new Error(String(err)));
          }
        });
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err : new Error(String(err)));
      }
    };

    void boot();

    return () => {
      cancelled = true;
    };
  }, [db, userId]);

  useEffect(() => {
    if (!isReady || !cloudConfig || !session) return;
    syncWasBusy.current = true;
    const unregister = db.registerListener({
      statusChanged: (status) => {
        if (!navigator.onLine) {
          setSyncStatus('offline');
          return;
        }
        const isBusy =
          status.dataFlowStatus.downloading ||
          status.dataFlowStatus.uploading ||
          status.connecting;
        if (isBusy) {
          syncWasBusy.current = true;
          setSyncStatus('syncing');
          return;
        }
        setSyncStatus(status.connected ? 'synced' : 'offline');
        const finishedSync = status.connected && syncWasBusy.current;
        syncWasBusy.current = false;
        if (finishedSync && session.access_token) {
          void flushSemanticIndexQueue(db, session.access_token).catch(
            (flushError: unknown) => {
              console.error('[Search Index] Semantic queue flush failed', flushError);
            },
          );
        }
      },
    });
    return unregister;
  }, [db, isReady, cloudConfig, session]);

  // Connect PowerSync when authenticated & flush R2 uploads on online/auth
  useEffect(() => {
    setBlobStorageUserId(userId);
    setR2AuthToken(session?.access_token, userId);
    if (session?.access_token && isOnline) {
      void flushBlobUploadQueue(session.access_token, userId).catch(
        (flushError: unknown) => {
          console.error('[R2 Sync] Queue flush failed', flushError);
        },
      );
      if (isReady) {
        void flushSemanticIndexQueue(db, session.access_token).catch(
          (flushError: unknown) => {
            console.error('[Search Index] Semantic queue flush failed', flushError);
          },
        );
      }
    }
  }, [db, isReady, session, isOnline, userId]);

  useEffect(() => {
    const onOnline = () => {
      void flushBlobUploadQueue(session?.access_token, userId).catch(
        (flushError: unknown) => {
          console.error('[R2 Sync] Queue flush failed', flushError);
        },
      );
      if (isReady && session?.access_token) {
        void flushSemanticIndexQueue(db, session.access_token).catch(
          (flushError: unknown) => {
            console.error('[Search Index] Semantic queue flush failed', flushError);
          },
        );
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [db, isReady, session, userId]);

  useEffect(() => {
    if (!isReady || !connector) return;
    let active = true;
    if (session) {
      void db.connect(connector).catch((err: unknown) => {
        if (!active) return;
        setSyncStatus('offline');
        setError(err instanceof Error ? err : new Error(String(err)));
      });
    }
    return () => {
      active = false;
      void db.disconnect().catch((err: unknown) => {
        console.error('[PowerSync] Database disconnect failed', err);
      });
    };
  }, [isReady, db, connector, session, setSyncStatus]);

  const value = useMemo<DatabaseContextValue>(
    () => ({
      db,
      isReady,
      syncStatus,
      userId,
      vfsName: WASQLiteVFS.OPFSCoopSyncVFS,
      error,
      cloudConfigured: Boolean(connector),
      connector,
      session,
    }),
    [db, isReady, syncStatus, userId, session, error, connector],
  );

  return (
    <DatabaseContext.Provider value={value}>
      {authReady ? (
        <Fragment key={userId}>{children}</Fragment>
      ) : (
        <div role="status" className="p-6 text-sm text-[var(--text-secondary)]">
          Preparing your workspace…
        </div>
      )}
    </DatabaseContext.Provider>
  );
}
