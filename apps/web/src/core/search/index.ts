export {
  ensureFtsSchema,
  buildSafeFtsQuery,
  upsertFtsDocument,
  removeFtsDocument,
  queryLocalFts,
} from './ftsEngine';
export type { SearchableObjectType, LocalFtsHit } from './ftsEngine';

export {
  stripHtmlToPlainText,
  indexSearchableObject,
  reindexVaultBookmarkFromOpfs,
  backfillFtsIndex,
  flushSemanticIndexQueue,
} from './searchIndexer';

export { fuseRankings, useHybridSearch } from './useHybridSearch';
export type { MatchSource, HybridSearchResult } from './useHybridSearch';
