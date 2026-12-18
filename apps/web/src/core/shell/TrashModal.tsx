import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { RotateCcw, Search, Trash2, X } from 'lucide-react';
import { useObjectMutations, useTrashedObjects } from '@/core/db';
import { Tooltip } from '@/design/primitives';

interface TrashModalProps {
  open: boolean;
  onClose: () => void;
  onRestored?: (id: string, type: string, title: string) => void;
}

export function TrashModal({ open, onClose, onRestored }: TrashModalProps) {
  const shouldReduceMotion = useReducedMotion();
  const { data: trashedItems, loading } = useTrashedObjects();
  const { restoreObject, deleteObject } = useObjectMutations();
  const [query, setQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [emptying, setEmptying] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return trashedItems;
    return trashedItems.filter(
      (item) =>
        (item.title || 'Untitled').toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q),
    );
  }, [trashedItems, query]);

  const handleRestore = async (id: string, type: string, title: string) => {
    setBusyId(id);
    try {
      await restoreObject(id);
      onRestored?.(id, type, title);
    } finally {
      setBusyId(null);
    }
  };

  const handleHardDelete = async (id: string) => {
    setBusyId(id);
    try {
      await deleteObject(id, 'hard');
    } finally {
      setBusyId(null);
    }
  };

  const handleEmptyTrash = async () => {
    if (trashedItems.length === 0) return;
    setEmptying(true);
    try {
      for (const item of trashedItems) {
        await deleteObject(item.id, 'hard');
      }
    } finally {
      setEmptying(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/35 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) onClose();
          }}
        >
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="trash-modal-title"
            initial={
              shouldReduceMotion ? { opacity: 1 } : { opacity: 0, y: 10, scale: 0.98 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 6, scale: 0.98 }
            }
            transition={{ duration: 0.14 }}
            style={{ boxShadow: 'var(--shadow-popover)' }}
            className="flex max-h-[80vh] w-full max-w-[540px] flex-col overflow-hidden rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-4 py-3">
              <div className="flex items-center gap-2">
                <Trash2 className="h-4 w-4 text-[var(--text-secondary)]" />
                <h2
                  id="trash-modal-title"
                  className="text-[15px] font-semibold text-[var(--text-primary)]"
                >
                  Trash
                </h2>
                <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 tabular-nums text-[11px] text-[var(--text-secondary)]">
                  {trashedItems.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {trashedItems.length > 0 && (
                  <button
                    type="button"
                    disabled={emptying}
                    onClick={() => void handleEmptyTrash()}
                    className="h-7 rounded-[10px] border border-[var(--border-hairline)] px-2.5 text-[12px] font-medium text-[var(--text-danger)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-50"
                  >
                    {emptying ? 'Emptying…' : 'Empty trash'}
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Close trash"
                  onClick={onClose}
                  className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="border-b border-[var(--border-hairline)] px-4 py-2.5">
              <div className="flex h-9 items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3">
                <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search deleted pages and items…"
                  className="w-full bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-2">
              {loading ? (
                <div className="py-12 text-center text-[13px] text-[var(--text-muted)]">
                  Loading trash…
                </div>
              ) : filtered.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12 text-center">
                  <Trash2 className="mb-2 h-7 w-7 text-[var(--text-muted)]" strokeWidth={1.5} />
                  <p className="text-[14px] font-medium text-[var(--text-primary)]">
                    {query ? 'No matching items in Trash' : 'Trash is empty'}
                  </p>
                  <p className="mt-1 text-[12.5px] text-[var(--text-secondary)]">
                    Deleted pages, tasks, and captures appear here for recovery.
                  </p>
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filtered.map((item) => {
                    const isBusy = busyId === item.id;
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-3 rounded-[10px] px-2.5 py-2 transition-colors hover:bg-[var(--bg-hover)]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">
                              {item.title || 'Untitled'}
                            </span>
                            <span className="shrink-0 rounded-[10px] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10.5px] uppercase text-[var(--text-secondary)]">
                              {item.type.replace('_', ' ')}
                            </span>
                          </div>
                          <div className="mt-0.5 text-[11.5px] text-[var(--text-muted)]">
                            Deleted {new Date(item.deleted_at ?? item.updated_at).toLocaleString()}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() =>
                              void handleRestore(item.id, item.type, item.title || 'Untitled')
                            }
                            title="Restore"
                            className="flex h-8 items-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-active)] disabled:opacity-50"
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            <span>Restore</span>
                          </button>
                          <Tooltip content="Delete permanently" side="top">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleHardDelete(item.id)}
                              aria-label={`Delete ${item.title || 'Untitled'} permanently`}
                              className="flex h-8 w-8 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--text-danger)] disabled:opacity-50"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </Tooltip>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
