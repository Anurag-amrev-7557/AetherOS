import { Extension, type Editor } from '@tiptap/core';
import { Plugin, Selection, type Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import { isChangeOrigin } from '@tiptap/extension-collaboration';
import { yUndoPluginKey } from '@tiptap/y-tiptap';
import { editBlocks } from './blockEditing';

export function leaveTable(editor: Editor) {
  const { selection, tr, schema } = editor.state;
  const { $from } = selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name !== 'table') continue;
    const pos = $from.after(depth);
    if (!tr.doc.nodeAt(pos)?.isTextblock) tr.insert(pos, schema.node('paragraph'));
    tr.setSelection(Selection.near(tr.doc.resolve(pos + 1)));
    editor.view.dispatch(tr.scrollIntoView());
    return true;
  }
  return false;
}

export const StudioEditing = Extension.create({
  name: 'studioEditing',
  priority: 1100,
  addProseMirrorPlugins() {
    // Separate discrete actions from bursts of typing in the existing collaborative history.
    const editor = this.editor;
    return [new Plugin({
      filterTransaction(tr) {
        return !tr.docChanged || editor.isEditable || isChangeOrigin(tr) || tr.getMeta('studioSeed') === true;
      },
      view() {
        let previous = '';
        const before = ({ transaction: tr }: { transaction: Transaction }) => {
          if (isChangeOrigin(tr)) return;
          if (!tr.docChanged && !tr.selectionSet) return;
          const step = tr.steps[0];
          const typing = tr.steps.length === 1 && step instanceof ReplaceStep &&
            step.slice.openStart === 0 && step.slice.openEnd === 0 &&
            (!step.slice.size || (step.slice.content.childCount === 1 && step.slice.content.firstChild?.isText)) &&
            tr.before.resolve(step.from).sameParent(tr.before.resolve(step.to)) &&
            !tr.getMeta('paste') && !tr.getMeta('uiEvent') && editor.state.selection.empty;
          const group = typing ? step.slice.size ? 'typing' : 'deleting' : '';
          if (!group || group !== previous) yUndoPluginKey.getState(editor.state)?.undoManager.stopCapturing();
          previous = group;
        };
        editor.on('beforeTransaction', before);
        return { destroy: () => { editor.off('beforeTransaction', before); } };
      },
    })];
  },
  addKeyboardShortcuts() {
    const editor = this.editor;
    const move = (direction: 'up' | 'down' | 'duplicate') => {
      editBlocks(editor, direction);
      return true;
    };
    const indent = (out: boolean) => {
      const { $from } = editor.state.selection;
      for (let d = $from.depth; d > 0; d--) {
        const name = $from.node(d).type.name;
        if (name === 'listItem' || name === 'taskItem') {
          if (out) editor.commands.liftListItem(name);
          else editor.commands.sinkListItem(name);
          return true;
        }
        if (name === 'tableCell' || name === 'tableHeader') break;
      }
      return false;
    };
    return {
      'Mod-Alt-ArrowUp': () => move('up'),
      'Mod-Alt-ArrowDown': () => move('down'),
      'Mod-d': () => move('duplicate'),
      'Mod-Enter': () => {
        const { $from } = editor.state.selection;
        for (let d = $from.depth; d > 0; d--) {
          const item = $from.node(d);
          if (item.type.name === 'taskItem') {
            editor.view.dispatch(editor.state.tr.setNodeMarkup($from.before(d), undefined, { ...item.attrs, checked: !item.attrs.checked }));
            return true;
          }
        }
        return leaveTable(editor);
      },
      'Mod-Shift-x': () => editor.commands.toggleStrike(),
      'Mod-Shift-m': () => editor.commands.unsetAllMarks(),
      Tab: () => indent(false),
      'Shift-Tab': () => indent(true),
    };
  },
});
