import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import type { Editor } from '@tiptap/react';
import { ListTree } from 'lucide-react';

interface HeadingEntry {
  pos: number;
  level: 1 | 2 | 3;
  text: string;
}

interface PageOutlinePillProps {
  editor: Editor;
  wordCount: number;
}

export function PageOutlinePill({ editor, wordCount }: PageOutlinePillProps) {
  const [open, setOpen] = useState(false);
  const [headings, setHeadings] = useState<HeadingEntry[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const extractHeadings = () => {
      const next: HeadingEntry[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'heading') {
          const level = Number(node.attrs.level ?? 1);
          const text = node.textContent.trim();
          if (text && (level === 1 || level === 2 || level === 3)) {
            next.push({ pos, level, text });
          }
        } else if (node.type.name === 'toggle') {
          const level = Number(node.attrs.level ?? 0);
          const text = node.firstChild?.textContent.trim() ?? '';
          if (text && (level === 1 || level === 2 || level === 3)) {
            next.push({ pos, level, text });
          }
        }
      });
      setHeadings(next);
    };

    extractHeadings();
    editor.on('update', extractHeadings);
    return () => {
      editor.off('update', extractHeadings);
    };
  }, [editor]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const readTimeMin = useMemo(
    () => Math.max(1, Math.ceil(wordCount / 220)),
    [wordCount],
  );

  if (
    (wordCount === 0 && headings.length === 0) ||
    typeof document === 'undefined'
  ) {
    return null;
  }

  const jumpToHeading = (pos: number) => {
    try {
      const safePos = Math.min(pos + 1, editor.state.doc.content.size);
      editor.chain().focus().setTextSelection(safePos).run();
      const dom = editor.view.nodeDOM(pos);
      if (dom instanceof HTMLElement) {
        dom.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    } catch {
      // Ignore transient position errors
    }
    setOpen(false);
  };

  return createPortal(
    <div
      ref={containerRef}
      className="fixed right-5 bottom-5 z-[45] flex flex-col items-end"
    >
      <AnimatePresence>
        {open && (
          <motion.div
            key="page-outline-popover"
            initial={{ opacity: 0, scale: 0.96, y: 6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 6 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            style={{
              boxShadow: 'var(--shadow-popover)',
              transformOrigin: 'bottom right',
            }}
            className="mb-2 w-[264px] rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 text-[13px]"
          >
            <div className="mb-1 flex items-center justify-between px-2 py-1">
              <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Page Outline
              </span>
              <span className="tabular-nums text-[11px] text-[var(--text-muted)]">
                {wordCount} {wordCount === 1 ? 'word' : 'words'} · {readTimeMin}m
              </span>
            </div>
            {headings.length === 0 ? (
              <p className="px-2 py-2.5 text-[12.5px] leading-relaxed text-[var(--text-secondary)]">
                Add Heading 1–3 blocks to build an outline.
              </p>
            ) : (
              <div className="max-h-64 space-y-0.5 overflow-y-auto">
                {headings.map((h) => (
                  <button
                    key={`${h.pos}-${h.text}`}
                    type="button"
                    onClick={() => jumpToHeading(h.pos)}
                    style={{ paddingLeft: `${8 + (h.level - 1) * 12}px` }}
                    className="flex h-7 w-full items-center gap-2 rounded-[10px] pr-2 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    <span className="shrink-0 font-mono text-[10px] font-medium text-[var(--text-muted)]">
                      H{h.level}
                    </span>
                    <span className="truncate">{h.text}</span>
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        style={{ boxShadow: 'var(--shadow-menu)' }}
        className="flex h-8 items-center gap-2 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-3 tabular-nums text-[11.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
      >
        <ListTree className="h-3.5 w-3.5" />
        <span>
          {wordCount}w · {readTimeMin}m
        </span>
      </button>
    </div>,
    document.body,
  );
}
