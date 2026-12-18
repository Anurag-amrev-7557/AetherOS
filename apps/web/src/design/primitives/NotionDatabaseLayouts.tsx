import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  Lock,
  Plus,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  CustomPropertyType,
  DatabaseAutomation,
  DatabaseConditionalColor,
  DatabaseLayout,
  DatabaseProperty,
} from '@aether/shared';
import type { FormulaValue } from '@/core/database';
import { EditPropertiesPanel } from './RelationalPropertyPanels';
import type {
  NotionColumnDef,
  NotionPillColor,
  NotionSelectOption,
} from './NotionDatabaseView';

export const PILL_STYLES: Record<NotionPillColor, React.CSSProperties> = {
  gray: { backgroundColor: 'var(--pill-gray-bg)', color: 'var(--pill-gray-fg)' },
  brown: { backgroundColor: 'var(--pill-brown-bg)', color: 'var(--pill-brown-fg)' },
  orange: { backgroundColor: 'var(--pill-orange-bg)', color: 'var(--pill-orange-fg)' },
  yellow: { backgroundColor: 'var(--pill-yellow-bg)', color: 'var(--pill-yellow-fg)' },
  green: { backgroundColor: 'var(--pill-green-bg)', color: 'var(--pill-green-fg)' },
  blue: { backgroundColor: 'var(--pill-blue-bg)', color: 'var(--pill-blue-fg)' },
  purple: { backgroundColor: 'var(--pill-purple-bg)', color: 'var(--pill-purple-fg)' },
  pink: { backgroundColor: 'var(--pill-pink-bg)', color: 'var(--pill-pink-fg)' },
  red: { backgroundColor: 'var(--pill-red-bg)', color: 'var(--pill-red-fg)' },
};

export const TINT_BG_STYLES: Record<NotionPillColor, string> = {
  gray: 'bg-[var(--pill-gray-bg)]/35',
  brown: 'bg-[var(--pill-brown-bg)]/35',
  orange: 'bg-[var(--pill-orange-bg)]/35',
  yellow: 'bg-[var(--pill-yellow-bg)]/35',
  green: 'bg-[var(--pill-green-bg)]/35',
  blue: 'bg-[var(--pill-blue-bg)]/35',
  purple: 'bg-[var(--pill-purple-bg)]/35',
  pink: 'bg-[var(--pill-pink-bg)]/35',
  red: 'bg-[var(--pill-red-bg)]/35',
};

export function resolveSelectOption<T>(
  col: NotionColumnDef<T>,
  rawVal: unknown,
): NotionSelectOption {
  const strVal = String(rawVal ?? '');
  const found = col.options?.find(
    (opt) => opt.value.toLowerCase() === strVal.toLowerCase(),
  );
  return found ?? { value: strVal, label: strVal, color: 'gray' };
}

/* ================= BOARD (KANBAN) LAYOUT ================= */
export function BoardLayout<T extends { id: string }>({
  items,
  columns,
  groupColumn,
  titleColumn,
  getItemIcon,
  onOpenItem,
  onCreateItem,
  locked,
}: {
  items: T[];
  columns: NotionColumnDef<T>[];
  groupColumn: NotionColumnDef<T> | undefined;
  titleColumn: NotionColumnDef<T> | undefined;
  getItemIcon?: (item: T) => React.ReactNode;
  onOpenItem: (item: T) => void;
  onCreateItem?: (title: string) => void | Promise<void>;
  locked: boolean;
}) {
  const [dragOverGroup, setDragOverGroup] = useState<string | null>(null);

  const buckets = useMemo(() => {
    const options = groupColumn?.options ?? [
      { value: 'all', label: 'All Items', color: 'gray' as NotionPillColor },
    ];
    return options.map((opt) => ({
      option: opt,
      rows: groupColumn
        ? items.filter(
            (item) =>
              String(groupColumn.accessor(item) ?? '').toLowerCase() ===
              opt.value.toLowerCase(),
          )
        : items,
    }));
  }, [items, groupColumn]);

  const secondaryCols = columns.filter(
    (c) => c.id !== titleColumn?.id && c.id !== groupColumn?.id,
  );

  return (
    <div className="flex gap-4 overflow-x-auto pt-5 pb-6">
      {buckets.map(({ option, rows }) => (
        <div
          key={option.value}
          onDragOver={(e) => {
            if (!locked && groupColumn?.onUpdate) {
              e.preventDefault();
              setDragOverGroup(option.value);
            }
          }}
          onDragLeave={() => setDragOverGroup(null)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOverGroup(null);
            if (locked || !groupColumn?.onUpdate) return;
            const itemId = e.dataTransfer.getData('application/x-notion-row-id');
            const dropped = items.find((i) => i.id === itemId);
            if (dropped) {
              void groupColumn.onUpdate(dropped, option.value);
            }
          }}
          className={`flex w-[276px] shrink-0 flex-col rounded-[10px] border p-2.5 transition-colors ${
            dragOverGroup === option.value
              ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
              : 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]'
          }`}
        >
          <div className="mb-2.5 flex items-center justify-between px-1">
            <span className="notion-pill" style={PILL_STYLES[option.color]}>
              {option.label}
            </span>
            <span className="tabular-nums text-[12px] text-[var(--text-muted)]">
              {rows.length}
            </span>
          </div>

          <div className="flex flex-col gap-2">
            {rows.map((item) => {
              const titleText = String(titleColumn?.accessor(item) || 'Untitled');
              return (
                <article
                  key={item.id}
                  draggable={!locked && Boolean(groupColumn?.onUpdate)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-notion-row-id', item.id);
                    e.dataTransfer.effectAllowed = 'move';
                  }}
                  onClick={() => onOpenItem(item)}
                  className="cursor-pointer rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 transition-colors hover:bg-[var(--bg-hover)]"
                >
                  <div className="flex items-start gap-2">
                    <span className="mt-0.5 shrink-0 text-[var(--text-secondary)]">
                      {getItemIcon ? (
                        getItemIcon(item)
                      ) : (
                        <FileText className="h-4 w-4" />
                      )}
                    </span>
                    <span className="line-clamp-2 text-[14px] font-medium text-[var(--text-primary)]">
                      {titleText}
                    </span>
                  </div>
                  {secondaryCols.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {secondaryCols.slice(0, 2).map((col) => {
                        const val = col.accessor(item);
                        if (val === null || val === undefined || val === '') return null;
                        if (col.type === 'select') {
                          const opt = resolveSelectOption(col, val);
                          return (
                            <span
                              key={col.id}
                              className="notion-pill"
                              style={PILL_STYLES[opt.color]}
                            >
                              {opt.label}
                            </span>
                          );
                        }
                        return (
                          <span
                            key={col.id}
                            className="text-[12px] text-[var(--text-secondary)]"
                          >
                            {String(val)}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </article>
              );
            })}

            {!locked && onCreateItem && (
              <button
                type="button"
                onClick={() => void onCreateItem(`New ${option.label}`)}
                className="flex h-8 items-center gap-1.5 rounded-[10px] px-2 text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New</span>
              </button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

/* ================= LIST LAYOUT ================= */
export function ListLayout<T extends { id: string }>({
  items,
  columns,
  titleColumn,
  getItemIcon,
  onOpenItem,
}: {
  items: T[];
  columns: NotionColumnDef<T>[];
  titleColumn: NotionColumnDef<T> | undefined;
  getItemIcon?: (item: T) => React.ReactNode;
  onOpenItem: (item: T) => void;
}) {
  const metaCols = columns.filter((c) => c.id !== titleColumn?.id).slice(0, 3);

  return (
    <div className="divide-y divide-[var(--border-hairline)] border-b border-[var(--border-hairline)] pt-2">
      {items.map((item) => {
        const titleText = String(titleColumn?.accessor(item) || 'Untitled');
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onOpenItem(item)}
            className="flex h-[40px] w-full items-center justify-between gap-4 px-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <span className="shrink-0 text-[var(--text-secondary)]">
                {getItemIcon ? getItemIcon(item) : <FileText className="h-4 w-4" />}
              </span>
              <span className="truncate text-[14.5px] font-medium text-[var(--text-primary)]">
                {titleText}
              </span>
            </span>

            <span className="flex shrink-0 items-center gap-2">
              {metaCols.map((col) => {
                const val = col.accessor(item);
                if (val === null || val === undefined || val === '') return null;
                if (col.type === 'select') {
                  const opt = resolveSelectOption(col, val);
                  return (
                    <span
                      key={col.id}
                      className="notion-pill"
                      style={PILL_STYLES[opt.color]}
                    >
                      {opt.label}
                    </span>
                  );
                }
                return (
                  <span
                    key={col.id}
                    className="tabular-nums text-[12.5px] text-[var(--text-secondary)]"
                  >
                    {String(val)}
                  </span>
                );
              })}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/* ================= CALENDAR LAYOUT ================= */
export function CalendarLayout<T extends { id: string }>({
  items,
  dateColumn,
  titleColumn,
  onOpenItem,
  onCreateItem,
  locked,
}: {
  items: T[];
  dateColumn: NotionColumnDef<T> | undefined;
  titleColumn: NotionColumnDef<T> | undefined;
  onOpenItem: (item: T) => void;
  onCreateItem?: (title: string) => void | Promise<void>;
  locked: boolean;
}) {
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });

  const year = cursor.getFullYear();
  const month = cursor.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const itemsByDay = useMemo(() => {
    const map = new Map<string, T[]>();
    for (const item of items) {
      const rawDate = dateColumn ? String(dateColumn.accessor(item) ?? '') : '';
      const isoDay = rawDate.slice(0, 10);
      if (!isoDay) continue;
      const list = map.get(isoDay) ?? [];
      list.push(item);
      map.set(isoDay, list);
    }
    return map;
  }, [items, dateColumn]);

  const cells = Array.from({ length: firstWeekday + daysInMonth }, (_, i) => {
    if (i < firstWeekday) return null;
    const dayNum = i - firstWeekday + 1;
    const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    return { dayNum, dateKey };
  });

  return (
    <div className="pt-4">
      <div className="mb-3 flex items-center justify-between">
        <span className="text-[15px] font-semibold">
          {cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month - 1, 1))}
            className="flex h-7 w-7 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              const now = new Date();
              setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
            }}
            className="h-7 rounded-[10px] border border-[var(--border-hairline)] px-2.5 text-[12.5px] font-medium hover:bg-[var(--bg-hover)]"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setCursor(new Date(year, month + 1, 1))}
            className="flex h-7 w-7 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] hover:bg-[var(--bg-hover)]"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 border-t border-l border-[var(--border-hairline)]">
        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
          <div
            key={d}
            className="border-r border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-1.5 text-[12px] font-medium text-[var(--text-secondary)]"
          >
            {d}
          </div>
        ))}
        {cells.map((cell, idx) => (
          <div
            key={cell ? cell.dateKey : `empty-${idx}`}
            className="group min-h-[92px] border-r border-b border-[var(--border-hairline)] p-1.5"
          >
            {cell && (
              <>
                <div className="mb-1 flex items-center justify-between">
                  <span className="tabular-nums text-[12px] text-[var(--text-secondary)]">
                    {cell.dayNum}
                  </span>
                  {!locked && onCreateItem && (
                    <button
                      type="button"
                      onClick={() => void onCreateItem(`Entry (${cell.dateKey})`)}
                      className="flex h-5 w-5 items-center justify-center rounded-[10px] text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100 hover:bg-[var(--bg-hover)]"
                      aria-label={`Add entry on ${cell.dateKey}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
                <div className="space-y-1">
                  {(itemsByDay.get(cell.dateKey) ?? []).slice(0, 3).map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onOpenItem(item)}
                      className="block w-full truncate rounded-[10px] bg-[var(--accent-soft)] px-1.5 py-0.5 text-left text-[12px] font-medium text-[var(--accent-text)] hover:opacity-85"
                    >
                      {String(titleColumn?.accessor(item) || 'Untitled')}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ================= CHART LAYOUT ================= */
export function ChartLayout<T extends { id: string }>({
  items,
  groupColumn,
}: {
  items: T[];
  groupColumn: NotionColumnDef<T> | undefined;
}) {
  const counts = useMemo(() => {
    const options = groupColumn?.options ?? [];
    if (!groupColumn || options.length === 0) {
      return [{ label: 'Total', count: items.length, color: 'blue' as NotionPillColor }];
    }
    return options.map((opt) => ({
      label: opt.label,
      color: opt.color,
      count: items.filter(
        (item) =>
          String(groupColumn.accessor(item) ?? '').toLowerCase() ===
          opt.value.toLowerCase(),
      ).length,
    }));
  }, [items, groupColumn]);

  const maxCount = Math.max(1, ...counts.map((c) => c.count));

  return (
    <div className="grid grid-cols-1 gap-6 pt-5 md:grid-cols-3">
      <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5">
        <div className="text-[12.5px] font-medium text-[var(--text-secondary)]">
          Total Records
        </div>
        <div className="mt-2 tabular-nums text-[36px] font-bold tracking-tight">
          {items.length}
        </div>
        <div className="mt-1 text-[13px] text-[var(--text-muted)]">
          Grouped by {groupColumn?.label ?? 'All'}
        </div>
      </div>

      <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 md:col-span-2">
        <div className="mb-4 text-[14px] font-semibold">Distribution</div>
        <div className="space-y-3">
          {counts.map((entry) => {
            const pct = Math.round((entry.count / maxCount) * 100);
            return (
              <div key={entry.label} className="space-y-1">
                <div className="flex items-center justify-between text-[13px]">
                  <span className="notion-pill" style={PILL_STYLES[entry.color]}>
                    {entry.label}
                  </span>
                  <span className="tabular-nums font-medium">{entry.count}</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent-primary)] transition-[width] duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ================= FORM LAYOUT ================= */
export function FormLayout({
  title,
  onCreateItem,
  locked,
}: {
  title: string;
  onCreateItem?: (title: string) => void | Promise<void>;
  locked: boolean;
}) {
  const [formTitle, setFormTitle] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !onCreateItem || locked) return;
    await onCreateItem(formTitle.trim());
    setFormTitle('');
    setSubmitted(true);
    window.setTimeout(() => setSubmitted(false), 2000);
  };

  return (
    <div className="mx-auto mt-6 max-w-xl rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-6">
      <h2 className="notion-h2 mb-1">{title} Intake Form</h2>
      <p className="mb-5 text-[14px] text-[var(--text-secondary)]">
        Submit a new entry directly into this database.
      </p>
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-secondary)]">
            Title *
          </label>
          <input
            type="text"
            required
            disabled={locked}
            value={formTitle}
            onChange={(e) => setFormTitle(e.target.value)}
            placeholder="Enter title…"
            className="notion-input w-full"
          />
        </div>
        <div className="flex items-center justify-between">
          <button
            type="submit"
            disabled={locked || !formTitle.trim()}
            className="notion-btn-blue"
          >
            Submit entry
          </button>
          {submitted && (
            <span className="text-[13px] font-medium text-[var(--pill-green-fg)]">
              Saved to {title}
            </span>
          )}
        </div>
      </form>
    </div>
  );
}

/* ================= VIEW SETTINGS RIGHT DRAWER ================= */
export function ViewSettingsDrawer<T>({
  open,
  onClose,
  layout,
  onChangeLayout,
  columns,
  propertyVisibility,
  onToggleColumnVisibility,
  groupByColumnId,
  onChangeGroupBy,
  conditionalColors,
  onAddConditionalColor,
  onRemoveConditionalColor,
  locked,
  onToggleLocked,
  databaseId = 'default',
  customProperties = [],
  automations = [],
  sampleRowProps,
  onCreateProperty,
  onDeleteProperty,
  onOpenAutomations,
}: {
  open: boolean;
  onClose: () => void;
  layout: DatabaseLayout;
  onChangeLayout: (next: DatabaseLayout) => void;
  columns: NotionColumnDef<T>[];
  propertyVisibility: Record<string, boolean>;
  onToggleColumnVisibility: (colId: string) => void;
  groupByColumnId: string | null;
  onChangeGroupBy: (colId: string | null) => void;
  conditionalColors: DatabaseConditionalColor[];
  onAddConditionalColor: (rule: DatabaseConditionalColor) => void;
  onRemoveConditionalColor: (ruleId: string) => void;
  locked: boolean;
  onToggleLocked: () => void;
  databaseId?: string;
  customProperties?: DatabaseProperty[];
  automations?: DatabaseAutomation[];
  sampleRowProps?: Record<string, FormulaValue>;
  onCreateProperty?: (input: {
    name: string;
    type: CustomPropertyType;
    config?: Record<string, unknown>;
  }) => Promise<unknown>;
  onDeleteProperty?: (id: string) => Promise<void>;
  onOpenAutomations?: () => void;
}) {
  const [drawerTab, setDrawerTab] = useState<'view' | 'properties'>('view');
  const selectCols = columns.filter(
    (c) => c.type === 'select' && (c.options?.length ?? 0) > 0,
  );
  const [ruleColId, setRuleColId] = useState(selectCols[0]?.id ?? '');
  const activeRuleCol = selectCols.find((c) => c.id === ruleColId) ?? selectCols[0];
  const [ruleValue, setRuleValue] = useState(
    activeRuleCol?.options?.[0]?.value ?? '',
  );
  const [ruleColor, setRuleColor] = useState<NotionPillColor>('blue');
  const shouldReduceMotion = useReducedMotion();
  const asideRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (asideRef.current && target && !asideRef.current.contains(target)) {
        if (target.closest('button[aria-label="View settings"]')) return;
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  const drawerTransition = shouldReduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 420, damping: 38, mass: 0.9 };

  return (
    <AnimatePresence>
      {open && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-none fixed top-0 right-0 bottom-0 z-40 w-[340px] overflow-hidden"
        >
          <motion.aside
            ref={asideRef}
            aria-label="View settings"
            initial={shouldReduceMotion ? false : { x: '100%', opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { x: '100%', opacity: 0 }}
            transition={drawerTransition}
            style={{ boxShadow: 'var(--shadow-drawer-right)' }}
            className="pointer-events-auto absolute top-0 right-0 bottom-0 flex w-[300px] flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[13.5px] text-[var(--text-primary)] will-change-transform"
          >
      <div className="flex h-[48px] shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-4">
        <span className="font-semibold">View settings</span>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close view settings"
          className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Drawer Sub-tabs: View | Edit properties | Automations */}
      <div className="flex shrink-0 items-center gap-1 border-b border-[var(--border-hairline)] px-3 py-2">
        <button
          type="button"
          onClick={() => setDrawerTab('view')}
          className={`h-7 flex-1 rounded-[10px] px-2 text-[12.5px] font-medium transition-colors ${
            drawerTab === 'view'
              ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          View
        </button>
        <button
          type="button"
          onClick={() => setDrawerTab('properties')}
          className={`h-7 flex-1 rounded-[10px] px-2 text-[12.5px] font-medium transition-colors ${
            drawerTab === 'properties'
              ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
          }`}
        >
          Edit properties
        </button>
        {onOpenAutomations && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAutomations();
            }}
            className="h-7 rounded-[10px] px-2 text-[12.5px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            ⚡ Rules
          </button>
        )}
      </div>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {drawerTab === 'properties' && onCreateProperty && onDeleteProperty ? (
          <EditPropertiesPanel
            databaseId={databaseId}
            customProperties={customProperties}
            automations={automations}
            sampleRowProps={sampleRowProps}
            onCreateProperty={onCreateProperty}
            onDeleteProperty={onDeleteProperty}
          />
        ) : (
          <>
        {/* Layout */}
        <div>
          <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
            Layout
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                'table',
                'board',
                'list',
                'calendar',
                'gallery',
                'chart',
                'form',
              ] as const
            ).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => onChangeLayout(l)}
                className={`h-8 rounded-[10px] border px-2.5 text-left capitalize transition-colors ${
                  layout === l
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                    : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        {/* Property visibility */}
        <div>
          <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
            Property visibility
          </div>
          <div className="space-y-1">
            {columns.map((col) => {
              const visible = propertyVisibility[col.id] !== false;
              const isTitle = col.type === 'title';
              return (
                <button
                  key={col.id}
                  type="button"
                  disabled={isTitle}
                  onClick={() => onToggleColumnVisibility(col.id)}
                  className="flex h-8 w-full items-center justify-between rounded-[10px] px-2 hover:bg-[var(--bg-hover)] disabled:opacity-60"
                >
                  <span>{col.label}</span>
                  {visible ? (
                    <Eye className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  ) : (
                    <EyeOff className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Group by */}
        {selectCols.length > 0 && (
          <div>
            <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
              Group by
            </div>
            <select
              value={groupByColumnId ?? selectCols[0]?.id ?? ''}
              onChange={(e) => onChangeGroupBy(e.target.value || null)}
              className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 text-[13px]"
            >
              {selectCols.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Conditional Color */}
        {selectCols.length > 0 && (
          <div>
            <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
              Conditional color
            </div>
            <div className="space-y-1.5">
              {conditionalColors.map((rule) => (
                <div
                  key={rule.id}
                  className="flex items-center justify-between rounded-[10px] border border-[var(--border-hairline)] px-2 py-1.5"
                >
                  <span className="truncate text-[12.5px]">
                    {rule.columnId} = <strong>{rule.value}</strong>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="notion-pill" style={PILL_STYLES[rule.color]}>
                      {rule.color}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRemoveConditionalColor(rule.id)}
                      aria-label="Remove color rule"
                      className="text-[var(--text-muted)] hover:text-[var(--pill-red-fg)]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}

              <div className="flex flex-col gap-1.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-2">
                <select
                  value={activeRuleCol?.id ?? ''}
                  onChange={(e) => {
                    const nextCol = selectCols.find((c) => c.id === e.target.value);
                    setRuleColId(e.target.value);
                    setRuleValue(nextCol?.options?.[0]?.value ?? '');
                  }}
                  className="h-7 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 text-[12px]"
                >
                  {selectCols.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
                <div className="flex gap-1.5">
                  <select
                    value={ruleValue}
                    onChange={(e) => setRuleValue(e.target.value)}
                    className="h-7 flex-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 text-[12px]"
                  >
                    {(activeRuleCol?.options ?? []).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={ruleColor}
                    onChange={(e) => setRuleColor(e.target.value as NotionPillColor)}
                    className="h-7 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 text-[12px]"
                  >
                    {(
                      ['blue', 'green', 'yellow', 'red', 'purple', 'pink', 'orange', 'gray'] as const
                    ).map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (!activeRuleCol || !ruleValue) return;
                    onAddConditionalColor({
                      id: crypto.randomUUID(),
                      columnId: activeRuleCol.id,
                      value: ruleValue,
                      color: ruleColor,
                    });
                  }}
                  className="h-7 rounded-[10px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                >
                  + Add color rule
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Lock Database */}
        <div className="border-t border-[var(--border-hairline)] pt-3">
          <button
            type="button"
            onClick={onToggleLocked}
            className="flex h-9 w-full items-center justify-between rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
          >
            <span className="flex items-center gap-2">
              {locked ? (
                <Lock className="h-4 w-4 text-[var(--accent-text)]" />
              ) : (
                <Unlock className="h-4 w-4 text-[var(--text-secondary)]" />
              )}
              <span>Lock database</span>
            </span>
            <span className="tabular-nums text-[12px] text-[var(--text-muted)]">
              {locked ? 'Locked' : 'Unlocked'}
            </span>
          </button>
        </div>
          </>
        )}
      </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
