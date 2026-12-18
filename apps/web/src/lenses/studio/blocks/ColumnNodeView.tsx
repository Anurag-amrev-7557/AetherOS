import { useRef, useState } from 'react';
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';

export function ColumnNodeView({ node, editor, getPos }: NodeViewProps) {
  const widthPercent = Number(node.attrs.widthPercent ?? 50);
  const [hoveredGutter, setHoveredGutter] = useState(false);
  const [dragging, setDragging] = useState(false);
  const colRef = useRef<HTMLDivElement | null>(null);

  // Determine if this column has a right-hand sibling inside its parent columnList
  const pos = typeof getPos === 'function' ? getPos() : undefined;
  let hasNextSibling = false;
  let parentPos = -1;
  let myIndex = -1;

  if (typeof pos === 'number') {
    try {
      const resolved = editor.state.doc.resolve(pos);
      const parent = resolved.parent;
      if (parent.type.name === 'columnList') {
        parentPos = resolved.before();
        myIndex = resolved.index();
        hasNextSibling = myIndex < parent.childCount - 1;
      }
    } catch {
      hasNextSibling = false;
    }
  }

  const handleResizeStart = (startEvent: React.MouseEvent<HTMLDivElement>) => {
    startEvent.preventDefault();
    startEvent.stopPropagation();
    if (parentPos < 0 || myIndex < 0) return;

    const parentNode = editor.state.doc.nodeAt(parentPos);
    if (!parentNode) return;

    const currentCol = parentNode.child(myIndex);
    const nextCol = parentNode.child(myIndex + 1);
    const currentWidth = Number(currentCol.attrs.widthPercent ?? 50);
    const nextWidth = Number(nextCol.attrs.widthPercent ?? 50);
    const combinedWidth = currentWidth + nextWidth;

    const listEl = colRef.current?.parentElement;
    const totalListPx = listEl?.getBoundingClientRect().width || 700;
    const startX = startEvent.clientX;
    let rafId: number | null = null;
    let latestClientX = startX;

    setDragging(true);

    const applyResize = () => {
      rafId = null;
      const deltaPercent = ((latestClientX - startX) / totalListPx) * 100;
      const minPct = Math.max(15, (140 / totalListPx) * 100);
      const clampedCurrent = Math.max(
        minPct,
        Math.min(combinedWidth - minPct, currentWidth + deltaPercent),
      );
      const clampedNext = combinedWidth - clampedCurrent;

      const latestParent = editor.state.doc.nodeAt(parentPos);
      if (!latestParent || myIndex + 1 >= latestParent.childCount) return;

      let offset = parentPos + 1;
      for (let i = 0; i < myIndex; i += 1) {
        offset += latestParent.child(i).nodeSize;
      }
      const leftPos = offset;
      const rightPos = offset + latestParent.child(myIndex).nodeSize;

      const tr = editor.state.tr
        .setNodeMarkup(leftPos, undefined, {
          ...latestParent.child(myIndex).attrs,
          widthPercent: Number(clampedCurrent.toFixed(2)),
        })
        .setNodeMarkup(rightPos, undefined, {
          ...latestParent.child(myIndex + 1).attrs,
          widthPercent: Number(clampedNext.toFixed(2)),
        });
      editor.view.dispatch(tr);
    };

    const handleMouseMove = (moveEvent: MouseEvent) => {
      latestClientX = moveEvent.clientX;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(applyResize);
      }
    };

    const handleMouseUp = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        applyResize();
      }
      setDragging(false);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
  };

  return (
    <NodeViewWrapper
      ref={colRef}
      style={{
        flex: `${widthPercent} 1 0`,
        minWidth: '140px',
      }}
      className="relative flex min-w-[140px] flex-col rounded-[10px] px-1.5 py-1 transition-colors"
    >
      <div className="min-w-0 flex-1">
        <NodeViewContent />
      </div>

      {hasNextSibling && (
        <div
          contentEditable={false}
          onMouseDown={handleResizeStart}
          onMouseEnter={() => setHoveredGutter(true)}
          onMouseLeave={() => setHoveredGutter(false)}
          title="Drag to resize columns"
          className="absolute top-0 -right-[6px] bottom-0 z-10 flex w-[12px] cursor-col-resize items-stretch justify-center select-none"
        >
          <div
            className={`w-[2px] rounded-full transition-opacity duration-150 ${
              dragging || hoveredGutter
                ? 'bg-[#2383E2] opacity-100'
                : 'bg-[var(--border-hairline)] opacity-0 hover:opacity-100'
            }`}
          />
        </div>
      )}
    </NodeViewWrapper>
  );
}
