import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { ChevronRight } from 'lucide-react';

const HEADING_CLASSES: Record<number, string> = {
  0: 'text-[16px] font-medium leading-[1.5]',
  1: 'text-[28px] font-bold leading-[1.25] tracking-[-0.02em]',
  2: 'text-[23px] font-semibold leading-[1.3] tracking-[-0.015em]',
  3: 'text-[20px] font-semibold leading-[1.35]',
};

export function ToggleNodeView({ node, updateAttributes }: NodeViewProps) {
  const summary = (node.attrs.summary as string) || '';
  const open = node.attrs.open !== false;
  const headingLevel = Number(node.attrs.headingLevel ?? 0);

  return (
    <NodeViewWrapper className="my-1.5">
      <div className="flex items-start gap-1.5">
        <button
          type="button"
          contentEditable={false}
          aria-label={open ? 'Collapse toggle' : 'Expand toggle'}
          onClick={() => updateAttributes({ open: !open })}
          className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-[10px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <ChevronRight
            className={`h-4 w-4 transition-transform duration-150 ${
              open ? 'rotate-90' : ''
            }`}
          />
        </button>

        <div className="min-w-0 flex-1">
          <input
            type="text"
            value={summary}
            contentEditable={false}
            onChange={(e) => updateAttributes({ summary: e.target.value })}
            placeholder={
              headingLevel > 0 ? `Toggle heading ${headingLevel}` : 'Toggle list'
            }
            className={`w-full bg-transparent text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none ${
              HEADING_CLASSES[headingLevel] ?? HEADING_CLASSES[0]
            }`}
          />

          {open && (
            <div className="mt-1 border-l border-[var(--border-hairline)] pl-3">
              <NodeViewContent />
            </div>
          )}
        </div>
      </div>
    </NodeViewWrapper>
  );
}
