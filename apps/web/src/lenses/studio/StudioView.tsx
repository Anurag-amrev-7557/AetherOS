import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react';
import {
  Check,
  ChevronDown,
  FilePlus2,
  FileText,
  Link2,
  Lock,
  Network,
  Plus,
  PlusSquare,
  Search,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Unlock,
  X,
} from 'lucide-react';
import { useDatabase, useEdges, useObjectMutations, useObjects } from '@/core/db';
import { useObjectContext, type GraphObjectType } from '@/core/graph';
import { computeSmartMenuPosition } from '@/core/ui/popoverPosition';
import { KbdShortcut, Tooltip } from '@/design/primitives';
import { SpatialCanvas } from './canvas/SpatialCanvas';
import { ContextDrawer } from './ContextDrawer';
import type { StudioEditorHandle } from './StudioEditor';

const StudioEditor = lazy(() =>
  import('./StudioEditor').then((module) => ({
    default: module.StudioEditor,
  })),
);

export type StudioMode = 'document' | 'canvas';

export interface StudioViewProps {
  selectedNoteId: string | null;
  selectedCanvasId: string | null;
  requestedMode?: StudioMode | null;
  connectionsOpen?: boolean;
  onToggleConnections?: () => void;
  initialContentSeed: string | null;
  onSelectNoteId: (id: string | null) => void;
  onSelectCanvasId: (id: string | null) => void;
  onOpenVaultArticle: (bookmarkId: string) => void;
  onNavigateGraphObject: (objectId: string, objectType: GraphObjectType) => void;
  onConsumeRequestedMode?: () => void;
  onConsumeSeed: () => void;
  onOpenCommandPalette: () => void;
}

const STARTER_TEMPLATES = [
  {
    id: 'meeting',
    label: 'Meeting Notes',
    title: 'Meeting Notes',
    content: '## Agenda\n- \n\n## Key Decisions\n- \n\n## Action Items\n- [ ] ',
  },
  {
    id: 'brief',
    label: 'Project Brief',
    title: 'Project Brief',
    content: '## Overview\n\n## Goals\n- \n\n## Milestones\n- [ ] ',
  },
  {
    id: 'reflection',
    label: 'Daily Reflection',
    title: 'Reflection',
    content: '## Highlights\n- \n\n## Open Questions\n- \n\n## Next Steps\n- [ ] ',
  },
] as const;

export function StudioView({
  selectedNoteId,
  selectedCanvasId,
  requestedMode,
  connectionsOpen: controlledConnectionsOpen,
  onToggleConnections,
  initialContentSeed,
  onSelectNoteId,
  onSelectCanvasId,
  onOpenVaultArticle,
  onNavigateGraphObject,
  onConsumeRequestedMode,
  onConsumeSeed,
  onOpenCommandPalette,
}: StudioViewProps) {
  const { session } = useDatabase();
  const shouldReduceMotion = useReducedMotion();
  const [mode, setMode] = useState<StudioMode>('document');
  const [filterQuery, setFilterQuery] = useState('');

  // Topbar Switcher & Customize Popover state
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [switcherRect, setSwitcherRect] = useState<{ left: number; bottom: number } | null>(
    null,
  );
  const switcherRef = useRef<HTMLDivElement | null>(null);
  const switcherBtnRef = useRef<HTMLButtonElement | null>(null);

  const [customizeOpen, setCustomizeOpen] = useState(false);
  const [customizeRect, setCustomizeRect] = useState<{ right: number; bottom: number } | null>(
    null,
  );
  const customizeRef = useRef<HTMLDivElement | null>(null);
  const customizeBtnRef = useRef<HTMLButtonElement | null>(null);

  const [internalConnectionsOpen, setInternalConnectionsOpen] = useState(false);
  const connectionsOpen =
    controlledConnectionsOpen !== undefined
      ? controlledConnectionsOpen
      : internalConnectionsOpen;
  const toggleConnections = useCallback(() => {
    if (onToggleConnections) onToggleConnections();
    else setInternalConnectionsOpen((prev) => !prev);
  }, [onToggleConnections]);
  const editorHandleRef = useRef<StudioEditorHandle | null>(null);

  const { data: notes, loading: notesLoading } = useObjects('note', {
    searchQuery: filterQuery,
  });
  const { data: canvases, loading: canvasesLoading } = useObjects('canvas', {
    searchQuery: filterQuery,
  });
  const { createObject, updateObject, deleteObject } = useObjectMutations();

  useEffect(() => {
    if (!requestedMode) return;
    setMode(requestedMode);
    onConsumeRequestedMode?.();
  }, [requestedMode, onConsumeRequestedMode]);

  useEffect(() => {
    if (notesLoading) return;
    if (!selectedNoteId && notes[0]) {
      onSelectNoteId(notes[0].id);
    }
  }, [notesLoading, notes, selectedNoteId, onSelectNoteId]);

  useEffect(() => {
    if (canvasesLoading) return;
    if (!selectedCanvasId && canvases[0]) {
      onSelectCanvasId(canvases[0].id);
    }
  }, [canvasesLoading, canvases, selectedCanvasId, onSelectCanvasId]);

  // Close switcher / customize popovers on outside click or Escape
  useEffect(() => {
    if (!switcherOpen && !customizeOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        switcherOpen &&
        switcherRef.current &&
        !switcherRef.current.contains(target) &&
        !switcherBtnRef.current?.contains(target)
      ) {
        setSwitcherOpen(false);
      }
      if (
        customizeOpen &&
        customizeRef.current &&
        !customizeRef.current.contains(target) &&
        !customizeBtnRef.current?.contains(target)
      ) {
        setCustomizeOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSwitcherOpen(false);
        setCustomizeOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [switcherOpen, customizeOpen]);

  // Cmd+\ toggles Document | Canvas mode; Cmd+Shift+B toggles Connections drawer
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey)) return;
      if (event.key === '\\') {
        event.preventDefault();
        setMode((prev) => (prev === 'document' ? 'canvas' : 'document'));
        return;
      }
      if (event.shiftKey && event.key.toLowerCase() === 'b') {
        event.preventDefault();
        toggleConnections();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleConnections]);

  const activeNote =
    notes.find((n) => n.id === selectedNoteId) ?? notes[0] ?? null;
  const activeCanvas =
    canvases.find((c) => c.id === selectedCanvasId) ?? canvases[0] ?? null;

  const { incomingMentions, vaultSources, relatedNotes, isLoadingRelated } =
    useObjectContext({
      objectId: mode === 'document' ? (activeNote?.id ?? null) : null,
      title: activeNote?.title ?? '',
      excerpt: activeNote?.content ?? '',
      accessToken: session?.access_token,
    });

  const { data: activeNoteEdges } = useEdges(activeNote?.id ?? '', 'both');
  const graphRefreshTrigger = activeNoteEdges.length;
  const connectionCount = incomingMentions.length + vaultSources.length;

  const handleCreateNote = async (
    template?: { title: string; content: string },
    options?: { keepSwitcherOpen?: boolean },
  ) => {
    const created = await createObject({
      type: 'note',
      title: template?.title ?? '',
      content: template?.content ?? '',
      properties: { icon: 'file-text', wordCount: 0 },
    });
    onSelectNoteId(created.id);
    if (!options?.keepSwitcherOpen) {
      setSwitcherOpen(false);
    }
    setMode('document');
  };

  const handleCreateCanvas = async (options?: { keepSwitcherOpen?: boolean }) => {
    const created = await createObject({
      type: 'canvas',
      title: `Spatial Board ${canvases.length + 1}`,
      content: '',
      properties: { viewportX: 0, viewportY: 0, zoom: 1 },
    });
    onSelectCanvasId(created.id);
    if (!options?.keepSwitcherOpen) {
      setSwitcherOpen(false);
    }
    setMode('canvas');
  };

  const handleOpenDocumentFromCanvas = (noteId: string) => {
    onSelectNoteId(noteId);
    setMode('document');
  };

  const updateActiveNoteProps = (patch: {
    font?: 'sans' | 'serif' | 'mono';
    smallText?: boolean;
    fullWidth?: boolean;
    pageWidth?: 'standard' | 'wide' | 'full';
    locked?: boolean;
  }) => {
    if (!activeNote) return;
    void updateObject({
      id: activeNote.id,
      type: 'note',
      properties: {
        ...activeNote.properties,
        ...patch,
      },
    });
  };

  const noteFont = activeNote?.properties.font ?? 'sans';
  const noteSmallText = Boolean(activeNote?.properties.smallText);
  const notePageWidth: 'standard' | 'wide' | 'full' =
    activeNote?.properties.pageWidth ??
    (activeNote?.properties.fullWidth ? 'full' : 'standard');
  const noteLocked = Boolean(activeNote?.properties.locked);

  useEffect(() => {
    if (mode !== 'document' || !activeNote) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.shiftKey &&
        event.key.toLowerCase() === 'w'
      ) {
        event.preventDefault();
        const current =
          activeNote.properties.pageWidth ??
          (activeNote.properties.fullWidth ? 'full' : 'standard');
        const nextWidth: 'standard' | 'wide' | 'full' =
          current === 'standard'
            ? 'wide'
            : current === 'wide'
              ? 'full'
              : 'standard';
        void updateObject({
          id: activeNote.id,
          type: 'note',
          properties: {
            ...activeNote.properties,
            pageWidth: nextWidth,
            fullWidth: nextWidth === 'full',
          },
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, activeNote, updateObject]);

  const activeSwitcherLabel =
    mode === 'canvas'
      ? activeCanvas?.title || 'Spatial Boards'
      : activeNote?.title || 'Pages';

  return (
    <LayoutGroup id="studio-morph-group">
      <div className="relative flex h-full w-full flex-col overflow-hidden bg-[var(--bg-canvas)]">
        {/* Renovated Studio Top Bar — clean 3-zone segregation, zero redundant sidebar */}
        <header className="flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4">
          {/* Left Zone: Mode Toggle + Vertical Divider + Active Page/Board Switcher */}
          <div className="flex min-w-0 items-center gap-2.5">
            <div
              role="tablist"
              aria-label="Studio mode"
              className="relative inline-flex h-8 shrink-0 items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'document'}
                onClick={() => setMode('document')}
                className={`relative z-10 inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors ${
                  mode === 'document'
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {mode === 'document' && (
                  <motion.span
                    layoutId="studio-mode-pill"
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 520, damping: 38 }
                    }
                    className="absolute inset-0 -z-10 rounded-full bg-[var(--bg-active)]"
                  />
                )}
                <FileText className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>Document</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'canvas'}
                onClick={() => setMode('canvas')}
                className={`relative z-10 inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium transition-colors ${
                  mode === 'canvas'
                    ? 'text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {mode === 'canvas' && (
                  <motion.span
                    layoutId="studio-mode-pill"
                    transition={
                      shouldReduceMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 520, damping: 38 }
                    }
                    className="absolute inset-0 -z-10 rounded-full bg-[var(--bg-active)]"
                  />
                )}
                <Network className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                <span>Canvas</span>
              </button>
            </div>

            <div className="h-4 w-px shrink-0 bg-[var(--border-hairline)]" />

            {/* Page & Board Switcher Pill */}
            <div className="relative min-w-0">
              <Tooltip content="Switch note or canvas" side="bottom">
                <button
                  ref={switcherBtnRef}
                  type="button"
                  onClick={() => {
                    setCustomizeOpen(false);
                    const rect = switcherBtnRef.current?.getBoundingClientRect();
                    if (rect) setSwitcherRect({ left: rect.left, bottom: rect.bottom });
                    setSwitcherOpen((prev) => !prev);
                  }}
                  className="inline-flex h-8 max-w-[240px] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                >
                  {mode === 'canvas' ? (
                    <Network className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                  ) : (
                    <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
                  )}
                  <span className="truncate">{activeSwitcherLabel}</span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-150 ${
                      switcherOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </Tooltip>

              {typeof document !== 'undefined' &&
                createPortal(
                  <AnimatePresence>
                    {switcherOpen && switcherRect && (() => {
                      const coords = computeSmartMenuPosition(
                        switcherRect.left,
                        switcherRect.bottom + 6,
                        304,
                        380,
                      );
                      return (
                        <motion.div
                          ref={switcherRef}
                          key="studio-switcher-popover"
                          initial={{ opacity: 0, scale: 0.96, y: -6 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          exit={{ opacity: 0, scale: 0.96, y: -6 }}
                          transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                          style={{
                            boxShadow: 'var(--shadow-popover)',
                            top: coords.top,
                            left: coords.left,
                            transformOrigin: 'top left',
                          }}
                          className="fixed z-[80] flex max-h-[380px] w-[304px] flex-col rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-[13.5px]"
                        >
                      <div className="mb-2.5 flex h-9 items-center gap-2.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3.5 focus-within:border-[var(--border-strong)]">
                        <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                        <input
                          type="text"
                          value={filterQuery}
                          onChange={(e) => setFilterQuery(e.target.value)}
                          placeholder="Filter notes & boards…"
                          autoFocus
                          className="w-full bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
                        />
                        {filterQuery && (
                          <button
                            type="button"
                            onClick={() => setFilterQuery('')}
                            className="flex h-4 w-4 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </div>

                      <div className="flex-1 space-y-2.5 overflow-y-auto pr-0.5">
                        {/* Notes Group */}
                        <div>
                          <div className="mb-1 flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                            <span>Notes ({notes.length})</span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCreateNote(undefined, { keepSwitcherOpen: true })
                              }
                              className="flex h-5 w-5 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                              aria-label="New Note"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {notes.length === 0 ? (
                            <p className="px-2 py-1.5 text-[12.5px] text-[var(--text-muted)]">
                              No notes yet
                            </p>
                          ) : (
                            <div className="space-y-0.5">
                              {notes.map((note) => {
                                const isSelected =
                                  mode === 'document' && activeNote?.id === note.id;
                                return (
                                  <motion.div
                                    layout="position"
                                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                                    key={note.id}
                                    className={`group relative flex h-8 items-center justify-between gap-1 rounded-[10px] px-2 transition-colors ${
                                      isSelected
                                        ? 'text-[var(--text-primary)]'
                                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {isSelected && (
                                      <motion.span
                                        layoutId="studio-switcher-active-pill"
                                        transition={
                                          shouldReduceMotion
                                            ? { duration: 0 }
                                            : { type: 'spring', stiffness: 520, damping: 38 }
                                        }
                                        className="absolute inset-0 -z-10 rounded-[10px] bg-[var(--bg-active)]"
                                      />
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onSelectNoteId(note.id);
                                        setMode('document');
                                        setSwitcherOpen(false);
                                      }}
                                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                    >
                                      <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                                      <span className="truncate text-[13px] font-medium">
                                        {note.title || 'Untitled Note'}
                                      </span>
                                    </button>
                                    <span className="tabular-nums text-[11px] text-[var(--text-muted)] group-hover:hidden">
                                      {note.properties.wordCount ?? 0}w
                                    </span>
                                    <button
                                      type="button"
                                      aria-label={`Delete ${note.title || 'Untitled Note'}`}
                                      onClick={() => void deleteObject(note.id, 'soft')}
                                      className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-muted)] group-hover:flex hover:bg-[var(--bg-active)] hover:text-[var(--text-danger)]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </motion.div>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Canvases Group */}
                        <div className="border-t border-[var(--border-hairline)] pt-2">
                          <div className="mb-1 flex items-center justify-between px-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                            <span>Canvases ({canvases.length})</span>
                            <button
                              type="button"
                              onClick={() =>
                                void handleCreateCanvas({ keepSwitcherOpen: true })
                              }
                              className="flex h-5 w-5 items-center justify-center rounded-[6px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                              aria-label="New Canvas"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          {canvases.length === 0 ? (
                            <p className="px-2 py-1.5 text-[12.5px] text-[var(--text-muted)]">
                              No boards yet
                            </p>
                          ) : (
                            <div className="space-y-0.5">
                              {canvases.map((canvas) => {
                                const isSelected =
                                  mode === 'canvas' && activeCanvas?.id === canvas.id;
                                return (
                                  <motion.div
                                    layout="position"
                                    transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                                    key={canvas.id}
                                    className={`group relative flex h-8 items-center justify-between gap-1 rounded-[10px] px-2 transition-colors ${
                                      isSelected
                                        ? 'text-[var(--text-primary)]'
                                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                                    }`}
                                  >
                                    {isSelected && (
                                      <motion.span
                                        layoutId="studio-switcher-active-pill"
                                        transition={
                                          shouldReduceMotion
                                            ? { duration: 0 }
                                            : { type: 'spring', stiffness: 520, damping: 38 }
                                        }
                                        className="absolute inset-0 -z-10 rounded-[10px] bg-[var(--bg-active)]"
                                      />
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onSelectCanvasId(canvas.id);
                                        setMode('canvas');
                                        setSwitcherOpen(false);
                                      }}
                                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                                    >
                                      <Network className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)]" />
                                      <span className="truncate text-[13px] font-medium">
                                        {canvas.title || 'Untitled Canvas'}
                                      </span>
                                    </button>
                                    {isSelected && (
                                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-text)] group-hover:hidden" />
                                    )}
                                    <button
                                      type="button"
                                      aria-label={`Delete ${canvas.title || 'Untitled Canvas'}`}
                                      onClick={() => void deleteObject(canvas.id, 'soft')}
                                      className="hidden h-6 w-6 shrink-0 items-center justify-center rounded-[8px] text-[var(--text-muted)] group-hover:flex hover:bg-[var(--bg-active)] hover:text-[var(--text-danger)]"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </motion.div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 flex items-center gap-1.5 border-t border-[var(--border-hairline)] pt-2">
                        <button
                          type="button"
                          onClick={() =>
                            void handleCreateNote(undefined, { keepSwitcherOpen: true })
                          }
                          className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[var(--bg-surface)] text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                        >
                          <FilePlus2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          <span>New Note</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            void handleCreateCanvas({ keepSwitcherOpen: true })
                          }
                          className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[var(--bg-surface)] text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                        >
                          <PlusSquare className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                          <span>New Board</span>
                        </button>
                      </div>
                    </motion.div>
                  );
                })()}
                  </AnimatePresence>,
                  document.body,
                )}
            </div>
          </div>

          {/* Right Zone: Quick Create + Page Style Customization + Connections */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (mode === 'canvas') void handleCreateCanvas();
                else void handleCreateNote();
              }}
              className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              {mode === 'canvas' ? (
                <>
                  <PlusSquare className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>New Board</span>
                </>
              ) : (
                <>
                  <FilePlus2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>New Note</span>
                </>
              )}
            </button>

            {mode === 'document' && activeNote && (
              <div className="relative">
                <Tooltip content="Customize page layout & typography" side="bottom">
                  <button
                    ref={customizeBtnRef}
                    type="button"
                    aria-label="Customize page"
                    onClick={() => {
                      setSwitcherOpen(false);
                      const rect = customizeBtnRef.current?.getBoundingClientRect();
                      if (rect) setCustomizeRect({ right: rect.right, bottom: rect.bottom });
                      setCustomizeOpen((prev) => !prev);
                    }}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors ${
                      customizeOpen
                        ? 'border-[var(--border-strong)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                        : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Customize</span>
                  </button>
                </Tooltip>

                {typeof document !== 'undefined' &&
                  createPortal(
                    <AnimatePresence>
                      {customizeOpen && customizeRect && (() => {
                        const coords = computeSmartMenuPosition(
                          customizeRect.right - 252,
                          customizeRect.bottom + 6,
                          252,
                          260,
                        );
                        return (
                          <motion.div
                            ref={customizeRef}
                            key="studio-customize-popover"
                            initial={{ opacity: 0, scale: 0.96, y: -6 }}
                            animate={{ opacity: 1, scale: 1, y: 0 }}
                            exit={{ opacity: 0, scale: 0.96, y: -6 }}
                            transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                            style={{
                              boxShadow: 'var(--shadow-popover)',
                              top: coords.top,
                              left: coords.left,
                              transformOrigin: 'top right',
                            }}
                            className="fixed z-[80] w-[252px] rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-[13px] text-[var(--text-primary)]"
                          >
                        <div className="mb-2 text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                          Typography
                        </div>
                        <div className="mb-3 grid grid-cols-3 gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
                          {(
                            [
                              { id: 'sans', label: 'Sans', fontClass: 'font-sans' },
                              { id: 'serif', label: 'Serif', fontClass: 'font-serif' },
                              { id: 'mono', label: 'Mono', fontClass: 'font-mono' },
                            ] as const
                          ).map((f) => {
                            const active = noteFont === f.id;
                            return (
                              <button
                                key={f.id}
                                type="button"
                                onClick={() => updateActiveNoteProps({ font: f.id })}
                                className={`flex h-9 flex-col items-center justify-center rounded-[8px] transition-colors ${
                                  active
                                    ? 'bg-[var(--bg-active)] font-semibold text-[var(--text-primary)]'
                                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                <span className={`text-[13px] ${f.fontClass}`}>Ag</span>
                                <span className="text-[10.5px]">{f.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="mb-1.5 flex items-center justify-between">
                          <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                            Page Width
                          </span>
                          <span className="font-mono text-[10.5px] text-[var(--text-muted)]">
                            ⌘⇧W
                          </span>
                        </div>
                        <div className="mb-3 grid grid-cols-3 gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
                          {(
                            [
                              { id: 'standard', label: 'Standard', bars: 'w-3' },
                              { id: 'wide', label: 'Wide', bars: 'w-5' },
                              { id: 'full', label: 'Full', bars: 'w-7' },
                            ] as const
                          ).map((w) => {
                            const active = notePageWidth === w.id;
                            return (
                              <button
                                key={w.id}
                                type="button"
                                onClick={() =>
                                  updateActiveNoteProps({
                                    pageWidth: w.id,
                                    fullWidth: w.id === 'full',
                                  })
                                }
                                className={`flex h-9 flex-col items-center justify-center gap-1 rounded-[8px] transition-colors ${
                                  active
                                    ? 'bg-[var(--bg-active)] font-semibold text-[var(--text-primary)]'
                                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                                }`}
                              >
                                <span
                                  className={`h-[3px] rounded-full bg-current opacity-75 ${w.bars}`}
                                />
                                <span className="text-[10.5px] leading-none">{w.label}</span>
                              </button>
                            );
                          })}
                        </div>

                        <div className="space-y-1 border-t border-[var(--border-hairline)] pt-2.5">
                          <button
                            type="button"
                            role="switch"
                            aria-checked={noteSmallText}
                            onClick={() =>
                              updateActiveNoteProps({ smallText: !noteSmallText })
                            }
                            className="flex h-8 w-full items-center justify-between rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
                          >
                            <span className="flex items-center gap-2">
                              <Type className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                              <span>Small text</span>
                            </span>
                            <span
                              className={`h-4 w-7 rounded-full p-0.5 transition-colors ${
                                noteSmallText
                                  ? 'bg-[var(--accent-primary)]'
                                  : 'bg-[var(--bg-active)]'
                              }`}
                            >
                              <span
                                className={`block h-3 w-3 rounded-full bg-white transition-transform ${
                                  noteSmallText ? 'translate-x-3' : 'translate-x-0'
                                }`}
                              />
                            </span>
                          </button>

                          <button
                            type="button"
                            role="switch"
                            aria-checked={noteLocked}
                            onClick={() =>
                              updateActiveNoteProps({ locked: !noteLocked })
                            }
                            className="flex h-8 w-full items-center justify-between rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
                          >
                            <span className="flex items-center gap-2">
                              {noteLocked ? (
                                <Lock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                              ) : (
                                <Unlock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                              )}
                              <span>Lock page</span>
                            </span>
                            <span
                              className={`h-4 w-7 rounded-full p-0.5 transition-colors ${
                                noteLocked
                                  ? 'bg-[var(--accent-primary)]'
                                  : 'bg-[var(--bg-active)]'
                              }`}
                            >
                              <span
                                className={`block h-3 w-3 rounded-full bg-white transition-transform ${
                                  noteLocked ? 'translate-x-3' : 'translate-x-0'
                                }`}
                              />
                            </span>
                          </button>
                        </div>
                      </motion.div>
                    );
                  })()}
                    </AnimatePresence>,
                    document.body,
                  )}
              </div>
            )}

            {mode === 'document' && activeNote && (
              <Tooltip content="Toggle Connections & Graph" shortcut={['⌘', '⇧', 'B']} side="bottom">
                <button
                  type="button"
                  onClick={toggleConnections}
                  className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors ${
                    connectionsOpen
                      ? 'border-[var(--accent-primary)] bg-[var(--aether-accent-muted)] text-[var(--text-primary)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  <Link2 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  <span>Connections</span>
                  <span className="tabular-nums text-[12px] text-[var(--text-muted)]">
                    {connectionCount}
                  </span>
                </button>
              </Tooltip>
            )}
          </div>
        </header>

        {/* Main Studio Workspace — keep both panes mounted for 60fps GPU crossfade */}
        <div className="relative flex min-h-0 flex-1 overflow-hidden">
          <motion.div
            key="studio-canvas-pane"
            initial={false}
            animate={{
              opacity: mode === 'canvas' ? 1 : 0,
              scale: mode === 'canvas' ? 1 : 0.985,
            }}
            transition={{
              duration: shouldReduceMotion ? 0 : 0.24,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{
              pointerEvents: mode === 'canvas' ? 'auto' : 'none',
              zIndex: mode === 'canvas' ? 2 : 1,
            }}
            aria-hidden={mode !== 'canvas'}
            className="absolute inset-0 flex min-h-0 overflow-hidden bg-[var(--bg-canvas)] will-change-transform"
          >
            {activeCanvas ? (
              <SpatialCanvas
                canvas={activeCanvas}
                onOpenDocument={handleOpenDocumentFromCanvas}
              />
            ) : (
              /* Immersive Borderless Canvas Empty State */
              <div className="flex flex-1 items-center justify-center overflow-y-auto bg-[var(--bg-canvas)] px-6 py-12">
                <div className="flex w-full max-w-[520px] flex-col items-center text-center">
                  <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--accent-text)]">
                    <Network className="h-6 w-6" strokeWidth={1.6} />
                  </div>
                  <h1 className="mb-2.5 text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">
                    Spatial Canvas
                  </h1>
                  <p className="mb-7 max-w-[440px] text-[15px] leading-relaxed text-[var(--text-secondary)]">
                    Arrange notes, Shelf clips, tasks, and Bezier connectors on an infinite, smooth-panning visual board.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleCreateCanvas()}
                      className="notion-btn-editorial !h-10 !px-5 !text-[14px]"
                    >
                      <PlusSquare className="h-4 w-4" />
                      <span>New Spatial Board</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('document')}
                      className="notion-btn-secondary !h-10 !rounded-full !px-4 !text-[13.5px]"
                    >
                      <span>Back to Document</span>
                      <KbdShortcut keys={['⌘', '\\']} />
                    </button>
                  </div>
                  <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 border-t border-[var(--border-hairline)] pt-5 text-[12.5px] text-[var(--text-muted)]">
                    <span>Drag to connect nodes</span>
                    <span>·</span>
                    <span>Scroll to zoom</span>
                    <span>·</span>
                    <span>Double-click to open note</span>
                  </div>
                </div>
              </div>
            )}
          </motion.div>

          <motion.div
            key="studio-document-pane"
            initial={false}
            animate={{
              opacity: mode === 'document' ? 1 : 0,
              scale: mode === 'document' ? 1 : 0.992,
            }}
            transition={{
              duration: shouldReduceMotion ? 0 : 0.24,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{
              pointerEvents: mode === 'document' ? 'auto' : 'none',
              zIndex: mode === 'document' ? 2 : 1,
            }}
            aria-hidden={mode !== 'document'}
            className="absolute inset-0 flex min-h-0 overflow-hidden bg-[var(--bg-canvas)] will-change-transform"
          >
            {activeNote ? (
              <>
                <Suspense
                  fallback={
                    <div
                      className="flex-1 animate-pulse bg-[var(--bg-canvas)]"
                      aria-label="Loading editor"
                    />
                  }
                >
                  <StudioEditor
                    key={activeNote.id}
                    note={activeNote}
                    isActive={mode === 'document'}
                    editorHandleRef={editorHandleRef}
                    initialContentSeed={
                      activeNote.id === selectedNoteId ? initialContentSeed : null
                    }
                    onConsumeSeed={onConsumeSeed}
                  />
                </Suspense>
                <ContextDrawer
                  isOpen={mode === 'document' && connectionsOpen}
                  centerObjectId={activeNote.id}
                  refreshTrigger={graphRefreshTrigger}
                  onClose={toggleConnections}
                  incomingMentions={incomingMentions}
                  vaultSources={vaultSources}
                  relatedNotes={relatedNotes}
                  isLoadingRelated={isLoadingRelated}
                  onOpenNote={(noteId) => {
                    onSelectNoteId(noteId);
                    setMode('document');
                  }}
                  onOpenVaultArticle={onOpenVaultArticle}
                  onNavigateObject={(objectId, objectType) => {
                    if (objectType === 'note') {
                      onSelectNoteId(objectId);
                      setMode('document');
                    } else {
                      onNavigateGraphObject(objectId, objectType);
                    }
                  }}
                  onInsertQuoteToEditor={(quote, sourceTitle) => {
                    editorHandleRef.current?.insertQuote(quote, sourceTitle);
                  }}
                  onLinkRelatedObject={(targetId, targetTitle) => {
                    editorHandleRef.current?.insertWikiLink(targetId, targetTitle);
                  }}
                />
              </>
            ) : (
            /* Immersive Borderless Document Empty State */
            <div className="flex flex-1 items-center justify-center overflow-y-auto bg-[var(--bg-canvas)] px-6 py-12">
              <div className="flex w-full max-w-[560px] flex-col items-center text-center">
                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]">
                  <FileText className="h-6 w-6" strokeWidth={1.6} />
                </div>
                <h1 className="mb-2.5 text-[26px] font-semibold tracking-tight text-[var(--text-primary)]">
                  A quiet place to think
                </h1>
                <p className="mb-7 max-w-[460px] text-[15px] leading-relaxed text-[var(--text-secondary)]">
                  Write local-first notes with slash blocks, inline AI, live meeting transcripts, and two-way links across your workspace.
                </p>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => void handleCreateNote()}
                    className="notion-btn-editorial !h-10 !px-5 !text-[14px]"
                  >
                    <FilePlus2 className="h-4 w-4" />
                    <span>New Note</span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenCommandPalette}
                    className="notion-btn-secondary !h-10 !rounded-full !px-4 !text-[13.5px]"
                  >
                    <Search className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                    <span>Search Workspace</span>
                    <KbdShortcut keys={['⌘', 'K']} />
                  </button>
                </div>

                {/* Segregated Quick Starters */}
                <div className="mt-8 w-full max-w-[460px] border-t border-[var(--border-hairline)] pt-6">
                  <div className="mb-3 flex items-center justify-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Start from a template</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {STARTER_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() =>
                          void handleCreateNote({
                            title: tpl.title,
                            content: tpl.content,
                          })
                        }
                        className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                      >
                        <span>{tpl.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-7 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[12.5px] text-[var(--text-muted)]">
                  <span>Type / for blocks</span>
                  <span>·</span>
                  <span>Space for AI</span>
                  <span>·</span>
                  <span># for Supertags</span>
                  <span>·</span>
                  <span>[[ to link</span>
                </div>
              </div>
            </div>
            )}
          </motion.div>
        </div>
      </div>
    </LayoutGroup>
  );
}
