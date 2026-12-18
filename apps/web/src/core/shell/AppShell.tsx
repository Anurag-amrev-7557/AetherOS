import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import type { LensId, ObjectType } from '@aether/shared';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useDatabase, useEdgesByRelation, useObjectById, useObjectMutations, useObjects } from '@/core/db';
import type { GraphObjectType } from '@/core/graph';
import { FADE_IN_FAST } from '@/design/motion';
import { classifyTextPayload } from '@/lenses/shelf/classifier';
import { DropzoneOverlay } from '@/lenses/shelf/DropzoneOverlay';
const ShelfLens = lazy(() =>
  import('@/lenses/shelf/ShelfLens').then((module) => ({
    default: module.ShelfLens,
  })),
);
import { useShelfLifecycle } from '@/lenses/shelf/useShelfLifecycle';
const VaultLens = lazy(() =>
  import('@/lenses/vault/VaultLens').then((module) => ({
    default: module.VaultLens,
  })),
);
const StudioLens = lazy(() =>
  import('@/lenses/studio/StudioLens').then((module) => ({
    default: module.StudioLens,
  })),
);
import type { StudioMode } from '@/lenses/studio/StudioView';
const PeopleLens = lazy(() =>
  import('@/lenses/people/PeopleLens').then((module) => ({
    default: module.PeopleLens,
  })),
);
const CockpitLens = lazy(() =>
  import('@/lenses/cockpit/CockpitLens').then((module) => ({
    default: module.CockpitLens,
  })),
);
import { useSmartCaptureRouter } from '@/core/pipelines';
import { useSupertags } from '@/core/supertags';
import { InboxDrawer } from './InboxDrawer';
import { NavigationRail } from './NavigationRail';
import { QuickCaptureModal } from './QuickCaptureModal';
import { RightContextRail } from './RightContextRail';
import { ShortcutCheatSheetModal } from './ShortcutCheatSheetModal';
import { StatusBar } from './StatusBar';
import { TrashModal } from './TrashModal';
import { TooltipProvider } from '@/design/primitives';

const NowLens = lazy(() =>
  import('@/lenses/now/NowView').then((module) => ({
    default: module.NowView,
  })),
);
const TodayLens = lazy(() =>
  import('@/lenses/today/TodayView').then((module) => ({
    default: module.TodayView,
  })),
);
const TriageLens = lazy(() =>
  import('@/lenses/triage/TriageView').then((module) => ({
    default: module.TriageView,
  })),
);
const SupertagDatabaseLens = lazy(() =>
  import('@/lenses/studio/SupertagDatabaseView').then((module) => ({
    default: module.SupertagDatabaseView,
  })),
);

const HomeLens = lazy(() =>
  import('@/lenses/home/HomeView').then((module) => ({
    default: module.HomeView,
  })),
);
const LibraryLens = lazy(() =>
  import('@/lenses/home/LibraryView').then((module) => ({
    default: module.LibraryView,
  })),
);
import { useActionNotice } from './useActionNotice';
import { useShareTarget } from './useShareTarget';
import { useShellShortcuts } from './useShellShortcuts';
import { triggerQuickAction } from './appActions';
import { MUTATION_ERROR_EVENT } from '@/core/db/mutationEvents';
import type { QuickAction } from './CommandPalette';

const SIDEBAR_WIDTH_STORAGE_KEY = 'aether-sidebar-width';
const ExportRestoreModal = lazy(() =>
  import('@/core/portability/ExportRestoreModal').then((module) => ({
    default: module.ExportRestoreModal,
  })),
);
const CommandPalette = lazy(() =>
  import('./CommandPalette').then((module) => ({
    default: module.CommandPalette,
  })),
);
const LocalGraphInspector = lazy(() =>
  import('./LocalGraphInspector').then((module) => ({
    default: module.LocalGraphInspector,
  })),
);

function readInitialSidebarWidth(): number {
  if (typeof window === 'undefined') return 256;
  try {
    const raw = Number(localStorage.getItem(SIDEBAR_WIDTH_STORAGE_KEY));
    if (Number.isFinite(raw) && raw >= 220 && raw <= 380) {
      return raw;
    }
  } catch {
    // Ignore storage read errors
  }
  return 256;
}

export function AppShell() {
  const { db, syncStatus, isReady, userId, error: databaseError } = useDatabase();
  const { data: canvases } = useObjects('canvas');
  const { data: canvasNodes } = useEdgesByRelation('canvas_node');
  const { data: highlightEdges } = useEdgesByRelation('highlight_of');
  const { createObject, updateObject, deleteObject, createEdge } =
    useObjectMutations();
  const [activeLens, setActiveLens] = useState<LensId>(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const lens = hash.get('lens');
    return lens === 'today' ||
      lens === 'home' ||
      lens === 'library' ||
      lens === 'shelf' ||
      lens === 'vault' ||
      lens === 'studio' ||
      lens === 'people' ||
      lens === 'cockpit'
      ? lens
      : 'shelf';
  });
  const [activeSupertagId, setActiveSupertagId] = useState<string | null>(null);
  const { supertags } = useSupertags();
  const { routeSmartCapture } = useSmartCaptureRouter();
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [trashOpen, setTrashOpen] = useState(false);
  const lastGPressRef = useRef<number>(0);
  const lastHistoryLens = useRef(activeLens);
  const [selectedNoteId, setSelectedNoteId] = useState<string | null>(null);
  const { data: activeNoteObj } = useObjectById(selectedNoteId);
  const activeNote =
    activeNoteObj?.type === 'note'
      ? (activeNoteObj as import('@aether/shared').TypedAetherObject<'note'>)
      : null;
  const [selectedBookmarkId, setSelectedBookmarkId] = useState<string | null>(
    null,
  );
  const [selectedPersonId, setSelectedPersonId] = useState<string | null>(null);
  const [selectedCanvasId, setSelectedCanvasId] = useState<string | null>(null);
  const [requestedStudioMode, setRequestedStudioMode] =
    useState<StudioMode | null>(null);
  const [studioConnectionsOpen, setStudioConnectionsOpen] = useState(false);
  const [backupModalOpen, setBackupModalOpen] = useState(false);
  const [backupModalTab, setBackupModalTab] = useState<
    'export' | 'import' | 'restore'
  >('export');
  const [pendingImportFiles, setPendingImportFiles] = useState<File[] | null>(
    null,
  );
  const [noteSeedContent, setNoteSeedContent] = useState<string | null>(null);
  const [focusTriggerTick, setFocusTriggerTick] = useState(0);
  const [railCollapsed, setRailCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(readInitialSidebarWidth);
  const [isSidebarResizing, setIsSidebarResizing] = useState(false);
  const [isMobile, setIsMobile] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(max-width: 767px)').matches,
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const shouldReduceMotion = useReducedMotion();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const [inboxOpen, setInboxOpen] = useState(false);
  const { notice: actionNotice, setNotice: setActionNotice, notify } =
    useActionNotice();
  const closeMobileNavigation = useCallback(() => {
    if (isMobile && mobileNavOpen) {
      document
        .querySelector<HTMLButtonElement>('button[aria-label="Open navigation"]')
        ?.focus();
    }
    setMobileNavOpen(false);
  }, [isMobile, mobileNavOpen]);

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 767px)');
    const handleViewportChange = (event: MediaQueryListEvent) => {
      const navigation = document.querySelector(
        'aside[aria-label="Workspace navigation"]',
      );
      if (
        event.matches &&
        navigation?.contains(document.activeElement) &&
        document.activeElement instanceof HTMLElement
      ) {
        document.activeElement.blur();
      }
      setIsMobile(event.matches);
      setMobileNavOpen(false);
    };
    mediaQuery.addEventListener('change', handleViewportChange);
    return () => mediaQuery.removeEventListener('change', handleViewportChange);
  }, []);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') closeMobileNavigation();
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [closeMobileNavigation, mobileNavOpen]);

  // Global "C" Quick Capture, "?" Shortcuts, "G then T" Triage chord & Subpage Card listener
  useEffect(() => {
    const handleGlobalKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) {
        return;
      }
      const target = event.target as HTMLElement | null;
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

      if (event.key === '?') {
        event.preventDefault();
        setShortcutsOpen((prev) => !prev);
        return;
      }

      if (event.shiftKey) return;

      const lower = event.key.toLowerCase();
      if (lower === 'g') {
        lastGPressRef.current = Date.now();
        return;
      }
      if (lower === 't' && Date.now() - lastGPressRef.current < 900) {
        lastGPressRef.current = 0;
        event.preventDefault();
        setActiveSupertagId(null);
        setActiveLens('triage');
        return;
      }

      if (lower !== 'c') return;
      event.preventDefault();
      setQuickCaptureOpen(true);
    };

    const handleOpenSubpage = (event: Event) => {
      const detail = (event as CustomEvent<{ pageId?: string }>).detail;
      if (!detail?.pageId) return;
      setActiveSupertagId(null);
      setSelectedNoteId(detail.pageId);
      setRequestedStudioMode('document');
      setActiveLens('studio');
    };

    window.addEventListener('keydown', handleGlobalKey);
    window.addEventListener('aether-open-subpage', handleOpenSubpage);
    return () => {
      window.removeEventListener('keydown', handleGlobalKey);
      window.removeEventListener('aether-open-subpage', handleOpenSubpage);
    };
  }, []);

  useEffect(() => {
    const handleMutationError = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string }>).detail;
      notify(detail?.message || 'A local data operation failed');
    };
    window.addEventListener(MUTATION_ERROR_EVENT, handleMutationError);
    return () =>
      window.removeEventListener(MUTATION_ERROR_EVENT, handleMutationError);
  }, [notify]);

  useEffect(() => {
    if (lastHistoryLens.current === activeLens) return;
    window.history.pushState(
      { lens: activeLens },
      '',
      `${window.location.pathname}${window.location.search}#lens=${activeLens}`,
    );
    lastHistoryLens.current = activeLens;
  }, [activeLens]);

  useEffect(() => {
    const handlePopState = () => {
      const lens = new URLSearchParams(window.location.hash.slice(1)).get('lens');
      if (
        lens === 'shelf' ||
        lens === 'vault' ||
        lens === 'studio' ||
        lens === 'people' ||
        lens === 'cockpit'
      ) {
        lastHistoryLens.current = lens;
        setActiveLens(lens);
      }
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('hashchange', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('hashchange', handlePopState);
    };
  }, []);

  const handleDropImportFiles = useCallback((files: File[]) => {
    setPendingImportFiles(files);
    setBackupModalTab('import');
    setBackupModalOpen(true);
  }, []);

  const { isDraggingOver } = useShelfLifecycle({
    onCaptured: notify,
    onDropImportFiles: handleDropImportFiles,
  });

  const openCommandPalette = useCallback(() => {
    setPaletteOpen(true);
  }, []);

  const handlePromoteToStudioNote = useCallback(
    (noteId: string, initialContent: string) => {
      setSelectedNoteId(noteId);
      setNoteSeedContent(initialContent);
      setActiveLens('studio');
    },
    [],
  );

  const handleSendHighlightToCanvas = useCallback(
    async (highlightId: string) => {
      let targetCanvasId =
        selectedCanvasId ?? canvases[0]?.id ?? null;

      if (!targetCanvasId) {
        const createdCanvas = await createObject({
          type: 'canvas',
          title: 'Synthesis Board',
          properties: { viewportX: 0, viewportY: 0, zoom: 1 },
        });
        targetCanvasId = createdCanvas.id;
      }

      const existingOnBoard = canvasNodes.filter(
        (edge) => edge.source_id === targetCanvasId,
      );
      const count = existingOnBoard.length;
      const col = count % 4;
      const row = Math.floor(count / 4);
      const maxZ = existingOnBoard.reduce(
        (acc, edge) => Math.max(acc, edge.metadata.zIndex),
        0,
      );

      await createEdge({
        sourceId: targetCanvasId,
        targetId: highlightId,
        relationType: 'canvas_node',
        metadata: {
          x: 80 + col * 320,
          y: 80 + row * 220,
          width: 280,
          height: 180,
          zIndex: maxZ + 1,
        },
      });

      const resolvedId = targetCanvasId;
      notify('Sent highlight to Canvas', 'Open in Canvas', () => {
        setSelectedCanvasId(resolvedId);
        setRequestedStudioMode('canvas');
        setActiveLens('studio');
        setActionNotice(null);
      });
    },
    [selectedCanvasId, canvases, canvasNodes, createObject, createEdge, notify, setActionNotice],
  );

  const handleSelectObject = useCallback(
    (type: ObjectType, id: string, targetLens: LensId) => {
      if (type === 'note') {
        setSelectedNoteId(id);
        setNoteSeedContent(null);
      } else if (type === 'bookmark') {
        setSelectedBookmarkId(id);
      } else if (type === 'highlight') {
        const edge = highlightEdges.find((e) => e.source_id === id);
        if (edge) {
          setSelectedBookmarkId(edge.target_id);
        }
      }
      setActiveLens(targetLens);
    },
    [highlightEdges],
  );

  const handleNavigateGraphObject = useCallback(
    (objectId: string, objectType: GraphObjectType) => {
      if (objectType === 'note') {
        setSelectedNoteId(objectId);
        setRequestedStudioMode('document');
        setActiveLens('studio');
      } else if (objectType === 'bookmark') {
        setSelectedBookmarkId(objectId);
        setActiveLens('vault');
      } else if (objectType === 'highlight') {
        const edge = highlightEdges.find((e) => e.source_id === objectId);
        if (edge) {
          setSelectedBookmarkId(edge.target_id);
        }
        setActiveLens('vault');
      } else if (objectType === 'person') {
        setSelectedPersonId(objectId);
        setActiveLens('people');
      } else if (objectType === 'task') {
        setActiveLens('cockpit');
      } else if (objectType === 'shelf_item') {
        setActiveLens('shelf');
      } else if (objectType === 'canvas') {
        setSelectedCanvasId(objectId);
        setRequestedStudioMode('canvas');
        setActiveLens('studio');
      }
    },
    [highlightEdges],
  );

  const handleTriggerAction = useCallback(
    async (action: QuickAction, customTitle?: string) => {
      try {
        await triggerQuickAction(action, customTitle, {
          createObject,
          classifyPayload: classifyTextPayload,
          notify,
          onSelectLens: setActiveLens,
          onCreatedNote: (id) => {
            setSelectedNoteId(id);
            setNoteSeedContent(null);
          },
        });
      } catch (error) {
        notify(
          error instanceof Error
            ? `Action failed: ${error.message}`
            : 'Action failed',
        );
      }
    },
    [createObject, notify],
  );

  useShareTarget({
    isReady,
    classifyPayload: classifyTextPayload,
    createShelfItem: (payload) =>
      createObject({
        type: 'shelf_item',
        title: payload.title,
        content: payload.content,
        properties: payload.properties,
      }),
    onCaptured: notify,
    onSelectLens: setActiveLens,
  });

  useShellShortcuts({
    activeLens,
    onOpenPalette: () => setPaletteOpen((previous) => !previous),
    onToggleInspector: () => setInspectorOpen((previous) => !previous),
    onOpenCockpitFocus: () => {
      setActiveLens('cockpit');
      setFocusTriggerTick((previous) => previous + 1);
    },
    onToggleRail: () => setRailCollapsed((previous) => !previous),
    onToggleContextRail: () => setStudioConnectionsOpen((previous) => !previous),
    onSelectLens: (nextLens) => {
      setActiveSupertagId(null);
      setActiveLens(nextLens);
    },
  });

  const renderActiveLens = () => {
    const activeSupertag = activeSupertagId
      ? supertags.find((t) => t.id === activeSupertagId) ?? null
      : null;

    if (activeSupertag) {
      return (
        <Suspense
          fallback={
            <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
              Loading #{activeSupertag.name}…
            </div>
          }
        >
          <SupertagDatabaseLens
            supertag={activeSupertag}
            onOpenNote={(objectId, objectType) => {
              setActiveSupertagId(null);
              if (objectType === 'daily_note') {
                setActiveLens('today');
              } else {
                setSelectedNoteId(objectId);
                setRequestedStudioMode('document');
                setActiveLens('studio');
              }
            }}
          />
        </Suspense>
      );
    }

    const lens = (() => {
      switch (activeLens) {
        case 'now':
          return (
            <NowLens
              focusTriggerTick={focusTriggerTick}
              onOpenInStudio={(noteId) => {
                setActiveSupertagId(null);
                setSelectedNoteId(noteId);
                setRequestedStudioMode('document');
                setActiveLens('studio');
              }}
              onNotify={notify}
            />
          );
        case 'today':
          return (
            <TodayLens
              onNavigateLens={(nextLens) => {
                setActiveSupertagId(null);
                setActiveLens(nextLens);
              }}
            />
          );
        case 'triage':
          return (
            <TriageLens
              onOpenInStudio={(noteId) => {
                setActiveSupertagId(null);
                setSelectedNoteId(noteId);
                setRequestedStudioMode('document');
                setActiveLens('studio');
              }}
              onGoToToday={() => {
                setActiveSupertagId(null);
                setActiveLens('today');
              }}
              onNotify={(message, cta) => {
                if (cta) {
                  setActionNotice({
                    message,
                    ctaLabel: cta.label,
                    onCta: cta.onClick,
                  });
                } else {
                  notify(message);
                }
              }}
            />
          );
        case 'home':
          return (
            <HomeLens
              onSelectLens={setActiveLens}
              onSelectNote={(noteId) => {
                setSelectedNoteId(noteId);
                setRequestedStudioMode('document');
                setActiveLens('studio');
              }}
              onSelectCanvas={(canvasId) => {
                setSelectedCanvasId(canvasId);
                setRequestedStudioMode('canvas');
                setActiveLens('studio');
              }}
              onCreateNote={() => {
                void createObject({
                  type: 'note',
                  title: 'Untitled',
                  properties: { icon: 'file-text', wordCount: 0 },
                }).then((created) => {
                  setSelectedNoteId(created.id);
                  setRequestedStudioMode('document');
                  setActiveLens('studio');
                });
              }}
            />
          );
        case 'library':
          return (
            <LibraryLens
              onSelectLens={setActiveLens}
              onSelectNote={(noteId) => {
                setSelectedNoteId(noteId);
                setRequestedStudioMode('document');
                setActiveLens('studio');
              }}
              onSelectCanvas={(canvasId) => {
                setSelectedCanvasId(canvasId);
                setRequestedStudioMode('canvas');
                setActiveLens('studio');
              }}
            />
          );
        case 'shelf':
          return (
          <ShelfLens
            onOpenCommandPalette={openCommandPalette}
            onPromoteToStudioNote={handlePromoteToStudioNote}
            onNotify={notify}
          />
          );
        case 'vault':
          return (
          <VaultLens
            selectedBookmarkId={selectedBookmarkId}
            onSelectBookmarkId={setSelectedBookmarkId}
            onOpenCommandPalette={openCommandPalette}
            onSendHighlightToCanvas={(highlightId) => {
              void handleSendHighlightToCanvas(highlightId);
            }}
            onNotify={notify}
          />
          );
        case 'studio':
          return (
          <StudioLens
            selectedNoteId={selectedNoteId}
            selectedCanvasId={selectedCanvasId}
            requestedMode={requestedStudioMode}
            connectionsOpen={false}
            onToggleConnections={() => setStudioConnectionsOpen((prev) => !prev)}
            initialContentSeed={noteSeedContent}
            onSelectNoteId={setSelectedNoteId}
            onSelectCanvasId={setSelectedCanvasId}
            onOpenVaultArticle={(bookmarkId) => {
              setSelectedBookmarkId(bookmarkId);
              setActiveLens('vault');
            }}
            onNavigateGraphObject={handleNavigateGraphObject}
            onConsumeRequestedMode={() => setRequestedStudioMode(null)}
            onConsumeSeed={() => setNoteSeedContent(null)}
            onOpenCommandPalette={openCommandPalette}
          />
          );
        case 'people':
          return (
          <PeopleLens
            selectedPersonId={selectedPersonId}
            onSelectPersonId={setSelectedPersonId}
            onOpenCommandPalette={openCommandPalette}
            onNotify={notify}
          />
          );
        case 'cockpit':
          return (
          <CockpitLens
            focusTriggerTick={focusTriggerTick}
            onNotify={notify}
          />
          );
      }
    })();
    return (
      <Suspense
        fallback={
          <div className="flex h-full items-center justify-center text-xs text-[var(--text-secondary)]">
            Loading {activeLens}…
          </div>
        }
      >
        {lens}
      </Suspense>
    );
  };

  return (
    <TooltipProvider>
      <div className="relative h-dvh w-screen overflow-hidden bg-[var(--aether-bg-canvas)] text-[var(--aether-text-primary)]">
      {isMobile && mobileNavOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={closeMobileNavigation}
          className="fixed inset-0 z-40 bg-black/45"
        />
      )}
      <div>
      <NavigationRail
        activeLens={activeLens}
        activeNoteId={selectedNoteId}
        activeCanvasId={selectedCanvasId}
        activeSupertagId={activeSupertagId}
        collapsed={railCollapsed}
        inboxOpen={inboxOpen}
        isMobile={isMobile}
        mobileOpen={mobileNavOpen}
        sidebarWidth={sidebarWidth}
        isResizing={isSidebarResizing}
        syncStatus={syncStatus}
        onSelectLens={(lens) => {
          setActiveSupertagId(null);
          setActiveLens(lens);
          closeMobileNavigation();
        }}
        onSelectSupertag={(supertagId) => {
          setActiveSupertagId(supertagId);
          closeMobileNavigation();
        }}
        onSelectNote={(noteId) => {
          setSelectedNoteId(noteId);
          setRequestedStudioMode('document');
          setActiveLens('studio');
          closeMobileNavigation();
        }}
        onSelectCanvas={(canvasId) => {
          setSelectedCanvasId(canvasId);
          setRequestedStudioMode('canvas');
          setActiveLens('studio');
          closeMobileNavigation();
        }}
        onCreateNote={(parentId) => {
          closeMobileNavigation();
          void createObject({
            type: 'note',
            title: 'Untitled',
            properties: {
              icon: 'file-text',
              wordCount: 0,
              ...(parentId ? { parentId } : {}),
            },
          }).then((created) => {
            setSelectedNoteId(created.id);
            setRequestedStudioMode('document');
            setActiveLens('studio');
          });
        }}
        onCreateCanvas={() => {
          closeMobileNavigation();
          void createObject({
            type: 'canvas',
            title: `Canvas ${canvases.length + 1}`,
            properties: { viewportX: 0, viewportY: 0, zoom: 1 },
          }).then((created) => {
            setSelectedCanvasId(created.id);
            setRequestedStudioMode('canvas');
            setActiveLens('studio');
          });
        }}
        onQuickCapture={() => {
          closeMobileNavigation();
          setQuickCaptureOpen(true);
        }}
        onOpenInbox={() => {
          closeMobileNavigation();
          setInboxOpen((prev) => !prev);
        }}
        onOpenSearch={() => {
          closeMobileNavigation();
          openCommandPalette();
        }}
        onOpenImport={() => {
          closeMobileNavigation();
          setBackupModalTab('import');
          setBackupModalOpen(true);
        }}
        onOpenBackup={() => {
          closeMobileNavigation();
          setBackupModalTab('export');
          setBackupModalOpen(true);
        }}
        onOpenShortcuts={() => {
          closeMobileNavigation();
          setShortcutsOpen(true);
        }}
        onOpenTrash={() => {
          closeMobileNavigation();
          setTrashOpen(true);
        }}
        onToggleInspector={() => {
          closeMobileNavigation();
          setInspectorOpen((prev) => !prev);
        }}
        onToggleCollapse={() => {
          if (isMobile) {
            closeMobileNavigation();
          } else {
            setRailCollapsed((prev) => !prev);
          }
        }}
        onSidebarWidthChange={setSidebarWidth}
        onResizingChange={setIsSidebarResizing}
      />
      </div>

      <motion.div
        initial={false}
        animate={{
          left: isMobile ? 0 : railCollapsed ? 0 : sidebarWidth,
        }}
        transition={
          shouldReduceMotion || isSidebarResizing
            ? { duration: 0 }
            : { type: 'spring', stiffness: 420, damping: 38, mass: 0.9 }
        }
        className={`absolute top-0 right-0 bottom-0 z-20 flex min-w-0 flex-col border-l bg-[var(--bg-canvas)] transition-[border-color] duration-150 ${
          railCollapsed ? 'border-transparent' : 'border-[var(--border-hairline)]'
        }`}
      >
        {databaseError && (
          <div
            role="alert"
            className="shrink-0 border-b border-[var(--aether-rose)]/30 bg-[var(--aether-rose-bg)] px-4 py-2 text-xs text-[var(--aether-rose)]"
          >
            Database unavailable: {databaseError.message}
          </div>
        )}
        <div>
        <StatusBar
          activeLens={activeLens}
          activeNote={activeNote}
          activeCanvasId={selectedCanvasId}
          sidebarCollapsed={isMobile || railCollapsed}
          mobileNavigation={isMobile}
          inspectorOpen={inspectorOpen}
          connectionsOpen={studioConnectionsOpen}
          onExpandSidebar={() => {
            if (isMobile) setMobileNavOpen(true);
            else setRailCollapsed(false);
          }}
          onSelectLens={setActiveLens}
          onSelectNote={(noteId) => {
            setSelectedNoteId(noteId);
            setRequestedStudioMode('document');
            setActiveLens('studio');
          }}
          onSelectCanvas={(canvasId) => {
            setSelectedCanvasId(canvasId);
            setRequestedStudioMode('canvas');
            setActiveLens('studio');
          }}
          onToggleInspector={() => setInspectorOpen((prev) => !prev)}
          onToggleConnections={() => setStudioConnectionsOpen((prev) => !prev)}
          onToggleFavorite={() => {
            if (!activeNote) return;
            void updateObject({
              id: activeNote.id,
              type: 'note',
              pinned: !activeNote.pinned,
            });
          }}
          onRenameActiveNote={(nextTitle) => {
            if (!activeNote) return;
            void updateObject({
              id: activeNote.id,
              type: 'note',
              title: nextTitle,
            });
          }}
          onUpdateNoteStyle={(patch) => {
            if (!activeNote) return;
            void updateObject({
              id: activeNote.id,
              type: 'note',
              properties: {
                ...activeNote.properties,
                ...patch,
              },
            });
          }}
          onDuplicateNote={() => {
            if (!activeNote) return;
            void createObject({
              type: 'note',
              title: `${activeNote.title || 'Untitled'} (Copy)`,
              content: activeNote.content,
              properties: { ...activeNote.properties },
            }).then((created) => {
              setSelectedNoteId(created.id);
              notify(`Duplicated "${activeNote.title || 'Untitled'}"`);
            });
          }}
          onOpenImport={() => {
            setBackupModalTab('import');
            setBackupModalOpen(true);
          }}
          onNotify={notify}
          onExportNoteMarkdown={() => {
            if (!activeNote) return;
            void import('@/core/portability/workspaceExporter')
              .then(async ({ exportSingleNoteMarkdown, triggerBrowserDownload }) => {
                const { markdown, filename } = await exportSingleNoteMarkdown(
                  activeNote.id,
                  db,
                  userId,
                );
                triggerBrowserDownload(
                  new Blob([markdown], { type: 'text/markdown;charset=utf-8' }),
                  filename,
                );
                notify(`Exported ${filename}`);
              })
              .catch((error: unknown) => {
                notify(
                  error instanceof Error
                    ? `Markdown export failed: ${error.message}`
                    : 'Markdown export failed.',
                );
              });
          }}
          onExportNoteZip={() => {
            if (!activeNote) return;
            void import('@/core/portability/workspaceExporter')
              .then(async ({ exportSingleNoteZip, triggerBrowserDownload }) => {
                const { blob, filename } = await exportSingleNoteZip(
                  activeNote.id,
                  db,
                  userId,
                );
                triggerBrowserDownload(blob, filename);
                notify(`Exported ${filename}`);
              })
              .catch((error: unknown) => {
                notify(
                  error instanceof Error
                    ? `Archive export failed: ${error.message}`
                    : 'Archive export failed.',
                );
              });
          }}
          onDeleteActiveNote={() => {
            if (!activeNote) return;
            void deleteObject(activeNote.id, 'soft').then(() => {
              setSelectedNoteId(null);
              notify(`Deleted "${activeNote.title || 'Untitled'}"`);
            });
          }}
          onOpenQuickCapture={() => setQuickCaptureOpen(true)}
          onOpenShortcuts={() => setShortcutsOpen(true)}
          onOpenBackup={() => {
            setBackupModalTab('export');
            setBackupModalOpen(true);
          }}
        />
        </div>

        <div className="flex min-h-0 flex-1">
          <main className="relative flex-1 overflow-auto bg-[var(--aether-bg-canvas)] [scrollbar-gutter:stable]">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeLens}
                variants={FADE_IN_FAST}
                initial="initial"
                animate="animate"
                exit="exit"
                className="h-full w-full"
              >
                {renderActiveLens()}
              </motion.div>
            </AnimatePresence>

            <AnimatePresence>
              {actionNotice && (
                <motion.div
                  key="action-notice"
                  variants={FADE_IN_FAST}
                  initial="initial"
                  animate="animate"
                  exit="exit"
                  role="status"
                  aria-live="polite"
                  className="fixed right-5 bottom-5 z-30 flex items-center gap-3 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs text-[var(--text-primary)]"
                  style={{ boxShadow: 'var(--shadow-popover)' }}
                >
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--pill-green-fg)]" />
                  <span>{actionNotice.message}</span>
                  {actionNotice.ctaLabel && actionNotice.onCta && (
                    <button
                      type="button"
                      onClick={actionNotice.onCta}
                      className="rounded-[10px] border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-2 py-0.5 text-[13px] font-medium text-[var(--accent-text)] hover:bg-[var(--accent-action-bg)] hover:text-white"
                    >
                      {actionNotice.ctaLabel}
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </main>

          {inspectorOpen && (
            <Suspense fallback={null}>
              <LocalGraphInspector
                open={inspectorOpen}
                activeCanvasId={selectedCanvasId}
                onClose={() => setInspectorOpen(false)}
              />
            </Suspense>
          )}

          <RightContextRail
            open={studioConnectionsOpen}
            activeNote={activeNote}
            onClose={() => setStudioConnectionsOpen(false)}
            onOpenNote={(noteId) => {
              setActiveSupertagId(null);
              setSelectedNoteId(noteId);
              setRequestedStudioMode('document');
              setActiveLens('studio');
            }}
            onOpenVaultArticle={(bookmarkId) => {
              setActiveSupertagId(null);
              setSelectedBookmarkId(bookmarkId);
              setActiveLens('vault');
            }}
            onNavigateGraphObject={handleNavigateGraphObject}
            onNotify={notify}
          />
        </div>
      </motion.div>

      <DropzoneOverlay visible={isDraggingOver} />

      <InboxDrawer
        open={inboxOpen}
        anchorLeft={isMobile || railCollapsed ? 0 : sidebarWidth}
        onClose={() => setInboxOpen(false)}
        onNavigateObject={(objectId) => {
          setSelectedNoteId(objectId);
          setRequestedStudioMode('document');
          setActiveLens('studio');
        }}
      />

      <QuickCaptureModal
        open={quickCaptureOpen}
        onClose={() => setQuickCaptureOpen(false)}
        onNotify={notify}
      />

      <ShortcutCheatSheetModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />

      <TrashModal
        open={trashOpen}
        onClose={() => setTrashOpen(false)}
        onRestored={(_id, _type, title) => {
          notify(`Restored "${title}"`);
        }}
      />

      {paletteOpen && (
        <Suspense
          fallback={
            <div
              role="status"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 text-sm text-[var(--text-secondary)]"
            >
              Opening command palette…
            </div>
          }
        >
          <CommandPalette
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            onSelectLens={(lens) => {
              setActiveSupertagId(null);
              setActiveLens(lens);
            }}
            onSelectObject={handleSelectObject}
            onTriggerAction={(action, customTitle) => {
              void handleTriggerAction(action, customTitle);
            }}
            onOpenBackup={(tab) => {
              setBackupModalTab(tab);
              setBackupModalOpen(true);
            }}
            onOpenTrash={() => setTrashOpen(true)}
            onOpenComments={() => setStudioConnectionsOpen((prev) => !prev)}
            onSmartCapture={(rawInput) => {
              void routeSmartCapture(rawInput).then((res) => {
                if (!res) return;
                if (res.kind !== 'daily_entry') {
                  notify(res.message, 'Undo', () => {
                    void deleteObject(res.objectId, 'soft');
                  });
                } else {
                  notify(res.message);
                }
              });
            }}
          />
        </Suspense>
      )}

      {(backupModalOpen || pendingImportFiles !== null) && (
        <Suspense
          fallback={
            <div
              role="status"
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 text-sm text-[var(--text-secondary)]"
            >
              Loading backup tools…
            </div>
          }
        >
          <ExportRestoreModal
            open={backupModalOpen}
            initialTab={backupModalTab}
            initialImportFiles={pendingImportFiles}
            onConsumeInitialImportFiles={() => setPendingImportFiles(null)}
            onClose={() => setBackupModalOpen(false)}
            onNotify={notify}
          />
        </Suspense>
      )}
      </div>
    </TooltipProvider>
  );
}
