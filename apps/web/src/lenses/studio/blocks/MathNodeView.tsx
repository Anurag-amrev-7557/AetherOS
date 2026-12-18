import { useEffect, useMemo, useRef, useState } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import katex from 'katex';

function renderKatexHtml(latex: string, displayMode: boolean): string {
  return katex.renderToString(latex || (displayMode ? '\\text{Equation}' : 'x'), {
    throwOnError: false,
    displayMode,
  });
}

function MathEditorPopover({
  latex,
  displayMode,
  onSave,
  onClose,
}: {
  latex: string;
  displayMode: boolean;
  onSave: (nextLatex: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(latex);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onSave(draft);
        onClose();
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [draft, onClose, onSave]);

  const previewHtml = useMemo(
    () => renderKatexHtml(draft, displayMode),
    [draft, displayMode],
  );

  return (
    <div
      ref={popoverRef}
      contentEditable={false}
      style={{ boxShadow: 'var(--shadow-popover)' }}
      className="absolute top-full left-0 z-50 mt-1.5 w-80 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-[var(--text-primary)]"
    >
      <div className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
        LaTeX Equation
      </div>
      <textarea
        rows={3}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
            e.preventDefault();
            onSave(draft);
            onClose();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
        }}
        placeholder="E = mc^2"
        className="w-full resize-none rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] p-2 font-mono text-[13px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
      />
      <div
        className="mt-2 overflow-x-auto rounded-[10px] bg-[var(--bg-surface)] px-3 py-2 text-center"
        dangerouslySetInnerHTML={{ __html: previewHtml }}
      />
      <div className="mt-2.5 flex items-center justify-between">
        <span className="text-[12px] text-[var(--text-muted)]">⌘Enter to save</span>
        <button
          type="button"
          onClick={() => {
            onSave(draft);
            onClose();
          }}
          className="notion-btn-blue !h-7 !px-3 !text-[13px]"
        >
          Done
        </button>
      </div>
    </div>
  );
}

export function InlineMathView({ node, updateAttributes }: NodeViewProps) {
  const latex = (node.attrs.latex as string) || 'E = mc^2';
  const [editing, setEditing] = useState(false);

  const html = useMemo(() => renderKatexHtml(latex, false), [latex]);

  return (
    <NodeViewWrapper as="span" className="relative inline-block align-baseline">
      <button
        type="button"
        contentEditable={false}
        onClick={() => setEditing((prev) => !prev)}
        className="mx-0.5 inline-flex items-center rounded-[10px] px-1.5 py-0.5 transition-colors hover:bg-[var(--bg-hover)]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {editing && (
        <MathEditorPopover
          latex={latex}
          displayMode={false}
          onSave={(next) => updateAttributes({ latex: next })}
          onClose={() => setEditing(false)}
        />
      )}
    </NodeViewWrapper>
  );
}

export function MathBlockView({ node, updateAttributes }: NodeViewProps) {
  const latex = (node.attrs.latex as string) || 'E = mc^2';
  const [editing, setEditing] = useState(false);

  const html = useMemo(() => renderKatexHtml(latex, true), [latex]);

  return (
    <NodeViewWrapper className="relative my-2.5">
      <div
        contentEditable={false}
        onClick={() => setEditing((prev) => !prev)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setEditing((prev) => !prev);
          }
        }}
        className="cursor-pointer overflow-x-auto rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-3 text-center transition-colors hover:bg-[var(--bg-hover)]"
        dangerouslySetInnerHTML={{ __html: html }}
      />
      {editing && (
        <MathEditorPopover
          latex={latex}
          displayMode
          onSave={(next) => updateAttributes({ latex: next })}
          onClose={() => setEditing(false)}
        />
      )}
    </NodeViewWrapper>
  );
}
