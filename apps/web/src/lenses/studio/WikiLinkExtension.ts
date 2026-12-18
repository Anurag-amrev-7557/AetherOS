import { mergeAttributes, Node } from '@tiptap/core';

export const WikiLinkNode = Node.create({
  name: 'wikilink',
  group: 'inline',
  inline: true,
  selectable: false,
  atom: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-wikilink-id'),
        renderHTML: (attributes) => ({
          'data-wikilink-id': attributes.id as string,
        }),
      },
      label: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-wikilink-label'),
        renderHTML: (attributes) => ({
          'data-wikilink-label': attributes.label as string,
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-wikilink-id]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    return [
      'span',
      mergeAttributes({ class: 'aether-wikilink' }, HTMLAttributes),
      `[[${String(node.attrs.label ?? '')}]]`,
    ];
  },

  renderText({ node }) {
    return `[[${String(node.attrs.label ?? '')}]]`;
  },
});
