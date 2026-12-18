import { useEffect, useState } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { ListTree } from 'lucide-react';

interface HeadingEntry {
  pos: number;
  level: number;
  text: string;
}

export function TableOfContentsView({ editor }: NodeViewProps) {
  const [headings, setHeadings] = useState<HeadingEntry[]>([]);

  useEffect(() => {
    const extract = () => {
      const next: HeadingEntry[] = [];
      editor.state.doc.descendants((node, pos) => {
        if (node.type.name === 'heading') {
          const level = Number(node.attrs.level ?? 1);
          if (level >= 1 && level <= 3) {
            const text = node.textContent.trim();
            if (text) {
              next.push({ pos, level, text });
            }
          }
        }
      });
      setHeadings(next);
    };

    extract();
    editor.on('transaction', extract);
    return () => {
      editor.off('transaction', extract);
    };
  }, [editor]);

  const scrollToHeading = (pos: number) => {
    try {
      const dom = editor.view.nodeDOM(pos);
      if (dom instanceof HTMLElement) {
        dom.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      editor.chain().focus().setTextSelection(pos + 1).run();
    } catch {
      // Ignore transient DOM mismatch
    }
  };

  return (
    <NodeViewWrapper className="my-2.5" contentEditable={false}>
      <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3">
        <div className="mb-2 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
          <ListTree className="h-3.5 w-3.5" />
          <span>Table of contents</span>
        </div>

        {headings.length === 0 ? (
          <p className="text-[13.5px] text-[var(--text-secondary)]">
            Add H1, H2, or H3 headings to populate your page outline.
          </p>
        ) : (
          <ul className="space-y-1">
            {headings.map((h) => (
              <li
                key={`${h.pos}-${h.text}`}
                style={{ paddingLeft: `${(h.level - 1) * 14}px` }}
              >
                <button
                  type="button"
                  onClick={() => scrollToHeading(h.pos)}
                  className="text-left text-[14px] text-[var(--text-secondary)] underline decoration-[var(--border-hairline)] underline-offset-4 transition-colors hover:text-[var(--text-primary)]"
                >
                  {h.text}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </NodeViewWrapper>
  );
}
