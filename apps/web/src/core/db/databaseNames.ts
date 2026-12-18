export function getDatabaseInstanceKey(
  userId: string,
  localOnly: boolean,
): string {
  return localOnly ? 'local-only' : `account:${userId}`;
}

export function getDatabaseFilename(
  userId: string,
  localOnly: boolean,
): string {
  return localOnly
    ? 'aether-os.db'
    : `aether-os-account-${encodeURIComponent(userId)}.db`;
}
