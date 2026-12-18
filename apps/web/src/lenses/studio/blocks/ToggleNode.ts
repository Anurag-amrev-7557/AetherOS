import { InputRule, mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { ToggleNodeView } from './ToggleNodeView';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    aetherToggleBlock: {
      setToggleBlock: (attrs?: {
        summary?: string;
        open?: boolean;
        headingLevel?: 0 | 1 | 2 | 3;
      }) => ReturnType;
    };
  }
}

export const ToggleNode = Node.create({
  name: 'toggleList',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      summary: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-toggle-summary') || '',
        renderHTML: (attrs) => ({ 'data-toggle-summary': attrs.summary }),
      },
      open: {
        default: true,
        parseHTML: (el) => el.getAttribute('data-toggle-open') !== 'false',
        renderHTML: (attrs) => ({
          'data-toggle-open': attrs.open ? 'true' : 'false',
        }),
      },
      headingLevel: {
        default: 0 as 0 | 1 | 2 | 3,
        parseHTML: (el) => {
          const val = Number(el.getAttribute('data-toggle-heading') || '0');
          return (val === 1 || val === 2 || val === 3 ? val : 0) as 0 | 1 | 2 | 3;
        },
        renderHTML: (attrs) => ({
          'data-toggle-heading': String(attrs.headingLevel ?? 0),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="toggle-list"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'toggle-list' }),
      0,
    ];
  },

  addCommands() {
    return {
      setToggleBlock:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              summary: attrs?.summary ?? '',
              open: attrs?.open ?? true,
              headingLevel: attrs?.headingLevel ?? 0,
            },
            content: [{ type: 'paragraph' }],
          }),
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^>\s$/,
        handler: ({ state, range, chain }) => {
          const $from = state.doc.resolve(range.from);
          if ($from.parent.type.name !== 'paragraph') return;
          chain()
            .deleteRange({ from: $from.before(), to: $from.after() })
            .insertContentAt($from.before(), {
              type: this.name,
              attrs: { summary: '', open: true, headingLevel: 0 },
              content: [{ type: 'paragraph' }],
            })
            .run();
        },
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ToggleNodeView);
  },
});
