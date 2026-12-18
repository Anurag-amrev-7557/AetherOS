import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  BarChart3,
  Calendar,
  Check,
  CheckSquare,
  ChevronDown,
  CircleDot,
  ClipboardList,
  FileText,
  Hash,
  Kanban,
  LayoutGrid,
  Link2,
  List,
  ListFilter,
  Lock,
  Maximize2,
  Plus,
  Search,
  SlidersHorizontal,
  Table2,
  Tags,
  Trash2,
  Type,
  X,
  Zap,
} from 'lucide-react';
import type {
  DatabaseConditionalColor,
  DatabaseFilterGroup,
  DatabaseFilterOperator,
  DatabaseLayout,
  DatabaseSortRule,
  DatabaseView,
  RollupAggregation,
  TypedAetherEdge,
  TypedAetherObject,
} from '@aether/shared';
import {
  useDatabase,
  useDatabaseAutomations,
  useDatabaseProperties,
  useDatabaseTemplates,
  useDatabaseViews,
  useEdgesByRelation,
  useObjectMutations,
  useObjects,
} from '@/core/db';
import {
  computeRollupAggregation,
  evaluateNotionFormula,
  runDatabaseAutomations,
  type FormulaValue,
} from '@/core/database';
import {
  AutomationsPopover,
  RelationCellPicker,
} from './RelationalPropertyPanels';
import {
  BoardLayout,
  CalendarLayout,
  ChartLayout,
  FormLayout,
  ListLayout,
  PILL_STYLES,
  TINT_BG_STYLES,
  ViewSettingsDrawer,
} from './NotionDatabaseLayouts';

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
  /** CSS Grid track size, e.g. "minmax(260px, 2.2fr)" or "150px" */
  width?: string;
  sortable?: boolean;
  filterable?: boolean;
  /** Color & label definitions for 'select' and 'multi_select' pills */
  options?: NotionSelectOption[];
  accessor: (item: T) => unknown;
  sortValue?: (item: T) => string | number;
  renderCustom?: (item: T) => React.ReactNode;
  /** Optional inline mutation handler for 'select' or 'checkbox' cells */
  onUpdate?: (item: T, nextValue: unknown) => void | Promise<void>;
}

export type DatabaseViewMode = DatabaseLayout;

export interface NotionDatabaseViewProps<T extends { id: string }> {
  databaseId?: string;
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
  /** Compact mode for split-screen panes like The Cockpit */
  compact?: boolean;
  /** Optional gallery card preview renderer (e.g. cover image or excerpt) */
  renderGalleryPreview?: (item: T) => React.ReactNode;
  /** Optional icon per row in Title column and Gallery card */
  getItemIcon?: (item: T) => React.ReactNode;
  onOpenItem: (item: T) => void;
  onCreateItem?: (title: string) => void | Promise<void>;
  /** Optional drag handler for Table rows and Gallery cards */
  onRowDragStart?: (item: T, e: React.DragEvent<HTMLElement>) => void;
  /** Extra right-side toolbar slot (e.g. URL quick-archive input in Vault) */
  toolbarPrefixSlot?: React.ReactNode;
}

type CalculateMode = 'none' | 'count' | 'sum' | 'average' | 'percent_checked';

const LAYOUT_ICON: Record<DatabaseLayout, typeof Table2> = {
  table: Table2,
  board: Kanban,
  list: List,
  calendar: Calendar,
  gallery: LayoutGrid,
  chart: BarChart3,
  form: ClipboardList,
};

function ColumnTypeIcon({ type }: { type: NotionColumnType }) {
  const iconProps = { className: 'w-3.5 h-3.5 text-[var(--text-secondary)] shrink-0' };
  switch (type) {
    case 'title':
      return <Type {...iconProps} />;
    case 'select':
      return <CircleDot {...iconProps} />;
    case 'multi_select':
      return <Tags {...iconProps} />;
    case 'date':
      return <Calendar {...iconProps} />;
    case 'url':
      return <Link2 {...iconProps} />;
    case 'number':
      return <Hash {...iconProps} />;
    case 'checkbox':
      return <CheckSquare {...iconProps} />;
    default:
      return <FileText {...iconProps} />;
  }
}

export function NotionDatabaseView<T extends { id: string }>({
  databaseId,
  title,
  description,
  icon,
  items,
  columns,
  defaultView = 'table',
  newButtonLabel = 'New',
  inlinePlaceholder = 'Type a name and press Enter…',
  emptyHeadline = 'No entries yet',
  emptyDescription = 'Create your first page or entry to start organizing your workspace.',
  compact = false,
  renderGalleryPreview,
  getItemIcon,
  onOpenItem,
  onCreateItem,
  onRowDragStart,
  toolbarPrefixSlot,
}: NotionDatabaseViewProps<T>) {
  const resolvedDbId = useMemo(
    () => databaseId ?? title.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    [databaseId, title],
  );

  const { db, userId } = useDatabase();
  const { views: savedViews, saveDatabaseView } = useDatabaseViews(resolvedDbId);
  const { templates, createDatabaseTemplate, deleteDatabaseTemplate } =
    useDatabaseTemplates(resolvedDbId);
  const {
    properties: customProperties,
    createProperty,
    deleteProperty,
  } = useDatabaseProperties(resolvedDbId);
  const {
    automations,
    createAutomation,
    toggleAutomation,
    deleteAutomation,
  } = useDatabaseAutomations(resolvedDbId);
  const { data: relationEdges } = useEdgesByRelation('db_relation');
  const { data: allObjects } = useObjects();
  const { updateObject, createEdge, deleteEdge } = useObjectMutations();
  const [automationsOpen, setAutomationsOpen] = useState(false);
  const [ranButtonKey, setRanButtonKey] = useState<string | null>(null);
  const [activeRowIndex, setActiveRowIndex] = useState<number | null>(null);
  const [quickPeekItemId, setQuickPeekItemId] = useState<string | null>(null);
  const quickPeekAsideRef = useRef<HTMLElement | null>(null);

  const [activeViewId, setActiveViewId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<DatabaseViewMode>(defaultView);
  const [propertyVisibility, setPropertyVisibility] = useState<
    Record<string, boolean>
  >({});
  const [filterGroup, setFilterGroup] = useState<DatabaseFilterGroup>({
    conjunction: 'and',
    rules: [],
  });
  const [sortRules, setSortRules] = useState<DatabaseSortRule[]>([]);
  const [groupByColId, setGroupByColId] = useState<string | null>(null);
  const [conditionalColors, setConditionalColors] = useState<
    DatabaseConditionalColor[]
  >([]);
  const [locked, setLocked] = useState(false);

  const [addViewOpen, setAddViewOpen] = useState(false);
  const [newViewName, setNewViewName] = useState('');
  const [newViewLayout, setNewViewLayout] = useState<DatabaseLayout>('board');

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  // Popovers & Drawers
  const [filterBarOpen, setFilterBarOpen] = useState(false);
  const [filterSearch, setFilterSearch] = useState('');
  const [sortPopoverOpen, setSortPopoverOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [newTemplateTitle, setNewTemplateTitle] = useState('');

  // Inline "+ New" creation state
  const [isCreatingInline, setIsCreatingInline] = useState(false);
  const [inlineTitle, setInlineTitle] = useState('');
  const [isSubmittingInline, setIsSubmittingInline] = useState(false);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);

  // Active inline select-cell editor: `${rowId}:${columnId}`
  const [openSelectCell, setOpenSelectCell] = useState<string | null>(null);

  // Bottom Calculate footer mode per column
  const [calculateModes, setCalculateModes] = useState<
    Record<string, CalculateMode>
  >({});
  const [openCalcColId, setOpenCalcColId] = useState<string | null>(null);

  const activeSavedView: DatabaseView | null = useMemo(() => {
    if (savedViews.length === 0) return null;
    return savedViews.find((v) => v.id === activeViewId) ?? savedViews[0] ?? null;
  }, [savedViews, activeViewId]);

  const applyViewState = (view: DatabaseView) => {
    setActiveViewId(view.id);
    setViewMode(view.layout);
    setPropertyVisibility(view.property_visibility);
    setFilterGroup(view.filters);
    setSortRules(view.sorts);
    setGroupByColId(view.group_by);
    setConditionalColors(view.conditional_colors);
  };

  useEffect(() => {
    if (activeSavedView && activeViewId === null) {
      applyViewState(activeSavedView);
    }
  }, [activeSavedView, activeViewId]);

  const persistCurrentView = (patch?: Partial<DatabaseView>) => {
    if (!activeSavedView) return;
    void saveDatabaseView({
      id: activeSavedView.id,
      database_id: resolvedDbId,
      name: patch?.name ?? activeSavedView.name,
      layout: patch?.layout ?? viewMode,
      property_visibility: patch?.property_visibility ?? propertyVisibility,
      filters: patch?.filters ?? filterGroup,
      sorts: patch?.sorts ?? sortRules,
      group_by: patch?.group_by !== undefined ? patch.group_by : groupByColId,
      conditional_colors: patch?.conditional_colors ?? conditionalColors,
      position: activeSavedView.position,
    });
  };

  const objectById = useMemo(
    () => new Map(allObjects.map((o) => [o.id, o])),
    [allObjects],
  );

  const customColumns = useMemo<NotionColumnDef<T>[]>(() => {
    const readItemProp = (item: T, key: string): unknown => {
      const obj = objectById.get(item.id);
      if (obj) {
        const props = obj.properties as Record<string, unknown>;
        if (key in props) return props[key];
      }
      const raw = item as unknown as { properties?: Record<string, unknown> };
      return raw.properties?.[key];
    };

    const writeItemProp = async (item: T, key: string, val: unknown) => {
      const obj = objectById.get(item.id);
      if (!obj) return;
      const nextProps = {
        ...(obj.properties as Record<string, unknown>),
        [key]: val,
      };
      await updateObject({
        id: obj.id,
        type: obj.type,
        properties: nextProps as TypedAetherObject['properties'],
      });
      await runDatabaseAutomations({
        db,
        userId,
        databaseId: resolvedDbId,
        triggerType: 'property_edited',
        targetObjectId: obj.id,
        changedPropertyKey: key,
        newValue: val,
      });
    };

    return customProperties.map((prop): NotionColumnDef<T> => {
      if (prop.type === 'relation') {
        return {
          id: `custom:${prop.id}`,
          label: prop.name,
          type: 'custom',
          width: '200px',
          accessor: (item) =>
            relationEdges
              .filter(
                (e) =>
                  (e.source_id === item.id || e.target_id === item.id) &&
                  (e.metadata.propertyId === prop.id ||
                    e.metadata.reversePropertyId === prop.id),
              )
              .map((e) => {
                const otherId = e.source_id === item.id ? e.target_id : e.source_id;
                return objectById.get(otherId)?.title ?? otherId;
              }),
          renderCustom: (item) => (
            <RelationCellPicker
              rowId={item.id}
              property={prop}
              allObjects={allObjects}
              relationEdges={relationEdges as TypedAetherEdge<'db_relation'>[]}
              onLink={async (targetId) => {
                await createEdge({
                  sourceId: item.id,
                  targetId,
                  relationType: 'db_relation',
                  metadata: {
                    propertyId: prop.id,
                    reversePropertyId:
                      typeof prop.config.reversePropertyId === 'string'
                        ? prop.config.reversePropertyId
                        : undefined,
                  },
                });
              }}
              onUnlink={async (edgeId) => {
                await deleteEdge(edgeId);
              }}
            />
          ),
        };
      }

      if (prop.type === 'rollup') {
        const relPropId = String(prop.config.relationPropertyId ?? '');
        const targetKey = String(prop.config.targetPropertyKey ?? 'title');
        const aggregation = (prop.config.aggregation ?? 'count_all') as RollupAggregation;
        return {
          id: `custom:${prop.id}`,
          label: prop.name,
          type: 'custom',
          width: '140px',
          accessor: (item) => {
            const linked = relationEdges
              .filter(
                (e) =>
                  (e.source_id === item.id || e.target_id === item.id) &&
                  (e.metadata.propertyId === relPropId ||
                    e.metadata.reversePropertyId === relPropId),
              )
              .map((e) => {
                const otherId = e.source_id === item.id ? e.target_id : e.source_id;
                const targetObj = objectById.get(otherId);
                if (!targetObj) return null;
                if (targetKey === 'title') return targetObj.title;
                return (targetObj.properties as Record<string, unknown>)[targetKey];
              });
            return computeRollupAggregation(linked, aggregation);
          },
          renderCustom: (item) => {
            const linked = relationEdges
              .filter(
                (e) =>
                  (e.source_id === item.id || e.target_id === item.id) &&
                  (e.metadata.propertyId === relPropId ||
                    e.metadata.reversePropertyId === relPropId),
              )
              .map((e) => {
                const otherId = e.source_id === item.id ? e.target_id : e.source_id;
                const targetObj = objectById.get(otherId);
                if (!targetObj) return null;
                if (targetKey === 'title') return targetObj.title;
                return (targetObj.properties as Record<string, unknown>)[targetKey];
              });
            const val = computeRollupAggregation(linked, aggregation);
            const suffix =
              aggregation === 'percent_empty' || aggregation === 'percent_not_empty'
                ? '%'
                : '';
            return (
              <span className="font-sans text-[13px] tabular-nums text-[var(--text-secondary)]">
                {String(val)}
                {suffix}
              </span>
            );
          },
        };
      }

      if (prop.type === 'formula') {
        const expr = String(prop.config.expression ?? '');
        const format = String(prop.config.outputFormat ?? 'text');
        const evalRow = (item: T) =>
          evaluateNotionFormula(expr, {
            getProperty: (propName) => {
              const matchedBuiltIn = columns.find(
                (c) => c.label.toLowerCase() === propName.toLowerCase() || c.id === propName,
              );
              if (matchedBuiltIn) {
                const v = matchedBuiltIn.accessor(item);
                return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
                  ? v
                  : v == null
                    ? null
                    : String(v);
              }
              const matchedCustom = customProperties.find(
                (cp) => cp.name.toLowerCase() === propName.toLowerCase(),
              );
              if (matchedCustom) {
                const v = readItemProp(item, matchedCustom.id);
                return typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
                  ? v
                  : null;
              }
              const direct = readItemProp(item, propName);
              return typeof direct === 'string' ||
                typeof direct === 'number' ||
                typeof direct === 'boolean'
                ? direct
                : null;
            },
          });

        return {
          id: `custom:${prop.id}`,
          label: `Σ ${prop.name}`,
          type: 'custom',
          width: '160px',
          accessor: (item) => evalRow(item).value,
          renderCustom: (item) => {
            const res = evalRow(item);
            if (res.error) {
              return (
                <span
                  title={res.error}
                  className="rounded-[10px] bg-[var(--pill-red-bg)] px-1.5 py-0.5 font-mono text-[11.5px] text-[var(--pill-red-fg)]"
                >
                  #ERR
                </span>
              );
            }
            if (res.value === null || res.value === '') {
              return <span className="text-[var(--text-placeholder)]">—</span>;
            }
            return (
              <span className="truncate text-[13.5px] text-[var(--text-primary)]">
                {String(res.value)}
                {format === 'percent' ? '%' : ''}
              </span>
            );
          },
        };
      }

      if (prop.type === 'button') {
        const label = String(prop.config.label ?? 'Run');
        const automationId =
          typeof prop.config.automationId === 'string'
            ? prop.config.automationId
            : undefined;
        return {
          id: `custom:${prop.id}`,
          label: prop.name,
          type: 'custom',
          width: '140px',
          accessor: () => label,
          renderCustom: (item) => {
            const btnKey = `${item.id}:${prop.id}`;
            const isRan = ranButtonKey === btnKey;
            return (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void (async () => {
                    await runDatabaseAutomations({
                      db,
                      userId,
                      databaseId: resolvedDbId,
                      triggerType: 'button_clicked',
                      targetObjectId: item.id,
                      automationId,
                    });
                    setRanButtonKey(btnKey);
                    window.setTimeout(() => {
                      setRanButtonKey((prev) => (prev === btnKey ? null : prev));
                    }, 1500);
                  })();
                }}
                className="inline-flex h-7 items-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                {isRan ? (
                  <>
                    <Check className="h-3 w-3 text-[#4DAB9A]" />
                    <span>Done</span>
                  </>
                ) : (
                  <span>{label}</span>
                )}
              </button>
            );
          },
        };
      }

      if (prop.type === 'number') {
        const displayAs = String(prop.config.displayAs ?? 'number');
        const barColor = String(prop.config.barColor ?? 'blue');
        const colorHex: Record<string, string> = {
          blue: '#2383E2',
          green: '#4DAB9A',
          yellow: '#FFA344',
          purple: '#9A6DD7',
          pink: '#E255A1',
        };
        const stroke = colorHex[barColor] ?? '#2383E2';
        return {
          id: `custom:${prop.id}`,
          label: prop.name,
          type: 'custom',
          width: '150px',
          accessor: (item) => readItemProp(item, prop.id) ?? 0,
          renderCustom: (item) => {
            const num = Number(readItemProp(item, prop.id) ?? 0);
            const pct = Math.max(0, Math.min(100, Number.isFinite(num) ? num : 0));
            if (displayAs === 'bar') {
              return (
                <div className="flex w-full items-center gap-2">
                  <span className="w-9 font-sans text-[12.5px] tabular-nums text-[var(--text-secondary)]">
                    {pct}%
                  </span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[var(--bg-active)]">
                    <div
                      style={{ width: `${pct}%`, backgroundColor: stroke }}
                      className="h-full rounded-full"
                    />
                  </div>
                </div>
              );
            }
            if (displayAs === 'ring') {
              const r = 7;
              const circ = 2 * Math.PI * r;
              const offset = circ - (pct / 100) * circ;
              return (
                <div className="flex items-center gap-2">
                  <svg className="h-4 w-4 -rotate-90" viewBox="0 0 18 18">
                    <circle
                      cx="9"
                      cy="9"
                      r={r}
                      fill="none"
                      stroke="var(--bg-active)"
                      strokeWidth="2.5"
                    />
                    <circle
                      cx="9"
                      cy="9"
                      r={r}
                      fill="none"
                      stroke={stroke}
                      strokeWidth="2.5"
                      strokeDasharray={circ}
                      strokeDashoffset={offset}
                    />
                  </svg>
                  <span className="font-sans text-[12.5px] tabular-nums text-[var(--text-secondary)]">
                    {pct}%
                  </span>
                </div>
              );
            }
            return (
              <input
                type="number"
                defaultValue={readItemProp(item, prop.id) !== undefined ? String(readItemProp(item, prop.id)) : ''}
                onClick={(e) => e.stopPropagation()}
                onBlur={(e) => {
                  const val = e.target.value === '' ? null : Number(e.target.value);
                  void writeItemProp(item, prop.id, val);
                }}
                placeholder="—"
                className="w-full bg-transparent font-sans text-[13px] tabular-nums text-[var(--text-primary)] focus:outline-none"
              />
            );
          },
        };
      }

      if (prop.type === 'checkbox') {
        return {
          id: `custom:${prop.id}`,
          label: prop.name,
          type: 'checkbox',
          width: '100px',
          accessor: (item) => Boolean(readItemProp(item, prop.id)),
          onUpdate: (item, nextVal) => writeItemProp(item, prop.id, Boolean(nextVal)),
        };
      }

      return {
        id: `custom:${prop.id}`,
        label: prop.name,
        type: 'custom',
        width: '150px',
        accessor: (item) => readItemProp(item, prop.id) ?? '',
        renderCustom: (item) => (
          <input
            type={prop.type === 'date' ? 'date' : 'text'}
            defaultValue={String(readItemProp(item, prop.id) ?? '')}
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => {
              void writeItemProp(item, prop.id, e.target.value);
            }}
            placeholder="—"
            className="w-full bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
          />
        ),
      };
    });
  }, [
    customProperties,
    objectById,
    relationEdges,
    allObjects,
    columns,
    ranButtonKey,
    updateObject,
    createEdge,
    deleteEdge,
    db,
    userId,
    resolvedDbId,
  ]);

  const mergedColumns = useMemo(
    () => [...columns, ...customColumns],
    [columns, customColumns],
  );

  const visibleColumns = useMemo(
    () =>
      mergedColumns.filter(
        (c) => c.type === 'title' || propertyVisibility[c.id] !== false,
      ),
    [mergedColumns, propertyVisibility],
  );

  const filterableColumns = useMemo(
    () =>
      mergedColumns.filter(
        (c) =>
          (c.filterable ?? (c.type === 'select' || c.type === 'multi_select')) &&
          (c.options?.length ?? 0) > 0,
      ),
    [mergedColumns],
  );

  const sortableColumns = useMemo(
    () => mergedColumns.filter((c) => c.sortable !== false && c.type !== 'custom'),
    [mergedColumns],
  );

  const selectColumns = useMemo(
    () =>
      mergedColumns.filter(
        (c) => c.type === 'select' && (c.options?.length ?? 0) > 0,
      ),
    [mergedColumns],
  );

  const activeGroupColumn =
    selectColumns.find((c) => c.id === groupByColId) ?? selectColumns[0];

  const firstDateColumn = useMemo(
    () => mergedColumns.find((c) => c.type === 'date'),
    [mergedColumns],
  );

  useEffect(() => {
    if (isCreatingInline) {
      inlineInputRef.current?.focus();
    }
  }, [isCreatingInline]);

  // Filtered & multi-sorted rows
  const processedItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    const matchesRule = (
      item: T,
      rule: { columnId: string; operator: DatabaseFilterOperator; value: string },
    ): boolean => {
      const col = mergedColumns.find((c) => c.id === rule.columnId);
      if (!col) return true;
      const raw = col.accessor(item);
      const strVal = Array.isArray(raw)
        ? raw.map(String).join(', ').toLowerCase()
        : String(raw ?? '').toLowerCase();
      const target = rule.value.toLowerCase();

      switch (rule.operator) {
        case 'equals':
          return Array.isArray(raw)
            ? raw.map((v) => String(v).toLowerCase()).includes(target)
            : strVal === target;
        case 'not_equals':
          return Array.isArray(raw)
            ? !raw.map((v) => String(v).toLowerCase()).includes(target)
            : strVal !== target;
        case 'contains':
          return strVal.includes(target);
        case 'is_empty':
          return Array.isArray(raw) ? raw.length === 0 : strVal === '';
        case 'is_not_empty':
          return Array.isArray(raw) ? raw.length > 0 : strVal !== '';
        default:
          return true;
      }
    };

    const filtered = items.filter((item) => {
      if (filterGroup.rules.length > 0) {
        const matched =
          filterGroup.conjunction === 'and'
            ? filterGroup.rules.every((r) => matchesRule(item, r))
            : filterGroup.rules.some((r) => matchesRule(item, r));
        if (!matched) return false;
      }

      if (!query) return true;

      return mergedColumns.some((col) => {
        const val = col.accessor(item);
        if (val === null || val === undefined) return false;
        if (Array.isArray(val)) {
          return val.some((v) => String(v).toLowerCase().includes(query));
        }
        return String(val).toLowerCase().includes(query);
      });
    });

    if (sortRules.length === 0) return filtered;

    return [...filtered].sort((a, b) => {
      for (const rule of sortRules) {
        const sortCol = columns.find((c) => c.id === rule.columnId);
        if (!sortCol) continue;
        const av = sortCol.sortValue ? sortCol.sortValue(a) : sortCol.accessor(a);
        const bv = sortCol.sortValue ? sortCol.sortValue(b) : sortCol.accessor(b);

        const cmp =
          typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av ?? '').localeCompare(String(bv ?? ''), undefined, {
                numeric: true,
                sensitivity: 'base',
              });

        if (cmp !== 0) {
          return rule.direction === 'asc' ? cmp : -cmp;
        }
      }
      return 0;
    });
  }, [items, columns, mergedColumns, searchQuery, filterGroup, sortRules]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSortPopoverOpen(false);
        setOpenSelectCell(null);
        setAddViewOpen(false);
        setTemplatesOpen(false);
        setOpenCalcColId(null);
        setQuickPeekItemId(null);
        return;
      }

      if (compact) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable ||
        target?.closest('[role="dialog"]')
      ) {
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key.toLowerCase() === 'j') {
        if (processedItems.length === 0) return;
        e.preventDefault();
        setActiveRowIndex((prev) =>
          prev === null ? 0 : Math.min(processedItems.length - 1, prev + 1),
        );
      } else if (e.key.toLowerCase() === 'k') {
        if (processedItems.length === 0) return;
        e.preventDefault();
        setActiveRowIndex((prev) => (prev === null ? 0 : Math.max(0, prev - 1)));
      } else if (e.key === ' ' && tag !== 'BUTTON') {
        if (processedItems.length === 0) return;
        e.preventDefault();
        const idx = activeRowIndex ?? 0;
        const targetItem = processedItems[idx];
        if (!targetItem) return;
        setActiveRowIndex(idx);
        setQuickPeekItemId((prev) =>
          prev === targetItem.id ? null : targetItem.id,
        );
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [compact, processedItems, activeRowIndex]);

  useEffect(() => {
    if (!quickPeekItemId) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (
        quickPeekAsideRef.current &&
        !quickPeekAsideRef.current.contains(e.target as Node)
      ) {
        setQuickPeekItemId(null);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [quickPeekItemId]);

  const gridTemplateColumns = useMemo(() => {
    return visibleColumns
      .map((col) => {
        if (col.width) return col.width;
        if (col.type === 'title') return 'minmax(260px, 2.2fr)';
        if (col.type === 'checkbox') return '96px';
        if (col.type === 'number') return '116px';
        if (col.type === 'date') return '144px';
        return 'minmax(148px, 1fr)';
      })
      .join(' ');
  }, [visibleColumns]);

  const getRowTintClass = (item: T): string => {
    for (const rule of conditionalColors) {
      const col = columns.find((c) => c.id === rule.columnId);
      if (!col) continue;
      const val = String(col.accessor(item) ?? '').toLowerCase();
      if (val === rule.value.toLowerCase()) {
        return TINT_BG_STYLES[rule.color];
      }
    }
    return '';
  };

  const handleStartInlineCreate = () => {
    if (!onCreateItem || locked) return;
    if (viewMode === 'gallery' && items.length === 0) {
      setViewMode('table');
    }
    setIsCreatingInline(true);
    window.requestAnimationFrame(() => {
      inlineInputRef.current?.focus();
    });
  };

  const handleCommitInlineCreate = async (keepOpenForNext = false) => {
    const trimmed = inlineTitle.trim();
    if (!trimmed || !onCreateItem || isSubmittingInline) {
      if (!trimmed) setIsCreatingInline(false);
      return;
    }

    setIsSubmittingInline(true);
    try {
      await onCreateItem(trimmed);
      setInlineTitle('');
      if (!keepOpenForNext) {
        setIsCreatingInline(false);
      } else {
        inlineInputRef.current?.focus();
      }
    } finally {
      setIsSubmittingInline(false);
    }
  };

  const handleAddSavedView = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savedViews.length === 0) {
      const defaultLabel = `${defaultView[0]?.toUpperCase() ?? ''}${defaultView.slice(1)}`;
      await saveDatabaseView({
        database_id: resolvedDbId,
        name: defaultLabel,
        layout: viewMode,
        property_visibility: propertyVisibility,
        filters: filterGroup,
        sorts: sortRules,
        group_by: groupByColId,
        conditional_colors: conditionalColors,
        position: 0,
      });
    }
    const name =
      newViewName.trim() ||
      `${newViewLayout[0]?.toUpperCase() ?? ''}${newViewLayout.slice(1)}`;
    const created = await saveDatabaseView({
      database_id: resolvedDbId,
      name,
      layout: newViewLayout,
      property_visibility: propertyVisibility,
      filters: filterGroup,
      sorts: sortRules,
      group_by: groupByColId,
      conditional_colors: conditionalColors,
      position: savedViews.length === 0 ? 1 : savedViews.length,
    });
    setNewViewName('');
    setAddViewOpen(false);
    applyViewState(created);
  };

  const resolveOption = (
    col: NotionColumnDef<T>,
    rawVal: unknown,
  ): NotionSelectOption => {
    const strVal = String(rawVal ?? '');
    const found = col.options?.find(
      (opt) => opt.value.toLowerCase() === strVal.toLowerCase(),
    );
    return found ?? { value: strVal, label: strVal, color: 'gray' };
  };

  const computeColumnCalculation = (
    col: NotionColumnDef<T>,
    mode: CalculateMode,
  ): string => {
    if (mode === 'none') return 'Calculate';
    if (mode === 'count') return `Count ${processedItems.length}`;
    if (mode === 'percent_checked') {
      if (processedItems.length === 0) return '0%';
      const checked = processedItems.filter((i) => Boolean(col.accessor(i))).length;
      return `${Math.round((checked / processedItems.length) * 100)}%`;
    }
    const nums = processedItems
      .map((i) => Number(col.accessor(i)))
      .filter((n) => Number.isFinite(n));
    if (nums.length === 0) return '0';
    const sum = nums.reduce((acc, n) => acc + n, 0);
    if (mode === 'sum') return `Sum ${sum}`;
    return `Avg ${(sum / nums.length).toFixed(1)}`;
  };

  const renderTableCell = (item: T, col: NotionColumnDef<T>) => {
    const rawValue = col.accessor(item);

    if (col.type === 'custom' && col.renderCustom) {
      return col.renderCustom(item);
    }

    if (col.type === 'title') {
      const displayTitle = String(rawValue || 'Untitled');
      return (
        <div className="flex w-full min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center text-[var(--text-secondary)]">
              {getItemIcon ? (
                getItemIcon(item)
              ) : (
                <FileText className="h-4 w-4 text-[var(--text-secondary)]" />
              )}
            </span>
            <span className="truncate text-[length:var(--text-ui)] font-medium text-[var(--text-primary)]">
              {displayTitle}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenItem(item);
            }}
            aria-label={`Open ${displayTitle}`}
            className="inline-flex h-[26px] shrink-0 items-center gap-1 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2 text-[12px] font-medium tracking-wide text-[var(--text-secondary)] opacity-0 transition-opacity duration-100 group-hover:opacity-100 hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] focus:opacity-100"
          >
            <Maximize2 className="h-3 w-3" />
            <span>OPEN</span>
          </button>
        </div>
      );
    }

    if (col.type === 'select') {
      const strVal = String(rawValue ?? '');
      const cellKey = `${item.id}:${col.id}`;
      const isCellMenuOpen = openSelectCell === cellKey;
      const option = strVal ? resolveOption(col, strVal) : null;

      return (
        <div
          className="relative flex h-full w-full items-center"
          onClick={(e) => {
            if (!locked && col.onUpdate && col.options?.length) {
              e.stopPropagation();
              setOpenSelectCell(isCellMenuOpen ? null : cellKey);
            }
          }}
        >
          {option ? (
            <span className="notion-pill" style={PILL_STYLES[option.color]}>
              {option.label}
            </span>
          ) : (
            <span className="text-[length:var(--text-control)] text-[var(--text-placeholder)] opacity-0 group-hover:opacity-100">
              Empty
            </span>
          )}

          {isCellMenuOpen && !locked && col.options && col.onUpdate && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{ boxShadow: 'var(--shadow-menu)' }}
              className="absolute top-[38px] left-0 z-30 w-48 space-y-0.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
            >
              <div className="px-2 py-1 text-[12px] font-medium text-[var(--text-secondary)]">
                Select {col.label}
              </div>
              {col.options.map((opt) => {
                const selected = opt.value === strVal;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      void col.onUpdate?.(item, opt.value);
                      setOpenSelectCell(null);
                    }}
                    className="flex h-[32px] w-full items-center justify-between gap-2 rounded-[10px] px-2 text-left hover:bg-[var(--bg-hover)]"
                  >
                    <span className="notion-pill" style={PILL_STYLES[opt.color]}>
                      {opt.label}
                    </span>
                    {selected && (
                      <Check className="h-3.5 w-3.5 text-[var(--text-primary)]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (col.type === 'multi_select') {
      const list = Array.isArray(rawValue) ? rawValue.map(String) : [];
      if (list.length === 0) {
        return (
          <span className="text-[length:var(--text-control)] text-[var(--text-placeholder)]">
            —
          </span>
        );
      }
      return (
        <div className="flex items-center gap-1.5 overflow-hidden">
          {list.slice(0, 3).map((tag) => {
            const opt = resolveOption(col, tag);
            return (
              <span key={tag} className="notion-pill" style={PILL_STYLES[opt.color]}>
                {opt.label}
              </span>
            );
          })}
          {list.length > 3 && (
            <span className="text-[length:var(--text-caption)] text-[var(--text-secondary)]">
              +{list.length - 3}
            </span>
          )}
        </div>
      );
    }

    if (col.type === 'checkbox') {
      const checked = Boolean(rawValue);
      return (
        <button
          type="button"
          role="checkbox"
          aria-checked={checked}
          aria-label={col.label}
          disabled={locked}
          onClick={(e) => {
            e.stopPropagation();
            if (!locked) void col.onUpdate?.(item, !checked);
          }}
          className={`flex h-[18px] w-[18px] items-center justify-center rounded-[10px] border transition-colors ${
            checked
              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-white'
              : 'border-[var(--border-strong)] bg-transparent hover:bg-[var(--bg-hover)]'
          }`}
        >
          {checked && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
        </button>
      );
    }

    if (col.type === 'url') {
      const url = String(rawValue ?? '');
      if (!url) return <span className="text-[var(--text-placeholder)]">—</span>;
      const displayHost = url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
      return (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
          className="inline-flex max-w-full items-center gap-1 truncate text-[length:var(--text-control)] text-[var(--accent-text)] hover:underline"
        >
          <span className="truncate">{displayHost}</span>
          <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
        </a>
      );
    }

    if (col.type === 'number') {
      return (
        <span className="font-sans text-[length:var(--text-control)] tabular-nums text-[var(--text-secondary)]">
          {rawValue !== null && rawValue !== undefined ? String(rawValue) : '—'}
        </span>
      );
    }

    if (col.type === 'date') {
      return (
        <span className="truncate text-[length:var(--text-control)] tabular-nums text-[var(--text-secondary)]">
          {rawValue ? String(rawValue) : '—'}
        </span>
      );
    }

    return (
      <span className="truncate text-[length:var(--text-ui)] text-[var(--text-secondary)]">
        {rawValue !== null && rawValue !== undefined && rawValue !== ''
          ? String(rawValue)
          : '—'}
      </span>
    );
  };

  const titleColumn = mergedColumns.find((c) => c.type === 'title') ?? mergedColumns[0];
  const secondaryColumns = visibleColumns.filter((c) => c.id !== titleColumn?.id);

  return (
    <div
      onClick={() => {
        setOpenSelectCell(null);
        setSortPopoverOpen(false);
        setAddViewOpen(false);
        setTemplatesOpen(false);
        setOpenCalcColId(null);
      }}
      className={`min-h-full w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] ${
        compact ? 'px-5 pt-5 pb-12' : 'px-6 pt-8 pb-20 sm:px-10 lg:px-16'
      }`}
    >
      {/* 1. Open Notion Editorial Page Header */}
      <header className={compact ? 'mb-4' : 'mb-6'}>
        <div className="flex items-center gap-3.5">
          {icon && (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[12px] text-[var(--text-primary)]">
              {icon}
            </div>
          )}
          <h1 className={compact ? 'notion-h2' : 'notion-db-title'}>{title}</h1>
          {locked && (
            <span className="inline-flex items-center gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[12px] text-[var(--text-secondary)]">
              <Lock className="h-3 w-3" />
              <span>Locked</span>
            </span>
          )}
        </div>
        {description && (
          <p className="mt-2 max-w-3xl text-[length:var(--text-body)] text-[var(--text-secondary)]">
            {description}
          </p>
        )}
      </header>

      {/* 2. Notion Multi-Tab Views & 36px Ergonomic Toolbar Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-0">
        {/* Left: Saved Views or Default Table/Gallery Tabs + "+ Add view" */}
        <div role="tablist" aria-label="Database Views" className="flex flex-wrap items-center gap-1">
          {savedViews.length > 0 ? (
            savedViews.map((view) => {
              const ViewIcon = LAYOUT_ICON[view.layout];
              const isSelected = activeSavedView?.id === view.id;
              return (
                <button
                  key={view.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => applyViewState(view)}
                  className={`relative inline-flex h-[36px] items-center gap-1.5 rounded-t-[6px] px-3 text-[length:var(--text-control)] font-medium transition-colors ${
                    isSelected
                      ? 'text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <ViewIcon className="h-4 w-4" />
                  <span>{view.name}</span>
                  {isSelected && (
                    <span className="absolute right-0 bottom-0 left-0 h-[2px] bg-[var(--text-primary)]" />
                  )}
                </button>
              );
            })
          ) : (
            <>
              {(
                [
                  { id: 'table', label: 'Table', Icon: Table2 },
                  { id: 'gallery', label: 'Gallery', Icon: LayoutGrid },
                ] as const
              ).map(({ id, label, Icon }) => {
                const isSelected = viewMode === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setViewMode(id)}
                    className={`relative inline-flex h-[36px] items-center gap-2 rounded-t-[6px] px-3 text-[length:var(--text-control)] font-medium transition-colors ${
                      isSelected
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{label}</span>
                    {isSelected && (
                      <span className="absolute right-0 bottom-0 left-0 h-[2px] bg-[var(--text-primary)]" />
                    )}
                  </button>
                );
              })}
            </>
          )}

          {/* + Add view */}
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setAddViewOpen((prev) => !prev)}
              aria-label="Add view"
              title="Add view"
              className="inline-flex h-[30px] w-[30px] items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Plus className="h-4 w-4" />
            </button>

            {addViewOpen && (
              <form
                onSubmit={(e) => void handleAddSavedView(e)}
                style={{ boxShadow: 'var(--shadow-menu)' }}
                className="absolute top-[36px] left-0 z-30 w-64 space-y-2.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3"
              >
                <div className="text-[12px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  Add view
                </div>
                <input
                  type="text"
                  value={newViewName}
                  onChange={(e) => setNewViewName(e.target.value)}
                  placeholder="View name…"
                  className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 text-[13px]"
                />
                <div className="grid grid-cols-2 gap-1">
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
                      onClick={() => setNewViewLayout(l)}
                      className={`h-7 rounded-[10px] border px-2 text-left text-[12.5px] capitalize ${
                        newViewLayout === l
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] font-semibold'
                          : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      {l}
                    </button>
                  ))}
                </div>
                <button type="submit" className="notion-btn-blue h-8 w-full justify-center">
                  Create view
                </button>
              </form>
            )}
          </div>
        </div>

        {/* Right: Filter, Sort, Search, View Settings & New ▾ Split Button */}
        <div className="flex flex-wrap items-center gap-1.5 pb-1.5">
          {toolbarPrefixSlot}

          {filterableColumns.length > 0 && (
            <button
              type="button"
              onClick={() => setFilterBarOpen((prev) => !prev)}
              className={`inline-flex h-[36px] items-center gap-1.5 rounded-[10px] px-2.5 text-[length:var(--text-control)] font-medium transition-colors ${
                filterBarOpen || filterGroup.rules.length > 0
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <ListFilter className="h-4 w-4" />
              <span>Filter</span>
            </button>
          )}

          {sortableColumns.length > 0 && (
            <div className="relative" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={() => setSortPopoverOpen((prev) => !prev)}
                className={`inline-flex h-[36px] items-center gap-1.5 rounded-[10px] px-2.5 text-[length:var(--text-control)] font-medium transition-colors ${
                  sortRules.length > 0
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                <ArrowUpDown className="h-4 w-4" />
                <span>Sort</span>
              </button>

              <AnimatePresence>
                {sortPopoverOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 4 }}
                    transition={{ duration: 0.14 }}
                    style={{ boxShadow: 'var(--shadow-menu)' }}
                    className={`absolute top-[42px] z-30 w-64 space-y-1 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 ${
                      compact ? 'left-0' : 'right-0'
                    }`}
                  >
                    <div className="flex items-center justify-between px-2.5 py-1 text-[length:var(--text-caption)] font-medium text-[var(--text-secondary)]">
                      <span>Sort by property</span>
                      {sortRules.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setSortRules([]);
                            persistCurrentView({ sorts: [] });
                          }}
                          className="text-[var(--accent-text)] hover:underline"
                        >
                          Clear
                        </button>
                      )}
                    </div>

                    {sortableColumns.map((col) => {
                      const existing = sortRules.find((r) => r.columnId === col.id);
                      const isActive = Boolean(existing);
                      return (
                        <button
                          key={col.id}
                          type="button"
                          onClick={() => {
                            const nextRules: DatabaseSortRule[] = existing
                              ? sortRules.map((r) =>
                                  r.columnId === col.id
                                    ? {
                                        ...r,
                                        direction: r.direction === 'asc' ? 'desc' : 'asc',
                                      }
                                    : r,
                                )
                              : [...sortRules, { columnId: col.id, direction: 'asc' }];
                            setSortRules(nextRules);
                            persistCurrentView({ sorts: nextRules });
                          }}
                          className={`flex h-[34px] w-full items-center justify-between rounded-[10px] px-2.5 text-[length:var(--text-control)] transition-colors ${
                            isActive
                              ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                              : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <span className="flex items-center gap-2 truncate">
                            <ColumnTypeIcon type={col.type} />
                            <span className="truncate">{col.label}</span>
                          </span>
                          {existing &&
                            (existing.direction === 'asc' ? (
                              <ArrowUp className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                            ) : (
                              <ArrowDown className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                            ))}
                        </button>
                      );
                    })}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {searchOpen ? (
            <div className="flex h-[36px] w-48 items-center gap-2 rounded-[10px] border border-[var(--border-strong)] bg-[var(--bg-input)] px-2.5">
              <Search className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Type to filter…"
                className="w-full bg-transparent text-[length:var(--text-control)] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                className="text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              aria-label="Filter items by text"
              onClick={() => setSearchOpen(true)}
              className="inline-flex h-[36px] w-[36px] items-center justify-center rounded-[10px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Search className="h-4 w-4" />
            </button>
          )}

          {/* Automations ⚡ button */}
          <div className="relative" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              aria-label="Automations"
              title="Automations"
              onClick={() => setAutomationsOpen((prev) => !prev)}
              className={`inline-flex h-[36px] w-[36px] items-center justify-center rounded-[10px] transition-colors ${
                automationsOpen || automations.some((a) => a.is_enabled)
                  ? 'bg-[var(--accent-soft)] text-[#FFA344]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Zap className="h-4 w-4" />
            </button>

            <AutomationsPopover
              open={automationsOpen}
              automations={automations}
              onClose={() => setAutomationsOpen(false)}
              onCreateAutomation={createAutomation}
              onToggleAutomation={toggleAutomation}
              onDeleteAutomation={deleteAutomation}
            />
          </div>

          {/* View settings button */}
          <button
            type="button"
            aria-label="View settings"
            title="View settings"
            onClick={() => setSettingsOpen((prev) => !prev)}
            className={`inline-flex h-[36px] w-[36px] items-center justify-center rounded-[10px] transition-colors ${
              settingsOpen
                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>

          {/* Primary Notion Blue "New ▾" Split Button */}
          {onCreateItem && !locked && (
            <div className="relative inline-flex" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                onClick={handleStartInlineCreate}
                className="notion-btn-blue rounded-r-none pr-2.5"
              >
                <Plus className="h-4 w-4" />
                <span>{newButtonLabel}</span>
              </button>
              <button
                type="button"
                aria-label="Templates"
                onClick={() => setTemplatesOpen((prev) => !prev)}
                className="notion-btn-blue rounded-l-none border-l border-white/20 px-2"
              >
                <ChevronDown className="h-3.5 w-3.5" />
              </button>

              {templatesOpen && (
                <div
                  style={{ boxShadow: 'var(--shadow-menu)' }}
                  className="absolute top-[42px] right-0 z-30 w-64 space-y-2 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-[13px]"
                >
                  <div className="px-1 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                    Templates for {title}
                  </div>
                  {templates.length === 0 ? (
                    <p className="px-1 py-1 text-[12.5px] text-[var(--text-secondary)]">
                      No templates yet.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {templates.map((tpl) => (
                        <div
                          key={tpl.id}
                          className="flex items-center justify-between rounded-[10px] px-1.5 py-1 hover:bg-[var(--bg-hover)]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setTemplatesOpen(false);
                              void onCreateItem(tpl.title);
                            }}
                            className="flex-1 truncate text-left font-medium"
                          >
                            {tpl.title}
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteDatabaseTemplate(tpl.id)}
                            aria-label="Delete template"
                            className="text-[var(--text-muted)] hover:text-[var(--pill-red-fg)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!newTemplateTitle.trim()) return;
                      void createDatabaseTemplate({
                        database_id: resolvedDbId,
                        title: newTemplateTitle.trim(),
                      });
                      setNewTemplateTitle('');
                    }}
                    className="flex gap-1 border-t border-[var(--border-hairline)] pt-2"
                  >
                    <input
                      type="text"
                      value={newTemplateTitle}
                      onChange={(e) => setNewTemplateTitle(e.target.value)}
                      placeholder="+ New template…"
                      className="h-7 flex-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 text-[12.5px]"
                    />
                    <button
                      type="submit"
                      className="h-7 rounded-[10px] bg-[var(--bg-active)] px-2 text-[12px] font-medium hover:bg-[var(--bg-hover)]"
                    >
                      Save
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Optional Interactive Property & Advanced AND/OR Filter Bar */}
      <AnimatePresence>
        {filterBarOpen && filterableColumns.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            className="space-y-2 border-b border-[var(--border-hairline)] py-2.5"
          >
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={filterSearch}
                onChange={(e) => setFilterSearch(e.target.value)}
                placeholder="Filter by…"
                className="h-[30px] w-36 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 text-[12.5px]"
              />
              {filterableColumns.map((col) =>
                col.options
                  ?.filter(
                    (opt) =>
                      !filterSearch.trim() ||
                      opt.label.toLowerCase().includes(filterSearch.toLowerCase()) ||
                      col.label.toLowerCase().includes(filterSearch.toLowerCase()),
                  )
                  .map((opt) => {
                    const existing = filterGroup.rules.find(
                      (r) => r.columnId === col.id && r.value === opt.value,
                    );
                    return (
                      <button
                        key={`${col.id}-${opt.value}`}
                        type="button"
                        onClick={() => {
                          const nextRules = existing
                            ? filterGroup.rules.filter((r) => r.id !== existing.id)
                            : [
                                ...filterGroup.rules,
                                {
                                  id: crypto.randomUUID(),
                                  columnId: col.id,
                                  operator: 'equals' as const,
                                  value: opt.value,
                                },
                              ];
                          const nextGroup = { ...filterGroup, rules: nextRules };
                          setFilterGroup(nextGroup);
                          persistCurrentView({ filters: nextGroup });
                        }}
                        className={`inline-flex h-[30px] items-center gap-1.5 rounded-[10px] border px-2.5 text-[length:var(--text-caption)] font-medium transition-colors ${
                          existing
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <span>{col.label}:</span>
                        <span className="notion-pill" style={PILL_STYLES[opt.color]}>
                          {opt.label}
                        </span>
                      </button>
                    );
                  }),
              )}
              {filterGroup.rules.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    const nextGroup: DatabaseFilterGroup = {
                      ...filterGroup,
                      conjunction:
                        filterGroup.conjunction === 'and' ? 'or' : 'and',
                    };
                    setFilterGroup(nextGroup);
                    persistCurrentView({ filters: nextGroup });
                  }}
                  className="h-[30px] rounded-[10px] border border-[var(--border-hairline)] px-2 font-mono text-[12px] uppercase text-[var(--accent-text)]"
                >
                  Match: {filterGroup.conjunction}
                </button>
              )}
              {filterGroup.rules.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const cleared: DatabaseFilterGroup = {
                      conjunction: 'and',
                      rules: [],
                    };
                    setFilterGroup(cleared);
                    persistCurrentView({ filters: cleared });
                  }}
                  className="h-[30px] px-2.5 text-[length:var(--text-caption)] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Reset filters
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 3. Main Content Area */}
      {items.length === 0 && !isCreatingInline && viewMode !== 'form' ? (
        <div className="mt-8 flex flex-col items-start gap-4 rounded-[20px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 sm:p-12">
          <h2 className="notion-h2">{emptyHeadline}</h2>
          <p className="max-w-xl text-[length:var(--text-body)] text-[var(--text-secondary)]">
            {emptyDescription}
          </p>
          {onCreateItem && !locked && (
            <button
              type="button"
              onClick={handleStartInlineCreate}
              className="notion-btn-editorial mt-1"
            >
              <Plus className="h-4 w-4" />
              <span>Create first {newButtonLabel.toLowerCase()}</span>
            </button>
          )}
        </div>
      ) : viewMode === 'board' ? (
        <BoardLayout
          items={processedItems}
          columns={visibleColumns}
          groupColumn={activeGroupColumn}
          titleColumn={titleColumn}
          getItemIcon={getItemIcon}
          onOpenItem={onOpenItem}
          onCreateItem={onCreateItem}
          locked={locked}
        />
      ) : viewMode === 'list' ? (
        <ListLayout
          items={processedItems}
          columns={visibleColumns}
          titleColumn={titleColumn}
          getItemIcon={getItemIcon}
          onOpenItem={onOpenItem}
        />
      ) : viewMode === 'calendar' ? (
        <CalendarLayout
          items={processedItems}
          dateColumn={firstDateColumn}
          titleColumn={titleColumn}
          onOpenItem={onOpenItem}
          onCreateItem={onCreateItem}
          locked={locked}
        />
      ) : viewMode === 'chart' ? (
        <ChartLayout items={processedItems} groupColumn={activeGroupColumn} />
      ) : viewMode === 'form' ? (
        <FormLayout
          title={title}
          onCreateItem={onCreateItem}
          locked={locked}
        />
      ) : viewMode === 'table' ? (
        /* ================= NOTION TABLE VIEW (42px ROWS + CALCULATE) ================= */
        <div className="w-full overflow-x-auto pb-36">
          <div className={compact ? 'min-w-[460px]' : 'min-w-[680px]'}>
            <div
              role="row"
              style={{ gridTemplateColumns }}
              className="grid h-[38px] border-b border-[var(--border-hairline)] text-[length:var(--text-caption)] font-medium text-[var(--text-secondary)] select-none"
            >
              {visibleColumns.map((col, idx) => (
                <div
                  key={col.id}
                  role="columnheader"
                  className={`flex min-w-0 items-center gap-2 px-3 ${
                    idx < visibleColumns.length - 1
                      ? 'border-r border-[var(--border-hairline)]'
                      : ''
                  }`}
                >
                  <ColumnTypeIcon type={col.type} />
                  <span className="truncate">{col.label}</span>
                </div>
              ))}
            </div>

            <div role="rowgroup">
              {processedItems.map((item) => {
                const rowTint = getRowTintClass(item);
                return (
                  <div
                    key={item.id}
                    role="row"
                    tabIndex={0}
                    draggable={Boolean(onRowDragStart)}
                    onDragStart={
                      onRowDragStart ? (e) => onRowDragStart(item, e) : undefined
                    }
                    onClick={() => {
                      setActiveRowIndex(processedItems.indexOf(item));
                      onOpenItem(item);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') onOpenItem(item);
                    }}
                    style={{ gridTemplateColumns }}
                    className={`group grid min-h-[var(--db-row-height,42px)] cursor-pointer border-b border-[var(--border-hairline)] transition-colors duration-100 hover:bg-[var(--bg-hover)] focus:bg-[var(--bg-hover)] focus:outline-none ${
                      activeRowIndex !== null && processedItems[activeRowIndex]?.id === item.id
                        ? 'bg-[var(--bg-active)]'
                        : rowTint
                    }`}
                  >
                    {visibleColumns.map((col, idx) => (
                      <div
                        key={col.id}
                        role="cell"
                        className={`flex min-w-0 items-center px-3 py-1.5 ${
                          idx < visibleColumns.length - 1
                            ? 'border-r border-[var(--border-hairline)]'
                            : ''
                        }`}
                      >
                        {renderTableCell(item, col)}
                      </div>
                    ))}
                  </div>
                );
              })}

              {onCreateItem &&
                !locked &&
                (isCreatingInline ? (
                  <div
                    style={{ gridTemplateColumns }}
                    className="grid min-h-[42px] border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
                  >
                    <div className="col-span-full flex items-center gap-2.5 px-3 py-1.5">
                      <FileText className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                      <input
                        ref={inlineInputRef}
                        type="text"
                        value={inlineTitle}
                        disabled={isSubmittingInline}
                        onChange={(e) => setInlineTitle(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleCommitInlineCreate(true);
                          } else if (e.key === 'Escape') {
                            setInlineTitle('');
                            setIsCreatingInline(false);
                          }
                        }}
                        onBlur={() => {
                          void handleCommitInlineCreate(false);
                        }}
                        placeholder={inlinePlaceholder}
                        className="w-full bg-transparent text-[length:var(--text-ui)] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
                      />
                      <span className="hidden shrink-0 text-[length:var(--text-caption)] text-[var(--text-secondary)] sm:inline">
                        Enter to save · Esc to cancel
                      </span>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleStartInlineCreate}
                    className="flex h-[42px] w-full items-center gap-2 border-b border-[var(--border-hairline)] px-3 text-left text-[length:var(--text-ui)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{newButtonLabel}</span>
                  </button>
                ))}

              {/* Footer Calculate Aggregation Row */}
              <div
                style={{ gridTemplateColumns }}
                className="grid h-[36px] text-[12px] text-[var(--text-muted)]"
              >
                {visibleColumns.map((col) => {
                  const mode = calculateModes[col.id] ?? 'none';
                  const isOpen = openCalcColId === col.id;
                  return (
                    <div
                      key={`calc-${col.id}`}
                      className="relative flex items-center px-3"
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpenCalcColId(isOpen ? null : col.id);
                      }}
                    >
                      <button
                        type="button"
                        className={`rounded-[10px] px-1.5 py-0.5 transition-opacity hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] ${
                          mode === 'none' ? 'opacity-45 hover:opacity-100' : 'font-medium text-[var(--text-secondary)]'
                        }`}
                      >
                        {computeColumnCalculation(col, mode)}
                      </button>

                      {isOpen && (
                        <div
                          style={{ boxShadow: 'var(--shadow-menu)' }}
                          className="absolute top-8 left-2 z-30 w-40 space-y-0.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 text-[12.5px] text-[var(--text-primary)]"
                        >
                          {(
                            [
                              { id: 'none', label: 'None' },
                              { id: 'count', label: 'Count all' },
                              ...(col.type === 'number'
                                ? [
                                    { id: 'sum', label: 'Sum' },
                                    { id: 'average', label: 'Average' },
                                  ]
                                : []),
                              ...(col.type === 'checkbox'
                                ? [{ id: 'percent_checked', label: 'Percent checked' }]
                                : []),
                            ] as { id: CalculateMode; label: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => {
                                setCalculateModes((prev) => ({
                                  ...prev,
                                  [col.id]: opt.id,
                                }));
                                setOpenCalcColId(null);
                              }}
                              className="flex h-7 w-full items-center rounded-[10px] px-2 text-left hover:bg-[var(--bg-hover)]"
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ================= NOTION GALLERY VIEW ================= */
        <div
          className={`grid gap-4 pt-5 ${
            compact
              ? 'grid-cols-1'
              : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
          }`}
        >
          {processedItems.map((item) => {
            const titleText = String(titleColumn?.accessor(item) || 'Untitled');
            const cardTint = getRowTintClass(item);
            return (
              <article
                key={item.id}
                tabIndex={0}
                draggable={Boolean(onRowDragStart)}
                onDragStart={
                  onRowDragStart ? (e) => onRowDragStart(item, e) : undefined
                }
                onClick={() => onOpenItem(item)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') onOpenItem(item);
                }}
                className={`group flex cursor-pointer flex-col overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:shadow-[var(--shadow-card)] focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] focus:outline-none ${cardTint}`}
              >
                {renderGalleryPreview && (
                  <div className="h-32 w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-surface)]">
                    {renderGalleryPreview(item)}
                  </div>
                )}

                <div className="flex flex-1 flex-col justify-between gap-3 p-4">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-0.5 shrink-0 text-[var(--text-secondary)]">
                      {getItemIcon ? (
                        getItemIcon(item)
                      ) : (
                        <FileText className="h-4 w-4 text-[var(--text-secondary)]" />
                      )}
                    </span>
                    <h3 className="line-clamp-2 text-[length:var(--text-ui)] leading-snug font-semibold text-[var(--text-primary)]">
                      {titleText}
                    </h3>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {secondaryColumns.slice(0, 4).map((col) => {
                      const val = col.accessor(item);
                      if (val === null || val === undefined || val === '') return null;

                      if (col.type === 'select') {
                        const opt = resolveOption(col, val);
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

                      if (col.type === 'multi_select' && Array.isArray(val)) {
                        return val.slice(0, 2).map((tag) => {
                          const opt = resolveOption(col, tag);
                          return (
                            <span
                              key={`${col.id}-${String(tag)}`}
                              className="notion-pill"
                              style={PILL_STYLES[opt.color]}
                            >
                              {opt.label}
                            </span>
                          );
                        });
                      }

                      if (col.type === 'date' || col.type === 'text') {
                        return (
                          <span
                            key={col.id}
                            className="max-w-[160px] truncate text-[length:var(--text-caption)] text-[var(--text-secondary)]"
                          >
                            {String(val)}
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

          {onCreateItem && !locked && (
            <button
              type="button"
              onClick={handleStartInlineCreate}
              className="flex min-h-[140px] items-center justify-center gap-2 rounded-[12px] border border-dashed border-[var(--border-strong)] p-5 text-[length:var(--text-ui)] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <Plus className="h-4 w-4" />
              <span>{newButtonLabel}</span>
            </button>
          )}
        </div>
      )}

      {/* Right-Hand View Settings Drawer */}
      <ViewSettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        layout={viewMode}
        onChangeLayout={(next) => {
          setViewMode(next);
          persistCurrentView({ layout: next });
        }}
        columns={mergedColumns}
        databaseId={resolvedDbId}
        customProperties={customProperties}
        automations={automations}
        sampleRowProps={(() => {
          const firstItem = items[0];
          if (!firstItem) return undefined;
          return Object.fromEntries(
            mergedColumns.map((col) => {
              const val = col.accessor(firstItem);
              const fv: FormulaValue =
                typeof val === 'string' ||
                typeof val === 'number' ||
                typeof val === 'boolean'
                  ? val
                  : null;
              return [col.label, fv];
            }),
          );
        })()}
        onCreateProperty={createProperty}
        onDeleteProperty={deleteProperty}
        onOpenAutomations={() => setAutomationsOpen(true)}
        propertyVisibility={propertyVisibility}
        onToggleColumnVisibility={(colId) => {
          const next = {
            ...propertyVisibility,
            [colId]: propertyVisibility[colId] === false,
          };
          setPropertyVisibility(next);
          persistCurrentView({ property_visibility: next });
        }}
        groupByColumnId={groupByColId}
        onChangeGroupBy={(colId) => {
          setGroupByColId(colId);
          persistCurrentView({ group_by: colId });
        }}
        conditionalColors={conditionalColors}
        onAddConditionalColor={(rule) => {
          const next = [...conditionalColors, rule];
          setConditionalColors(next);
          persistCurrentView({ conditional_colors: next });
        }}
        onRemoveConditionalColor={(ruleId) => {
          const next = conditionalColors.filter((r) => r.id !== ruleId);
          setConditionalColors(next);
          persistCurrentView({ conditional_colors: next });
        }}
        locked={locked}
        onToggleLocked={() => setLocked((prev) => !prev)}
      />

      {/* Right Quick-Peek Drawer (Space on J/K highlighted row) */}
      <AnimatePresence>
        {quickPeekItemId && (() => {
          const peekItem = processedItems.find((i) => i.id === quickPeekItemId);
          if (!peekItem) return null;
          const peekTitle = titleColumn
            ? String(titleColumn.accessor(peekItem) || 'Untitled')
            : 'Untitled';

          return (
            <div className="pointer-events-none fixed top-0 right-0 bottom-0 z-30 w-[400px] max-w-full overflow-hidden">
              <motion.aside
                ref={quickPeekAsideRef}
                aria-label="Quick Peek"
                initial={{ x: '100%', opacity: 0.7 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: '100%', opacity: 0 }}
                transition={{ type: 'spring', stiffness: 420, damping: 38, mass: 0.9 }}
                style={{ boxShadow: 'var(--shadow-drawer-right)' }}
                className="pointer-events-auto absolute top-0 right-0 bottom-0 flex w-[380px] max-w-[92vw] flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
              >
                <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-4">
                  <span className="text-[12.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                    Quick Peek
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setQuickPeekItemId(null);
                        onOpenItem(peekItem);
                      }}
                      className="notion-btn-blue !h-7 !px-2.5 !text-[12.5px]"
                    >
                      Open full page
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuickPeekItemId(null)}
                      aria-label="Close Quick Peek"
                      className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 space-y-4 overflow-y-auto p-5">
                  <h2 className="text-[22px] font-bold leading-snug text-[var(--text-primary)]">
                    {peekTitle}
                  </h2>

                  <div className="space-y-2.5 border-t border-[var(--border-hairline)] pt-4">
                    {secondaryColumns.map((col) => (
                      <div
                        key={col.id}
                        className="flex items-center gap-3 text-[13.5px]"
                      >
                        <span className="w-28 shrink-0 truncate font-medium text-[var(--text-secondary)]">
                          {col.label}
                        </span>
                        <div className="min-w-0 flex-1">
                          {renderTableCell(peekItem, col)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </motion.aside>
            </div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
