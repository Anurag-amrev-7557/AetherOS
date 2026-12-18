import type { EditorView } from '@tiptap/pm/view';

export type DropPlacement = 'before' | 'after' | 'left' | 'right' | 'append';

export interface ImageDropPreview {
  placement: DropPlacement;
  insertPos: number;
  targetBlockPos?: number;
  rect: { top: number; left: number; width: number; height: number };
  fileCount: number;
}

export interface SavedFilePayload {
  storageKey: string;
  file: File;
}

const SIDE_EDGE_PX = 36;

export function countDraggedFiles(dt: DataTransfer | null): number {
  return (
    Array.from(dt?.items ?? []).filter((item) => item.kind === 'file').length ||
    dt?.files.length ||
    1
  );
}

export function computeImageDropPreview(
  view: EditorView,
  clientX: number,
  clientY: number,
  fileCount: number,
): ImageDropPreview | null {
  const { doc } = view.state;
  const editorRect = view.dom.getBoundingClientRect();

  if (doc.childCount === 0) {
    return {
      placement: 'append',
      insertPos: 0,
      rect: {
        top: editorRect.top + 8,
        left: editorRect.left,
        width: editorRect.width,
        height: 68,
      },
      fileCount,
    };
  }

  const posResult = view.posAtCoords({ left: clientX, top: clientY });
  if (posResult) {
    const $pos = doc.resolve(posResult.pos);
    // Prefer depth 1 (top-level block), or inside a column if hovering inside columnList
    let targetDepth = $pos.depth >= 1 ? 1 : 0;
    for (let d = 1; d <= $pos.depth; d += 1) {
      if ($pos.node(d).type.name === 'column' && d + 1 <= $pos.depth) {
        targetDepth = d + 1;
        break;
      }
    }

    if (targetDepth >= 1) {
      const blockPos = $pos.before(targetDepth);
      const blockNode = doc.nodeAt(blockPos);
      const blockDom = view.nodeDOM(blockPos);
      if (blockNode && blockDom instanceof HTMLElement) {
        const bRect = blockDom.getBoundingClientRect();

        // Below the last block -> show ghost drop zone
        if (
          clientY > bRect.bottom + 18 &&
          blockPos + blockNode.nodeSize >= doc.content.size - 1
        ) {
          return {
            placement: 'append',
            insertPos: doc.content.size,
            rect: {
              top: bRect.bottom + 8,
              left: bRect.left,
              width: bRect.width,
              height: 68,
            },
            fileCount,
          };
        }

        // Left / right edge -> side-by-side column split (only on top-level non-columnList blocks)
        const canSplit =
          targetDepth === 1 && blockNode.type.name !== 'columnList' && bRect.width >= 180;
        if (canSplit && clientX <= bRect.left + SIDE_EDGE_PX) {
          return {
            placement: 'left',
            insertPos: blockPos,
            targetBlockPos: blockPos,
            rect: {
              top: bRect.top,
              left: bRect.left - 4,
              width: 3,
              height: Math.max(28, bRect.height),
            },
            fileCount,
          };
        }
        if (canSplit && clientX >= bRect.right - SIDE_EDGE_PX) {
          return {
            placement: 'right',
            insertPos: blockPos,
            targetBlockPos: blockPos,
            rect: {
              top: bRect.top,
              left: bRect.right + 1,
              width: 3,
              height: Math.max(28, bRect.height),
            },
            fileCount,
          };
        }

        // Snap cleanly to top or bottom edge of the hovered block
        const isTopHalf = clientY < bRect.top + bRect.height / 2;
        return {
          placement: isTopHalf ? 'before' : 'after',
          insertPos: isTopHalf ? blockPos : blockPos + blockNode.nodeSize,
          rect: {
            top: isTopHalf ? bRect.top - 2 : bRect.bottom + 2,
            left: bRect.left,
            width: bRect.width,
            height: 2,
          },
          fileCount,
        };
      }
    }
  }

  // Fallback: pointer is in empty whitespace below/beside content -> append ghost box
  const lastDom = view.dom.lastElementChild;
  const lastRect =
    lastDom instanceof HTMLElement ? lastDom.getBoundingClientRect() : editorRect;
  return {
    placement: 'append',
    insertPos: doc.content.size,
    rect: {
      top: Math.min(lastRect.bottom + 8, window.innerHeight - 96),
      left: lastRect.left,
      width: lastRect.width || editorRect.width,
      height: 68,
    },
    fileCount,
  };
}

export function insertFilesWithPreview(
  view: EditorView,
  saved: SavedFilePayload[],
  preview: ImageDropPreview | null,
  position: number,
): void {
  const { schema } = view.state;
  const imageType = schema.nodes.image;
  const referenceType = schema.nodes.referenceCard;
  if (!imageType || !referenceType || saved.length === 0) return;

  const nodes = saved.map(({ storageKey, file }) =>
    file.type.startsWith('image/')
      ? imageType.create({ src: 'opfs://' + storageKey, alt: file.name || 'Screenshot' })
      : referenceType.create({
          storageKey,
          title: file.name || 'Attachment',
          mime: file.type,
          size: file.size,
        }),
  );

  const colListType = schema.nodes.columnList;
  const colType = schema.nodes.column;
  const tr = view.state.tr;

  if (
    preview &&
    (preview.placement === 'left' || preview.placement === 'right') &&
    preview.targetBlockPos !== undefined &&
    colListType &&
    colType
  ) {
    const targetNode = view.state.doc.nodeAt(preview.targetBlockPos);
    if (targetNode) {
      const existingCol = colType.create({ widthPercent: 50 }, targetNode);
      const imageCol = colType.create({ widthPercent: 50 }, nodes);
      const cols =
        preview.placement === 'left' ? [imageCol, existingCol] : [existingCol, imageCol];
      tr.replaceWith(
        preview.targetBlockPos,
        preview.targetBlockPos + targetNode.nodeSize,
        colListType.create(null, cols),
      );
      view.dispatch(tr);

      return;
    }
  }

  const rawPos = preview?.insertPos ?? position;
  const $pos = tr.doc.resolve(Math.max(0, Math.min(rawPos, tr.doc.content.size)));
  const safePos =
    !preview && $pos.parent.isTextblock && $pos.parentOffset === 0 ? $pos.before() : $pos.pos;

  if (
    nodes.every((node) => node.type === imageType) &&
    nodes.length >= 2 &&
    nodes.length <= 4 &&
    colListType &&
    colType
  ) {
    const widthPercent = Math.round((100 / nodes.length) * 10) / 10;
    const cols = nodes.map((imgNode) => colType.create({ widthPercent }, imgNode));
    tr.insert(safePos, colListType.create(null, cols));
  } else {
    tr.insert(safePos, nodes);
  }

  view.dispatch(tr);
}
