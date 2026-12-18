import { Fragment, Slice } from '@tiptap/pm/model';
import { handlePaste, isInTable, selectedRect } from '@tiptap/pm/tables';
import type { EditorView } from '@tiptap/pm/view';

// Spreadsheet clipboards use double quotes around cells containing tabs or line breaks.
export function parseGrid(text: string): string[][] | null {
  if (!text.includes('\t')) return null;
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const input = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  for (let i = 0; i < input.length; i++) {
    const char = input[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (input[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (char === '"' && !cell) quoted = true;
    else if (char === '\t' || char === '\n') {
      row.push(cell);
      cell = '';
      if (char === '\n') { rows.push(row); row = []; }
    } else cell += char;
  }
  row.push(cell);
  rows.push(row);
  if (quoted || row.length < 2 || rows.some(r => r.length !== row.length)) return null;
  return rows;
}

export function pasteGrid(view: EditorView, event: ClipboardEvent) {
  const { state } = view;
  const { schema, selection } = state;
  if (!event.clipboardData || selection.$from.parent.type.spec.code) return false;
  const inside = isInTable(state);
  const html = event.clipboardData.getData('text/html');
  if (html && (!inside || /<table[\s>]/i.test(html))) return false;
  const grid = parseGrid(event.clipboardData.getData('text/plain'));
  if (!grid || (!inside && (grid.length < 2 || selection.$from.parent.content.size))) return false;
  const rect = inside ? selectedRect(state) : null;
  const rows = grid.map((values, y) => schema.node('tableRow', null, values.map((value, x) => {
    const row = rect && rect.top + y;
    const col = rect && rect.left + x;
    const offset = rect && row !== null && col !== null && col < rect.map.width
      ? rect.map.map[row * rect.map.width + col] : undefined;
    const existing = rect && offset !== undefined ? rect.table.nodeAt(offset) : null;
    const kind = existing?.type.name ?? ((!inside && !y) ? 'tableHeader' : 'tableCell');
    const paragraphs = value.split('\n').map(line => schema.node('paragraph', null, line ? schema.text(line) : undefined));
    return schema.node(kind, existing?.attrs.colwidth?.length === 1 ? { colwidth: existing.attrs.colwidth } : null, paragraphs);
  })));
  const table = schema.node('table', null, rows);
  if (inside) return handlePaste(view, event, new Slice(Fragment.from(table), 0, 0));
  view.dispatch(state.tr.replaceSelectionWith(table).setMeta('paste', true).scrollIntoView());
  return true;
}
