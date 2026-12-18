import { useCallback, useMemo, useState } from 'react';

const ITEMS_PER_PAGE = 100;

export function useNotionDatabasePagination<T>(items: T[]) {
  const [visibleCount, setVisibleCount] = useState(ITEMS_PER_PAGE);
  const visibleItems = useMemo(
    () => items.slice(0, visibleCount),
    [items, visibleCount],
  );
  const hasMoreItems = visibleCount < items.length;
  const showMore = useCallback(() => {
    setVisibleCount((count) => Math.min(count + ITEMS_PER_PAGE, items.length));
  }, [items.length]);
  const reset = useCallback(() => setVisibleCount(ITEMS_PER_PAGE), []);

  return { visibleItems, visibleCount, hasMoreItems, showMore, reset };
}
