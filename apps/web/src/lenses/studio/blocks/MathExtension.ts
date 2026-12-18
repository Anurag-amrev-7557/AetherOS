import { InputRule, mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { InlineMathView, MathBlockView } from './MathNodeView';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    mathExtension: {
      insertMathBlock: (latex?: string) => ReturnType;
      insertInlineMath: (latex?: string) => ReturnType;
    };
  }
}

export const InlineMathNode = Node.create({
  name: 'inlineMath',
  group: 'inline',
  inline: true,
  atom: true,

  addAttributes() {
    return {
      latex: {
        default: 'E = mc^2',
        parseHTML: (el) => el.getAttribute('data-latex') || '',
        renderHTML: (attrs) => ({ 'data-latex': attrs.latex }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="inline-math"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(HTMLAttributes, { 'data-type': 'inline-math' }),
    ];
  },

  addCommands() {
    return {
      insertInlineMath:
        (latex = 'E = mc^2') =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { latex },
          }),
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /(?:^|[^$])\$([^$\n]+)\$$/,
        handler: ({ state, range, match, chain }) => {
          const latex = match[1]?.trim();
          if (!latex) return;
          const prefixLen = match[0].startsWith('$') ? 0 : 1;
          const start = range.from + prefixLen;
          const $from = state.doc.resolve(start);
          if ($from.parent.type.name === 'codeBlock') return;
          chain()
            .deleteRange({ from: start, to: range.to })
            .insertContentAt(start, {
              type: this.name,
              attrs: { latex },
            })
            .run();
        },
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineMathView);
  },
});

export const MathBlockNode = Node.create({
  name: 'mathBlock',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      latex: {
        default: 'E = mc^2',
        parseHTML: (el) => el.getAttribute('data-latex') || '',
        renderHTML: (attrs) => ({ 'data-latex': attrs.latex }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="math-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'math-block' }),
    ];
  },

  addCommands() {
    return {
      insertMathBlock:
        (latex = 'E = mc^2') =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { latex },
          }),
    };
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^\$\$([^$\n]+)\$\$$/,
        handler: ({ state, range, match, chain }) => {
          const latex = match[1]?.trim() || 'E = mc^2';
          const $from = state.doc.resolve(range.from);
          chain()
            .deleteRange({ from: $from.before(), to: $from.after() })
            .insertContentAt($from.before(), {
              type: this.name,
              attrs: { latex },
            })
            .run();
        },
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(MathBlockView);
  },
});
