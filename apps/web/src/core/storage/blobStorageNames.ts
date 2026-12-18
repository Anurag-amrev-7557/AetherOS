import { LOCAL_USER_ID } from '@/core/config/identity';

export { LOCAL_USER_ID };

export function getBlobDirectoryName(userId: string): string {
  return userId === LOCAL_USER_ID
    ? 'aether-blobs'
    : `aether-blobs-account-${encodeURIComponent(userId)}`;
}

export function getScopedBlobIdbKey(
  storageKey: string,
  userId: string,
): string {
  return userId === LOCAL_USER_ID
    ? storageKey
    : `${userId}:${storageKey}`;
}
