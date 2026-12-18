import type React from 'react';

export type NotionPillColor =
  | 'gray'
  | 'brown'
  | 'orange'
  | 'yellow'
  | 'green'
  | 'blue'
  | 'purple'
  | 'pink'
  | 'red';

export interface NotionSelectOption {
  value: string;
  label: string;
  color: NotionPillColor;
}

export type NotionColumnType =
  | 'title'
  | 'select'
  | 'multi_select'
  | 'date'
  | 'url'
  | 'number'
  | 'text'
  | 'checkbox'
  | 'custom';

export interface NotionColumnDef<T> {
  id: string;
  label: string;
  type: NotionColumnType;
  width?: string;
  sortable?: boolean;
  filterable?: boolean;
  options?: NotionSelectOption[];
  accessor: (item: T) => unknown;
  sortValue?: (item: T) => string | number;
  renderCustom?: (item: T) => React.ReactNode;
  onUpdate?: (item: T, nextValue: unknown) => void | Promise<void>;
}

export type DatabaseViewMode = 'table' | 'gallery';

export interface NotionDatabaseViewProps<T extends { id: string }> {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  items: T[];
  columns: NotionColumnDef<T>[];
  defaultView?: DatabaseViewMode;
  newButtonLabel?: string;
  inlinePlaceholder?: string;
  emptyHeadline?: string;
  emptyDescription?: string;
  compact?: boolean;
  renderGalleryPreview?: (item: T) => React.ReactNode;
  getItemIcon?: (item: T) => React.ReactNode;
  onOpenItem: (item: T) => void;
  onCreateItem?: (title: string) => void | Promise<void>;
  onRowDragStart?: (item: T, e: React.DragEvent<HTMLElement>) => void;
  toolbarPrefixSlot?: React.ReactNode;
}
