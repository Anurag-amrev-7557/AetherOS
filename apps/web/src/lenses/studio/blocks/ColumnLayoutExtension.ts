import { mergeAttributes, Node } from '@tiptap/core';
import type { Editor } from '@tiptap/react';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { ColumnNodeView } from './ColumnNodeView';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    columnLayout: {
      insertColumns: (count: 2 | 3 | 4) => ReturnType;
    };
  }
}

export const ColumnNode = Node.create({
  name: 'column',
  content: 'block+',
  isolating: true,

  addAttributes() {
    return {
      widthPercent: {
        default: 50,
        parseHTML: (el) => Number(el.getAttribute('data-width-percent') || '50'),
        renderHTML: (attrs) => ({
          'data-width-percent': String(attrs.widthPercent ?? 50),
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="column"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, { 'data-type': 'column' }),
      0,
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(ColumnNodeView);
  },
});

export const ColumnListNode = Node.create({
  name: 'columnList',
  group: 'block',
  content: 'column{2,4}',
  isolating: true,

  parseHTML() {
    return [{ tag: 'div[data-type="column-list"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'column-list',
        style: 'display: flex; align-items: stretch; width: 100%;',
      }),
      0,
    ];
  },

  addCommands() {
    return {
      insertColumns:
        (count: 2 | 3 | 4) =>
        ({ commands }) => {
          const widthPercent = Number((100 / count).toFixed(2));
          const columns = Array.from({ length: count }, () => ({
            type: 'column',
            attrs: { widthPercent },
            content: [{ type: 'paragraph' }],
          }));
          return commands.insertContent({
            type: this.name,
            content: columns,
          });
        },
    };
  },
});

/**
 * Wraps two top-level blocks into a 2-column `columnList` (or inserts into an
 * existing `columnList` up to 4 columns) when a block is dropped on the left or
 * right edge of another block.
 */
export function splitBlockIntoColumns(
  editor: Editor,
  draggedPos: number,
  targetPos: number,
  side: 'left' | 'right',
): boolean {
  if (draggedPos === targetPos) return false;
  const doc = editor.state.doc;
  const draggedNode = doc.nodeAt(draggedPos);
  const targetNode = doc.nodeAt(targetPos);
  if (!draggedNode || !targetNode || draggedNode.type.name === 'columnList') return false;
  if (doc.resolve(draggedPos).depth || doc.resolve(targetPos).depth) return false;

  const draggedJson = draggedNode.toJSON();
  const targetJson = targetNode.toJSON();

  // If target is already a columnList with < 4 columns, append/prepend a column
  if (targetNode.type.name === 'columnList' && targetNode.childCount < 4) {
    const newCount = targetNode.childCount + 1;
    const evenWidth = Number((100 / newCount).toFixed(2));
    const existingCols: unknown[] = [];
    targetNode.forEach((col) => {
      existingCols.push({
        ...col.toJSON(),
        attrs: { ...col.attrs, widthPercent: evenWidth },
      });
    });

    const newCol = {
      type: 'column',
      attrs: { widthPercent: evenWidth },
      content: [draggedJson],
    };

    const nextCols =
      side === 'left' ? [newCol, ...existingCols] : [...existingCols, newCol];
    const replacement = { type: 'columnList', content: nextCols };

    const tr = editor.state.tr;
    if (draggedPos < targetPos) {
      tr.replaceWith(
        targetPos,
        targetPos + targetNode.nodeSize,
        editor.schema.nodeFromJSON(replacement),
      );
      tr.delete(draggedPos, draggedPos + draggedNode.nodeSize);
    } else {
      tr.delete(draggedPos, draggedPos + draggedNode.nodeSize);
      tr.replaceWith(
        targetPos,
        targetPos + targetNode.nodeSize,
        editor.schema.nodeFromJSON(replacement),
      );
    }
    editor.view.dispatch(tr);
    return true;
  }

  // Standard 2-column split between two top-level blocks
  const leftContent =
    side === 'left' ? [draggedJson] : [targetJson];
  const rightContent =
    side === 'left' ? [targetJson] : [draggedJson];

  const columnListJson = {
    type: 'columnList',
    content: [
      { type: 'column', attrs: { widthPercent: 50 }, content: leftContent },
      { type: 'column', attrs: { widthPercent: 50 }, content: rightContent },
    ],
  };

  const tr = editor.state.tr;
  const colNode = editor.schema.nodeFromJSON(columnListJson);
  if (draggedPos < targetPos) {
    tr.replaceWith(targetPos, targetPos + targetNode.nodeSize, colNode);
    tr.delete(draggedPos, draggedPos + draggedNode.nodeSize);
  } else {
    tr.delete(draggedPos, draggedPos + draggedNode.nodeSize);
    tr.replaceWith(targetPos, targetPos + targetNode.nodeSize, colNode);
  }
  editor.view.dispatch(tr);
  return true;
}

/**
 * Unwraps any `columnList` that drops down to 1 remaining `column` so single-column
 * wrappers don't linger in the document.
 */
export function unwrapSingleColumnLists(editor: Editor): void {
  const doc = editor.state.doc;
  let found: { pos: number; size: number; firstColContent: unknown[] } | null = null;
  doc.descendants((node, pos) => {
    if (found) return false;
    if (node.type.name === 'columnList' && node.childCount === 1) {
      const col = node.firstChild;
      if (col) {
        const items: unknown[] = [];
        col.forEach((child) => items.push(child.toJSON()));
        found = { pos, size: node.nodeSize, firstColContent: items };
      }
      return false;
    }
    return true;
  });

  if (!found) return;
  const target = found as { pos: number; size: number; firstColContent: unknown[] };
  editor
    .chain()
    .deleteRange({ from: target.pos, to: target.pos + target.size })
    .insertContentAt(target.pos, target.firstColContent)
    .run();
}
