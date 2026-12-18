import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  BookOpen,
  CalendarDays,
  CheckSquare,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { useObjectMutations } from '@/core/db';
import { classifyQuickCapture, useSmartCaptureRouter } from '@/core/pipelines';

export interface QuickCaptureModalProps {
  open: boolean;
  onClose: () => void;
  onNotify: (msg: string, ctaLabel?: string, onCta?: () => void) => void;
}

export function QuickCaptureModal({
  open,
  onClose,
  onNotify,
}: QuickCaptureModalProps) {
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const { routeSmartCapture } = useSmartCaptureRouter();
  const { deleteObject } = useObjectMutations();

  useEffect(() => {
    if (!open) {
      setText('');
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  const previewIntent = useMemo(() => {
    if (!text.trim()) return null;
    return classifyQuickCapture(text);
  }, [text]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    const res = await routeSmartCapture(text);
    onClose();
    if (!res) return;

    onNotify(
      res.message,
      res.kind !== 'daily_entry' ? 'Undo' : undefined,
      res.kind !== 'daily_entry'
        ? () => {
            void deleteObject(res.objectId, 'soft');
          }
        : undefined,
    );
  };

  const intentMeta = previewIntent
    ? previewIntent.kind === 'bookmark'
      ? { label: 'Vault Bookmark', Icon: BookOpen, tone: 'text-[#4DAB9A]' }
      : previewIntent.kind === 'task'
        ? { label: 'Cockpit Task', Icon: CheckSquare, tone: 'text-[var(--accent-primary)]' }
        : previewIntent.kind === 'person_log'
          ? { label: `People CRM (@${previewIntent.personName})`, Icon: Users, tone: 'text-[#E255A1]' }
          : { label: 'Today Stream', Icon: CalendarDays, tone: 'text-[#9A6DD7]' }
    : { label: 'Auto-routed by intent', Icon: Sparkles, tone: 'text-[var(--text-muted)]' };

  const IntentIcon = intentMeta.Icon;

  return (
    <AnimatePresence>
      {open && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-label="Universal Quick Capture"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-[18vh]"
        >
          <motion.form
            onSubmit={(e) => void handleSubmit(e)}
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.14 }}
            style={{ boxShadow: 'var(--shadow-modal)' }}
            className="w-full max-w-lg rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 text-[var(--text-primary)]"
          >
            <div className="mb-2.5 flex items-center justify-between">
              <div className="inline-flex items-center gap-1.5 text-[12.5px] font-medium">
                <IntentIcon className={`h-3.5 w-3.5 ${intentMeta.tone}`} />
                <span className="text-[var(--text-secondary)]">
                  {intentMeta.label}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Quick Capture"
                className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Dump a URL, task (!high ~30m tomorrow), @person note, or #tag…"
              className="h-11 w-full rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3 text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[var(--border-strong)] focus:outline-none"
            />

            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
              <div className="flex flex-wrap items-center gap-1">
                {(['todo: ', '!high ', '~30m ', '@', '#idea '] as const).map((token) => (
                  <button
                    key={token}
                    type="button"
                    onClick={() => {
                      setText((prev) =>
                        prev && !prev.endsWith(' ') ? `${prev} ${token}` : `${prev}${token}`,
                      );
                      inputRef.current?.focus();
                    }}
                    className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-sidebar)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    {token.trim()}
                  </button>
                ))}
              </div>
              <button type="submit" className="notion-btn-blue !h-7 !px-3 !text-[12.5px]">
                Capture
              </button>
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>
  );
}
