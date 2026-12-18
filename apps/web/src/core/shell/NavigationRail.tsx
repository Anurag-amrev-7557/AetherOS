import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { LensId, SyncStatus, TypedAetherObject } from '@aether/shared';
import {
  BookOpen,
  Calendar,
  CalendarDays,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Clock3,
  Database,
  FileText,
  FolderInput,
  GripVertical,
  Hash,
  HelpCircle,
  Home,
  Inbox as InboxIcon,
  Keyboard,
  Layers,
  LayoutGrid,
  Library,
  MessageSquare,
  Mic,
  Moon,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Star,
  Sun,
  Table2,
  Trash2,
  Users,
} from 'lucide-react';
import {
  useInboxNotifications,
  useObjectMutations,
  useObjects,
  useTimeBlocks,
} from '@/core/db';
import { useSupertags } from '@/core/supertags';
import { useTriageQueue } from '@/core/pipelines';
import { SPRING_SNAPPY } from '@/design/motion';
import { Tooltip } from '@/design/primitives';
import { useTheme } from '@/design/ThemeProvider';
import { computeFlyoutPosition, computeSmartMenuPosition } from '@/core/ui/popoverPosition';
import {
  AetherBrandMark,
  CanvasGlyph,
  CollapseRailGlyph,
  CustomizeSidebarGlyph,
  FileGlyph,
  InboxGlyph,
  ImportGlyph,
  NewNoteGlyph,
  SearchGlyph,
  SettingsGlyph,
  ThemeGlyph,
} from './SidebarIcons';

export interface NavigationRailProps {
  activeLens: LensId;
  activeNoteId: string | null;
  activeCanvasId: string | null;
  activeSupertagId?: string | null;
  collapsed: boolean;
  inboxOpen?: boolean;
  isMobile: boolean;
  mobileOpen: boolean;
  sidebarWidth: number;
  isResizing: boolean;
  syncStatus: SyncStatus;
  onSelectLens: (lens: LensId) => void;
  onSelectNote: (noteId: string) => void;
  onSelectCanvas: (canvasId: string) => void;
  onSelectSupertag?: (supertagId: string) => void;
  onCreateNote: (parentId?: string) => void;
  onCreateCanvas: () => void;
  onQuickCapture: () => void;
  onOpenInbox: () => void;
  onOpenSearch: () => void;
  onOpenImport: () => void;
  onOpenBackup: () => void;
  onOpenShortcuts?: () => void;
  onOpenTrash?: () => void;
  onToggleInspector?: () => void;
  onToggleCollapse: () => void;
  onSidebarWidthChange: (width: number) => void;
  onResizingChange: (resizing: boolean) => void;
}

const SYNC_DOT_CLASS: Record<SyncStatus, string> = {
  'local-only': 'bg-[var(--text-muted)]',
  synced: 'bg-[var(--pill-green-fg)]',
  syncing: 'bg-[var(--accent-primary)] animate-pulse',
  offline: 'bg-[var(--pill-yellow-fg)]',
};

const WIDTH_STORAGE_KEY = 'aether-sidebar-width';
const SIDEBAR_VISIBILITY_STORAGE_KEY = 'aether-sidebar-visibility';
const SIDEBAR_ORDER_STORAGE_KEY = 'aether-sidebar-order';
const SIDEBAR_PREFS_STORAGE_KEY = 'aether-sidebar-prefs';

const SIDEBAR_VISIBILITY_DEFAULTS = {
  home: true,
  today: true,
  library: true,
  upcoming: true,
  recents: true,
  favorites: true,
  pages: true,
  supertags: true,
  shared: true,
  toRead: true,
};

type SidebarVisibility = typeof SIDEBAR_VISIBILITY_DEFAULTS;
type SidebarVisibilityKey = keyof SidebarVisibility;
type PrimaryNavKey = 'home' | 'today' | 'library';
type TreeSectionKey = 'upcoming' | 'recents' | 'favorites' | 'pages' | 'supertags' | 'shared' | 'toRead';

interface SidebarOrder {
  primary: PrimaryNavKey[];
  tree: TreeSectionKey[];
}

interface SidebarPrefs {
  showShortcuts: boolean;
  showCounts: boolean;
}

const DEFAULT_PRIMARY_ORDER: PrimaryNavKey[] = ['home', 'today', 'library'];
const DEFAULT_TREE_ORDER: TreeSectionKey[] = [
  'upcoming',
  'recents',
  'favorites',
  'pages',
  'supertags',
  'shared',
  'toRead',
];

const SIDEBAR_ORDER_DEFAULTS: SidebarOrder = {
  primary: DEFAULT_PRIMARY_ORDER,
  tree: DEFAULT_TREE_ORDER,
};

const SIDEBAR_PREFS_DEFAULTS: SidebarPrefs = {
  showShortcuts: true,
  showCounts: true,
};

interface SidebarCustomizationMeta {
  id: SidebarVisibilityKey;
  group: 'primary' | 'tree';
  label: string;
  description: string;
  icon: typeof Home;
  accentClass: string;
}

const SIDEBAR_CUSTOMIZATION_ITEMS: Record<SidebarVisibilityKey, SidebarCustomizationMeta> = {
  home: {
    id: 'home',
    group: 'primary',
    label: 'Home',
    description: 'Workspace overview & quick jump',
    icon: Home,
    accentClass: 'text-[var(--text-primary)]',
  },
  today: {
    id: 'today',
    group: 'primary',
    label: 'Now',
    description: 'Daily stream, triage & focus timeline',
    icon: CalendarDays,
    accentClass: 'text-[var(--accent-primary)]',
  },
  library: {
    id: 'library',
    group: 'primary',
    label: 'Library',
    description: 'Notes, Vault, People & Shelf directory',
    icon: BookOpen,
    accentClass: 'text-[#4DAB9A]',
  },
  upcoming: {
    id: 'upcoming',
    group: 'tree',
    label: 'Upcoming',
    description: 'Today’s scheduled Cockpit blocks',
    icon: Calendar,
    accentClass: 'text-[#38BDF8]',
  },
  recents: {
    id: 'recents',
    group: 'tree',
    label: 'Recents',
    description: 'Recently edited pages & canvases',
    icon: Clock3,
    accentClass: 'text-[var(--text-secondary)]',
  },
  favorites: {
    id: 'favorites',
    group: 'tree',
    label: 'Favorites',
    description: 'Starred pages pinned for quick access',
    icon: Star,
    accentClass: 'text-[#FFA344]',
  },
  pages: {
    id: 'pages',
    group: 'tree',
    label: 'Pages',
    description: 'Nested notes & spatial canvases',
    icon: FileText,
    accentClass: 'text-[var(--text-primary)]',
  },
  supertags: {
    id: 'supertags',
    group: 'tree',
    label: 'Supertags',
    description: 'Typed #tag schemas & collections',
    icon: Hash,
    accentClass: 'text-[var(--text-ai)]',
  },
  shared: {
    id: 'shared',
    group: 'tree',
    label: 'Shared',
    description: 'People & collaborative spaces',
    icon: Users,
    accentClass: 'text-[var(--text-danger)]',
  },
  toRead: {
    id: 'toRead',
    group: 'tree',
    label: 'To Read',
    description: 'Unread Vault articles to revisit',
    icon: BookOpen,
    accentClass: 'text-[#4DAB9A]',
  },
};

function mergeOrder<T extends string>(saved: unknown, defaults: readonly T[]): T[] {
  if (!Array.isArray(saved)) return [...defaults];
  const valid = saved.filter((item): item is T =>
    typeof item === 'string' && (defaults as readonly string[]).includes(item),
  );
  const missing = defaults.filter((d) => !valid.includes(d));
  return [...valid, ...missing];
}

function readSidebarOrder(): SidebarOrder {
  try {
    const raw = localStorage.getItem(SIDEBAR_ORDER_STORAGE_KEY);
    if (!raw) return SIDEBAR_ORDER_DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<SidebarOrder>;
    return {
      primary: mergeOrder(parsed.primary, DEFAULT_PRIMARY_ORDER),
      tree: mergeOrder(parsed.tree, DEFAULT_TREE_ORDER),
    };
  } catch {
    return SIDEBAR_ORDER_DEFAULTS;
  }
}

function readSidebarPrefs(): SidebarPrefs {
  try {
    const raw = localStorage.getItem(SIDEBAR_PREFS_STORAGE_KEY);
    if (!raw) return SIDEBAR_PREFS_DEFAULTS;
    const parsed = JSON.parse(raw) as Partial<SidebarPrefs>;
    return {
      showShortcuts:
        typeof parsed.showShortcuts === 'boolean'
          ? parsed.showShortcuts
          : SIDEBAR_PREFS_DEFAULTS.showShortcuts,
      showCounts:
        typeof parsed.showCounts === 'boolean'
          ? parsed.showCounts
          : SIDEBAR_PREFS_DEFAULTS.showCounts,
    };
  } catch {
    return SIDEBAR_PREFS_DEFAULTS;
  }
}

function readSidebarVisibility(): SidebarVisibility {
  try {
    const saved = localStorage.getItem(SIDEBAR_VISIBILITY_STORAGE_KEY);
    if (!saved) return SIDEBAR_VISIBILITY_DEFAULTS;
    const parsed: unknown = JSON.parse(saved);
    if (!parsed || typeof parsed !== 'object') return SIDEBAR_VISIBILITY_DEFAULTS;
    return Object.fromEntries(
      Object.entries(SIDEBAR_VISIBILITY_DEFAULTS).map(([key, fallback]) => [
        key,
        typeof (parsed as Record<string, unknown>)[key] === 'boolean'
          ? (parsed as Record<string, boolean>)[key]
          : fallback,
      ]),
    ) as SidebarVisibility;
  } catch {
    return SIDEBAR_VISIBILITY_DEFAULTS;
  }
}

export function NavigationRail({
  activeLens,
  activeNoteId,
  activeCanvasId,
  activeSupertagId = null,
  collapsed,
  inboxOpen = false,
  isMobile,
  mobileOpen,
  sidebarWidth,
  isResizing,
  syncStatus,
  onSelectLens,
  onSelectNote,
  onSelectCanvas,
  onSelectSupertag,
  onCreateNote,
  onCreateCanvas,
  onQuickCapture,
  onOpenInbox,
  onOpenSearch,
  onOpenImport,
  onOpenBackup,
  onOpenShortcuts,
  onOpenTrash,
  onToggleInspector,
  onToggleCollapse,
  onSidebarWidthChange,
  onResizingChange,
}: NavigationRailProps) {
  const isCollapsed = !isMobile && collapsed;
  const collapseLabel = isMobile
    ? 'Close navigation'
    : 'Collapse sidebar (⌘\\)';
  const { theme, setTheme } = useTheme();
  const shouldReduceMotion = useReducedMotion();
  const { data: allObjects } = useObjects();
  const { supertags, createSupertag, renameSupertag, deleteSupertag } =
    useSupertags();
  const { count: triageCount } = useTriageQueue();
  const { createObject, updateObject, deleteObject } = useObjectMutations();
  const { unreadCount } = useInboxNotifications();
  const [supertagsOpen, setSupertagsOpen] = useState(true);
  const [addingSupertag, setAddingSupertag] = useState(false);
  const [newSupertagName, setNewSupertagName] = useState('');
  const [renamingTagId, setRenamingTagId] = useState<string | null>(null);
  const [renameTagDraft, setRenameTagDraft] = useState('');
  const [renamingPageId, setRenamingPageId] = useState<string | null>(null);
  const [renamePageDraft, setRenamePageDraft] = useState('');
  const [openPageMenuKey, setOpenPageMenuKey] = useState<string | null>(null);
  const [pageMenuAnchorRect, setPageMenuAnchorRect] = useState<{
    bottom: number;
    right: number;
  } | null>(null);
  const [moveSubmenuOpen, setMoveSubmenuOpen] = useState(false);
  const [moveTriggerRect, setMoveTriggerRect] = useState<{
    top: number;
    left: number;
    right: number;
    bottom: number;
  } | null>(null);
  const moveHoverTimerRef = useRef<number | null>(null);
  const pageMenuRef = useRef<HTMLDivElement | null>(null);

  const cancelCloseMoveFlyout = () => {
    if (moveHoverTimerRef.current !== null) {
      window.clearTimeout(moveHoverTimerRef.current);
      moveHoverTimerRef.current = null;
    }
  };

  const openMoveFlyout = (triggerEl: HTMLElement | null) => {
    cancelCloseMoveFlyout();
    const menuRect = pageMenuRef.current?.getBoundingClientRect();
    const itemRect = triggerEl?.getBoundingClientRect();
    if (menuRect && itemRect) {
      setMoveTriggerRect({
        top: itemRect.top,
        bottom: itemRect.bottom,
        left: menuRect.left,
        right: menuRect.right,
      });
    } else if (itemRect) {
      setMoveTriggerRect({
        top: itemRect.top,
        bottom: itemRect.bottom,
        left: itemRect.left,
        right: itemRect.right,
      });
    }
    setMoveSubmenuOpen(true);
  };

  const scheduleCloseMoveFlyout = () => {
    cancelCloseMoveFlyout();
    moveHoverTimerRef.current = window.setTimeout(() => {
      setMoveSubmenuOpen(false);
    }, 140);
  };

  const { dayStartIso, dayEndIso } = useMemo(() => {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start);
    end.setDate(end.getDate() + 1);
    return {
      dayStartIso: start.toISOString(),
      dayEndIso: end.toISOString(),
    };
  }, []);
  const { data: todayBlocks } = useTimeBlocks(dayStartIso, dayEndIso);

  const [favOpen, setFavOpen] = useState(true);
  const [recentOpen, setRecentOpen] = useState(true);
  const [privateOpen, setPrivateOpen] = useState(true);
  const [upcomingOpen, setUpcomingOpen] = useState(true);
  const [sharedOpen, setSharedOpen] = useState(true);
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});
  const [composeOpen, setComposeOpen] = useState(false);
  const [sidebarVisibility, setSidebarVisibility] = useState(readSidebarVisibility);
  const [sidebarOrder, setSidebarOrder] = useState<SidebarOrder>(readSidebarOrder);
  const [sidebarPrefs, setSidebarPrefs] = useState<SidebarPrefs>(readSidebarPrefs);
  const [draggingSidebarItem, setDraggingSidebarItem] = useState<{
    group: 'primary' | 'tree';
    id: SidebarVisibilityKey;
  } | null>(null);
  const [dragOverSidebarItem, setDragOverSidebarItem] = useState<SidebarVisibilityKey | null>(null);
  const [sidebarCustomizeOpen, setSidebarCustomizeOpen] = useState(false);
  const [peekOpen, setPeekOpen] = useState(false);
  const [hoveredPageKey, setHoveredPageKey] = useState<string | null>(null);
  const [hoveredControl, setHoveredControl] = useState<
    'search' | 'newNote' | 'canvas' | 'collapse' | 'import' | 'backup' | 'theme' | 'inbox' | 'customize' | null
  >(null);
  const peekTimerRef = useRef<number | null>(null);
  const composeMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(
        SIDEBAR_VISIBILITY_STORAGE_KEY,
        JSON.stringify(sidebarVisibility),
      );
    } catch {
      // Sidebar preferences remain usable for the current session.
    }
  }, [sidebarVisibility]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SIDEBAR_ORDER_STORAGE_KEY,
        JSON.stringify(sidebarOrder),
      );
    } catch {
      // Sidebar order remains usable for the current session.
    }
  }, [sidebarOrder]);

  useEffect(() => {
    try {
      localStorage.setItem(
        SIDEBAR_PREFS_STORAGE_KEY,
        JSON.stringify(sidebarPrefs),
      );
    } catch {
      // Sidebar display prefs remain usable for the current session.
    }
  }, [sidebarPrefs]);

  const moveSidebarItem = (
    group: 'primary' | 'tree',
    id: SidebarVisibilityKey,
    direction: -1 | 1,
  ) => {
    const shift = <T extends string>(source: T[], target: T): T[] => {
      const list = [...source];
      const idx = list.indexOf(target);
      const nextIdx = idx + direction;
      if (idx === -1 || nextIdx < 0 || nextIdx >= list.length) return source;
      const [item] = list.splice(idx, 1);
      if (item === undefined) return source;
      list.splice(nextIdx, 0, item);
      return list;
    };
    setSidebarOrder((prev) =>
      group === 'primary'
        ? { ...prev, primary: shift(prev.primary, id as PrimaryNavKey) }
        : { ...prev, tree: shift(prev.tree, id as TreeSectionKey) },
    );
  };

  const reorderSidebarItem = (
    group: 'primary' | 'tree',
    sourceId: SidebarVisibilityKey,
    targetId: SidebarVisibilityKey,
  ) => {
    if (sourceId === targetId) return;
    const swap = <T extends string>(source: T[], from: T, to: T): T[] => {
      const list = [...source];
      const fromIdx = list.indexOf(from);
      const toIdx = list.indexOf(to);
      if (fromIdx === -1 || toIdx === -1) return source;
      const [item] = list.splice(fromIdx, 1);
      if (item === undefined) return source;
      list.splice(toIdx, 0, item);
      return list;
    };
    setSidebarOrder((prev) =>
      group === 'primary'
        ? {
            ...prev,
            primary: swap(
              prev.primary,
              sourceId as PrimaryNavKey,
              targetId as PrimaryNavKey,
            ),
          }
        : {
            ...prev,
            tree: swap(
              prev.tree,
              sourceId as TreeSectionKey,
              targetId as TreeSectionKey,
            ),
          },
    );
  };

  useEffect(() => {
    if (!sidebarCustomizeOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarCustomizeOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [sidebarCustomizeOpen]);

  useEffect(() => {
    if (!composeOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (composeMenuRef.current && !composeMenuRef.current.contains(event.target as Node)) {
        setComposeOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setComposeOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [composeOpen]);

  const [footerPopover, setFooterPopover] = useState<'workspace' | 'help' | 'apps' | null>(null);
  const [workspaces, setWorkspaces] = useState<Array<{ id: string; name: string }>>(() => {
    try {
      const raw = localStorage.getItem('aether-workspaces');
      if (raw) {
        const parsed = JSON.parse(raw) as Array<{ id: string; name: string }>;
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Fallback to default workspace
    }
    return [{ id: 'default', name: 'Anurag’s OS' }];
  });
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string>(() => {
    try {
      return localStorage.getItem('aether-active-workspace') ?? 'default';
    } catch {
      return 'default';
    }
  });
  const [addingWorkspace, setAddingWorkspace] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [workspaceActionsOpen, setWorkspaceActionsOpen] = useState(false);
  const [renamingWorkspaceId, setRenamingWorkspaceId] = useState<string | null>(null);
  const [workspaceRenameDraft, setWorkspaceRenameDraft] = useState('');

  const activeWorkspace = useMemo(
    () => workspaces.find((w) => w.id === activeWorkspaceId) ?? workspaces[0],
    [workspaces, activeWorkspaceId],
  );

  useEffect(() => {
    try {
      localStorage.setItem('aether-workspaces', JSON.stringify(workspaces));
      localStorage.setItem('aether-active-workspace', activeWorkspaceId);
    } catch {
      // Ignore storage write errors
    }
  }, [workspaces, activeWorkspaceId]);
  const footerMenuRef = useRef<HTMLDivElement | null>(null);
  const footerPortalRef = useRef<HTMLDivElement | null>(null);
  const [footerAnchorRect, setFooterAnchorRect] = useState<{
    left: number;
    right: number;
    top: number;
  } | null>(null);

  useEffect(() => {
    if (!footerPopover) return;
    const updateRect = () => {
      const rect = footerMenuRef.current?.getBoundingClientRect();
      if (rect) {
        setFooterAnchorRect({
          left: rect.left,
          right: rect.right,
          top: rect.top,
        });
      }
    };
    updateRect();
    window.addEventListener('resize', updateRect);
    return () => window.removeEventListener('resize', updateRect);
  }, [footerPopover, sidebarWidth]);

  useEffect(() => {
    if (!footerPopover) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        footerMenuRef.current?.contains(target) ||
        footerPortalRef.current?.contains(target)
      ) {
        return;
      }
      setFooterPopover(null);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFooterPopover(null);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [footerPopover]);

  useEffect(() => {
    if (!openPageMenuKey) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        pageMenuRef.current &&
        !pageMenuRef.current.contains(event.target as Node)
      ) {
        setOpenPageMenuKey(null);
        setMoveSubmenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenPageMenuKey(null);
        setMoveSubmenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [openPageMenuKey]);

  const staleUnreadArticles = useMemo(() => {
    return allObjects
      .filter(
        (o) =>
          o.type === 'bookmark' &&
          !o.archived &&
          (o as TypedAetherObject<'bookmark'>).properties.readingStatus === 'unread',
      )
      .sort((a, b) => a.created_at.localeCompare(b.created_at))
      .slice(0, 2);
  }, [allObjects]);

  const recentPages = useMemo(
    () =>
      allObjects
        .filter((obj) => obj.type === 'note' || obj.type === 'canvas')
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
        .slice(0, 5),
    [allObjects],
  );

  const springTransition = shouldReduceMotion ? { duration: 0 } : SPRING_SNAPPY;

  const { favorites, privatePages, childrenByParentId, rootPages } = useMemo(() => {
    const favs: TypedAetherObject[] = [];
    const privs: TypedAetherObject[] = [];
    const childMap = new Map<string, TypedAetherObject[]>();
    const roots: TypedAetherObject[] = [];

    for (const obj of allObjects) {
      if (obj.pinned) favs.push(obj);
      if (obj.type === 'note' || obj.type === 'canvas') {
        privs.push(obj);
        const parentId =
          obj.type === 'note' && 'parentId' in obj.properties
            ? obj.properties.parentId
            : undefined;
        if (parentId) {
          const list = childMap.get(parentId) ?? [];
          list.push(obj);
          childMap.set(parentId, list);
        } else {
          roots.push(obj);
        }
      }
    }
    return {
      favorites: favs,
      privatePages: privs,
      childrenByParentId: childMap,
      rootPages: roots,
    };
  }, [allObjects]);

  useEffect(() => {
    return () => {
      if (peekTimerRef.current !== null) {
        window.clearTimeout(peekTimerRef.current);
      }
    };
  }, []);

  const handlePeekEnter = () => {
    if (peekTimerRef.current !== null) {
      window.clearTimeout(peekTimerRef.current);
    }
    peekTimerRef.current = window.setTimeout(() => {
      setPeekOpen(true);
    }, 150);
  };

  const handlePeekLeave = () => {
    if (peekTimerRef.current !== null) {
      window.clearTimeout(peekTimerRef.current);
      peekTimerRef.current = null;
    }
    setPeekOpen(false);
  };

  const handleResizePointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    onResizingChange(true);
    const startX = e.clientX;
    const startW = sidebarWidth;
    let latestW = startW;

    const handleMove = (moveEvent: PointerEvent) => {
      latestW = Math.min(380, Math.max(220, startW + (moveEvent.clientX - startX)));
      onSidebarWidthChange(latestW);
    };

    const handleUp = () => {
      onResizingChange(false);
      try {
        localStorage.setItem(WIDTH_STORAGE_KEY, String(latestW));
      } catch {
        // Ignore storage write errors
      }
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleTogglePin = (e: React.MouseEvent, obj: TypedAetherObject) => {
    e.stopPropagation();
    void updateObject({
      id: obj.id,
      type: obj.type,
      pinned: !obj.pinned,
    });
  };

  const renderPageRow = (
    obj: TypedAetherObject,
    sectionPrefix: string,
    depth = 0,
  ) => {
    const isActive =
      activeLens === 'studio' &&
      (obj.type === 'note'
        ? obj.id === activeNoteId
        : !activeNoteId && obj.id === activeCanvasId);
    const iconText =
      obj.type === 'note' && 'icon' in obj.properties && obj.properties.icon
        ? obj.properties.icon
        : null;

    const rowKey = `${sectionPrefix}-${obj.id}`;
    const isRowHovered = hoveredPageKey === rowKey;
    const childPages =
      sectionPrefix === 'priv' ? (childrenByParentId.get(obj.id) ?? []) : [];
    const hasChildren = childPages.length > 0;
    const isExpanded = Boolean(expandedNodes[obj.id]);

    return (
      <motion.div
        key={rowKey}
        initial={shouldReduceMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      >
        <motion.div
          initial={shouldReduceMotion ? false : { height: 0 }}
          animate={{ height: 38 }}
          exit={shouldReduceMotion ? { height: 38 } : { height: 0 }}
          transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden"
        >
        <div
          onMouseEnter={() => setHoveredPageKey(rowKey)}
          onMouseLeave={() => setHoveredPageKey(null)}
          style={{ paddingLeft: depth > 0 ? `${depth * 14}px` : undefined }}
          className={`group relative mx-2 mb-1 flex items-center rounded-[12px] transition-colors duration-150 ${
            isActive ? 'bg-[var(--bg-active)]' : ''
          }`}
        >
          <button
            type="button"
            onClick={() => {
              if (obj.type === 'canvas') onSelectCanvas(obj.id);
              else if (obj.type === 'note') onSelectNote(obj.id);
              else if (obj.type === 'bookmark') onSelectLens('vault');
              else if (obj.type === 'person') onSelectLens('people');
              else if (obj.type === 'task') onSelectLens('cockpit');
              else onSelectLens('shelf');
              setPeekOpen(false);
            }}
            className={`relative z-10 flex h-[34px] w-full items-center gap-2 rounded-[12px] px-2 pr-14 text-left text-[14px] transition-colors duration-150 active:scale-[0.99] ${
              isActive
                ? 'font-semibold text-[var(--text-primary)]'
                : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            {hasChildren && (
              <span
                role="button"
                tabIndex={0}
                aria-label={isExpanded ? 'Collapse sub-pages' : 'Expand sub-pages'}
                onClick={(e) => {
                  e.stopPropagation();
                  setExpandedNodes((prev) => ({
                    ...prev,
                    [obj.id]: !prev[obj.id],
                  }));
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.stopPropagation();
                    setExpandedNodes((prev) => ({
                      ...prev,
                      [obj.id]: !prev[obj.id],
                    }));
                  }
                }}
                className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-active)]"
              >
                <ChevronDown
                  className="h-3 w-3 transition-transform duration-150"
                  style={{
                    transform: isExpanded ? 'rotate(0deg)' : 'rotate(-90deg)',
                  }}
                />
              </span>
            )}
            <span className="flex min-w-0 items-center gap-2.5">
              {iconText && iconText !== 'file-text' ? (
                <span className="w-[20px] shrink-0 text-center text-[15px]">
                  {iconText}
                </span>
              ) : obj.type === 'canvas' ? (
                <CanvasGlyph active={isActive} hovered={isRowHovered} className="shrink-0" />
              ) : (
                <FileGlyph active={isActive} hovered={isRowHovered} className="shrink-0" />
              )}
              {renamingPageId === obj.id ? (
                <input
                  type="text"
                  autoFocus
                  value={renamePageDraft}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setRenamePageDraft(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Enter') {
                      const nextTitle = renamePageDraft.trim() || 'Untitled';
                      void updateObject({
                        id: obj.id,
                        type: obj.type,
                        title: nextTitle,
                      });
                      setRenamingPageId(null);
                    } else if (e.key === 'Escape') {
                      setRenamingPageId(null);
                    }
                  }}
                  onBlur={() => {
                    const nextTitle = renamePageDraft.trim() || 'Untitled';
                    void updateObject({
                      id: obj.id,
                      type: obj.type,
                      title: nextTitle,
                    });
                    setRenamingPageId(null);
                  }}
                  className="h-6 min-w-0 flex-1 rounded-[10px] border border-[var(--accent-primary)] bg-[var(--bg-canvas)] px-1.5 text-[13.5px] text-[var(--text-primary)] focus:outline-none"
                />
              ) : (
                <span className="truncate">{obj.title || 'Untitled'}</span>
              )}
            </span>
          </button>

          <div
            className={`absolute right-1 z-20 flex items-center gap-0.5 transition-opacity duration-150 ${
              openPageMenuKey === rowKey
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100'
            }`}
          >
            {obj.type === 'note' && sectionPrefix === 'priv' && (
              <Tooltip content="Add sub-page" side="top">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setExpandedNodes((prev) => ({ ...prev, [obj.id]: true }));
                    onCreateNote(obj.id);
                  }}
                  aria-label="Add sub-page"
                  className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <Plus className="h-4 w-4" strokeWidth={2} />
                </button>
              </Tooltip>
            )}
            <Tooltip content={obj.pinned ? 'Remove from Favorites' : 'Add to Favorites'} side="top">
              <button
                type="button"
                onClick={(e) => handleTogglePin(e, obj)}
                aria-label={obj.pinned ? 'Remove from Favorites' : 'Add to Favorites'}
                className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Star
                  className={`h-4 w-4 ${
                    obj.pinned ? 'fill-[var(--text-primary)] text-[var(--text-primary)]' : ''
                  }`}
                  strokeWidth={1.8}
                />
              </button>
            </Tooltip>
            <div className="relative">
              <Tooltip content="Page actions" side="top">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMoveSubmenuOpen(false);
                    const rect = e.currentTarget.getBoundingClientRect();
                    setPageMenuAnchorRect({ bottom: rect.bottom, right: rect.right });
                    setOpenPageMenuKey((prev) => (prev === rowKey ? null : rowKey));
                  }}
                  aria-label="Page actions"
                  className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <MoreHorizontal className="h-4 w-4" />
                </button>
              </Tooltip>

              {openPageMenuKey === rowKey &&
                typeof document !== 'undefined' &&
                createPortal(
                  <div
                    ref={pageMenuRef}
                    onClick={(e) => e.stopPropagation()}
                    style={{
                      boxShadow: 'var(--shadow-popover)',
                      ...(pageMenuAnchorRect
                        ? (() => {
                            const coords = computeSmartMenuPosition(
                              Math.max(8, pageMenuAnchorRect.right - 192),
                              pageMenuAnchorRect.bottom + 4,
                              192,
                              240,
                            );
                            return { top: coords.top, left: coords.left };
                          })()
                        : { top: 120, left: 48 }),
                    }}
                    className="fixed z-[80] w-48 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 text-[13px] text-[var(--text-primary)]"
                  >
                  <button
                    type="button"
                    onMouseEnter={() => {
                      cancelCloseMoveFlyout();
                      setMoveSubmenuOpen(false);
                    }}
                    onClick={() => {
                      setOpenPageMenuKey(null);
                      setMoveSubmenuOpen(false);
                      setRenamePageDraft(obj.title || '');
                      setRenamingPageId(obj.id);
                    }}
                    className="flex h-7 w-full items-center gap-2 rounded-[10px] px-2 text-left hover:bg-[var(--bg-hover)]"
                  >
                    <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>Rename</span>
                  </button>

                  <button
                    type="button"
                    onMouseEnter={() => {
                      cancelCloseMoveFlyout();
                      setMoveSubmenuOpen(false);
                    }}
                    onClick={() => {
                      setOpenPageMenuKey(null);
                      setMoveSubmenuOpen(false);
                      void createObject({
                        type: obj.type,
                        title: `${obj.title || 'Untitled'} (Copy)`,
                        content: obj.content,
                        properties: obj.properties,
                      });
                    }}
                    className="flex h-7 w-full items-center gap-2 rounded-[10px] px-2 text-left hover:bg-[var(--bg-hover)]"
                  >
                    <Copy className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>Duplicate</span>
                  </button>

                  {obj.type === 'note' && (
                    <div
                      onMouseEnter={(e) => openMoveFlyout(e.currentTarget)}
                      onMouseLeave={scheduleCloseMoveFlyout}
                      className="relative"
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          if (moveSubmenuOpen) {
                            setMoveSubmenuOpen(false);
                          } else {
                            openMoveFlyout(e.currentTarget);
                          }
                        }}
                        className={`flex h-7 w-full items-center justify-between rounded-[10px] px-2 text-left transition-colors ${
                          moveSubmenuOpen
                            ? 'bg-[var(--bg-hover)]'
                            : 'hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <FolderInput className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          <span>Move to…</span>
                        </span>
                        <ChevronDown className="h-3 w-3 -rotate-90 text-[var(--text-muted)]" />
                      </button>

                      <AnimatePresence>
                        {moveSubmenuOpen && moveTriggerRect && (() => {
                          const flyoutCoords = computeFlyoutPosition(
                            moveTriggerRect,
                            208,
                            188,
                          );
                          const slideX = flyoutCoords.flippedHorizontal ? 6 : -6;
                          return (
                            <motion.div
                              key="move-flyout"
                              initial={{ opacity: 0, scale: 0.96, x: slideX }}
                              animate={{ opacity: 1, scale: 1, x: 0 }}
                              exit={{ opacity: 0, scale: 0.96, x: slideX }}
                              transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                              onMouseEnter={cancelCloseMoveFlyout}
                              onMouseLeave={scheduleCloseMoveFlyout}
                              style={{
                                boxShadow: 'var(--shadow-popover)',
                                top: flyoutCoords.top,
                                left: flyoutCoords.left,
                                transformOrigin: flyoutCoords.flippedHorizontal
                                  ? 'right top'
                                  : 'left top',
                              }}
                              className="fixed z-[85] max-h-48 w-52 space-y-0.5 overflow-y-auto rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 text-[13px] text-[var(--text-primary)]"
                            >
                          <button
                            type="button"
                            onClick={() => {
                              setOpenPageMenuKey(null);
                              setMoveSubmenuOpen(false);
                              void updateObject({
                                id: obj.id,
                                type: 'note',
                                properties: {
                                  ...(obj as TypedAetherObject<'note'>).properties,
                                  parentId: undefined,
                                },
                              });
                            }}
                            className="flex h-7 w-full items-center rounded-[10px] px-2 text-left text-[12px] hover:bg-[var(--bg-hover)]"
                          >
                            Top level (Root)
                          </button>
                          {privatePages
                            .filter((p) => p.type === 'note' && p.id !== obj.id)
                            .map((target) => (
                              <button
                                key={target.id}
                                type="button"
                                onClick={() => {
                                  setOpenPageMenuKey(null);
                                  setMoveSubmenuOpen(false);
                                  setExpandedNodes((prev) => ({
                                    ...prev,
                                    [target.id]: true,
                                  }));
                                  void updateObject({
                                    id: obj.id,
                                    type: 'note',
                                    properties: {
                                      ...(obj as TypedAetherObject<'note'>).properties,
                                      parentId: target.id,
                                    },
                                  });
                                }}
                                className="flex h-7 w-full items-center truncate rounded-[10px] px-2 text-left text-[12px] hover:bg-[var(--bg-hover)]"
                              >
                                {target.title || 'Untitled'}
                              </button>
                            ))}
                            </motion.div>
                          );
                        })()}
                      </AnimatePresence>
                    </div>
                  )}

                  <div className="my-1 h-px bg-[var(--border-hairline)]" />

                  <button
                    type="button"
                    onMouseEnter={() => {
                      cancelCloseMoveFlyout();
                      setMoveSubmenuOpen(false);
                    }}
                    onClick={() => {
                      setOpenPageMenuKey(null);
                      setMoveSubmenuOpen(false);
                      void deleteObject(obj.id, 'soft');
                    }}
                    className="flex h-7 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[var(--text-danger)] hover:bg-[var(--bg-hover)]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Delete</span>
                  </button>
                </div>,
                document.body,
              )}
            </div>
          </div>
        </div>

        </motion.div>

        <AnimatePresence initial={false}>
          {hasChildren && isExpanded && (
            <motion.div
              key={`${rowKey}-children`}
              initial={shouldReduceMotion ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              className="mt-0.5 flex flex-col overflow-hidden"
            >
              <AnimatePresence initial={false}>
                {childPages.map((child) =>
                  renderPageRow(child, sectionPrefix, depth + 1),
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
    );
  };

  const sidebarBody = (
    <div className="relative h-full w-full bg-[var(--bg-sidebar)]">
      <div
        aria-hidden={sidebarCustomizeOpen}
        inert={sidebarCustomizeOpen}
        className="flex h-full w-full flex-col select-none"
      >
      {/* Zone 1: Frame Header (unified 14px left/right inset) */}
      <div className="relative flex h-[52px] shrink-0 items-center justify-between border-b border-[var(--border-hairline)]/60 pl-3.5 pr-2">
        <div className="flex min-w-0 items-center gap-3">
          <AetherBrandMark className="shrink-0 text-[var(--text-primary)]" />
          <span className="truncate text-[15px] font-semibold tracking-[-0.015em] text-[var(--text-primary)]">
            Aether
          </span>
        </div>

        <div className="flex items-center gap-0.5">
          <Tooltip content="Inbox" side="bottom">
            <button
              type="button"
              aria-label="Inbox"
              aria-pressed={inboxOpen}
              onClick={() => {
                setComposeOpen(false);
                onOpenInbox();
              }}
              onMouseEnter={() => setHoveredControl('inbox')}
              onMouseLeave={() => setHoveredControl(null)}
              className={`relative flex h-8 w-8 items-center justify-center rounded-[10px] transition-colors duration-150 active:scale-95 ${
                inboxOpen
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <InboxGlyph
                active={inboxOpen}
                hovered={hoveredControl === 'inbox'}
              />
              {unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-[var(--accent-primary)]" />
              )}
            </button>
          </Tooltip>

          <div ref={composeMenuRef} className="relative">
            <Tooltip content="New" side="bottom" disabled={composeOpen}>
              <button
                type="button"
                aria-label="Compose"
                onClick={() => setComposeOpen((prev) => !prev)}
                onMouseEnter={() => setHoveredControl('newNote')}
                onMouseLeave={() => setHoveredControl(null)}
                className="flex h-8 w-8 items-center justify-center rounded-[10px] text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
              >
                <NewNoteGlyph hovered={hoveredControl === 'newNote'} />
              </button>
            </Tooltip>

            <AnimatePresence>
              {composeOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.14 }}
                  style={{ boxShadow: 'var(--shadow-menu)' }}
                  className="absolute top-9 right-0 z-50 w-44 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 text-[13.5px]"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setComposeOpen(false);
                      onCreateNote();
                    }}
                    className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <FileText className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>New Page</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setComposeOpen(false);
                      onOpenSearch();
                    }}
                    className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <MessageSquare className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>AI Chat</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setComposeOpen(false);
                      onCreateNote();
                      window.setTimeout(() => {
                        window.dispatchEvent(new CustomEvent('aether-insert-notetaker'));
                      }, 150);
                    }}
                    className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <Mic className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>Notetaker</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setComposeOpen(false);
                      onSelectLens('vault');
                    }}
                    className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <Table2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>Database</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {!isCollapsed && (
            <Tooltip
              content={isMobile ? 'Close navigation' : 'Collapse sidebar'}
              shortcut={isMobile ? undefined : ['⌘', '\\']}
              side="bottom"
            >
              <button
                type="button"
                aria-label={collapseLabel}
                onClick={onToggleCollapse}
                onMouseEnter={() => setHoveredControl('collapse')}
                onMouseLeave={() => setHoveredControl(null)}
                className="flex h-8 w-8 items-center justify-center rounded-[10px] text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
              >
                <CollapseRailGlyph hovered={hoveredControl === 'collapse'} />
              </button>
            </Tooltip>
          )}
        </div>
      </div>

      {/* Zone 2: Search, primary destinations, and quick actions */}
      <div className="space-y-1.5 px-1.5 pt-2.5 pb-2">
        <button
          type="button"
          onClick={onOpenSearch}
          onMouseEnter={() => setHoveredControl('search')}
          onMouseLeave={() => setHoveredControl(null)}
          className="group flex h-[34px] w-full items-center justify-between rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 px-3 text-[14px] font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:border-[var(--border-strong)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] active:scale-[0.99]"
        >
          <span className="flex min-w-0 items-center gap-2.5">
            <SearchGlyph hovered={hoveredControl === 'search'} className="h-[20px] w-[20px]" />
          <span className="truncate">Search or capture…</span>
          </span>
          {sidebarPrefs.showShortcuts && (
            <kbd className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none text-[var(--text-muted)] transition-colors group-hover:text-[var(--text-secondary)]">
              ⌘K
            </kbd>
          )}
        </button>

        <nav aria-label="Primary zones" className="flex flex-col gap-0.5 pt-0.5">
          {sidebarVisibility.home && (
            <button
              type="button"
              style={{ order: sidebarOrder.primary.indexOf('home') }}
              onClick={() => {
                onSelectLens('home');
                setPeekOpen(false);
              }}
              aria-current={activeLens === 'home' ? 'page' : undefined}
              className={`group relative flex h-[36px] w-full items-center justify-between rounded-[10px] px-2 text-[14.5px] transition-colors duration-150 ${
                activeLens === 'home'
                  ? 'bg-[var(--bg-active)] font-semibold text-[var(--text-primary)]'
                  : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Home className="h-[18px] w-[18px]" />
                <span>Home</span>
              </span>
            </button>
          )}
          {sidebarVisibility.today && (
          <button
            type="button"
            style={{ order: sidebarOrder.primary.indexOf('today') }}
            onClick={() => {
              onSelectLens('now');
              setPeekOpen(false);
            }}
            aria-current={activeLens === 'now' && !activeSupertagId ? 'page' : undefined}
            className={`group relative flex h-[36px] w-full items-center justify-between rounded-[10px] px-2 text-[14.5px] transition-colors duration-150 ${
              (activeLens === 'now' || activeLens === 'today' || activeLens === 'cockpit') &&
              !activeSupertagId
                ? 'bg-[var(--bg-active)] font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)]'
                : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <CalendarDays className="h-[18px] w-[18px] text-[var(--accent-primary)]" />
              <span>Now</span>
            </span>
            <span className="flex items-center gap-1.5">
              {triageCount > 0 && (
                <span className="rounded-full bg-[var(--accent-soft)] px-1.5 py-0.5 tabular-nums text-[11px] font-semibold leading-none text-[var(--accent-text)]">
                  {triageCount}
                </span>
              )}
              {sidebarPrefs.showShortcuts && (
                <kbd className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none text-[var(--text-muted)]">
                  ⌘1
                </kbd>
              )}
            </span>
          </button>
          )}
          {sidebarVisibility.library && (
          <button
            type="button"
            style={{ order: sidebarOrder.primary.indexOf('library') }}
            onClick={() => {
              onSelectLens('library');
              setPeekOpen(false);
            }}
            aria-current={activeLens === 'library' && !activeSupertagId ? 'page' : undefined}
            className={`group relative flex h-[36px] w-full items-center justify-between rounded-[10px] px-2 text-[14.5px] transition-colors duration-150 ${
              (activeLens === 'library' ||
                activeLens === 'vault' ||
                activeLens === 'people' ||
                activeLens === 'shelf') &&
              !activeSupertagId
                ? 'bg-[var(--bg-active)] font-semibold text-[var(--text-primary)] ring-1 ring-[var(--border-hairline)]'
                : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <BookOpen className="h-[18px] w-[18px] text-[var(--text-secondary)]" />
              <span>Library</span>
            </span>
            {sidebarPrefs.showShortcuts && (
              <kbd className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none text-[var(--text-muted)]">
                ⌘2
              </kbd>
            )}
          </button>
          )}
        </nav>

        <div className="mt-1 flex flex-col gap-0.5 pb-2">
          <button
            type="button"
            onClick={() => onCreateNote()}
            onMouseEnter={() => setHoveredControl('newNote')}
            onMouseLeave={() => setHoveredControl(null)}
            className="flex h-[36px] items-center gap-2.5 rounded-[12px] px-2 text-[14px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <NewNoteGlyph hovered={hoveredControl === 'newNote'} className="shrink-0" />
            <span className="whitespace-nowrap">New page</span>
          </button>
          <button
            type="button"
            onClick={onQuickCapture}
            className="flex h-[36px] items-center gap-2.5 rounded-[12px] px-2 text-[14px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <MessageSquare className="h-5 w-5 shrink-0" strokeWidth={1.8} />
            <span className="whitespace-nowrap">Quick capture</span>
          </button>
          <button
            type="button"
            onClick={onCreateCanvas}
            onMouseEnter={() => setHoveredControl('canvas')}
            onMouseLeave={() => setHoveredControl(null)}
            className="flex h-[36px] items-center gap-2.5 rounded-[12px] px-2 text-[14px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <CanvasGlyph hovered={hoveredControl === 'canvas'} className="h-5 w-5 shrink-0" />
            <span className="whitespace-nowrap">New canvas</span>
          </button>
        </div>
      </div>

      <div className="border-t border-[var(--border-hairline)]" />

      {/* Zone 4: Workspace Content Tree */}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto pt-1.5 pb-3">
        {sidebarVisibility.upcoming && (
          <div style={{ order: sidebarOrder.tree.indexOf('upcoming') }}>
            <button
              type="button"
              onClick={() => setUpcomingOpen((prev) => !prev)}
              className="mx-1 flex h-7 w-[calc(100%-0.5rem)] items-center justify-between rounded-[12px] px-1.5 text-[12px] font-semibold uppercase tracking-[0.045em] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <span className="flex items-center gap-2">
                <ChevronDown
                  className="h-3.5 w-3.5 transition-transform duration-150"
                  style={{
                    transform: upcomingOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                  }}
                />
                <span>Upcoming</span>
              </span>
              {sidebarPrefs.showCounts && (
                <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                  {todayBlocks.length}
                </span>
              )}
            </button>
            {upcomingOpen && (
              <div className="mt-0.5 px-1.5">
                {todayBlocks.length === 0 ? (
                  <button
                    type="button"
                    onClick={() => onSelectLens('cockpit')}
                    className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[13px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]"
                  >
                    <Calendar className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">Schedule in Cockpit</span>
                  </button>
                ) : (
                  todayBlocks.slice(0, 3).map((block) => (
                    <button
                      key={block.id}
                      type="button"
                      onClick={() => onSelectLens('cockpit')}
                      className="flex h-8 w-full items-center justify-between gap-2 rounded-[10px] px-2 text-left text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    >
                      <span className="truncate">{block.title}</span>
                      <span className="shrink-0 tabular-nums text-[11px] text-[var(--text-muted)]">
                        {new Date(block.start_at).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {sidebarVisibility.recents && (
          <div style={{ order: sidebarOrder.tree.indexOf('recents') }}>
            <button
              type="button"
              onClick={() => setRecentOpen((prev) => !prev)}
              className="mx-1 flex h-7 w-[calc(100%-0.5rem)] items-center justify-between rounded-[12px] px-1.5 text-[12px] font-semibold uppercase tracking-[0.045em] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <span className="flex items-center gap-2">
                <ChevronDown
                  className="h-3.5 w-3.5 transition-transform duration-150"
                  style={{ transform: recentOpen ? 'rotate(0deg)' : 'rotate(-90deg)' }}
                />
                <span>Recents</span>
              </span>
              {sidebarPrefs.showCounts && (
                <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                  {recentPages.length}
                </span>
              )}
            </button>
            {recentOpen && (
              <div className="mt-0.5 flex flex-col">
                <AnimatePresence initial={false}>
                  {recentPages.length > 0 ? (
                    recentPages.map((obj) => renderPageRow(obj, 'recent'))
                  ) : (
                    <motion.p
                      key="recent-empty"
                      initial={shouldReduceMotion ? false : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 32 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      className="flex items-center gap-2 overflow-hidden px-3 text-[12px] text-[var(--text-muted)]"
                    >
                      <Clock3 className="h-3.5 w-3.5 shrink-0" />
                      Recently updated pages appear here
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>
            )}
          </div>
        )}

        {sidebarVisibility.favorites && (
          <div
            style={{ order: sidebarOrder.tree.indexOf('favorites') }}
            className="group/fav"
          >
            <button
              type="button"
              onClick={() => setFavOpen((prev) => !prev)}
              className="mx-1 flex h-7 w-[calc(100%-0.5rem)] items-center justify-between rounded-[12px] px-1.5 text-[12.5px] font-semibold uppercase tracking-[0.045em] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <span className="flex items-center gap-2">
                <ChevronDown
                  className="h-3.5 w-3.5 shrink-0 transition-transform duration-150"
                  strokeWidth={2}
                  style={{ transform: favOpen ? 'rotate(0deg)' : 'rotate(-90deg)' }}
                />
                <span className="flex items-center gap-1.5">
                  <Star className="h-3.5 w-3.5 fill-[var(--pill-yellow-fg)] text-[var(--pill-yellow-fg)]" />
                  <span>Favorites</span>
                </span>
              </span>
              {sidebarPrefs.showCounts && (
                <span className="text-[11.5px] font-medium tabular-nums text-[var(--text-muted)]">
                  {favorites.length}
                </span>
              )}
            </button>
            <AnimatePresence initial={false}>
              {favOpen && (
                <motion.div
                  initial={{ opacity: 0, transform: 'translateY(-4px)' }}
                  animate={{ opacity: 1, transform: 'translateY(0px)' }}
                  exit={{ opacity: 0, transform: 'translateY(-4px)' }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className="mt-0.5 flex flex-col"
                >
                  <AnimatePresence initial={false}>
                    {favorites.length > 0 ? (
                      favorites.map((obj) => renderPageRow(obj, 'fav'))
                    ) : (
                      <motion.p
                        key="fav-empty"
                        initial={shouldReduceMotion ? false : { opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 32 }}
                        exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                        className="flex items-center gap-2 overflow-hidden px-3 text-[12px] text-[var(--text-muted)]"
                      >
                        <Star className="h-3.5 w-3.5 shrink-0" />
                        Pin pages to keep them here
                      </motion.p>
                    )}
                  </AnimatePresence>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {sidebarVisibility.pages && (
          <div
            style={{ order: sidebarOrder.tree.indexOf('pages') }}
            className="group/pages"
          >
          <div className="mx-1 flex h-7 w-[calc(100%-0.5rem)] items-center justify-between rounded-[12px] px-1.5">
            <button
              type="button"
              onClick={() => setPrivateOpen((prev) => !prev)}
              className="flex h-7 flex-1 items-center gap-2 text-left text-[12px] font-semibold uppercase tracking-[0.045em] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            >
              <ChevronDown
                className="h-3.5 w-3.5 transition-transform duration-150"
                style={{
                  transform: privateOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                }}
              />
              <span className="flex items-center gap-1.5">
                <span>Pages</span>
                {privatePages.length > 0 && (
                  <span className="text-[11px] font-medium tabular-nums text-[var(--text-muted)]">
                    {privatePages.length}
                  </span>
                )}
              </span>
            </button>
            <div className="-mr-0.5 flex items-center gap-0.5">
              <Tooltip content="New Note" side="top">
                <button
                  type="button"
                  aria-label="New Note"
                  onClick={() => onCreateNote()}
                  className="group/btn flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
                >
                  <Plus
                    className="h-4 w-4 transition-transform duration-200 ease-out group-hover/btn:rotate-90"
                    strokeWidth={2}
                  />
                </button>
              </Tooltip>
              <Tooltip content="New Canvas" side="top">
                <button
                  type="button"
                  aria-label="New Canvas"
                  onClick={onCreateCanvas}
                  className="group/btn flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-95"
                >
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="h-[17px] w-[17px] transition-transform duration-200 ease-out group-hover/btn:scale-110"
                >
                  <path
                    d="M7.5 8L12 12M16.5 8L12 12M12 12V17.5"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeOpacity="0.65"
                  />
                  <circle cx="6.5" cy="7" r="2.3" stroke="currentColor" strokeWidth="1.8" />
                  <circle cx="17.5" cy="7" r="2.3" stroke="currentColor" strokeWidth="1.8" />
                  <circle cx="12" cy="18" r="2.3" stroke="currentColor" strokeWidth="1.8" />
                </svg>
                </button>
              </Tooltip>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {privateOpen && (
              <motion.div
                initial={{ opacity: 0, transform: 'translateY(-4px)' }}
                animate={{ opacity: 1, transform: 'translateY(0px)' }}
                exit={{ opacity: 0, transform: 'translateY(-4px)' }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                className="mt-0.5 flex flex-col"
              >
                <AnimatePresence initial={false}>
                  {rootPages.length > 0 ? (
                    rootPages.slice(0, 40).map((obj) => renderPageRow(obj, 'priv', 0))
                  ) : (
                    <motion.button
                      key="pages-empty"
                      type="button"
                      initial={shouldReduceMotion ? false : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 34 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                      onClick={() => onCreateNote()}
                      className="mx-1 flex items-center gap-2.5 overflow-hidden rounded-[12px] px-1.5 text-left text-[13.5px] text-[var(--text-muted)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]"
                    >
                      <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center">
                        <Plus className="h-3.5 w-3.5" strokeWidth={1.8} />
                      </span>
                      <span>New page</span>
                    </motion.button>
                  )}
                </AnimatePresence>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        )}

        {/* Supertags Section */}
        {sidebarVisibility.supertags && (
          <div
            style={{ order: sidebarOrder.tree.indexOf('supertags') }}
            className="group/tags"
          >
          <div className="mx-1 flex h-7 w-[calc(100%-0.5rem)] items-center justify-between rounded-[12px] px-1.5">
            <button
              type="button"
              onClick={() => setSupertagsOpen((prev) => !prev)}
              className="flex h-7 items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.045em] text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            >
              <ChevronDown
                className="h-3.5 w-3.5 transition-transform duration-150"
                style={{
                  transform: supertagsOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                }}
              />
              <span>Supertags</span>
              <span className="tabular-nums text-[11px] font-medium text-[var(--text-muted)]">
                {supertags.length}
              </span>
            </button>

            <Tooltip content="New Supertag" side="top">
              <button
                type="button"
                onClick={() => {
                  setSupertagsOpen(true);
                  setAddingSupertag((prev) => !prev);
                }}
                aria-label="New Supertag"
                className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <Plus className="h-4 w-4" strokeWidth={2} />
              </button>
            </Tooltip>
          </div>

          {addingSupertag && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newSupertagName.trim()) return;
                void createSupertag({ name: newSupertagName.trim() });
                setNewSupertagName('');
                setAddingSupertag(false);
              }}
              className="mx-2 mt-1 flex items-center gap-1"
            >
              <input
                type="text"
                autoFocus
                value={newSupertagName}
                onChange={(e) => setNewSupertagName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') setAddingSupertag(false);
                }}
                placeholder="#tag name…"
                className="h-7 flex-1 rounded-[10px] border border-[var(--accent-primary)] bg-[var(--bg-canvas)] px-2 text-[12.5px] focus:outline-none"
              />
            </form>
          )}

          {supertagsOpen && (
            <div className="mt-0.5 flex flex-col px-1">
              <AnimatePresence initial={false}>
                {supertags.map((tag) => {
                  const isSelected = activeSupertagId === tag.id;
                  return (
                    <motion.div
                      key={tag.id}
                      initial={shouldReduceMotion ? false : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 34 }}
                      exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <div
                        className={`group/tagrow mb-0.5 flex h-8 w-full items-center justify-between rounded-[10px] px-2 text-[13.5px] transition-colors ${
                          isSelected
                            ? 'bg-[var(--bg-active)] font-medium text-[var(--text-primary)]'
                            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                    {renamingTagId === tag.id ? (
                      <input
                        type="text"
                        autoFocus
                        value={renameTagDraft}
                        onChange={(e) => setRenameTagDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            void renameSupertag(tag.id, renameTagDraft);
                            setRenamingTagId(null);
                          } else if (e.key === 'Escape') {
                            setRenamingTagId(null);
                          }
                        }}
                        onBlur={() => {
                          void renameSupertag(tag.id, renameTagDraft);
                          setRenamingTagId(null);
                        }}
                        className="h-6 flex-1 rounded-[10px] border border-[var(--accent-primary)] bg-[var(--bg-canvas)] px-1.5 text-[12.5px] focus:outline-none"
                      />
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSupertag?.(tag.id);
                          setPeekOpen(false);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2 text-left"
                      >
                        <span>{tag.icon}</span>
                        <span className="truncate">#{tag.name}</span>
                      </button>
                    )}

                    <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover/tagrow:opacity-100">
                      <Tooltip content="Rename" side="top">
                        <button
                          type="button"
                          onClick={() => {
                            setRenameTagDraft(tag.name);
                            setRenamingTagId(tag.id);
                          }}
                          aria-label={`Rename #${tag.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </Tooltip>
                      <Tooltip content="Delete" side="top">
                        <button
                          type="button"
                          onClick={() => void deleteSupertag(tag.id)}
                          aria-label={`Delete #${tag.name}`}
                          className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-active)] hover:text-[var(--text-danger)]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </Tooltip>
                    </div>
                    <Hash className="h-3 w-3 shrink-0 text-[var(--text-muted)] group-hover/tagrow:hidden" />
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}
        </div>
        )}

        {sidebarVisibility.shared && (
          <div style={{ order: sidebarOrder.tree.indexOf('shared') }}>
            <button
              type="button"
              onClick={() => setSharedOpen((prev) => !prev)}
              className="mx-1 flex h-7 w-[calc(100%-0.5rem)] items-center justify-between rounded-[12px] px-1.5 text-[12px] font-semibold uppercase tracking-[0.045em] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <span className="flex items-center gap-2">
                <ChevronDown
                  className="h-3.5 w-3.5 transition-transform duration-150"
                  style={{
                    transform: sharedOpen ? 'rotate(0deg)' : 'rotate(-90deg)',
                  }}
                />
                <span>Shared</span>
              </span>
            </button>
            {sharedOpen && (
              <div className="mt-0.5 px-1.5">
                <button
                  type="button"
                  onClick={() => onSelectLens('people')}
                  className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[13px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-secondary)]"
                >
                  <Users className="h-3.5 w-3.5 shrink-0" />
                  <span>Start collaborating</span>
                </button>
              </div>
            )}
          </div>
        )}
        {sidebarVisibility.toRead && staleUnreadArticles.length > 0 && (
          <div style={{ order: sidebarOrder.tree.indexOf('toRead') }}>
            <div className="mx-1 flex h-7 w-[calc(100%-0.5rem)] items-center justify-between px-1.5 text-[12px] font-semibold uppercase tracking-[0.045em] text-[var(--text-secondary)]">
              <span>To Read</span>
              <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                {staleUnreadArticles.length}
              </span>
            </div>
            <div className="mt-0.5 flex flex-col gap-0.5 px-1">
              {staleUnreadArticles.map((art) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => {
                    onSelectLens('vault');
                    setPeekOpen(false);
                  }}
                  className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[13px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0 text-[#4DAB9A]" />
                  <span className="truncate">{art.title || 'Saved article'}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Zone 5: Notion-Faithful Bottom Workspace, Help (?) & App Switcher (⊞) Footer */}
      <div
        ref={footerMenuRef}
        className="relative flex flex-col border-t border-[var(--border-hairline)] px-1.5 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))]"
      >
        {typeof document !== 'undefined' &&
          createPortal(
            <div ref={footerPortalRef}>
              <AnimatePresence>
                {footerPopover === 'workspace' && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.14 }}
                    style={{
                      boxShadow: 'var(--shadow-popover)',
                      left: footerAnchorRect ? footerAnchorRect.left + 6 : 8,
                      bottom: footerAnchorRect
                        ? window.innerHeight - footerAnchorRect.top + 6
                        : 52,
                    }}
                    className="fixed z-[70] w-[276px] rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 text-[13.5px]"
                  >
              <div className="mb-1 flex items-center gap-2.5 border-b border-[var(--border-hairline)] px-2 py-2">
                <AetherBrandMark className="h-7 w-7 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold text-[var(--text-primary)]">
                    {activeWorkspace?.name ?? 'Anurag’s OS'}
                  </div>
                  <div className="text-[11.5px] text-[var(--text-secondary)]">
                    {rootPages.length} {rootPages.length === 1 ? 'page' : 'pages'} · {allObjects.length} objects
                  </div>
                </div>
              </div>

              <div className="space-y-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setFooterPopover(null);
                    onOpenBackup();
                  }}
                  className="flex h-8 w-full items-center gap-2.5 rounded-[10px] px-2 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <SettingsGlyph
                    hovered={false}
                    className="h-[17px] w-[17px] shrink-0 text-[var(--text-secondary)]"
                  />
                  <span>Settings & Backup</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFooterPopover(null);
                    onOpenImport();
                  }}
                  className="flex h-8 w-full items-center gap-2.5 rounded-[10px] px-2 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <ImportGlyph
                    hovered={false}
                    className="h-[17px] w-[17px] shrink-0 text-[var(--text-secondary)]"
                  />
                  <span>Import Workspace</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFooterPopover(null);
                    setSidebarCustomizeOpen(true);
                  }}
                  className="flex h-8 w-full items-center gap-2.5 rounded-[10px] px-2 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <CustomizeSidebarGlyph
                    hovered={false}
                    className="h-[17px] w-[17px] shrink-0 text-[var(--text-secondary)]"
                  />
                  <span>Customize sidebar</span>
                </button>

                {onOpenShortcuts && (
                  <button
                    type="button"
                    onClick={() => {
                      setFooterPopover(null);
                      onOpenShortcuts();
                    }}
                    className="flex h-8 w-full items-center justify-between rounded-[10px] px-2 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <span className="flex items-center gap-2.5">
                      <Keyboard className="h-[17px] w-[17px] shrink-0 text-[var(--text-secondary)]" />
                      <span>Keyboard shortcuts</span>
                    </span>
                    <kbd className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none text-[var(--text-muted)]">
                      ?
                    </kbd>
                  </button>
                )}
              </div>

              <div className="my-1 h-px bg-[var(--border-hairline)]" />

              <div className="space-y-0.5">
                <div className="relative flex items-center justify-between px-2 py-0.5">
                  <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                    Workspaces
                  </span>
                  <button
                    type="button"
                    aria-label="Workspace options"
                    onClick={() => setWorkspaceActionsOpen((prev) => !prev)}
                    className="flex h-6 w-6 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <MoreHorizontal className="h-3.5 w-3.5" />
                  </button>

                  <AnimatePresence>
                    {workspaceActionsOpen && (
                      <motion.div
                        key="workspace-actions-flyout"
                        initial={{ opacity: 0, scale: 0.96, x: -6 }}
                        animate={{ opacity: 1, scale: 1, x: 0 }}
                        exit={{ opacity: 0, scale: 0.96, x: -6 }}
                        transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                        style={{ boxShadow: 'var(--shadow-popover)' }}
                        className={`absolute top-7 z-20 w-[184px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 text-[13.5px] ${
                          footerAnchorRect && footerAnchorRect.left + 280 + 184 < window.innerWidth - 12
                            ? 'left-full ml-1.5'
                            : 'right-0'
                        }`}
                      >
                      <button
                        type="button"
                        onClick={() => {
                          setWorkspaceActionsOpen(false);
                          if (activeWorkspace) {
                            setRenamingWorkspaceId(activeWorkspace.id);
                            setWorkspaceRenameDraft(activeWorkspace.name);
                          }
                        }}
                        className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <Pencil className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                        <span>Rename active</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setWorkspaceActionsOpen(false);
                          setAddingWorkspace(true);
                        }}
                        className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <Plus className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                        <span>Create workspace</span>
                      </button>
                    </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {workspaces.map((ws) => {
                  const isCurrent = ws.id === activeWorkspace?.id;
                  const isRenaming = renamingWorkspaceId === ws.id;
                  return (
                    <div
                      key={ws.id}
                      className="group/ws flex h-8 w-full items-center justify-between gap-2 rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
                    >
                      {isRenaming ? (
                        <input
                          type="text"
                          autoFocus
                          value={workspaceRenameDraft}
                          onChange={(e) => setWorkspaceRenameDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              const trimmed = workspaceRenameDraft.trim();
                              if (trimmed) {
                                setWorkspaces((prev) =>
                                  prev.map((item) =>
                                    item.id === ws.id ? { ...item, name: trimmed } : item,
                                  ),
                                );
                              }
                              setRenamingWorkspaceId(null);
                            } else if (e.key === 'Escape') {
                              setRenamingWorkspaceId(null);
                            }
                          }}
                          onBlur={() => {
                            const trimmed = workspaceRenameDraft.trim();
                            if (trimmed) {
                              setWorkspaces((prev) =>
                                prev.map((item) =>
                                  item.id === ws.id ? { ...item, name: trimmed } : item,
                                ),
                              );
                            }
                            setRenamingWorkspaceId(null);
                          }}
                          className="h-7 flex-1 rounded-[10px] border border-[var(--accent-primary)] bg-[var(--bg-canvas)] px-2 text-[13.5px] font-medium text-[var(--text-primary)] focus:outline-none"
                        />
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setActiveWorkspaceId(ws.id);
                            setWorkspaceActionsOpen(false);
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left font-medium text-[var(--text-primary)]"
                        >
                          {ws.id === 'default' ? (
                            <AetherBrandMark className="h-5 w-5 shrink-0" />
                          ) : (
                            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-[10px] bg-[var(--bg-active)] text-[11px] font-semibold text-[var(--text-primary)]">
                              {ws.name.slice(0, 1).toUpperCase()}
                            </span>
                          )}
                          <span className="truncate">{ws.name}</span>
                        </button>
                      )}

                      <div className="flex shrink-0 items-center gap-1">
                        {ws.id !== 'default' && !isRenaming && (
                          <button
                            type="button"
                            aria-label={`Remove ${ws.name}`}
                            onClick={() => {
                              setWorkspaces((prev) => prev.filter((item) => item.id !== ws.id));
                              if (activeWorkspaceId === ws.id) {
                                setActiveWorkspaceId('default');
                              }
                            }}
                            className="hidden h-5 w-5 items-center justify-center rounded-[10px] text-[var(--text-muted)] group-hover/ws:flex hover:bg-[var(--bg-active)] hover:text-[var(--text-danger)]"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                        {isCurrent && !isRenaming && (
                          <Check className="h-4 w-4 shrink-0 text-[var(--text-primary)]" strokeWidth={2} />
                        )}
                      </div>
                    </div>
                  );
                })}

                {addingWorkspace ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const trimmed = newWorkspaceName.trim();
                      if (!trimmed) {
                        setAddingWorkspace(false);
                        return;
                      }
                      const id = `ws-${Date.now()}`;
                      setWorkspaces((prev) => [...prev, { id, name: trimmed }]);
                      setActiveWorkspaceId(id);
                      setNewWorkspaceName('');
                      setAddingWorkspace(false);
                    }}
                    className="px-2.5 py-1"
                  >
                    <input
                      type="text"
                      autoFocus
                      value={newWorkspaceName}
                      onChange={(e) => setNewWorkspaceName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setAddingWorkspace(false);
                          setNewWorkspaceName('');
                        }
                      }}
                      placeholder="Workspace name…"
                      className="h-8 w-full rounded-[10px] border border-[var(--accent-primary)] bg-[var(--bg-canvas)] px-2.5 text-[13.5px] text-[var(--text-primary)] focus:outline-none"
                    />
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAddingWorkspace(true)}
                    className="flex h-8 w-full items-center gap-2.5 rounded-[10px] px-2 font-medium text-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <Plus className="h-4 w-4 shrink-0" strokeWidth={2} />
                    <span>New workspace</span>
                  </button>
                )}
              </div>

              <div className="my-1 h-px bg-[var(--border-hairline)]" />

              <div className="flex h-8 w-full items-center justify-between gap-2 rounded-[10px] px-2">
                <span className="flex items-center gap-2.5 font-medium text-[var(--text-primary)]">
                  <ThemeGlyph
                    isDark={theme === 'dark'}
                    hovered={false}
                    className="h-[17px] w-[17px] shrink-0 text-[var(--text-secondary)]"
                  />
                  <span>Theme</span>
                </span>

                <Tooltip content="Toggle color mode" shortcut="⌘⇧L" side="right">
                  <div
                    role="group"
                    aria-label="Color mode"
                    className="relative flex items-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] p-0.5"
                  >
                    {(['light', 'dark'] as const).map((mode) => {
                      const active = theme === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setTheme(mode)}
                          aria-pressed={active}
                          className={`relative z-10 flex h-6 items-center gap-1 rounded-[10px] px-2 text-[12px] font-medium transition-colors duration-150 ${
                            active
                              ? 'text-[var(--text-primary)]'
                              : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="workspace-theme-pill"
                              transition={SPRING_SNAPPY}
                              className="absolute inset-0 -z-10 rounded-[10px] bg-[var(--bg-elevated)] ring-1 ring-[var(--border-hairline)]"
                            />
                          )}
                          {mode === 'light' ? (
                            <Sun className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                          ) : (
                            <Moon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.9} />
                          )}
                          <span className="capitalize">{mode}</span>
                        </button>
                      );
                    })}
                  </div>
                </Tooltip>
              </div>
            </motion.div>
          )}

          {footerPopover === 'help' && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.14 }}
              style={{
                boxShadow: 'var(--shadow-popover)',
                left: footerAnchorRect ? Math.max(8, footerAnchorRect.right - 220) : 48,
                bottom: footerAnchorRect
                  ? window.innerHeight - footerAnchorRect.top + 6
                  : 52,
              }}
              className="fixed z-[70] w-[256px] rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 text-[14px]"
            >
              <button
                type="button"
                onClick={() => {
                  setFooterPopover(null);
                  onOpenShortcuts?.();
                }}
                className="flex h-8 w-full items-center justify-between rounded-[10px] px-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <span className="flex items-center gap-2">
                  <Keyboard className="h-4 w-4 text-[var(--text-secondary)]" />
                  <span>Keyboard shortcuts</span>
                </span>
                <kbd className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--text-muted)]">
                  ?
                </kbd>
              </button>

              {onToggleInspector && (
                <button
                  type="button"
                  onClick={() => {
                    setFooterPopover(null);
                    onToggleInspector();
                  }}
                  className="flex h-8 w-full items-center justify-between rounded-[10px] px-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <span className="flex items-center gap-2">
                    <Database className="h-4 w-4 text-[var(--text-secondary)]" />
                    <span>Local Graph Inspector</span>
                  </span>
                  <kbd className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 font-mono text-[11px] leading-none text-[var(--text-muted)]">
                    ⌘⇧D
                  </kbd>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setFooterPopover(null);
                  onOpenBackup();
                }}
                className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <SettingsGlyph hovered={false} className="h-4 w-4 text-[var(--text-secondary)]" />
                <span>Local backups</span>
              </button>

              <div className="my-1 h-px bg-[var(--border-hairline)]" />

              <div className="flex items-center justify-between px-2 py-1 text-[11.5px] text-[var(--text-muted)]">
                <span>Sync status</span>
                <span className="flex items-center gap-1.5 font-mono capitalize">
                  <span className={`h-2 w-2 rounded-full ${SYNC_DOT_CLASS[syncStatus]}`} />
                  {syncStatus}
                </span>
              </div>
            </motion.div>
          )}

          {footerPopover === 'apps' && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 6 }}
              transition={{ duration: 0.14 }}
              style={{
                boxShadow: 'var(--shadow-popover)',
                left: footerAnchorRect ? Math.max(8, footerAnchorRect.right - 180) : 72,
                bottom: footerAnchorRect
                  ? window.innerHeight - footerAnchorRect.top + 6
                  : 52,
              }}
              className="fixed z-[70] w-[228px] rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 text-[14px]"
            >
              {(
                [
                  { id: 'library', label: 'Library', Icon: Library },
                  { id: 'triage', label: 'Triage Queue', Icon: Layers },
                  { id: 'vault', label: 'Vault Reader', Icon: BookOpen },
                  { id: 'people', label: 'People Graph', Icon: Users },
                  { id: 'shelf', label: 'Quick Shelf', Icon: InboxIcon },
                  { id: 'studio', label: 'Studio Canvas', Icon: Table2 },
                ] as const
              ).map(({ id, label, Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setFooterPopover(null);
                    onSelectLens(id);
                    setPeekOpen(false);
                  }}
                  className="flex h-8 w-full items-center gap-2.5 rounded-[10px] px-2 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Icon className="h-4 w-4 text-[var(--text-secondary)]" />
                  <span>{label}</span>
                </button>
              ))}

              <div className="my-1 h-px bg-[var(--border-hairline)]" />

              <button
                type="button"
                onClick={() => {
                  setFooterPopover(null);
                  onCreateNote();
                  window.setTimeout(() => {
                    window.dispatchEvent(new CustomEvent('aether-insert-notetaker'));
                  }, 150);
                }}
                className="flex h-8 w-full items-center gap-2.5 rounded-[10px] px-2 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
              >
                <Mic className="h-4 w-4 text-[var(--text-danger)]" />
                <span>Notetaker</span>
              </button>

              {onOpenTrash && (
                <button
                  type="button"
                  onClick={() => {
                    setFooterPopover(null);
                    onOpenTrash();
                  }}
                  className="flex h-8 w-full items-center gap-2.5 rounded-[10px] px-2 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <Trash2 className="h-4 w-4 text-[var(--text-secondary)]" />
                  <span>Trash</span>
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>
            </div>,
            document.body,
          )}

        <div className="flex items-center justify-between gap-1">
          <button
            type="button"
            onClick={() =>
              setFooterPopover((prev) => (prev === 'workspace' ? null : 'workspace'))
            }
            className={`flex h-8 min-w-0 flex-1 items-center justify-between gap-1.5 rounded-[10px] px-2 text-[13.5px] font-medium transition-colors ${
              footerPopover === 'workspace'
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <span className="flex min-w-0 items-center gap-2">
              <AetherBrandMark className="h-5 w-5 shrink-0" />
              <span className="truncate">{activeWorkspace?.name ?? 'Anurag’s OS'}</span>
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          </button>

          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              aria-label="Help & shortcuts"
              title="Help & shortcuts (?)"
              onClick={() =>
                setFooterPopover((prev) => (prev === 'help' ? null : 'help'))
              }
              className={`relative flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] ${
                footerPopover === 'help' ? 'bg-[var(--bg-active)] text-[var(--text-primary)]' : ''
              }`}
            >
              <HelpCircle className="h-4 w-4" strokeWidth={1.75} />
              <span
                title={`Sync: ${syncStatus}`}
                className={`absolute top-1 right-1 h-1.5 w-1.5 rounded-full ${SYNC_DOT_CLASS[syncStatus]}`}
              />
            </button>

            <button
              type="button"
              aria-label="Workspace apps"
              title="Workspace apps"
              onClick={() =>
                setFooterPopover((prev) => (prev === 'apps' ? null : 'apps'))
              }
              className={`flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] ${
                footerPopover === 'apps' ? 'bg-[var(--bg-active)] text-[var(--text-primary)]' : ''
              }`}
            >
              <LayoutGrid className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </div>
      </div>

      <AnimatePresence>
        {sidebarCustomizeOpen && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="sidebar-customize-title"
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 14 }}
            transition={springTransition}
            className={`${isMobile ? 'fixed' : 'absolute'} inset-0 z-40 flex h-full flex-col bg-[var(--bg-sidebar)]`}
          >
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-3.5 py-3">
              <div className="min-w-0 flex-1 pr-2">
                <h2
                  id="sidebar-customize-title"
                  className="truncate text-[15px] font-semibold text-[var(--text-primary)]"
                >
                  Customize sidebar
                </h2>
                <p className="mt-0.5 text-[12.5px] leading-snug text-[var(--text-secondary)]">
                  Toggle, reorder, and tune sections
                </p>
              </div>
              <button
                type="button"
                aria-label="Close sidebar customization"
                onClick={() => setSidebarCustomizeOpen(false)}
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <ChevronDown className="h-4 w-4 rotate-90" />
              </button>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-hairline)] px-3.5 py-2">
              <span className="text-[12px] font-medium text-[var(--text-secondary)]">
                {Object.values(sidebarVisibility).filter(Boolean).length}/
                {Object.keys(sidebarVisibility).length} visible
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setSidebarVisibility({
                      home: true,
                      today: true,
                      library: true,
                      upcoming: true,
                      recents: true,
                      favorites: true,
                      pages: true,
                      supertags: true,
                      shared: true,
                      toRead: true,
                    })
                  }
                  className="h-6 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                >
                  All
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSidebarVisibility({
                      home: false,
                      today: true,
                      library: true,
                      upcoming: false,
                      recents: false,
                      favorites: true,
                      pages: true,
                      supertags: false,
                      shared: false,
                      toRead: false,
                    })
                  }
                  className="h-6 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                >
                  Minimal
                </button>
                <Tooltip content="Reset order & visibility" side="top">
                  <button
                    type="button"
                    aria-label="Reset sidebar defaults"
                    onClick={() => {
                      setSidebarVisibility(SIDEBAR_VISIBILITY_DEFAULTS);
                      setSidebarOrder(SIDEBAR_ORDER_DEFAULTS);
                      setSidebarPrefs(SIDEBAR_PREFS_DEFAULTS);
                    }}
                    className="flex h-6 w-6 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <RotateCcw className="h-3 w-3" />
                  </button>
                </Tooltip>
              </div>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto px-3 py-3.5">
              {(
                [
                  {
                    title: 'Primary Navigation',
                    group: 'primary' as const,
                    keys: sidebarOrder.primary,
                  },
                  {
                    title: 'Workspace Sections',
                    group: 'tree' as const,
                    keys: sidebarOrder.tree,
                  },
                ] as const
              ).map(({ title, group, keys }) => (
                <div key={group}>
                  <div className="mb-2 flex items-center justify-between px-1">
                    <p className="text-[12px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
                      {title}
                    </p>
                    <span className="text-[11.5px] text-[var(--text-muted)]">Drag to reorder</span>
                  </div>
                  <div className="space-y-1">
                    {keys.map((key, idx) => {
                      const item = SIDEBAR_CUSTOMIZATION_ITEMS[key];
                      const Icon = item.icon;
                      const enabled = sidebarVisibility[item.id];
                      const isDragOver = dragOverSidebarItem === item.id;
                      return (
                        <div
                          key={item.id}
                          draggable
                          onDragStart={() =>
                            setDraggingSidebarItem({ group, id: item.id })
                          }
                          onDragOver={(e) => {
                            if (draggingSidebarItem?.group === group) {
                              e.preventDefault();
                              if (dragOverSidebarItem !== item.id) {
                                setDragOverSidebarItem(item.id);
                              }
                            }
                          }}
                          onDragLeave={() => {
                            if (dragOverSidebarItem === item.id) {
                              setDragOverSidebarItem(null);
                            }
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (draggingSidebarItem?.group === group) {
                              reorderSidebarItem(
                                group,
                                draggingSidebarItem.id,
                                item.id,
                              );
                            }
                            setDraggingSidebarItem(null);
                            setDragOverSidebarItem(null);
                          }}
                          onDragEnd={() => {
                            setDraggingSidebarItem(null);
                            setDragOverSidebarItem(null);
                          }}
                          className={`group/cust flex items-center gap-2 rounded-[12px] px-1.5 py-2 transition-colors ${
                            isDragOver
                              ? 'bg-[var(--accent-soft)] ring-1 ring-[var(--accent-primary)]'
                              : 'hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className="flex h-6 w-4 shrink-0 cursor-grab items-center justify-center text-[var(--text-muted)] opacity-60 transition-opacity group-hover/cust:opacity-100 active:cursor-grabbing"
                          >
                            <GripVertical className="h-3.5 w-3.5" />
                          </span>

                          <span
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] ${
                              enabled ? item.accentClass : 'text-[var(--text-muted)]'
                            }`}
                          >
                            <Icon className="h-[17px] w-[17px]" strokeWidth={1.85} />
                          </span>

                          <div className="min-w-0 flex-1">
                            <div
                              className={`truncate text-[14px] font-medium leading-snug ${
                                enabled
                                  ? 'text-[var(--text-primary)]'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {item.label}
                            </div>
                            <div className="line-clamp-2 text-[12px] leading-snug text-[var(--text-secondary)]">
                              {item.description}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-1">
                            <div className="flex flex-col opacity-0 transition-opacity group-focus-within/cust:opacity-100 group-hover/cust:opacity-100">
                              <button
                                type="button"
                                disabled={idx === 0}
                                aria-label={`Move ${item.label} up`}
                                onClick={() => moveSidebarItem(group, item.id, -1)}
                                className="flex h-3.5 w-4 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] disabled:opacity-25"
                              >
                                <ChevronUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === keys.length - 1}
                                aria-label={`Move ${item.label} down`}
                                onClick={() => moveSidebarItem(group, item.id, 1)}
                                className="flex h-3.5 w-4 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)] disabled:opacity-25"
                              >
                                <ChevronDown className="h-3 w-3" />
                              </button>
                            </div>

                            <button
                              type="button"
                              role="switch"
                              aria-label={`Toggle ${item.label}`}
                              aria-checked={enabled}
                              onClick={() =>
                                setSidebarVisibility((current) => ({
                                  ...current,
                                  [item.id]: !current[item.id],
                                }))
                              }
                              className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors ${
                                enabled
                                  ? 'bg-[var(--accent-primary)]'
                                  : 'bg-[var(--border-strong)]'
                              }`}
                            >
                              <span
                                className={`absolute top-[3px] left-0 h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${
                                  enabled ? 'translate-x-[17px]' : 'translate-x-[3px]'
                                }`}
                              />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              <div>
                <p className="mb-2 px-1 text-[12px] font-semibold uppercase tracking-[0.05em] text-[var(--text-secondary)]">
                  Sidebar Display
                </p>
                <div className="space-y-1">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={sidebarPrefs.showShortcuts}
                    onClick={() =>
                      setSidebarPrefs((prev) => ({
                        ...prev,
                        showShortcuts: !prev.showShortcuts,
                      }))
                    }
                    className="flex w-full items-center justify-between gap-3 rounded-[12px] px-2 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                        Keyboard shortcuts
                      </div>
                      <div className="text-[12px] text-[var(--text-secondary)]">
                        Show ⌘K, ⌘1, ⌘2 badges
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors ${
                        sidebarPrefs.showShortcuts
                          ? 'bg-[var(--accent-primary)]'
                          : 'bg-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        className={`absolute top-[3px] left-0 h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${
                          sidebarPrefs.showShortcuts
                            ? 'translate-x-[17px]'
                            : 'translate-x-[3px]'
                        }`}
                      />
                    </span>
                  </button>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={sidebarPrefs.showCounts}
                    onClick={() =>
                      setSidebarPrefs((prev) => ({
                        ...prev,
                        showCounts: !prev.showCounts,
                      }))
                    }
                    className="flex w-full items-center justify-between gap-3 rounded-[12px] px-2 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-[13.5px] font-medium text-[var(--text-primary)]">
                        Section counts
                      </div>
                      <div className="text-[12px] text-[var(--text-secondary)]">
                        Show item counts next to headers
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`relative h-[18px] w-8 shrink-0 rounded-full transition-colors ${
                        sidebarPrefs.showCounts
                          ? 'bg-[var(--accent-primary)]'
                          : 'bg-[var(--border-strong)]'
                      }`}
                    >
                      <span
                        className={`absolute top-[3px] left-0 h-3 w-3 rounded-full bg-white shadow-sm transition-transform ${
                          sidebarPrefs.showCounts
                            ? 'translate-x-[17px]'
                            : 'translate-x-[3px]'
                        }`}
                      />
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div className="shrink-0 border-t border-[var(--border-hairline)] p-3">
              <button
                type="button"
                autoFocus
                onClick={() => setSidebarCustomizeOpen(false)}
                className="h-9 w-full rounded-[12px] bg-[var(--accent-primary)] text-[14px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)]"
              >
                Done
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  useEffect(() => {
    setPeekOpen(false);
  }, [collapsed, isMobile, mobileOpen]);

  return (
    <>
      {isCollapsed && (
        <div
          onMouseEnter={handlePeekEnter}
          onMouseLeave={handlePeekLeave}
          className="fixed top-0 bottom-0 left-0 z-40 w-3"
        >
          <AnimatePresence>
            {peekOpen && (
              <motion.div
                initial={{ opacity: 0, x: -14 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -14 }}
                transition={springTransition}
                className="notion-popover-shadow fixed top-14 bottom-4 left-2.5 z-50 w-[260px] overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-sidebar)]"
              >
                {sidebarBody}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      <aside
        aria-label="Workspace navigation"
        aria-hidden={isMobile ? !mobileOpen : isCollapsed}
        style={{
          width: isMobile ? 'min(320px, calc(100vw - 56px))' : sidebarWidth,
        }}
        className={`${
          isMobile ? 'fixed z-50 shadow-[var(--shadow-drawer)]' : 'absolute z-10'
        } top-0 bottom-0 left-0 flex h-full shrink-0 bg-[var(--bg-sidebar)] ${
          isMobile && !mobileOpen ? 'hidden' : ''
        } ${isCollapsed ? 'pointer-events-none' : ''}`}
      >
        {sidebarBody}

        {/* Tactile Resize Grip Handle + Live Width Indicator */}
        {!isCollapsed && !isMobile && (
          <div
            onPointerDown={handleResizePointerDown}
            aria-label="Resize sidebar"
            role="separator"
            aria-orientation="vertical"
            className="group absolute top-0 -right-1.5 bottom-0 z-30 flex w-3 cursor-col-resize items-center justify-center"
          >
            <div
              className={`h-8 w-[3px] rounded-full transition-all duration-150 ${
                isResizing
                  ? 'scale-y-125 bg-[var(--accent-primary)] opacity-100'
                  : 'bg-[var(--border-strong)] opacity-0 group-hover:opacity-100'
              }`}
            />
            {isResizing && (
              <div
                className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2 py-1 tabular-nums text-[12px] font-medium text-[var(--text-primary)]"
                style={{ boxShadow: 'var(--shadow-menu)' }}
              >
                {Math.round(sidebarWidth)}px
              </div>
            )}
          </div>
        )}
      </aside>
    </>
  );
}
