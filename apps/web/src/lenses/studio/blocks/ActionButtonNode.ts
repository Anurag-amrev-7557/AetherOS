import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { ActionButtonView } from './ActionButtonView';

export type ActionButtonKind = 'insert_template' | 'create_task' | 'append_log';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    actionButton: {
      insertActionButton: (attrs?: {
        label?: string;
        actionType?: ActionButtonKind;
        payload?: string;
      }) => ReturnType;
    };
  }
}

export const ActionButtonNode = Node.create({
  name: 'actionButton',
  group: 'block',
  atom: true,

  addAttributes() {
    return {
      label: {
        default: 'New Action',
        parseHTML: (el) => el.getAttribute('data-action-label') || 'New Action',
        renderHTML: (attrs) => ({ 'data-action-label': attrs.label }),
      },
      actionType: {
        default: 'append_log' as ActionButtonKind,
        parseHTML: (el) =>
          (el.getAttribute('data-action-type') as ActionButtonKind) ||
          'append_log',
        renderHTML: (attrs) => ({ 'data-action-type': attrs.actionType }),
      },
      payload: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-action-payload') || '',
        renderHTML: (attrs) => ({ 'data-action-payload': attrs.payload }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="action-button"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'action-button' }),
    ];
  },

  addCommands() {
    return {
      insertActionButton:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              label: attrs?.label ?? 'Log Check-In',
              actionType: attrs?.actionType ?? 'append_log',
              payload: attrs?.payload ?? '',
            },
          }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(ActionButtonView);
  },
});
