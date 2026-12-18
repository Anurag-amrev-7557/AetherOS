import { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ChevronRight,
  Copy,
  Download,
  FileArchive,
  FolderInput,
  History,
  Link2,
  Lock,
  Search,
  Sparkles,
  Trash2,
  Undo2,
  Unlock,
  Upload,
} from 'lucide-react';
import type { TypedAetherObject } from '@aether/shared';
import { useObjectMutations, useObjects, usePageVersions } from '@/core/db';
import { computeFlyoutPosition } from '@/core/ui/popoverPosition';

export interface PageActionsMenuProps {
  activeNote: TypedAetherObject<'note'>;
  onClose: () => void;
  onUpdateNoteStyle: (patch: {
    font?: 'sans' | 'serif' | 'mono';
    smallText?: boolean;
    fullWidth?: boolean;
    locked?: boolean;
    parentId?: string;
  }) => void;
  onDuplicateNote: () => void;
  onExportNoteMarkdown: () => void;
  onExportNoteZip: () => void;
  onOpenImport: () => void;
  onToggleConnections?: () => void;
  onDeleteActiveNote: () => void;
  onNotify: (message: string) => void;
}

export function PageActionsMenu({
  activeNote,
  onClose,
  onUpdateNoteStyle,
  onDuplicateNote,
  onExportNoteMarkdown,
  onExportNoteZip,
  onOpenImport,
  onToggleConnections,
  onDeleteActiveNote,
  onNotify,
}: PageActionsMenuProps) {
  const [search, setSearch] = useState('');
  const [activeFlyout, setActiveFlyout] = useState<'move' | 'history' | 'more' | null>(
    null,
  );
  const [flyoutRect, setFlyoutRect] = useState<{
    top: number;
    left: number;
    right: number;
    bottom: number;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const flyoutTimerRef = useRef<number | null>(null);
  const csvInputRef = useRef<HTMLInputElement | null>(null);

  const cancelFlyoutClose = () => {
    if (flyoutTimerRef.current !== null) {
      window.clearTimeout(flyoutTimerRef.current);
      flyoutTimerRef.current = null;
    }
  };

  const openFlyout = (
    kind: 'move' | 'history' | 'more',
    triggerEl: HTMLElement | null,
  ) => {
    cancelFlyoutClose();
    const menuBox = menuRef.current?.getBoundingClientRect();
    const itemBox = triggerEl?.getBoundingClientRect();
    if (menuBox && itemBox) {
      setFlyoutRect({
        top: itemBox.top,
        bottom: itemBox.bottom,
        left: menuBox.left,
        right: menuBox.right,
      });
    } else if (itemBox) {
      setFlyoutRect({
        top: itemBox.top,
        bottom: itemBox.bottom,
        left: itemBox.left,
        right: itemBox.right,
      });
    }
    setActiveFlyout(kind);
  };

  const scheduleFlyoutClose = () => {
    cancelFlyoutClose();
    flyoutTimerRef.current = window.setTimeout(() => {
      setActiveFlyout(null);
    }, 140);
  };

  const closeFlyoutNow = () => {
    cancelFlyoutClose();
    setActiveFlyout(null);
  };

  const { data: allNotes } = useObjects('note');
  const { createObject } = useObjectMutations();
  const { versions, createPageVersion } = usePageVersions(activeNote.id);

  const noteFont = activeNote.properties.font ?? 'sans';
  const noteSmall = Boolean(activeNote.properties.smallText);
  const noteFullWidth = Boolean(activeNote.properties.fullWidth);
  const noteLocked = Boolean(activeNote.properties.locked);

  const moveTargets = useMemo(
    () => allNotes.filter((n) => n.id !== activeNote.id),
    [allNotes, activeNote.id],
  );

  const q = search.trim().toLowerCase();
  const matches = (label: string) => !q || label.toLowerCase().includes(q);

  const handleCopyLink = async () => {
    const link = `${window.location.origin}/?page=${activeNote.id}`;
    try {
      await navigator.clipboard.writeText(link);
      onNotify('Copied page link');
    } catch {
      onNotify('Failed to copy link');
    }
    onClose();
  };

  const handleSaveSnapshot = async () => {
    const snapshotText = `${activeNote.title}\n---\n${activeNote.content}`;
    const bytes = new TextEncoder().encode(snapshotText);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i] ?? 0);
    }
    await createPageVersion({
      objectId: activeNote.id,
      title: activeNote.title || 'Untitled',
      yjsSnapshotBase64: btoa(binary),
    });
    onNotify('Saved version snapshot');
  };

  const handleCsvMerge = async (file: File) => {
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      onNotify('CSV must include header + at least 1 row');
      return;
    }
    let createdCount = 0;
    for (const row of lines.slice(1, 51)) {
      const cells = row.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
      const title = cells[0] || 'Imported Row';
      await createObject({
        type: 'note',
        title,
        content: cells.slice(1).join(' · '),
        properties: { icon: 'file-text', wordCount: cells.length },
      });
      createdCount += 1;
    }
    onNotify(`Merged ${createdCount} CSV rows`);
    onClose();
  };

  return (
    <div
      ref={menuRef}
      onClick={(e) => e.stopPropagation()}
      style={{ boxShadow: 'var(--shadow-menu)' }}
      className="absolute top-9 right-0 z-50 w-[280px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 text-[13.5px] text-[var(--text-primary)]"
    >
      <input
        ref={csvInputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleCsvMerge(file);
          e.target.value = '';
        }}
      />

      <AnimatePresence>
        {activeFlyout && flyoutRect && (() => {
          const coords = computeFlyoutPosition(flyoutRect, 240, 260);
          const slideX = coords.flippedHorizontal ? 6 : -6;
          return (
            <motion.div
              key={activeFlyout}
              initial={{ opacity: 0, scale: 0.96, x: slideX }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              exit={{ opacity: 0, scale: 0.96, x: slideX }}
              transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
              onMouseEnter={cancelFlyoutClose}
              onMouseLeave={scheduleFlyoutClose}
              style={{
                boxShadow: 'var(--shadow-popover)',
                top: coords.top,
                left: coords.left,
                transformOrigin: coords.flippedHorizontal ? 'right top' : 'left top',
              }}
              className="fixed z-[85] w-[240px] rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 text-[13.5px] text-[var(--text-primary)]"
            >
          {activeFlyout === 'move' && (
            <div className="space-y-0.5">
              <div className="px-2 py-1 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Move page to
              </div>
              <div className="max-h-56 space-y-0.5 overflow-y-auto">
                <button
                  type="button"
                  onClick={() => {
                    onUpdateNoteStyle({ parentId: undefined });
                    onNotify('Moved to top level');
                    onClose();
                  }}
                  className="flex h-8 w-full items-center rounded-[10px] px-2 text-left hover:bg-[var(--bg-hover)]"
                >
                  Top level (root)
                </button>
                {moveTargets.map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    onClick={() => {
                      onUpdateNoteStyle({ parentId: target.id });
                      onNotify(`Moved under "${target.title || 'Untitled'}"`);
                      onClose();
                    }}
                    className="flex h-8 w-full items-center truncate rounded-[10px] px-2 text-left hover:bg-[var(--bg-hover)]"
                  >
                    {target.title || 'Untitled'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeFlyout === 'history' && (
            <div className="space-y-1.5">
              <div className="px-2 py-1 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Version History
              </div>
              <button
                type="button"
                onClick={() => void handleSaveSnapshot()}
                className="flex h-8 w-full items-center justify-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[13px] font-medium hover:bg-[var(--bg-hover)]"
              >
                <History className="h-3.5 w-3.5" />
                <span>Save current snapshot</span>
              </button>
              <div className="max-h-52 space-y-1 overflow-y-auto">
                {versions.length === 0 ? (
                  <p className="py-4 text-center text-[12.5px] text-[var(--text-muted)]">
                    No snapshots yet.
                  </p>
                ) : (
                  versions.map((ver) => (
                    <div
                      key={ver.id}
                      className="flex items-center justify-between rounded-[10px] border border-[var(--border-hairline)] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-[13px] font-medium">
                          {ver.title}
                        </div>
                        <div className="tabular-nums text-[11px] text-[var(--text-muted)]">
                          {new Date(ver.created_at).toLocaleString()}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {activeFlyout === 'more' && (
            <div className="space-y-0.5">
              <div className="px-2 py-1 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                More
              </div>
              <button
                type="button"
                onClick={() => {
                  document.execCommand('undo');
                  onClose();
                }}
                className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
              >
                <Undo2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Undo</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenImport();
                }}
                className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
              >
                <Upload className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Import</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onExportNoteMarkdown();
                }}
                className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
              >
                <Download className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Export Markdown (.md)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onExportNoteZip();
                }}
                className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
              >
                <FileArchive className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Export Page ZIP</span>
              </button>
              {onToggleConnections && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onToggleConnections();
                  }}
                  className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
                >
                  <Link2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>Connections</span>
                </button>
              )}
            </div>
          )}
            </motion.div>
          );
        })()}
      </AnimatePresence>

      <>
          {/* Search actions */}
          <div className="mb-2 flex h-8 items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search actions…"
              className="w-full bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
            />
          </div>

          {/* Font style selector */}
          {!q && (
            <div className="mb-2 grid grid-cols-3 gap-1">
              {(
                [
                  { id: 'sans', label: 'Default' },
                  { id: 'serif', label: 'Serif' },
                  { id: 'mono', label: 'Mono' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => onUpdateNoteStyle({ font: f.id })}
                  className={`flex flex-col items-center rounded-[10px] border py-1.5 transition-colors ${
                    noteFont === f.id
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                      : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                  }`}
                >
                  <span
                    style={{
                      fontFamily:
                        f.id === 'serif'
                          ? 'var(--notion-font-serif)'
                          : f.id === 'mono'
                            ? 'var(--notion-font-mono)'
                            : 'var(--notion-font-sans)',
                    }}
                    className="text-[15px] font-semibold"
                  >
                    Ag
                  </span>
                  <span className="text-[11.5px]">{f.label}</span>
                </button>
              ))}
            </div>
          )}

          <div className="space-y-0.5 border-t border-[var(--border-hairline)] pt-1.5">
            {matches('Copy link') && (
              <button
                type="button"
                onClick={() => void handleCopyLink()}
                className="flex h-8 w-full items-center justify-between rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
              >
                <span className="flex items-center gap-2">
                  <Link2 className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>Copy link</span>
                </span>
                <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                  ⌘⌥L
                </span>
              </button>
            )}

            {matches('Duplicate') && (
              <button
                type="button"
                onClick={() => {
                  onDuplicateNote();
                  onClose();
                }}
                className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
              >
                <Copy className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Duplicate</span>
              </button>
            )}

            {matches('Move to') && (
              <button
                type="button"
                onMouseEnter={(e) => openFlyout('move', e.currentTarget)}
                onMouseLeave={scheduleFlyoutClose}
                onClick={(e) =>
                  activeFlyout === 'move'
                    ? closeFlyoutNow()
                    : openFlyout('move', e.currentTarget)
                }
                className={`flex h-8 w-full items-center justify-between rounded-[10px] px-2 ${
                  activeFlyout === 'move'
                    ? 'bg-[var(--bg-hover)]'
                    : 'hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <FolderInput className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>Move to</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </button>
            )}

            {matches('Merge with CSV') && (
              <button
                type="button"
                onMouseEnter={closeFlyoutNow}
                onClick={() => csvInputRef.current?.click()}
                className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Merge with CSV</span>
              </button>
            )}

            {matches('Version history') && (
              <button
                type="button"
                onMouseEnter={(e) => openFlyout('history', e.currentTarget)}
                onMouseLeave={scheduleFlyoutClose}
                onClick={(e) =>
                  activeFlyout === 'history'
                    ? closeFlyoutNow()
                    : openFlyout('history', e.currentTarget)
                }
                className={`flex h-8 w-full items-center justify-between rounded-[10px] px-2 ${
                  activeFlyout === 'history'
                    ? 'bg-[var(--bg-hover)]'
                    : 'hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span className="flex items-center gap-2">
                  <History className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>Version history</span>
                </span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </button>
            )}
          </div>

          <div className="mt-1.5 space-y-0.5 border-t border-[var(--border-hairline)] pt-1.5">
            {matches('Small text') && (
              <button
                type="button"
                onClick={() => onUpdateNoteStyle({ smallText: !noteSmall })}
                className="flex h-8 w-full items-center justify-between rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
              >
                <span>Small text</span>
                <span
                  className={`h-4 w-7 rounded-full p-0.5 transition-colors ${
                    noteSmall ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-active)]'
                  }`}
                >
                  <span
                    className={`block h-3 w-3 rounded-full bg-white transition-transform ${
                      noteSmall ? 'translate-x-3' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            )}

            {matches('Full width') && (
              <button
                type="button"
                onClick={() => onUpdateNoteStyle({ fullWidth: !noteFullWidth })}
                className="flex h-8 w-full items-center justify-between rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
              >
                <span>Full width</span>
                <span
                  className={`h-4 w-7 rounded-full p-0.5 transition-colors ${
                    noteFullWidth ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-active)]'
                  }`}
                >
                  <span
                    className={`block h-3 w-3 rounded-full bg-white transition-transform ${
                      noteFullWidth ? 'translate-x-3' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            )}

            {matches('Lock page') && (
              <button
                type="button"
                onClick={() => onUpdateNoteStyle({ locked: !noteLocked })}
                className="flex h-8 w-full items-center justify-between rounded-[10px] px-2 hover:bg-[var(--bg-hover)]"
              >
                <span className="flex items-center gap-2">
                  {noteLocked ? (
                    <Lock className="h-3.5 w-3.5 text-[var(--accent-text)]" />
                  ) : (
                    <Unlock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  )}
                  <span>Lock page</span>
                </span>
                <span
                  className={`h-4 w-7 rounded-full p-0.5 transition-colors ${
                    noteLocked ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-active)]'
                  }`}
                >
                  <span
                    className={`block h-3 w-3 rounded-full bg-white transition-transform ${
                      noteLocked ? 'translate-x-3' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            )}
          </div>

          <div className="mt-1.5 space-y-0.5 border-t border-[var(--border-hairline)] pt-1.5">
            {matches('More') && (
              <button
                type="button"
                onMouseEnter={(e) => openFlyout('more', e.currentTarget)}
                onMouseLeave={scheduleFlyoutClose}
                onClick={(e) =>
                  activeFlyout === 'more'
                    ? closeFlyoutNow()
                    : openFlyout('more', e.currentTarget)
                }
                className={`flex h-8 w-full items-center justify-between rounded-[10px] px-2 ${
                  activeFlyout === 'more'
                    ? 'bg-[var(--bg-hover)]'
                    : 'hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span>More</span>
                <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              </button>
            )}

            {matches('Move to Trash') && (
              <button
                type="button"
                onMouseEnter={closeFlyoutNow}
                onClick={() => {
                  onClose();
                  onDeleteActiveNote();
                }}
                className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2 text-[var(--pill-red-fg)] hover:bg-[var(--bg-hover)]"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Move to Trash</span>
              </button>
            )}
          </div>

          <div className="mt-1.5 border-t border-[var(--border-hairline)] px-2 pt-1.5 text-[11.5px] text-[var(--text-muted)]">
            Last edited {new Date(activeNote.updated_at).toLocaleString()}
          </div>
        </>
    </div>
  );
}
