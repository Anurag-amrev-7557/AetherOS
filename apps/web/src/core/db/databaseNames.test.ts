import { describe, expect, it } from 'vitest';
import { getDatabaseFilename, getDatabaseInstanceKey } from './databaseNames';

describe('account-scoped database names', () => {
  it('keeps the existing local-only database name', () => {
    expect(getDatabaseFilename('ignored', true)).toBe('aether-os.db');
    expect(getDatabaseInstanceKey('ignored', true)).toBe('local-only');
  });

  it('isolates signed-in accounts in distinct database files', () => {
    expect(getDatabaseFilename('user-1', false)).not.toBe(
      getDatabaseFilename('user-2', false),
    );
    expect(getDatabaseInstanceKey('user-1', false)).not.toBe(
      getDatabaseInstanceKey('user-2', false),
    );
  });
});
