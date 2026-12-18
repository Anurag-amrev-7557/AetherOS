import type {
  NotionColumnDef,
  NotionSelectOption,
} from './notionDatabaseTypes';

export interface ActiveFilter {
  columnId: string;
  value: string;
}

export interface SortConfig {
  columnId: string;
  direction: 'asc' | 'desc';
}

export function resolveNotionOption<T>(
  column: NotionColumnDef<T>,
  rawValue: unknown,
): NotionSelectOption {
  const value = String(rawValue ?? '');
  return (
    column.options?.find(
      (option) => option.value.toLowerCase() === value.toLowerCase(),
    ) ?? { value, label: value, color: 'gray' }
  );
}

export function getGridTemplateColumns<T>(
  columns: readonly NotionColumnDef<T>[],
): string {
  return columns
    .map((column) => {
      if (column.width) return column.width;
      if (column.type === 'title') return 'minmax(260px, 2.2fr)';
      if (column.type === 'checkbox') return '96px';
      if (column.type === 'number') return '116px';
      if (column.type === 'date') return '144px';
      return 'minmax(148px, 1fr)';
    })
    .join(' ');
}

export function processNotionItems<T>(
  items: readonly T[],
  columns: readonly NotionColumnDef<T>[],
  searchQuery: string,
  activeFilter: ActiveFilter | null,
  sortConfig: SortConfig | null,
): T[] {
  const query = searchQuery.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (activeFilter) {
      const column = columns.find((candidate) => candidate.id === activeFilter.columnId);
      if (column) {
        const raw = column.accessor(item);
        if (Array.isArray(raw)) {
          if (!raw.map(String).includes(activeFilter.value)) return false;
        } else if (String(raw ?? '') !== activeFilter.value) {
          return false;
        }
      }
    }
    if (!query) return true;
    return columns.some((column) => {
      const value = column.accessor(item);
      if (value === null || value === undefined) return false;
      if (Array.isArray(value)) {
        return value.some((entry) => String(entry).toLowerCase().includes(query));
      }
      return String(value).toLowerCase().includes(query);
    });
  });

  if (!sortConfig) return filtered;
  const sortColumn = columns.find((column) => column.id === sortConfig.columnId);
  if (!sortColumn) return filtered;

  return [...filtered].sort((left, right) => {
    const leftValue = sortColumn.sortValue
      ? sortColumn.sortValue(left)
      : sortColumn.accessor(left);
    const rightValue = sortColumn.sortValue
      ? sortColumn.sortValue(right)
      : sortColumn.accessor(right);
    const comparison =
      typeof leftValue === 'number' && typeof rightValue === 'number'
        ? leftValue - rightValue
        : String(leftValue ?? '').localeCompare(
            String(rightValue ?? ''),
            undefined,
            { numeric: true, sensitivity: 'base' },
          );
    return sortConfig.direction === 'asc' ? comparison : -comparison;
  });
}
