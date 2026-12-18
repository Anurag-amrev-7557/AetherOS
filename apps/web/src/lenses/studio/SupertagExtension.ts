import { mergeAttributes, Node } from '@tiptap/core';

export const SupertagNode = Node.create({
  name: 'supertag',
  group: 'inline',
  inline: true,
  selectable: false,
  atom: true,

  addAttributes() {
    return {
      id: {
        default: null,
        parseHTML: (el) => el.getAttribute('data-supertag-id'),
        renderHTML: (attrs) => ({ 'data-supertag-id': attrs.id }),
      },
      name: {
        default: 'tag',
        parseHTML: (el) => el.getAttribute('data-supertag-name') || 'tag',
        renderHTML: (attrs) => ({ 'data-supertag-name': attrs.name }),
      },
      icon: {
        default: '#',
        parseHTML: (el) => el.getAttribute('data-supertag-icon') || '#',
        renderHTML: (attrs) => ({ 'data-supertag-icon': attrs.icon }),
      },
      color: {
        default: 'blue',
        parseHTML: (el) => el.getAttribute('data-supertag-color') || 'blue',
        renderHTML: (attrs) => ({ 'data-supertag-color': attrs.color }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="supertag"]' }];
  },

  renderHTML({ HTMLAttributes, node }) {
    const color = String(node.attrs.color ?? 'blue');
    const icon = String(node.attrs.icon ?? '#');
    const name = String(node.attrs.name ?? 'tag');

    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'supertag',
        style: `background-color: var(--pill-${color}-bg); color: var(--pill-${color}-fg);`,
        class:
          'inline-flex items-center gap-1 rounded-[5px] px-1.5 py-0.5 text-[0.88em] font-medium align-baseline mx-0.5 select-none',
      }),
      `${icon} #${name}`,
    ];
  },

  renderText({ node }) {
    return `#${String(node.attrs.name ?? 'tag')}`;
  },
});
