import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { LensId, TypedAetherObject } from '@aether/shared';
import {
  ChevronDown,
  Database,
  Keyboard,
  Link2,
  MoreHorizontal,
  PanelLeftOpen,
  Plus,
  Star,
} from 'lucide-react';
import { useObjects } from '@/core/db';
import { IconButton } from '@/design/primitives';
import { LENS_BY_ID } from './lenses';
import { PageActionsMenu } from './PageActionsMenu';
import {
  CanvasGlyph,
  CockpitGlyph,
  FileGlyph,
  PeopleGlyph,
  ShelfGlyph,
  StudioGlyph,
  VaultGlyph,
  type AnimatedIconProps,
} from './SidebarIcons';
import { FocusTimerPill } from './FocusTimerPill';

const DROPDOWN_LENSES: {
  id: LensId;
  label: string;
  digit: string;
  Glyph: ComponentType<AnimatedIconProps>;
}[] = [
  { id: 'now', label: 'Now', digit: '1', Glyph: CockpitGlyph },
  { id: 'library', label: 'Library', digit: '2', Glyph: VaultGlyph },
  { id: 'studio', label: 'Studio', digit: '5', Glyph: StudioGlyph },
  { id: 'vault', label: 'Vault', digit: '4', Glyph: VaultGlyph },
  { id: 'people', label: 'People', digit: '6', Glyph: PeopleGlyph },
  { id: 'shelf', label: 'Shelf', digit: '3', Glyph: ShelfGlyph },
];

export interface StatusBarProps {
  activeLens: LensId;
  activeNote: TypedAetherObject<'note'> | null;
  activeCanvasId: string | null;
  sidebarCollapsed: boolean;
  mobileNavigation?: boolean;
  inspectorOpen: boolean;
  connectionsOpen?: boolean;
  onExpandSidebar: () => void;
  onSelectLens: (lens: LensId) => void;
  onSelectNote: (noteId: string) => void;
  onSelectCanvas: (canvasId: string) => void;
  onToggleInspector: () => void;
  onToggleConnections?: () => void;
  onToggleFavorite?: () => void;
  onRenameActiveNote?: (nextTitle: string) => void;
  onUpdateNoteStyle?: (patch: {
    font?: 'sans' | 'serif' | 'mono';
    smallText?: boolean;
    fullWidth?: boolean;
    locked?: boolean;
    parentId?: string;
  }) => void;
  onDuplicateNote?: () => void;
  onExportNoteMarkdown?: () => void;
  onExportNoteZip?: () => void;
  onDeleteActiveNote?: () => void;
  onOpenImport?: () => void;
  onOpenQuickCapture?: () => void;
  onOpenShortcuts?: () => void;
  onNotify?: (message: string) => void;
  onOpenBackup: () => void;
}

export function StatusBar({
  activeLens,
  activeNote,
  activeCanvasId,
  sidebarCollapsed,
  mobileNavigation = false,
  inspectorOpen,
  connectionsOpen = false,
  onExpandSidebar,
  onSelectLens,
  onSelectNote,
  onSelectCanvas,
  onToggleInspector,
  onToggleConnections,
  onToggleFavorite,
  onRenameActiveNote,
  onUpdateNoteStyle,
  onDuplicateNote,
  onExportNoteMarkdown,
  onExportNoteZip,
  onDeleteActiveNote,
  onOpenImport,
  onOpenQuickCapture,
  onOpenShortcuts,
  onNotify,
  onOpenBackup,
}: StatusBarProps) {
  const [navMenuOpen, setNavMenuOpen] = useState(false);
  const [styleMenuOpen, setStyleMenuOpen] = useState(false);
  const [hoveredMenuKey, setHoveredMenuKey] = useState<string | null>(null);
  const [titleDraft, setTitleDraft] = useState(activeNote?.title ?? '');
  const [isTitleFocused, setIsTitleFocused] = useState(false);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const pendingTitleRef = useRef<{ noteId: string; title: string } | null>(null);

  useEffect(() => {
    if (!activeNote) {
      pendingTitleRef.current = null;
      if (!isTitleFocused) setTitleDraft('');
      return;
    }
    if (
      pendingTitleRef.current &&
      pendingTitleRef.current.noteId === activeNote.id
    ) {
      if (activeNote.title === pendingTitleRef.current.title) {
        pendingTitleRef.current = null;
      } else {
        return;
      }
    } else {
      pendingTitleRef.current = null;
    }
    if (!isTitleFocused) {
      setTitleDraft(activeNote.title ?? '');
    }
  }, [activeNote, isTitleFocused]);
  const navMenuRef = useRef<HTMLDivElement | null>(null);
  const styleMenuRef = useRef<HTMLDivElement | null>(null);
  const shouldReduceMotion = useReducedMotion();
  const { data: allObjects } = useObjects();
  const lens = LENS_BY_ID[activeLens];

  const pages = useMemo(
    () => allObjects.filter((obj) => obj.type === 'note' || obj.type === 'canvas'),
    [allObjects],
  );
  const ActiveTriggerGlyph =
    DROPDOWN_LENSES.find((item) => item.id === activeLens)?.Glyph ?? CockpitGlyph;

  useEffect(() => {
    if (!navMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (navMenuRef.current && !navMenuRef.current.contains(event.target as Node)) {
        setNavMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNavMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [navMenuOpen]);

  useEffect(() => {
    if (!styleMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (styleMenuRef.current && !styleMenuRef.current.contains(event.target as Node)) {
        setStyleMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setStyleMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [styleMenuOpen]);

  return (
    <header className="relative flex h-[48px] shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 select-none">
      {/* Left: Expand + Quick-Nav Tab Dropdown + Breadcrumb */}
      <div className="flex min-w-0 items-center">
        <AnimatePresence initial={false}>
          {sidebarCollapsed && (
            <motion.div
              key="expand-sidebar-btn"
              initial={
                shouldReduceMotion
                  ? false
                  : { width: 0, opacity: 0, scale: 0.85, marginRight: 0 }
              }
              animate={{ width: 32, opacity: 1, scale: 1, marginRight: 6 }}
              exit={
                shouldReduceMotion
                  ? { opacity: 0 }
                  : { width: 0, opacity: 0, scale: 0.85, marginRight: 0 }
              }
              transition={
                shouldReduceMotion
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 420, damping: 38, mass: 0.9 }
              }
              className="flex shrink-0 items-center overflow-hidden"
            >
              <IconButton
                label={mobileNavigation ? 'Open navigation' : 'Expand sidebar'}
                shortcut={mobileNavigation ? undefined : ['⌘', '\\']}
                onClick={onExpandSidebar}
              >
                <PanelLeftOpen className="h-[18px] w-[18px]" strokeWidth={1.6} />
              </IconButton>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="flex min-w-0 items-center gap-1.5 text-[15px]">
          <div ref={navMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setNavMenuOpen((prev) => !prev)}
              aria-expanded={navMenuOpen}
              aria-haspopup="menu"
              className={`group flex items-center gap-1.5 rounded-[10px] px-2 py-1 text-[var(--text-primary)] transition-colors duration-150 active:scale-[0.98] ${
                navMenuOpen ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]'
              }`}
            >
              <ActiveTriggerGlyph
                active={navMenuOpen}
                hovered={navMenuOpen}
                className="h-[19px] w-[19px] shrink-0 text-[var(--text-secondary)] group-hover:text-[var(--text-primary)]"
              />
              <span className="font-medium">{lens.label}</span>
              <ChevronDown
                className="h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-200 ease-[cubic-bezier(0.16,1,0.3,1)]"
                strokeWidth={2}
                style={{ transform: navMenuOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}
              />
            </button>

            <AnimatePresence>
              {navMenuOpen && (
                <motion.div
                  role="menu"
                  initial={
                    shouldReduceMotion
                      ? false
                      : { opacity: 0, y: -10 }
                  }
                  animate={{
                    opacity: 1,
                    y: 0,
                    transition: shouldReduceMotion
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 360, damping: 30, mass: 0.75 },
                  }}
                  exit={
                    shouldReduceMotion
                      ? { opacity: 0 }
                      : {
                          opacity: 0,
                          y: -8,
                          transition: { duration: 0.16, ease: [0.32, 0.72, 0, 1] },
                        }
                  }
                  style={{ boxShadow: 'var(--shadow-menu)' }}
                  className="absolute top-[calc(100%+6px)] left-0 z-50 w-[244px] overflow-hidden rounded-[11px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 will-change-transform"
                >
                  <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Spaces
                  </div>
                  <div className="flex flex-col gap-0.5 px-0.5">
                    {DROPDOWN_LENSES.map((item) => {
                      const { Glyph } = item;
                      const isActive = activeLens === item.id;
                      const isHovered = hoveredMenuKey === `lens-${item.id}`;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            onSelectLens(item.id);
                            setNavMenuOpen(false);
                          }}
                          onMouseEnter={() => setHoveredMenuKey(`lens-${item.id}`)}
                          onMouseLeave={() => setHoveredMenuKey(null)}
                          className={`flex h-8 w-full items-center justify-between rounded-[10px] px-2 text-[14px] transition-colors duration-150 active:scale-[0.99] ${
                            isActive
                              ? 'bg-[var(--bg-active)] font-semibold text-[var(--text-primary)] ring-1 ring-inset ring-[var(--border-hairline)]'
                              : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                          }`}
                        >
                          <span className="flex items-center gap-2.5">
                            <Glyph
                              active={isActive}
                              hovered={isHovered}
                              className="h-[19px] w-[19px] shrink-0"
                            />
                            <span>{item.label}</span>
                          </span>
                          <span className="font-mono text-[11.5px] text-[var(--text-muted)]">
                            ⌘{item.digit}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {pages.length > 0 && (
                    <>
                      <div className="my-1.5 border-t border-[var(--border-hairline)]" />
                      <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                        Pages
                      </div>
                      <div className="flex max-h-[220px] flex-col gap-0.5 overflow-y-auto px-0.5">
                        {pages.slice(0, 30).map((page) => {
                          const isActive =
                            activeLens === 'studio' &&
                            (page.type === 'note'
                              ? page.id === activeNote?.id
                              : !activeNote && page.id === activeCanvasId);
                          const iconText =
                            page.type === 'note' && 'icon' in page.properties && page.properties.icon
                              ? page.properties.icon
                              : null;
                          const isHovered = hoveredMenuKey === `page-${page.id}`;

                          return (
                            <button
                              key={page.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                if (page.type === 'canvas') onSelectCanvas(page.id);
                                else onSelectNote(page.id);
                                setNavMenuOpen(false);
                              }}
                              onMouseEnter={() => setHoveredMenuKey(`page-${page.id}`)}
                              onMouseLeave={() => setHoveredMenuKey(null)}
                              className={`flex h-8 w-full shrink-0 items-center gap-2.5 rounded-[10px] px-2 text-left text-[14px] transition-colors duration-150 active:scale-[0.99] ${
                                isActive
                                  ? 'bg-[var(--bg-active)] font-semibold text-[var(--text-primary)] ring-1 ring-inset ring-[var(--border-hairline)]'
                                  : 'font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                              }`}
                            >
                              {iconText && iconText !== 'file-text' ? (
                                <span className="w-[19px] shrink-0 text-center text-[14px]">
                                  {iconText}
                                </span>
                              ) : page.type === 'canvas' ? (
                                <CanvasGlyph
                                  active={isActive}
                                  hovered={isHovered}
                                  className="h-[19px] w-[19px] shrink-0"
                                />
                              ) : (
                                <FileGlyph
                                  active={isActive}
                                  hovered={isHovered}
                                  className="h-[19px] w-[19px] shrink-0"
                                />
                              )}
                              <span className="truncate">{page.title || 'Untitled'}</span>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {activeLens === 'studio' && activeNote && (
            <>
              <span className="text-[var(--text-muted)]">/</span>
              <span className="flex min-w-0 items-center gap-1.5 rounded-[10px] px-1.5 py-1 font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]">
                {activeNote.properties.icon &&
                  activeNote.properties.icon !== 'file-text' && (
                    <span className="text-[15px]">{activeNote.properties.icon}</span>
                  )}
                {onRenameActiveNote ? (
                  <span className="inline-grid max-w-[260px] items-center">
                    <span
                      aria-hidden="true"
                      className="invisible col-start-1 row-start-1 truncate whitespace-pre font-medium"
                    >
                      {titleDraft || 'Untitled'}
                    </span>
                    <input
                      ref={titleInputRef}
                      type="text"
                      value={titleDraft}
                      placeholder="Untitled"
                      onFocus={() => setIsTitleFocused(true)}
                      onChange={(e) => setTitleDraft(e.target.value)}
                      onBlur={() => {
                        setIsTitleFocused(false);
                        const trimmed = titleDraft.trim();
                        setTitleDraft(trimmed);
                        if (trimmed !== (activeNote.title ?? '')) {
                          pendingTitleRef.current = {
                            noteId: activeNote.id,
                            title: trimmed,
                          };
                          onRenameActiveNote(trimmed);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          titleInputRef.current?.blur();
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          pendingTitleRef.current = null;
                          setTitleDraft(activeNote.title ?? '');
                          setIsTitleFocused(false);
                          titleInputRef.current?.blur();
                        }
                      }}
                      aria-label="Edit page title"
                      className="col-start-1 row-start-1 w-full min-w-[2ch] truncate border-0 bg-transparent p-0 font-medium text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
                    />
                  </span>
                ) : (
                  <span className="max-w-[260px] truncate">
                    {activeNote.title || 'Untitled'}
                  </span>
                )}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-1.5">
        <FocusTimerPill />

        {onOpenQuickCapture && (
          <button
            type="button"
            onClick={onOpenQuickCapture}
            title="Quick Capture (C)"
            className="inline-flex h-[32px] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 text-[13.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" strokeWidth={2} />
            <span className="hidden sm:inline">Capture</span>
            <kbd className="hidden rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1 py-0.5 font-mono text-[10.5px] leading-none text-[var(--text-muted)] md:inline">
              C
            </kbd>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenBackup}
          className="hidden h-[32px] items-center gap-1.5 rounded-[10px] px-2.5 text-[14px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] sm:inline-flex"
        >
          <span>Export</span>
        </button>

        {onToggleConnections && (
          <button
            type="button"
            onClick={onToggleConnections}
            title="Context & AI Rail (⌘⇧B)"
            className={`inline-flex h-[32px] items-center gap-1.5 rounded-[10px] px-2.5 text-[14px] font-medium transition-colors ${
              connectionsOpen
                ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
            }`}
          >
            <Link2 className="h-[18px] w-[18px]" strokeWidth={1.6} />
            <span className="hidden md:inline">Context</span>
          </button>
        )}

        {onOpenShortcuts && (
          <IconButton
            label="Keyboard Shortcuts"
            shortcut={['?']}
            onClick={onOpenShortcuts}
          >
            <Keyboard className="h-[18px] w-[18px]" strokeWidth={1.6} />
          </IconButton>
        )}

        {activeLens === 'studio' && activeNote && onToggleFavorite && (
          <IconButton
            label={activeNote.pinned ? 'Remove from Favorites' : 'Add to Favorites'}
            active={activeNote.pinned}
            onClick={onToggleFavorite}
          >
            <Star
              className={`h-[18px] w-[18px] ${
                activeNote.pinned
                  ? 'fill-[var(--pill-yellow-fg)] text-[var(--pill-yellow-fg)]'
                  : ''
              }`}
              strokeWidth={1.6}
            />
          </IconButton>
        )}

        <IconButton
          label="Local Graph Inspector"
          shortcut={['⌘', '⇧', 'D']}
          active={inspectorOpen}
          onClick={onToggleInspector}
        >
          <Database className="h-[18px] w-[18px]" strokeWidth={1.6} />
        </IconButton>

        {activeLens === 'studio' && activeNote && (
          <div ref={styleMenuRef} className="relative">
            <IconButton
              label="Page Style & Export (•••)"
              active={styleMenuOpen}
              onClick={() => setStyleMenuOpen((prev) => !prev)}
            >
              <MoreHorizontal className="h-[18px] w-[18px]" strokeWidth={1.6} />
            </IconButton>

            {styleMenuOpen && (
              <PageActionsMenu
                activeNote={activeNote}
                onClose={() => setStyleMenuOpen(false)}
                onUpdateNoteStyle={(patch) => onUpdateNoteStyle?.(patch)}
                onDuplicateNote={() => onDuplicateNote?.()}
                onExportNoteMarkdown={() => onExportNoteMarkdown?.()}
                onExportNoteZip={() => onExportNoteZip?.()}
                onOpenImport={() => onOpenImport?.()}
                onToggleConnections={onToggleConnections}
                onDeleteActiveNote={() => onDeleteActiveNote?.()}
                onNotify={(msg) => onNotify?.(msg)}
              />
            )}
          </div>
        )}
      </div>
    </header>
  );
}
