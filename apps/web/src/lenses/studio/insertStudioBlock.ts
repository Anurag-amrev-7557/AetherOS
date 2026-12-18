import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';

// Leave a text cursor after the block so the next keystroke never replaces it.
export function insertStudioBlock(
  editor: Editor,
  name: 'referenceCard' | 'flowchart',
  attrs = {},
) {
  const { schema, tr, selection } = editor.state;
  const { $from } = selection;
  const type = schema.nodes[name];
  const paragraph = schema.nodes.paragraph;
  if (!type || !paragraph || !$from.parent.isTextblock) return;
  const empty = $from.parent.type === paragraph && !$from.parent.content.size;
  const pos = empty ? $from.before() : $from.after();
  const block = type.create(attrs);
  tr.insert(pos, empty ? block : [block, paragraph.create()]);
  if (!tr.docChanged) return;
  tr.setSelection(
    TextSelection.near(tr.doc.resolve(tr.mapping.map(pos, -1) + block.nodeSize), 1),
  );
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}
