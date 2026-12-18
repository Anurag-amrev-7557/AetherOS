import { describe, expect, it } from 'vitest';
import { safeLink, webPreview } from './references';

describe('Studio links', () => {
  it('defaults to HTTPS while keeping explicit destinations intact', () => {
    expect(safeLink(' example.com/lesson?ref=book#page ')).toBe(
      'https://example.com/lesson?ref=book#page',
    );
    for (const url of ['mailto:reader@example.com', 'tel:+1234', 'http://localhost:8000']) {
      expect(safeLink(url)).toBe(url);
    }
  });

  it('rejects malformed, credential-bearing and executable URLs', () => {
    for (const url of [
      '',
      'https://',
      'bad link',
      'javascript:alert(1)',
      'data:text/html,test',
      'https://host@fake.test',
    ]) {
      expect(safeLink(url)).toBeNull();
      expect(webPreview(url)).toBeNull();
    }
  });

  it('preserves Drive resource keys and only recognizes valid provider paths', () => {
    expect(webPreview('https://drive.google.com/file/d/demo/view?resourcekey=x')?.src).toBe(
      'https://drive.google.com/thumbnail?id=demo&sz=w1000&resourcekey=x',
    );
    expect(webPreview('https://docs.google.com/document/d/test-id/edit')?.src).toContain(
      'id=test-id',
    );
    expect(webPreview('https://drive.google.com.evil.test/file/d/id/view')).toBeNull();
    expect(webPreview('https://drive.google.com/drive/folders/test')).toBeNull();
  });

  it('recognizes direct media and video thumbnails without fetching pages', () => {
    expect(webPreview('https://youtu.be/abcdefghijk?t=60')?.src).toBe(
      'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',
    );
    expect(webPreview('https://example.com/a.PDF?x=1')?.kind).toBe('pdf');
    expect(webPreview('https://example.com/a.jpg')?.kind).toBe('image');
    expect(webPreview('https://example.com/')).toBeNull();
  });
});
