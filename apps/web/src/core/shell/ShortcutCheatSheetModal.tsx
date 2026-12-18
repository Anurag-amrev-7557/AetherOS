import { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Keyboard, X } from 'lucide-react';

export interface ShortcutCheatSheetModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS: Array<{
  title: string;
  items: Array<{ label: string; keys: string[] }>;
}> = [
  {
    title: 'Navigation',
    items: [
      { label: 'Open Today Daily Stream', keys: ['⌘', '0'] },
      { label: 'Global Search / Command Palette', keys: ['⌘', 'K'] },
      { label: 'Open Triage Queue', keys: ['⌘', 'T'] },
      { label: 'Go to Triage (chord)', keys: ['G', 'T'] },
      { label: 'Toggle Left Sidebar', keys: ['⌘', '\\'] },
      { label: 'Toggle Right Context Rail', keys: ['⌘', '⇧', 'B'] },
    ],
  },
  {
    title: 'Editor & Blocks',
    items: [
      { label: 'Insert Block Menu', keys: ['/'] },
      { label: 'Inline AI (on empty line)', keys: ['Space'] },
      { label: 'Mention Person', keys: ['@'] },
      { label: 'Attach Composable Supertag', keys: ['#'] },
      { label: 'Insert Wiki-Link', keys: ['[['] },
    ],
  },
  {
    title: 'Triage, Views & Velocity',
    items: [
      { label: 'Quick Capture Modal', keys: ['C'] },
      { label: 'Move Selection Down / Up', keys: ['J', 'K'] },
      { label: 'Quick-Peek Database Item', keys: ['Space'] },
      { label: 'Toggle Editorial / Command Density', keys: ['⌘', '.'] },
      { label: 'Toggle Dark / Light Theme', keys: ['⌘', '⇧', 'L'] },
      { label: 'Open Shortcuts Cheat-Sheet', keys: ['?'] },
    ],
  },
];

export function ShortcutCheatSheetModal({
  open,
  onClose,
}: ShortcutCheatSheetModalProps) {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard Shortcuts"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.14 }}
            style={{ boxShadow: 'var(--shadow-popover)' }}
            className="w-full max-w-2xl rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-5 text-[var(--text-primary)]"
          >
            <div className="mb-4 flex items-center justify-between border-b border-[var(--border-hairline)] pb-3">
              <div className="flex items-center gap-2">
                <Keyboard className="h-4 w-4 text-[var(--accent-primary)]" />
                <h2 className="text-[16px] font-semibold">Keyboard Shortcuts</h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close shortcuts"
                className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-5 sm:grid-cols-3">
              {SHORTCUT_GROUPS.map((group) => (
                <div key={group.title}>
                  <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                    {group.title}
                  </div>
                  <div className="space-y-2">
                    {group.items.map((item) => (
                      <div
                        key={item.label}
                        className="flex items-center justify-between gap-2 text-[12.5px]"
                      >
                        <span className="text-[var(--text-secondary)]">
                          {item.label}
                        </span>
                        <span className="flex shrink-0 items-center gap-0.5">
                          {item.keys.map((k) => (
                            <kbd
                              key={k}
                              className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none text-[var(--text-primary)]"
                            >
                              {k}
                            </kbd>
                          ))}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
