import { getSchema, type Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Node } from '@tiptap/core';
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { insertStudioBlock } from './insertStudioBlock';

describe('Studio rapid capture', () => {
  const schema = getSchema([
    StarterKit,
    Node.create({ name: 'referenceCard', group: 'block', atom: true }),
  ]);
  it.each(['', 'My source'])(
    'preserves "%s" and puts subsequent typing after the card',
    (text) => {
      const paragraph = schema.node('paragraph', null, text ? schema.text(text) : undefined);
      const doc = schema.node('doc', null, paragraph);
      let state = EditorState.create({ doc, selection: TextSelection.create(doc, 1) });
      const editor = {
        state,
        view: {
          dispatch: (tr: Transaction) => {
            state = state.apply(tr);
          },
          focus: () => undefined,
        },
      } as unknown as Editor;
      insertStudioBlock(editor, 'referenceCard');
      state = state.apply(state.tr.insertText('continued'));
      expect(state.doc.child(text ? 1 : 0).type.name).toBe('referenceCard');
      expect(state.doc.lastChild?.textContent).toBe('continued');
      expect(state.doc.textContent).toBe(text + 'continued');
    },
  );
});
