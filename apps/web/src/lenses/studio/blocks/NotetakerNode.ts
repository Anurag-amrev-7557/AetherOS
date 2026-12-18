import { mergeAttributes, Node } from '@tiptap/core';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { NotetakerNodeView } from './NotetakerNodeView';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    notetakerBlock: {
      insertNotetakerBlock: (attrs?: {
        meetingTitle?: string;
        autoStart?: boolean;
      }) => ReturnType;
    };
  }
}

export interface NotetakerBlockOptions {
  noteId: string;
}

export const NotetakerNode = Node.create<NotetakerBlockOptions>({
  name: 'notetakerBlock',
  group: 'block',
  atom: true,

  addOptions() {
    return {
      noteId: '',
    };
  },

  addAttributes() {
    return {
      meetingTitle: {
        default: 'Untitled Meeting',
        parseHTML: (el) =>
          el.getAttribute('data-meeting-title') || 'Untitled Meeting',
        renderHTML: (attrs) => ({ 'data-meeting-title': attrs.meetingTitle }),
      },
      autoStart: {
        default: false,
        parseHTML: (el) => el.getAttribute('data-auto-start') === 'true',
        renderHTML: (attrs) => ({
          'data-auto-start': attrs.autoStart ? 'true' : 'false',
        }),
      },
      segmentsJson: {
        default: '[]',
        parseHTML: (el) => el.getAttribute('data-segments-json') || '[]',
        renderHTML: (attrs) => ({ 'data-segments-json': attrs.segmentsJson }),
      },
      summaryJson: {
        default: '',
        parseHTML: (el) => el.getAttribute('data-summary-json') || '',
        renderHTML: (attrs) => ({ 'data-summary-json': attrs.summaryJson }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="notetaker-block"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'notetaker-block' }),
    ];
  },

  addCommands() {
    return {
      insertNotetakerBlock:
        (attrs) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: {
              meetingTitle: attrs?.meetingTitle ?? 'Untitled Meeting',
              autoStart: attrs?.autoStart ?? false,
              segmentsJson: '[]',
              summaryJson: '',
            },
          }),
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(NotetakerNodeView);
  },
});
