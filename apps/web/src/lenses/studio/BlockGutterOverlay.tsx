import { blockPosition, blockText, blockTransaction, editBlocks } from './blockEditing';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import type { Editor } from '@tiptap/react';
import {
  ArrowDown,
  ArrowUp,
  ChevronRight,
  ClipboardCopy,
  Copy,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  computeFlyoutPosition,
  computeSmartMenuPosition,
} from '@/core/ui/popoverPosition';
import {
  splitBlockIntoColumns,
  unwrapSingleColumnLists,
} from './blocks';

export interface BlockGutterOverlayProps {
  editor: Editor;
  containerRef: RefObject<HTMLDivElement | null>;
}

interface HoveredBlockInfo {
  pos: number;
  top: number;
}

interface DropTargetPreview {
  targetPos: number;
  mode: 'left' | 'right' | 'above' | 'below';
  x: number;
  y: number;
  width: number;
  height: number;
}

export function BlockGutterOverlay({
  editor,
  containerRef,
}: BlockGutterOverlayProps) {
  const [hovered, setHovered] = useState<HoveredBlockInfo | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchorRect, setMenuAnchorRect] = useState<{
    top: number;
    left: number;
    bottom: number;
  } | null>(null);
  const [turnIntoOpen, setTurnIntoOpen] = useState(false);
  const [turnIntoRect, setTurnIntoRect] = useState<{
    top: number;
    left: number;
    right: number;
    bottom: number;
  } | null>(null);
  const [dropPreview, setDropPreview] = useState<DropTargetPreview | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const gripBtnRef = useRef<HTMLButtonElement | null>(null);
  const dropdownBoxRef = useRef<HTMLDivElement | null>(null);
  const turnIntoFlyoutRef = useRef<HTMLDivElement | null>(null);
  const anchorProbeRef = useRef<HTMLSpanElement | null>(null);
  const turnIntoTimerRef = useRef<number | null>(null);
  const isDraggingRef = useRef(false);

  const cancelTurnIntoClose = () => {
    if (turnIntoTimerRef.current !== null) {
      window.clearTimeout(turnIntoTimerRef.current);
      turnIntoTimerRef.current = null;
    }
  };

  const openTurnIntoFlyout = (triggerEl: HTMLElement | null) => {
    cancelTurnIntoClose();
    const box = dropdownBoxRef.current?.getBoundingClientRect();
    const item = triggerEl?.getBoundingClientRect();
    if (box && item) {
      setTurnIntoRect({
        top: item.top,
        bottom: item.bottom,
        left: box.left,
        right: box.right,
      });
    } else if (item) {
      setTurnIntoRect({
        top: item.top,
        bottom: item.bottom,
        left: item.left,
        right: item.right,
      });
    }
    setTurnIntoOpen(true);
  };

  const scheduleTurnIntoClose = () => {
    cancelTurnIntoClose();
    turnIntoTimerRef.current = window.setTimeout(() => {
      setTurnIntoOpen(false);
    }, 140);
  };

  const closeTurnIntoNow = () => {
    cancelTurnIntoClose();
    setTurnIntoOpen(false);
  };

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        menuRef.current?.contains(target) ||
        dropdownBoxRef.current?.contains(target) ||
        turnIntoFlyoutRef.current?.contains(target)
      ) {
        return;
      }
      setMenuOpen(false);
      setTurnIntoOpen(false);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setTurnIntoOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [menuOpen]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const getOverlayParentRect = () => {
      const parentEl =
        (anchorProbeRef.current?.offsetParent as HTMLElement | null) ??
        (container.querySelector('.ProseMirror')?.parentElement as HTMLElement | null) ??
        container;
      return parentEl.getBoundingClientRect();
    };

    const syncFromDomBlock = (matchedEl: HTMLElement) => {
      try {
        const domPos = editor.view.posAtDOM(matchedEl, 0);
        const resolved = editor.state.doc.resolve(domPos);
        const blockPos = blockPosition(resolved);
        const node = editor.state.doc.nodeAt(blockPos);
        if (!node) return;

        const rect = matchedEl.getBoundingClientRect();
        const parentRect = getOverlayParentRect();
        const lineH = parseFloat(window.getComputedStyle(matchedEl).lineHeight) || 24;
        const lineOffset = Math.max(0, Math.min(10, (lineH - 24) * 0.5));
        setHovered({
          pos: blockPos,
          top: rect.top - parentRect.top + lineOffset,
        });
      } catch {
        // Ignore transient DOM/ProseMirror position mismatches
      }
    };

    const handleMouseMove = (event: MouseEvent) => {
      if (menuOpen || isDraggingRef.current) return;
      const proseMirror = container.querySelector('.ProseMirror');
      if (!proseMirror) return;

      const children = Array.from(proseMirror.children) as HTMLElement[];
      let matchedEl: HTMLElement | null = null;
      for (const child of children) {
        const rect = child.getBoundingClientRect();
        if (event.clientY >= rect.top - 4 && event.clientY <= rect.bottom + 4) {
          matchedEl = child;
          break;
        }
      }

      if (!matchedEl) return;

      // Drill into individual <li> items when hovering a list
      if (
        matchedEl.tagName === 'UL' ||
        matchedEl.tagName === 'OL'
      ) {
        const listItems = Array.from(
          matchedEl.querySelectorAll('li'),
        ).reverse() as HTMLElement[];
        for (const li of listItems) {
          const liRect = li.getBoundingClientRect();
          if (event.clientY >= liRect.top - 2 && event.clientY <= liRect.bottom + 2) {
            matchedEl = li;
            break;
          }
        }
      }

      syncFromDomBlock(matchedEl);
    };

    const syncFromSelection = () => {
      if (menuOpen || isDraggingRef.current) return;
      try {
        const { from } = editor.state.selection;
        const resolved = editor.state.doc.resolve(from);
        const blockPos = blockPosition(resolved);
        const domNode = editor.view.nodeDOM(blockPos);
        if (domNode instanceof HTMLElement) {
          syncFromDomBlock(domNode);
        }
      } catch {
        // Ignore transient selection positions
      }
    };

    const handleMouseLeave = () => {
      if (!menuOpen && !isDraggingRef.current && !editor.isFocused) {
        setHovered(null);
      }
    };

    container.addEventListener('mousemove', handleMouseMove);
    container.addEventListener('mouseleave', handleMouseLeave);
    const invalidate = () => {
      if (menuOpen) setMenuOpen(false);
      setHovered(null);
    };
    editor.on('update', invalidate);
    editor.on('selectionUpdate', syncFromSelection);
    editor.on('focus', syncFromSelection);
    return () => {
      container.removeEventListener('mousemove', handleMouseMove);
      container.removeEventListener('mouseleave', handleMouseLeave);
      editor.off('update', invalidate);
      editor.off('selectionUpdate', syncFromSelection);
      editor.off('focus', syncFromSelection);
    };
  }, [editor, containerRef, menuOpen]);

  if (!hovered) {
    return (
      <span
        ref={anchorProbeRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 h-0 w-0"
      />
    );
  }

  const insertBlockBelow = () => {
    const node = editor.state.doc.nodeAt(hovered.pos);
    if (!node) return;
    if (node.type.name === 'paragraph' && node.textContent.length === 0) {
      editor
        .chain()
        .focus()
        .setTextSelection(hovered.pos + 1)
        .insertContent('/')
        .run();
      setMenuOpen(false);
      return;
    }

    const insertAt = hovered.pos + node.nodeSize;
    const isListItem =
      node?.type.name === 'listItem' || node?.type.name === 'taskItem';
    const newBlock = isListItem
      ? {
          type: node.type.name,
          ...(node.type.name === 'taskItem' ? { attrs: { checked: false } } : {}),
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '/' }] }],
        }
      : {
          type: 'paragraph',
          content: [{ type: 'text', text: '/' }],
        };
    const cursorOffset = isListItem ? 3 : 2;
    editor
      .chain()
      .focus()
      .insertContentAt(insertAt, newBlock)
      .setTextSelection(insertAt + cursorOffset)
      .run();
    setMenuOpen(false);
  };

  const turnInto = (
    action:
      | 'text'
      | 'h1'
      | 'h2'
      | 'h3'
      | 'bullet'
      | 'ordered'
      | 'task'
      | 'toggle'
      | 'callout'
      | 'code'
      | 'quote',
  ) => {
    const node = editor.state.doc.nodeAt(hovered.pos);
    if (!node || node.isAtom || node.type.name === 'table') return;
    const chain = editor.chain().focus().setTextSelection(hovered.pos + (node.type.name === 'listItem' || node.type.name === 'taskItem' ? 2 : 1));
    if (action === 'text') chain.clearNodes().run();
    else if (action === 'h1') chain.toggleHeading({ level: 1 }).run();
    else if (action === 'h2') chain.toggleHeading({ level: 2 }).run();
    else if (action === 'h3') chain.toggleHeading({ level: 3 }).run();
    else if (action === 'bullet') chain.toggleBulletList().run();
    else if (action === 'ordered') chain.toggleOrderedList().run();
    else if (action === 'task') chain.toggleTaskList().run();
    else if (action === 'toggle') chain.toggleWrap('toggleList').run();
    else if (action === 'callout') chain.toggleWrap('callout').run();
    else if (action === 'code') chain.toggleCodeBlock().run();
    else if (action === 'quote') chain.toggleBlockquote().run();
    setMenuOpen(false);
  };

  const moveBlock = (direction: 'up' | 'down' | 'duplicate') => {
    editBlocks(editor, direction, hovered.pos);
    setMenuOpen(false);
    setHovered(null);
  };

  const deleteBlock = () => {
    const node = editor.state.doc.nodeAt(hovered.pos);
    if (!node) return;
    editor.chain().focus().deleteRange({ from: hovered.pos, to: hovered.pos + node.nodeSize }).run();
    unwrapSingleColumnLists(editor);
    setMenuOpen(false);
    setHovered(null);
  };

  const handleGripMouseDown = (startEvent: React.MouseEvent<HTMLButtonElement>) => {
    if (startEvent.button !== 0) return;
    startEvent.preventDefault();
    const startX = startEvent.clientX;
    const startY = startEvent.clientY;
    const originalDoc = editor.state.doc;
    const draggedPos = hovered.pos;
    let didDrag = false;
    let latestPreview: DropTargetPreview | null = null;

    const computeDropPreview = (clientX: number, clientY: number): DropTargetPreview | null => {
      if (editor.isDestroyed || originalDoc !== editor.state.doc) return null;
      const container = containerRef.current;
      if (!container) return null;
      const proseMirror = container.querySelector('.ProseMirror');
      if (!proseMirror) return null;

      const parentEl =
        (anchorProbeRef.current?.offsetParent as HTMLElement | null) ??
        (proseMirror.parentElement as HTMLElement | null) ??
        container;
      const parentRect = parentEl.getBoundingClientRect();

      const draggedResolved = editor.state.doc.resolve(draggedPos);
      const draggedIsListItem =
        draggedResolved.depth >= 1 &&
        (editor.state.doc.nodeAt(draggedPos)?.type.name === 'listItem' ||
          editor.state.doc.nodeAt(draggedPos)?.type.name === 'taskItem');

      const candidates: HTMLElement[] = [];
      if (draggedIsListItem) {
        const list = editor.view.nodeDOM(draggedResolved.before(draggedResolved.depth));
        if (!(list instanceof HTMLElement)) return null;
        candidates.push(...list.querySelectorAll<HTMLElement>(':scope > li'));
      } else {
      for (const child of Array.from(proseMirror.children) as HTMLElement[]) {
        if (child.tagName === 'UL' || child.tagName === 'OL') {
          const items = Array.from(child.querySelectorAll(':scope > li')) as HTMLElement[];
          if (items.length > 0) {
            candidates.push(...items);
            continue;
          }
        }
        candidates.push(child);
      }

      }
      let matchedCandidate: HTMLElement | null = null;
      let minDist = Infinity;
      for (const child of candidates) {
        const rect = child.getBoundingClientRect();
        if (clientY >= rect.top && clientY <= rect.bottom) {
          matchedCandidate = child;
          break;
        }
        const dist =
          clientY < rect.top ? rect.top - clientY : clientY - rect.bottom;
        if (dist < minDist) {
          minDist = dist;
          matchedCandidate = child;
        }
      }

      if (matchedCandidate) {
        const child = matchedCandidate;
        const rect = child.getBoundingClientRect();
        try {
          const domPos = editor.view.posAtDOM(child, 0);
          const resolved = editor.state.doc.resolve(domPos);
          let targetDepth = Math.min(1, resolved.depth);
          for (let d = resolved.depth; d >= 1; d--) {
            const name = resolved.node(d).type.name;
            if (name === 'listItem' || name === 'taskItem') {
              targetDepth = d;
              break;
            }
          }
          const blockPos = targetDepth >= 1 ? resolved.before(targetDepth) : domPos;
          if (blockPos === draggedPos) return null;

          const draggedNode = editor.state.doc.nodeAt(draggedPos);
          const targetNode = editor.state.doc.nodeAt(blockPos);
          if (!draggedNode || !targetNode) return null;

          const targetIsListItem =
            targetNode.type.name === 'listItem' || targetNode.type.name === 'taskItem';

          // Don't drop a listItem into top-level or top-level into a listItem
          if (draggedIsListItem !== targetIsListItem) {
            if (draggedIsListItem) return null;
            const outerPos = resolved.depth >= 1 ? resolved.before(1) : 0;
            if (outerPos === draggedPos) return null;
            const outerNode = editor.state.doc.nodeAt(outerPos);
            if (!outerNode) return null;
            const listEl = editor.view.nodeDOM(outerPos);
            const outerRect =
              listEl instanceof HTMLElement ? listEl.getBoundingClientRect() : rect;
            let isTopHalf = clientY < outerRect.top + outerRect.height / 2;
            const draggedEnd = draggedPos + draggedNode.nodeSize;
            const outerEnd = outerPos + outerNode.nodeSize;
            if (isTopHalf && outerPos === draggedEnd) isTopHalf = false;
            if (!isTopHalf && outerEnd === draggedPos) isTopHalf = true;
            return {
              targetPos: outerPos,
              mode: isTopHalf ? 'above' : 'below',
              x: outerRect.left - parentRect.left,
              y: (isTopHalf ? outerRect.top : outerRect.bottom) - parentRect.top,
              width: outerRect.width,
              height: 3,
            };
          }

          const relX = clientX - rect.left;
          const relY = clientY - rect.top;

          if (!draggedIsListItem && !targetIsListItem && draggedNode.type.name !== 'columnList') {
            if (clientX >= rect.left - 4 && relX <= 24) {
              return {
                targetPos: blockPos,
                mode: 'left',
                x: rect.left - parentRect.left - 4,
                y: rect.top - parentRect.top,
                width: 3,
                height: Math.max(24, rect.height),
              };
            }
            if (clientX <= rect.right + 4 && rect.right - clientX <= 24) {
              return {
                targetPos: blockPos,
                mode: 'right',
                x: rect.right - parentRect.left + 2,
                y: rect.top - parentRect.top,
                width: 3,
                height: Math.max(24, rect.height),
              };
            }
          }

          let isTopHalf = relY < rect.height / 2;
          const draggedEnd = draggedPos + draggedNode.nodeSize;
          const targetEnd = blockPos + targetNode.nodeSize;
          // Avoid no-op drops adjacent to the dragged block
          if (isTopHalf && blockPos === draggedEnd) isTopHalf = false;
          if (!isTopHalf && targetEnd === draggedPos) isTopHalf = true;

          return {
            targetPos: blockPos,
            mode: isTopHalf ? 'above' : 'below',
            x: rect.left - parentRect.left,
            y: (isTopHalf ? rect.top : rect.bottom) - parentRect.top,
            width: rect.width,
            height: 3,
          };
        } catch {
          return null;
        }
      }
      return null;
    };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const dist = Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY);
      if (!didDrag && dist < 5) return;
      if (!didDrag) {
        didDrag = true;
        isDraggingRef.current = true;
        document.body.style.cursor = 'grabbing';
        setMenuOpen(false);
      }
      latestPreview = computeDropPreview(moveEvent.clientX, moveEvent.clientY);
      setDropPreview(latestPreview);
    };

    const handleMouseUp = () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);

      if (!didDrag) {
        const rect = gripBtnRef.current?.getBoundingClientRect();
        if (rect) {
          setMenuAnchorRect({
            top: rect.top,
            left: rect.left,
            bottom: rect.bottom,
          });
        }
        setTurnIntoOpen(false);
        setMenuOpen((prev) => !prev);
        return;
      }

      isDraggingRef.current = false;
      document.body.style.cursor = '';
      setDropPreview(null);

      if (!latestPreview || editor.isDestroyed || originalDoc !== editor.state.doc) return;
      const { targetPos, mode } = latestPreview;
      if (mode === 'left' || mode === 'right') {
        splitBlockIntoColumns(editor, draggedPos, targetPos, mode);
        return;
      }

      const doc = editor.state.doc;
      const draggedNode = doc.nodeAt(draggedPos);
      const targetNode = doc.nodeAt(targetPos);
      if (!draggedNode || !targetNode || draggedPos === targetPos) return;

      const insertTarget = mode === 'above' ? targetPos : targetPos + targetNode.nodeSize;
      const tr = blockTransaction(editor.state, draggedPos, draggedPos + draggedNode.nodeSize, insertTarget);
      if (tr) {
        editor.view.dispatch(tr);
        editor.view.focus();
        setHovered(null);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  return (
    <>
      <span
        ref={anchorProbeRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 h-0 w-0"
      />
      {dropPreview && (
        <div
          aria-hidden="true"
          style={{
            transform: `translate3d(${dropPreview.x}px, ${dropPreview.y}px, 0)`,
            width: `${dropPreview.width}px`,
            height: `${dropPreview.height}px`,
          }}
          className="pointer-events-none absolute top-0 left-0 z-30 rounded-full bg-[#2383E2]"
        />
      )}

      <div
        style={{ transform: `translate3d(0, ${hovered.top}px, 0)` }}
        className="absolute top-0 -left-[54px] z-20 flex items-center gap-0.5 transition-transform duration-100 ease-out select-none"
      >
        <button
          type="button"
          onClick={insertBlockBelow}
          title="Insert block below (/)"
          aria-label="Insert block below"
          className="flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <Plus className="h-4 w-4" />
        </button>

        <div ref={menuRef} className="relative">
          <button
            ref={gripBtnRef}
            type="button"
            onMouseDown={handleGripMouseDown}
            onClick={event => {
              if (event.detail !== 0) return;
              const { top, left, bottom } = event.currentTarget.getBoundingClientRect();
              setMenuAnchorRect({ top, left, bottom });
              setMenuOpen(true);
            }}
            title="Drag to reorder/split, or click for block actions"
            aria-label="Block actions"
            className="flex h-6 w-6 cursor-grab items-center justify-center rounded-full text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4" />
          </button>

          {typeof document !== 'undefined' &&
            createPortal(
              <AnimatePresence>
                {menuOpen && menuAnchorRect && (() => {
                  const menuPos = computeSmartMenuPosition(
                    menuAnchorRect.left,
                    menuAnchorRect.bottom + 4,
                    208,
                    240,
                  );
                  return (
                    <motion.div
                      ref={dropdownBoxRef}
                      key="block-actions-menu"
                      initial={{ opacity: 0, scale: 0.96, y: menuPos.flippedVertical ? 6 : -6 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.96, y: menuPos.flippedVertical ? 6 : -6 }}
                      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                      style={{
                        boxShadow: 'var(--shadow-popover)',
                        top: menuPos.top,
                        left: menuPos.left,
                        transformOrigin: menuPos.flippedVertical ? 'bottom left' : 'top left',
                      }}
                      className="fixed z-[80] w-52 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 text-[13.5px]"
                    >
                      <div
                        onMouseEnter={(e) => openTurnIntoFlyout(e.currentTarget)}
                        onMouseLeave={scheduleTurnIntoClose}
                        className="relative"
                      >
                        <button
                          type="button"
                          onClick={(e) =>
                            turnIntoOpen
                              ? closeTurnIntoNow()
                              : openTurnIntoFlyout(e.currentTarget)
                          }
                          className={`flex w-full items-center justify-between rounded-[10px] px-2 py-1.5 text-left text-[var(--text-primary)] ${
                            turnIntoOpen
                              ? 'bg-[var(--bg-hover)]'
                              : 'hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <span>Turn into</span>
                          <ChevronRight className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                        </button>

                        <AnimatePresence>
                          {turnIntoOpen && turnIntoRect && (() => {
                            const coords = computeFlyoutPosition(
                              turnIntoRect,
                              188,
                              320,
                            );
                            const slideX = coords.flippedHorizontal ? 6 : -6;
                            return (
                              <motion.div
                                ref={turnIntoFlyoutRef}
                                key="turn-into-flyout"
                                initial={{ opacity: 0, scale: 0.96, x: slideX }}
                                animate={{ opacity: 1, scale: 1, x: 0 }}
                                exit={{ opacity: 0, scale: 0.96, x: slideX }}
                                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                                onMouseEnter={cancelTurnIntoClose}
                                onMouseLeave={scheduleTurnIntoClose}
                                style={{
                                  boxShadow: 'var(--shadow-popover)',
                                  top: coords.top,
                                  left: coords.left,
                                  transformOrigin: coords.flippedHorizontal
                                    ? 'right top'
                                    : 'left top',
                                }}
                                className="fixed z-[85] max-h-80 w-[188px] overflow-y-auto rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 text-[13px]"
                              >
                                {(
                                  [
                                    { id: 'text', label: 'Text' },
                                    { id: 'h1', label: 'Heading 1' },
                                    { id: 'h2', label: 'Heading 2' },
                                    { id: 'h3', label: 'Heading 3' },
                                    { id: 'bullet', label: 'Bullet list' },
                                    { id: 'ordered', label: 'Numbered list' },
                                    { id: 'task', label: 'To-do list' },
                                    { id: 'toggle', label: 'Toggle list' },
                                    { id: 'callout', label: 'Callout' },
                                    { id: 'quote', label: 'Quote' },
                                    { id: 'code', label: 'Code block' },
                                  ] as const
                                ).map((opt) => (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => {
                                      closeTurnIntoNow();
                                      turnInto(opt.id);
                                    }}
                                    className="flex w-full items-center rounded-[10px] px-2 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                                  >
                                    {opt.label}
                                  </button>
                                ))}
                              </motion.div>
                            );
                          })()}
                        </AnimatePresence>
                      </div>

                      <div className="my-1 h-px bg-[var(--border-hairline)]" />

                      <button
                        type="button"
                        onMouseEnter={closeTurnIntoNow}
                        onClick={() => moveBlock('up')}
                        className="flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <ArrowUp className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                        <span>Move up</span>
                      </button>

                      <button
                        type="button"
                        onMouseEnter={closeTurnIntoNow}
                        onClick={() => moveBlock('down')}
                        className="flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <ArrowDown className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                        <span>Move down</span>
                      </button>

                      <button
                        type="button"
                        onMouseEnter={closeTurnIntoNow}
                        onClick={() => moveBlock('duplicate')}
                        className="flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <Copy className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                        <span>Duplicate</span>
                      </button>

                      <button
                        type="button"
                        onMouseEnter={closeTurnIntoNow}
                        onClick={() => {
                          if (!hovered) return;
                          const node = editor.state.doc.nodeAt(hovered.pos);
                          const text = node ? blockText(node) : '';
                          if (text && navigator.clipboard) {
                            void navigator.clipboard.writeText(text);
                          }
                          setMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <ClipboardCopy className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                        <span>Copy block text</span>
                      </button>

                      <button
                        type="button"
                        onMouseEnter={closeTurnIntoNow}
                        onClick={deleteBlock}
                        className="flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-[#E255A1] hover:bg-[var(--bg-hover)]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    </motion.div>
                  );
                })()}
              </AnimatePresence>,
              document.body,
            )}
        </div>
      </div>
    </>
  );
}
