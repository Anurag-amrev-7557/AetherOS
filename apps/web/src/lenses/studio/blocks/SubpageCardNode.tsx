import { mergeAttributes, Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { ChevronRight, FileText } from 'lucide-react';
import { useObjectById } from '@/core/db';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    subpageCard: {
      insertSubpageCard: (pageId: string) => ReturnType;
    };
  }
}

export function SubpageCardView({ node }: NodeViewProps) {
  const pageId = (node.attrs.pageId as string) || '';
  const { data: childPage } = useObjectById(pageId || null);

  const icon =
    childPage?.type === 'note' && 'icon' in childPage.properties
      ? childPage.properties.icon
      : undefined;
  const title = childPage?.title || 'Untitled Subpage';
  const excerpt = childPage?.content?.trim() || 'Empty page — click to open and write.';

  return (
    <NodeViewWrapper className="my-2.5" contentEditable={false}>
      <button
        type="button"
        onClick={() => {
          if (!pageId) return;
          window.dispatchEvent(
            new CustomEvent('aether-open-subpage', { detail: { pageId } }),
          );
        }}
        className="group flex w-full items-center justify-between gap-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-left transition-colors duration-150 hover:bg-[var(--bg-hover)]"
      >
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[16px]">
            {icon || <FileText className="h-4 w-4 text-[var(--text-secondary)]" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[16px] font-semibold text-[var(--text-primary)]">
              {title}
            </div>
            <p className="mt-0.5 line-clamp-2 text-[13.5px] leading-[1.45] text-[var(--text-secondary)]">
              {excerpt}
            </p>
          </div>
        </div>
        <ChevronRight className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--text-primary)]" />
      </button>
    </NodeViewWrapper>
  );
}

export const SubpageCardNode = Node.create({
  name: 'subpageCard',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      pageId: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-page-id') || '',
        renderHTML: (attrs) => ({ 'data-page-id': attrs.pageId }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="subpage-card"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'subpage-card' }),
    ];
  },

  addCommands() {
    return {
      insertSubpageCard:
        (pageId: string) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { pageId },
          }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(SubpageCardView);
  },
});
