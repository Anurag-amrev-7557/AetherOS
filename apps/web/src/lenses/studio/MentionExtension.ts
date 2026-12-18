import { mergeAttributes, Node } from '@tiptap/core';

export const MentionNode = Node.create({
  name: 'mention',
  group: 'inline',
  inline: true,
  selectable: false,
  atom: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-mention-id'),
        renderHTML: (attributes) => ({
          'data-mention-id': attributes.id as string,
        }),
      },
      label: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-mention-label'),
        renderHTML: (attributes) => ({
          'data-mention-label': attributes.label as string,
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-mention-id]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes(
        { class: 'aether-mention' },
        HTMLAttributes,
      ),
      `@${String(node.attrs.label ?? '')}`,
    ];
  },

  renderText({ node }) {
    return `@${String(node.attrs.label ?? '')}`;
  },
});
