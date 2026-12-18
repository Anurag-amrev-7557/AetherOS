import {
  enqueueBlobUpload,
  ensureBlobHydratedFromR2,
  deleteBlobFromR2,
} from './r2SyncQueue';
import {
  getBlobDirectoryName,
  getScopedBlobIdbKey,
  LOCAL_USER_ID,
} from './blobStorageNames';

const IDB_NAME = 'aether-blob-store';
const IDB_STORE = 'blobs';
const IDB_VERSION = 1;

const objectUrlCache = new Map<string, string>();
let currentStorageUserId = LOCAL_USER_ID;

export function setBlobStorageUserId(userId: string): void {
  currentStorageUserId = userId;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'application/octet-stream': 'bin',
};

async function computeDeterministicKey(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const hex = hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  const ext = MIME_TO_EXT[blob.type] ?? 'bin';
  return `${hex}.${ext}`;
}

async function getOpfsBlobDir(
  userId: string,
): Promise<FileSystemDirectoryHandle | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.getDirectory) {
    return null;
  }
  try {
    const root = await navigator.storage.getDirectory();
    return await root.getDirectoryHandle(getBlobDirectoryName(userId), {
      create: true,
    });
  } catch {
    return null;
  }
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open IndexedDB blob store'));
  });
}

async function idbPutBlob(key: string, blob: Blob): Promise<void> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).put(blob, key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to store blob in IndexedDB'));
    };
  });
}

async function idbGetBlob(key: string): Promise<Blob | null> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readonly');
    const req = tx.objectStore(IDB_STORE).get(key);
    req.onsuccess = () => {
      db.close();
      const result: unknown = req.result;
      resolve(result instanceof Blob ? result : null);
    };
    req.onerror = () => {
      db.close();
      reject(req.error ?? new Error('Failed to read blob from IndexedDB'));
    };
  });
}

async function idbDeleteBlob(key: string): Promise<void> {
  const db = await openIdb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(IDB_STORE, 'readwrite');
    tx.objectStore(IDB_STORE).delete(key);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to delete blob from IndexedDB'));
    };
  });
}

export async function saveBlobWithKey(
  storageKey: string,
  blob: Blob,
  userId = currentStorageUserId,
): Promise<string> {
  const opfsDir = await getOpfsBlobDir(userId);

  if (opfsDir) {
    try {
      const fileHandle = await opfsDir.getFileHandle(storageKey, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      return storageKey;
    } catch {
      // Fall through to IndexedDB if OPFS writable fails
    }
  }

  await idbPutBlob(getScopedBlobIdbKey(storageKey, userId), blob);
  return storageKey;
}

export async function getLocalBlob(
  storageKey: string,
  userId = currentStorageUserId,
): Promise<Blob | null> {
  const opfsDir = await getOpfsBlobDir(userId);
  if (opfsDir) {
    try {
      const fileHandle = await opfsDir.getFileHandle(storageKey);
      return await fileHandle.getFile();
    } catch {
      // Not in OPFS; check IndexedDB fallback
    }
  }
  return await idbGetBlob(getScopedBlobIdbKey(storageKey, userId));
}

/**
 * Saves a binary Blob to OPFS (with IndexedDB fallback) and returns a deterministic storageKey.
 */
export async function saveBlob(
  blob: Blob,
  userId = currentStorageUserId,
): Promise<string> {
  const storageKey = await computeDeterministicKey(blob);
  await saveBlobWithKey(storageKey, blob, userId);
  enqueueBlobUpload(storageKey, userId);
  return storageKey;
}

/**
 * Resolves a storageKey to an in-memory cached Object URL, reading from OPFS, IndexedDB, or R2.
 */
export async function getBlobUrl(
  storageKey: string,
  userId = currentStorageUserId,
): Promise<string | null> {
  const cacheKey = getScopedBlobIdbKey(storageKey, userId);
  const cached = objectUrlCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  let localBlob = await getLocalBlob(storageKey, userId);
  if (!localBlob) {
    const hydrated = await ensureBlobHydratedFromR2(
      storageKey,
      undefined,
      userId,
    );
    if (hydrated) {
      localBlob = await getLocalBlob(storageKey, userId);
    }
  }

  if (!localBlob) {
    return null;
  }

  const url = URL.createObjectURL(localBlob);
  objectUrlCache.set(cacheKey, url);
  return url;
}

/**
 * Reads a persisted UTF-8 text/HTML blob directly from OPFS or IndexedDB.
 */
export async function getBlobText(
  storageKey: string,
  userId = currentStorageUserId,
): Promise<string | null> {
  const opfsDir = await getOpfsBlobDir(userId);
  if (opfsDir) {
    try {
      const fileHandle = await opfsDir.getFileHandle(storageKey);
      const file = await fileHandle.getFile();
      return await file.text();
    } catch {
      // Fall through to IndexedDB fallback
    }
  }

  const fallbackBlob = await idbGetBlob(
    getScopedBlobIdbKey(storageKey, userId),
  );
  if (!fallbackBlob) {
    return null;
  }
  return await fallbackBlob.text();
}

/**
 * Revokes a cached Object URL without deleting the underlying persisted blob.
 */
export function revokeBlobUrl(
  storageKey: string,
  userId = currentStorageUserId,
): void {
  const cacheKey = getScopedBlobIdbKey(storageKey, userId);
  const cached = objectUrlCache.get(cacheKey);
  if (cached) {
    URL.revokeObjectURL(cached);
    objectUrlCache.delete(cacheKey);
  }
}

/**
 * Revokes all cached Object URLs (useful on unmount/cleanup).
 */
export function revokeAllBlobUrls(): void {
  for (const url of objectUrlCache.values()) {
    URL.revokeObjectURL(url);
  }
  objectUrlCache.clear();
}

/**
 * Deletes a blob from OPFS and IndexedDB and revokes any cached Object URL.
 */
export async function deleteBlob(
  storageKey: string,
  userId = currentStorageUserId,
): Promise<void> {
  revokeBlobUrl(storageKey, userId);

  const errors: unknown[] = [];
  const opfsDir = await getOpfsBlobDir(userId);
  if (opfsDir) {
    try {
      await opfsDir.removeEntry(storageKey);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'NotFoundError')) {
        errors.push(error);
      }
    }
  }

  try {
    await idbDeleteBlob(getScopedBlobIdbKey(storageKey, userId));
  } catch (error) {
    errors.push(error);
  }

  if (errors.length > 0) {
    throw new AggregateError(errors, `Failed to delete local blob "${storageKey}".`);
  }

  void deleteBlobFromR2(storageKey, undefined, userId).catch((error: unknown) => {
    console.error(`[Blob Store] Failed to queue remote deletion for ${storageKey}`, error);
  });
}
