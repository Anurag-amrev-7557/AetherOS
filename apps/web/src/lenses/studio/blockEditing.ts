import type { Editor } from '@tiptap/core';
import type { Node, ResolvedPos } from '@tiptap/pm/model';
import { TextSelection, Selection, type EditorState, type Transaction } from '@tiptap/pm/state';

export function blockPosition(pos: ResolvedPos) {
  for (let depth = pos.depth; depth > 0; depth--) {
    const name = pos.node(depth).type.name;
    if (name === 'listItem' || name === 'taskItem') return pos.before(depth);
    if (name === 'column' && depth < pos.depth) return pos.before(depth + 1);
  }
  return pos.depth ? pos.before(1) : pos.pos;
}

export function blockTransaction(state: EditorState, from: number, to: number, destination: number, duplicate = false): Transaction | null {
  const { doc, selection, tr } = state;
  const start = doc.resolve(from);
  if (!start.sameParent(doc.resolve(to)) || !start.sameParent(doc.resolve(destination))) return null;
  if (!duplicate && destination >= from && destination <= to) return null;
  const content = doc.slice(from, to).content;
  const left = Math.min(from, destination);
  const right = Math.max(to, destination);
  const between = doc.slice(destination < from ? destination : to, destination < from ? from : destination).content;
  const newContent = duplicate ? content : destination < from ? content.append(between) : between.append(content);
  const replaceFrom = duplicate ? destination : left;
  const replaceTo = duplicate ? destination : right;
  if (!start.parent.canReplace(doc.resolve(replaceFrom).index(), doc.resolve(replaceTo).index(), newContent)) return null;
  tr.replaceWith(replaceFrom, replaceTo, newContent);
  const next = duplicate || destination < from ? destination : destination - (to - from);
  const offset = next - from;
  if (selection instanceof TextSelection && selection.from >= from && selection.to <= to) {
    tr.setSelection(TextSelection.create(tr.doc, selection.anchor + offset, selection.head + offset));
  } else {
    tr.setSelection(Selection.near(tr.doc.resolve(next)));
  }
  return tr.scrollIntoView();
}

export function editBlocks(editor: Editor, action: 'up' | 'down' | 'duplicate', hovered?: number) {
  const { state } = editor;
  const { doc, selection } = state;
  const from = hovered ?? blockPosition(selection.$from);
  const start = doc.resolve(from);
  const first = start.nodeAfter;
  if (!first) return false;
  let to = from + first.nodeSize;
  if (hovered === undefined && selection.to > to) {
    if (selection.$to.depth < start.depth || selection.$to.node(start.depth) !== start.parent) return false;
    to = selection.$to.depth === start.depth ? selection.to : selection.$to.after(start.depth + 1);
  }
  const destination = action === 'up' ? from - (start.nodeBefore?.nodeSize ?? 0)
    : action === 'down' ? to + (doc.resolve(to).nodeAfter?.nodeSize ?? 0) : to;
  const tr = blockTransaction(state, from, to, destination, action === 'duplicate');
  if (!tr) return false;
  editor.view.dispatch(tr);
  editor.view.focus();
  return true;
}

export function blockText(node: Node): string {
  const name = node.type.name;
  if (name === 'referenceCard') return [node.attrs.title, node.attrs.href].filter(Boolean).join(' ');
  if (name === 'flowchart') return node.attrs.source;
  if (name === 'image') return node.attrs.caption || node.attrs.alt;
  if (name === 'hardBreak') return '\n';
  if (node.isText) return node.text ?? '';
  if (name === 'wikilink') return '[[' + node.attrs.label + ']]';
  if (name === 'mention') return '@' + node.attrs.label;
  if (name === 'supertag') return '#' + node.attrs.name;
  if (node.isLeaf) return node.attrs.label || node.attrs.title || node.attrs.latex || '';
  const children: string[] = [];
  node.forEach((child, _, index) => {
    const value = blockText(child);
    if (name === 'orderedList' || name === 'bulletList' || name === 'taskList') {
      const prefix = name === 'orderedList' ? (node.attrs.start + index) + '. ' : name === 'taskList' ? (child.attrs.checked ? '- [x] ' : '- [ ] ') : '- ';
      children.push(prefix + value.replaceAll('\n', '\n  '));
    } else children.push(value);
  });
  if (name === 'toggleList' && node.attrs.summary) children.unshift(node.attrs.summary);
  return children.join(node.inlineContent ? '' : name === 'tableRow' ? '\t' : '\n');
}
