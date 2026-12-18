import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import { ArrowDownToLine, ArrowUpToLine, ArrowLeftToLine, ArrowRightToLine, Columns, Rows, Trash2, TableCellsMerge, TableCellsSplit, TableColumnsSplit, TableRowsSplit, CornerDownRight } from 'lucide-react';
import { leaveTable } from '../StudioEditing';
import { CellSelection } from '@tiptap/pm/tables';

interface TableBubbleToolbarProps {
  editor: Editor;
}

export function TableBubbleToolbar({ editor }: TableBubbleToolbarProps) {
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    const syncPosition = () => {
      if (editor.isDestroyed || !editor.isActive('table') ||
          (!editor.state.selection.empty && !(editor.state.selection instanceof CellSelection))) {
        setCoords(null);
        return;
      }

      const { from } = editor.state.selection;
      const domAtPos = editor.view.domAtPos(from);
      const nodeEl =
        domAtPos.node instanceof HTMLElement
          ? domAtPos.node
          : domAtPos.node.parentElement;
      const tableEl = nodeEl?.closest('table');
      if (!tableEl) {
        setCoords(null);
        return;
      }

      const rect = tableEl.getBoundingClientRect();
      if (rect.bottom < 56 || rect.top > window.innerHeight) {
        setCoords(null);
        return;
      }
      setCoords({
        top: Math.max(56, rect.top - 40),
        left: Math.max(16, Math.min(rect.left, window.innerWidth - 430)),
      });
    };

    syncPosition();
    editor.on('selectionUpdate', syncPosition);
    editor.on('transaction', syncPosition);
    window.addEventListener('scroll', syncPosition, true);
    window.addEventListener('resize', syncPosition);

    return () => {
      editor.off('selectionUpdate', syncPosition);
      editor.off('transaction', syncPosition);
      window.removeEventListener('scroll', syncPosition, true);
      window.removeEventListener('resize', syncPosition);
    };
  }, [editor]);

  if (!coords || typeof document === 'undefined') return null;

  const actions = [
    { title: 'Insert row above', icon: ArrowUpToLine, run: () => editor.commands.addRowBefore() },
    { title: 'Insert row below', icon: ArrowDownToLine, run: () => editor.commands.addRowAfter() },
    { title: 'Insert column left', icon: ArrowLeftToLine, run: () => editor.commands.addColumnBefore() },
    { title: 'Insert column right', icon: ArrowRightToLine, run: () => editor.commands.addColumnAfter() },
    { title: 'Toggle header row', icon: Rows, run: () => editor.commands.toggleHeaderRow() },
    { title: 'Toggle header column', icon: Columns, run: () => editor.commands.toggleHeaderColumn() },
    { title: 'Merge cells', icon: TableCellsMerge, run: () => editor.commands.mergeCells(), disabled: !editor.can().mergeCells() },
    { title: 'Split cell', icon: TableCellsSplit, run: () => editor.commands.splitCell(), disabled: !editor.can().splitCell() },
    { title: 'Delete row', icon: TableRowsSplit, run: () => editor.commands.deleteRow(), danger: true },
    { title: 'Delete column', icon: TableColumnsSplit, run: () => editor.commands.deleteColumn(), danger: true },
    { title: 'Delete table', icon: Trash2, run: () => editor.commands.deleteTable(), danger: true },
    { title: 'Continue below table (⌘/Ctrl Enter)', icon: CornerDownRight, run: () => leaveTable(editor) },
  ];

  return createPortal(
    <div
      role="toolbar"
      aria-label="Table controls"
      style={{ top: coords.top, left: coords.left, boxShadow: 'var(--shadow-popover)' }}
      className="fixed z-[79] flex max-w-[calc(100vw-32px)] gap-0.5 overflow-x-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1"
    >
      {actions.map(({ title, icon: Icon, run, disabled, danger }) => (
        <button key={title} type="button" title={title} aria-label={title} disabled={disabled}
          onMouseDown={e => e.preventDefault()}
          onClick={() => { run(); editor.view.focus(); }}
          className={'flex h-7 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] disabled:opacity-35 ' +
            (danger ? 'hover:text-[var(--text-danger)]' : 'hover:text-[var(--text-primary)]')}>
          <Icon size={15} />
        </button>
      ))}
    </div>,
    document.body,
  );
}
