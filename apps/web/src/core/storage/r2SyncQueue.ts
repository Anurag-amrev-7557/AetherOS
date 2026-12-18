import { getLocalBlob, saveBlobWithKey } from './blobStore';
import { LOCAL_USER_ID } from '@/core/config/identity';
import { environment } from '@/core/config/environment';

const PENDING_QUEUE_KEY = 'aether_r2_pending_uploads';
const PENDING_DELETE_QUEUE_KEY = 'aether_r2_pending_deletes';

let latestAccessToken: string | undefined;
let latestUserId = LOCAL_USER_ID;

const flushesInProgress = new Set<string>();
const flushRequested = new Set<string>();
const queuedDuringFlush = new Map<string, Set<string>>();

function queueKey(base: string, userId: string): string {
  return `${base}:${encodeURIComponent(userId)}`;
}

export function setR2AuthToken(
  token: string | undefined,
  userId = LOCAL_USER_ID,
): void {
  latestAccessToken = token;
  latestUserId = userId;
}

function getPendingKeys(userId: string): string[] {
  const raw = localStorage.getItem(queueKey(PENDING_QUEUE_KEY, userId));
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every((key) => typeof key === 'string')) {
    throw new Error('Pending R2 upload queue has an invalid format.');
  }
  return [...new Set(parsed)];
}

function setPendingKeys(userId: string, keys: string[]): void {
  localStorage.setItem(
    queueKey(PENDING_QUEUE_KEY, userId),
    JSON.stringify([...new Set(keys)]),
  );
}

function getPendingDeletes(userId: string): string[] {
  const raw = localStorage.getItem(queueKey(PENDING_DELETE_QUEUE_KEY, userId));
  if (!raw) return [];
  const parsed: unknown = JSON.parse(raw);
  if (!Array.isArray(parsed) || !parsed.every((key) => typeof key === 'string')) {
    throw new Error('Pending R2 delete queue has an invalid format.');
  }
  return [...new Set(parsed)];
}

function setPendingDeletes(userId: string, keys: string[]): void {
  localStorage.setItem(
    queueKey(PENDING_DELETE_QUEUE_KEY, userId),
    JSON.stringify([...new Set(keys)]),
  );
}

export function enqueueBlobUpload(
  storageKey: string,
  userId = latestUserId,
): void {
  try {
    setPendingKeys(userId, [...getPendingKeys(userId), storageKey]);
  } catch (error) {
    console.error('[R2 Sync] Failed to queue blob upload', error);
    return;
  }
  if (flushesInProgress.has(userId)) {
    flushRequested.add(userId);
    const queued = queuedDuringFlush.get(userId) ?? new Set<string>();
    queued.add(storageKey);
    queuedDuringFlush.set(userId, queued);
  }
  void flushBlobUploadQueue(latestAccessToken, userId).catch((error: unknown) => {
    console.error('[R2 Sync] Blob upload queue flush failed', error);
  });
}

export async function flushBlobUploadQueue(
  accessToken: string | undefined = latestAccessToken,
  userId: string = latestUserId,
): Promise<void> {
  if (flushesInProgress.has(userId)) {
    flushRequested.add(userId);
    return;
  }
  flushesInProgress.add(userId);
  try {
  const workerUrl = environment.workerUrl;
  if (!workerUrl || !navigator.onLine || !accessToken) return;

  const pendingDeletes = getPendingDeletes(userId);
  const pendingDeleteSet = new Set(pendingDeletes);
  const queuedUploads = getPendingKeys(userId);
  const pending = queuedUploads.filter((key) => !pendingDeleteSet.has(key));
  const queuedAtStart = new Set(queuedUploads);
  if (pending.length === 0 && pendingDeletes.length === 0) return;

  const remaining: string[] = [];
  const base = workerUrl.replace(/\/$/, '');

  for (const storageKey of pending) {
    try {
      const blob = await getLocalBlob(storageKey, userId);
      if (!blob) {
        remaining.push(storageKey);
        continue;
      }

      const presignRes = await fetch(`${base}/api/storage/presign-upload`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          storageKey,
          contentType: blob.type || 'application/octet-stream',
        }),
      });
      if (!presignRes.ok) throw new Error('Presign upload failed');

      const { uploadUrl } = (await presignRes.json()) as { uploadUrl: string };
      const putRes = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Type': blob.type || 'application/octet-stream' },
        body: blob,
      });
      if (!putRes.ok) throw new Error('R2 PUT failed');
    } catch (error) {
      console.warn(`[R2 Sync] Upload failed for ${storageKey}; it will be retried`, error);
      remaining.push(storageKey);
    }
  }

  const enqueuedWhileFlushing = [
    ...getPendingKeys(userId).filter((key) => !queuedAtStart.has(key)),
    ...(queuedDuringFlush.get(userId) ?? []),
  ];
  queuedDuringFlush.delete(userId);
  setPendingKeys(userId, [...remaining, ...enqueuedWhileFlushing]);

  const remainingDeletes: string[] = [];
  for (const storageKey of pendingDeletes) {
    const res = await fetch(
      `${base}/api/storage/object`,
      {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ storageKey }),
      },
    ).catch((error: unknown) => {
      console.warn(`[R2 Sync] Delete failed for ${storageKey}; it will be retried`, error);
      return null;
    });
    if (!res?.ok) {
      if (res) {
        console.warn(
          `[R2 Sync] Delete failed for ${storageKey} with HTTP ${res.status}; it will be retried`,
        );
      }
      remainingDeletes.push(storageKey);
    }
  }
  setPendingDeletes(userId, remainingDeletes);
  } finally {
    const deferredUploads = queuedDuringFlush.get(userId);
    if (deferredUploads?.size) {
      try {
        setPendingKeys(userId, [
          ...getPendingKeys(userId),
          ...deferredUploads,
        ]);
      } catch (error) {
        console.error('[R2 Sync] Failed to preserve uploads queued during flush', error);
      }
      queuedDuringFlush.delete(userId);
      flushRequested.add(userId);
    }
    flushesInProgress.delete(userId);
    if (flushRequested.delete(userId)) {
      void flushBlobUploadQueue(latestAccessToken, userId).catch(
        (error: unknown) => {
          console.error('[R2 Sync] Follow-up queue flush failed', error);
        },
      );
    }
  }
}

export async function deleteBlobFromR2(
  storageKey: string,
  accessToken: string | undefined = latestAccessToken,
  userId: string = latestUserId,
): Promise<boolean> {
  const workerUrl = environment.workerUrl;
  try {
    setPendingKeys(
      userId,
      getPendingKeys(userId).filter((key) => key !== storageKey),
    );
  } catch (error) {
    console.error('[R2 Sync] Failed to remove upload for deleted blob', error);
  }
  if (flushesInProgress.has(userId)) {
    setPendingDeletes(userId, [...getPendingDeletes(userId), storageKey]);
    flushRequested.add(userId);
    return false;
  }
  if (!workerUrl || !navigator.onLine || !accessToken) {
    setPendingDeletes(userId, [...getPendingDeletes(userId), storageKey]);
    return false;
  }
  try {
    const res = await fetch(`${workerUrl.replace(/\/$/, '')}/api/storage/object`, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ storageKey }),
    });
    if (!res.ok) {
      setPendingDeletes(userId, [...getPendingDeletes(userId), storageKey]);
    }
    return res.ok;
  } catch {
    setPendingDeletes(userId, [...getPendingDeletes(userId), storageKey]);
    return false;
  }
}

export async function ensureBlobHydratedFromR2(
  storageKey: string,
  accessToken: string | undefined = latestAccessToken,
  userId: string = latestUserId,
): Promise<boolean> {
  const existing = await getLocalBlob(storageKey, userId);
  if (existing) return true;

  const workerUrl = environment.workerUrl;
  if (!workerUrl || !navigator.onLine || !accessToken) return false;

  const base = workerUrl.replace(/\/$/, '');
  const res = await fetch(
    `${base}/api/storage/presign-download?storageKey=${encodeURIComponent(storageKey)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok) return false;

  const { downloadUrl } = (await res.json()) as { downloadUrl: string };
  const fileRes = await fetch(downloadUrl);
  if (!fileRes.ok) return false;

  const blob = await fileRes.blob();
  await saveBlobWithKey(storageKey, blob, userId);
  return true;
}
