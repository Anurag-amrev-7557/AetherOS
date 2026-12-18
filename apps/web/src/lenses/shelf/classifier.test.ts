import { describe, expect, it } from 'vitest';
import {
  detectCodeLanguage,
  classifyTextPayload,
  createFortyEightHourExpiry,
} from './classifier';

describe('shelf classifier', () => {
  it('detects common code languages', () => {
    expect(detectCodeLanguage('const value = 1')).toBe('typescript');
    expect(detectCodeLanguage('SELECT * FROM users')).toBe('sql');
  });

  it('classifies links and adds a bounded expiry', () => {
    const link = classifyTextPayload('https://example.com/article');
    expect(link.properties.kind).toBe('link');
    expect(Date.parse(createFortyEightHourExpiry())).toBeGreaterThan(Date.now());
  });
});
