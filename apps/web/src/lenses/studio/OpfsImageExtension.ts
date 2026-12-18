import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { LOCAL_USER_ID } from '@/core/config/identity';
import { OpfsImageView } from './OpfsImageView';

export const OpfsImageNode = Node.create({
  name: 'image',
  group: 'block',
  draggable: true,
  atom: true,

  addOptions() {
    return {
      userId: LOCAL_USER_ID,
    };
  },

  addAttributes() {
    return {
      src: { default: null },
      alt: { default: '' },
      widthPercent: { default: 100 },
      align: { default: 'center' },
      wrap: { default: 'block' }, // 'block' | 'wrap-left' | 'wrap-right'
      radius: { default: 'md' }, // 'none' | 'md' | 'lg'
      frame: { default: 'hairline' }, // 'none' | 'hairline' | 'shadow' | 'polaroid'
      aspect: { default: 'auto' }, // 'auto' | '16:9' | '4:3' | '1:1'
      rotation: { default: 0 }, // 0 | 90 | 180 | 270
      dimDark: { default: false },
      caption: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'img[src]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'img',
      mergeAttributes(
        {
          class:
            'my-4 max-h-96 rounded-lg border border-[var(--border-hairline)] object-contain',
        },
        HTMLAttributes,
      ),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(OpfsImageView);
  },
});
