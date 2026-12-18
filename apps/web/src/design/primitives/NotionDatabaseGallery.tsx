import type React from 'react';
import { FileText, Plus } from 'lucide-react';
import type { NotionColumnDef } from './notionDatabaseTypes';
import { NOTION_PILL_STYLES } from './notionDatabaseStyles';
import { NotionDatabasePagination } from './NotionDatabasePagination';
import { resolveNotionOption } from './notionDatabaseUtils';

export interface NotionDatabaseGalleryProps<T extends { id: string }> {
  items: T[];
  columns: NotionColumnDef<T>[];
  compact: boolean;
  renderPreview?: (item: T) => React.ReactNode;
  getItemIcon?: (item: T) => React.ReactNode;
  onOpenItem: (item: T) => void;
  onRowDragStart?: (item: T, event: React.DragEvent<HTMLElement>) => void;
  onCreateItem?: () => void;
  newButtonLabel: string;
  total: number;
  visibleCount: number;
  onShowMore: () => void;
}

export function NotionDatabaseGallery<T extends { id: string }>({
  items,
  columns,
  compact,
  renderPreview,
  getItemIcon,
  onOpenItem,
  onRowDragStart,
  onCreateItem,
  newButtonLabel,
  total,
  visibleCount,
  onShowMore,
}: NotionDatabaseGalleryProps<T>) {
  const titleColumn = columns.find((column) => column.type === 'title') ?? columns[0];
  const secondaryColumns = columns.filter(
    (column) => column.id !== titleColumn?.id,
  );

  return (
    <div
      className={`pt-5 grid gap-4 ${
        compact
          ? 'grid-cols-1'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
      }`}
    >
      {items.map((item) => {
        const titleText = String(titleColumn?.accessor(item) || 'Untitled');
        return (
          <article
            key={item.id}
            role="button"
            tabIndex={0}
            aria-label={titleText}
            draggable={Boolean(onRowDragStart)}
            onDragStart={
              onRowDragStart ? (event) => onRowDragStart(item, event) : undefined
            }
            onClick={() => onOpenItem(item)}
            onKeyDown={(event) => {
              if (event.target !== event.currentTarget) return;
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onOpenItem(item);
              }
            }}
            className="group rounded-[12px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] overflow-hidden flex flex-col cursor-pointer transition-colors duration-150"
          >
            {renderPreview && (
              <div className="h-32 w-full bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] overflow-hidden">
                {renderPreview(item)}
              </div>
            )}

            <div className="p-4 flex-1 flex flex-col justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 shrink-0 text-[var(--text-secondary)]">
                  {getItemIcon ? (
                    getItemIcon(item)
                  ) : (
                    <FileText className="w-4 h-4 text-[var(--text-secondary)]" />
                  )}
                </span>
                <h3 className="text-[length:var(--text-ui)] font-semibold text-[var(--text-primary)] line-clamp-2 leading-snug">
                  {titleText}
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {secondaryColumns.slice(0, 4).map((column) => {
                  const value = column.accessor(item);
                  if (value === null || value === undefined || value === '') {
                    return null;
                  }
                  if (column.type === 'select') {
                    const option = resolveNotionOption(column, value);
                    return (
                      <span
                        key={column.id}
                        className="notion-pill"
                        style={NOTION_PILL_STYLES[option.color]}
                      >
                        {option.label}
                      </span>
                    );
                  }
                  if (column.type === 'multi_select' && Array.isArray(value)) {
                    return value.slice(0, 2).map((tag) => {
                      const option = resolveNotionOption(column, tag);
                      return (
                        <span
                          key={`${column.id}-${String(tag)}`}
                          className="notion-pill"
                          style={NOTION_PILL_STYLES[option.color]}
                        >
                          {option.label}
                        </span>
                      );
                    });
                  }
                  if (column.type === 'date' || column.type === 'text') {
                    return (
                      <span
                        key={column.id}
                        className="text-[length:var(--text-caption)] text-[var(--text-secondary)] truncate max-w-[160px]"
                      >
                        {String(value)}
                      </span>
                    );
                  }
                  return null;
                })}
              </div>
            </div>
          </article>
        );
      })}

      {onCreateItem && (
        <button
          type="button"
          onClick={onCreateItem}
          className="min-h-[140px] rounded-[12px] border border-dashed border-[var(--border-strong)] hover:bg-[var(--bg-hover)] p-5 flex items-center justify-center gap-2 text-[length:var(--text-ui)] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>{newButtonLabel}</span>
        </button>
      )}
      <NotionDatabasePagination
        total={total}
        visibleCount={visibleCount}
        onShowMore={onShowMore}
      />
    </div>
  );
}
