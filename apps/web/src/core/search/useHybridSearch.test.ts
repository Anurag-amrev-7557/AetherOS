import { describe, expect, it } from 'vitest';
import { fuseRankings } from './useHybridSearch';

describe('fuseRankings', () => {
  it('classifies exact and semantic-only matches', () => {
    const local = [
      {
        objectId: 'note-1',
        objectType: 'note' as const,
        title: '',
        snippet: 'local',
        bm25Rank: -1,
      },
    ];
    const semantic = [
      {
        object_id: 'note-1',
        object_type: 'note' as const,
        chunk_text: 'semantic',
        similarity: 0.9,
      },
      {
        object_id: 'note-2',
        object_type: 'bookmark' as const,
        chunk_text: 'cloud only',
        similarity: 0.8,
      },
    ];

    const results = fuseRankings(local, semantic, new Map([
      ['note-1', 'Fallback Title'],
      ['note-2', 'Bookmark Title'],
    ]));

    expect(results.find((item) => item.objectId === 'note-1')?.matchSource).toBe('hybrid');
    expect(results.find((item) => item.objectId === 'note-2')?.matchSource).toBe('semantic');
  });
});
