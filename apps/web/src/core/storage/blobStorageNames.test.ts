import { describe, expect, it } from 'vitest';
import {
  getBlobDirectoryName,
  getScopedBlobIdbKey,
} from './blobStorageNames';
import { LOCAL_USER_ID } from '@/core/config/identity';

describe('account-scoped blob storage names', () => {
  it('keeps the existing local-only storage names', () => {
    expect(getBlobDirectoryName(LOCAL_USER_ID)).toBe('aether-blobs');
    expect(getScopedBlobIdbKey('image.png', LOCAL_USER_ID)).toBe('image.png');
  });

  it('separates same-key blobs between signed-in accounts', () => {
    expect(getBlobDirectoryName('user-1')).not.toBe(
      getBlobDirectoryName('user-2'),
    );
    expect(getScopedBlobIdbKey('image.png', 'user-1')).not.toBe(
      getScopedBlobIdbKey('image.png', 'user-2'),
    );
  });
});
