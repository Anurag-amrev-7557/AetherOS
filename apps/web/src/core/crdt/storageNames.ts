import { LOCAL_USER_ID } from '@/core/config/identity';

export function getYjsDatabaseName(noteId: string, userId: string): string {
  if (userId === LOCAL_USER_ID) return `aether-yjs-${noteId}`;
  return `aether-yjs-account-${encodeURIComponent(userId)}-${noteId}`;
}

export function getYjsTabChannelName(noteId: string, userId: string): string {
  if (userId === LOCAL_USER_ID) return `aether-yjs-tab-${noteId}`;
  return `aether-yjs-tab-account-${encodeURIComponent(userId)}-${noteId}`;
}
