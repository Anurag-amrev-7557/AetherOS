export interface NotionDatabasePaginationProps {
  total: number;
  visibleCount: number;
  onShowMore: () => void;
}

export function NotionDatabasePagination({
  total,
  visibleCount,
  onShowMore,
}: NotionDatabasePaginationProps) {
  const remaining = total - visibleCount;
  if (remaining <= 0) return null;

  const nextCount = Math.min(100, remaining);
  return (
    <button
      type="button"
      onClick={onShowMore}
      className="w-full border-b border-[var(--border-hairline)] px-3 py-3 text-left text-[length:var(--text-caption)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
    >
      Show {nextCount} more
      <span className="ml-1">
        ({visibleCount} of {total} shown)
      </span>
    </button>
  );
}
