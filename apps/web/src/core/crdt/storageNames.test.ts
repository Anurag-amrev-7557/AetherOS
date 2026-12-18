import { describe, expect, it } from 'vitest';
import { getYjsDatabaseName, getYjsTabChannelName } from './storageNames';

describe('account-scoped Yjs storage names', () => {
  it('preserves the existing local-only names', () => {
    const localUserId = '00000000-0000-0000-0000-000000000001';

    expect(getYjsDatabaseName('note-1', localUserId)).toBe(
      'aether-yjs-note-1',
    );
    expect(getYjsTabChannelName('note-1', localUserId)).toBe(
      'aether-yjs-tab-note-1',
    );
  });

  it('isolates identical note ids across signed-in accounts', () => {
    const noteId = 'shared-note-id';

    expect(getYjsDatabaseName(noteId, 'user-1')).not.toBe(
      getYjsDatabaseName(noteId, 'user-2'),
    );
    expect(getYjsTabChannelName(noteId, 'user-1')).not.toBe(
      getYjsTabChannelName(noteId, 'user-2'),
    );
  });
});
