import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { SyncedBlockView } from './SyncedBlockView';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    syncedBlock: {
      insertSyncedBlock: (syncedId: string) => ReturnType;
    };
  }
}

export interface SyncedBlockOptions {
  noteId: string;
}

export const SyncedBlockNode = Node.create<SyncedBlockOptions>({
  name: 'syncedBlock',
  group: 'block',
  atom: true,

  addOptions() {
    return {
      noteId: '',
    };
  },

  addAttributes() {
    return {
      syncedId: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-synced-id') || '',
        renderHTML: (attrs) => ({ 'data-synced-id': attrs.syncedId }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="synced-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'synced-block' }),
    ];
  },

  addCommands() {
    return {
      insertSyncedBlock:
        (syncedId: string) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { syncedId },
          }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(SyncedBlockView);
  },
});
