import { useEffect, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type {
  CanvasAnchor,
  CanvasNodeMetadata,
  HighlightColor,
  TypedAetherObject,
} from '@aether/shared';
import { motion } from 'motion/react';
import { ExternalLink, Maximize2, Trash2 } from 'lucide-react';
import { SPRING_MORPH } from '@/design/motion';
import { Badge, IconButton } from '@/design/primitives';

const HIGHLIGHT_ACCENT_BAR: Record<HighlightColor, string> = {
  indigo: 'border-l-[3px] border-l-[#6E7BF2]',
  emerald: 'border-l-[3px] border-l-[#34D399]',
  amber: 'border-l-[3px] border-l-[#FBBF24]',
  rose: 'border-l-[3px] border-l-[#FB7185]',
};

export interface CanvasNodeCardProps {
  edgeId: string;
  object: TypedAetherObject;
  metadata: CanvasNodeMetadata;
  zoom: number;
  selected: boolean;
  onSelect: (edgeId: string, objectId: string) => void;
  onUpdateGeometry: (edgeId: string, next: CanvasNodeMetadata) => void;
  onRemoveFromCanvas: (edgeId: string) => void;
  onOpenDocument: (objectId: string) => void;
  onStartLinkDrag: (
    sourceObjectId: string,
    anchor: CanvasAnchor,
    clientX: number,
    clientY: number,
  ) => void;
}

const SNAP_GRID_PX = 20;
const MIN_CARD_WIDTH = 200;
const MIN_CARD_HEIGHT = 120;

const ANCHOR_POSITIONS: {
  anchor: CanvasAnchor;
  className: string;
}[] = [
  { anchor: 'top', className: 'left-1/2 -top-1.5 -translate-x-1/2' },
  { anchor: 'right', className: 'top-1/2 -right-1.5 -translate-y-1/2' },
  { anchor: 'bottom', className: 'left-1/2 -bottom-1.5 -translate-x-1/2' },
  { anchor: 'left', className: 'top-1/2 -left-1.5 -translate-y-1/2' },
];

export function CanvasNodeCard({
  edgeId,
  object,
  metadata,
  zoom,
  selected,
  onSelect,
  onUpdateGeometry,
  onRemoveFromCanvas,
  onOpenDocument,
  onStartLinkDrag,
}: CanvasNodeCardProps) {
  const [livePos, setLivePos] = useState({ x: metadata.x, y: metadata.y });
  const [liveSize, setLiveSize] = useState({
    width: metadata.width,
    height: metadata.height,
  });

  useEffect(() => {
    setLivePos({ x: metadata.x, y: metadata.y });
    setLiveSize({ width: metadata.width, height: metadata.height });
  }, [metadata.x, metadata.y, metadata.width, metadata.height]);

  const handleCardPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest('button') || target.dataset.anchor || target.dataset.resize) {
      return;
    }

    event.stopPropagation();
    onSelect(edgeId, object.id);

    const startClientX = event.clientX;
    const startClientY = event.clientY;
    const originX = livePos.x;
    const originY = livePos.y;
    let latestX = originX;
    let latestY = originY;

    const handleMove = (moveEvent: PointerEvent) => {
      const dx = (moveEvent.clientX - startClientX) / zoom;
      const dy = (moveEvent.clientY - startClientY) / zoom;
      let nextX = originX + dx;
      let nextY = originY + dy;

      if (!moveEvent.shiftKey) {
        nextX = Math.round(nextX / SNAP_GRID_PX) * SNAP_GRID_PX;
        nextY = Math.round(nextY / SNAP_GRID_PX) * SNAP_GRID_PX;
      }

      latestX = nextX;
      latestY = nextY;
      setLivePos({ x: nextX, y: nextY });
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      if (latestX !== metadata.x || latestY !== metadata.y) {
        onUpdateGeometry(edgeId, {
          ...metadata,
          x: latestX,
          y: latestY,
        });
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleResizePointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    event.stopPropagation();
    const startClientX = event.clientX;
    const startClientY = event.clientY;
    const originW = liveSize.width;
    const originH = liveSize.height;
    let latestW = originW;
    let latestH = originH;

    const handleMove = (moveEvent: PointerEvent) => {
      const dw = (moveEvent.clientX - startClientX) / zoom;
      const dh = (moveEvent.clientY - startClientY) / zoom;
      let nextW = Math.max(MIN_CARD_WIDTH, originW + dw);
      let nextH = Math.max(MIN_CARD_HEIGHT, originH + dh);

      if (!moveEvent.shiftKey) {
        nextW = Math.round(nextW / SNAP_GRID_PX) * SNAP_GRID_PX;
        nextH = Math.round(nextH / SNAP_GRID_PX) * SNAP_GRID_PX;
      }

      latestW = nextW;
      latestH = nextH;
      setLiveSize({ width: nextW, height: nextH });
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      if (latestW !== metadata.width || latestH !== metadata.height) {
        onUpdateGeometry(edgeId, {
          ...metadata,
          width: latestW,
          height: latestH,
        });
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  return (
    <div
      data-canvas-node-id={object.id}
      onPointerDown={handleCardPointerDown}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: liveSize.width,
        height: liveSize.height,
        zIndex: selected ? metadata.zIndex + 1000 : metadata.zIndex,
        transform: `translate3d(${livePos.x}px, ${livePos.y}px, 0)`,
      }}
      className="select-none"
    >
      <motion.div
        layoutId={`studio-object-${object.id}`}
        transition={SPRING_MORPH}
        className={`group relative flex h-full w-full flex-col justify-between rounded-[18px] border bg-[var(--bg-subtle)] p-3.5 ${
          object.type === 'highlight' && 'color' in object.properties
            ? HIGHLIGHT_ACCENT_BAR[object.properties.color]
            : ''
        } ${
          selected
            ? 'border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]'
            : 'border-[var(--border-hairline)] hover:border-[var(--border-strong)]'
        }`}
      >
      {/* Anchor ports */}
      {ANCHOR_POSITIONS.map(({ anchor, className }) => (
        <div
          key={anchor}
          data-anchor={anchor}
          data-canvas-node-id={object.id}
          onPointerDown={(e) => {
            e.stopPropagation();
            onStartLinkDrag(object.id, anchor, e.clientX, e.clientY);
          }}
          title={`Connect from ${anchor}`}
          className={`absolute z-20 h-3 w-3 cursor-crosshair rounded-full border border-[var(--accent-primary)] bg-[var(--bg-canvas)] opacity-0 transition-opacity duration-100 group-hover:opacity-100 ${className}`}
        />
      ))}

      <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden">
        <div className="flex items-center justify-between gap-2">
          <Badge tone="neutral" className="shrink-0 text-[13px]">
            {object.type}
          </Badge>
          <div className="flex items-center gap-0.5 opacity-0 transition-opacity duration-100 group-hover:opacity-100">
            {object.type === 'note' && (
              <IconButton
                label="Open Document"
                onClick={() => onOpenDocument(object.id)}
                className="h-6 w-6"
              >
                <Maximize2 className="h-3 w-3 text-[var(--accent-primary)]" />
              </IconButton>
            )}
            <IconButton
              label="Remove from canvas"
              onClick={() => onRemoveFromCanvas(edgeId)}
              className="h-6 w-6"
            >
              <Trash2 className="h-3 w-3" />
            </IconButton>
          </div>
        </div>

        {object.type === 'highlight' && 'quote' in object.properties ? (
          <>
            <blockquote className="line-clamp-4 font-serif text-xs italic leading-relaxed text-[var(--text-primary)]">
              “{object.properties.quote}”
            </blockquote>
            {object.properties.annotation && (
              <p className="line-clamp-2 text-[13px] text-[var(--text-secondary)]">
                {object.properties.annotation}
              </p>
            )}
          </>
        ) : (
          <>
            <h3 className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {object.title || 'Untitled'}
            </h3>

            <p className="line-clamp-4 text-xs leading-relaxed text-[var(--text-secondary)]">
              {object.content || 'Double-click or open document to write…'}
            </p>
          </>
        )}
      </div>

      {object.type === 'highlight' && 'sourceTitle' in object.properties && (
        <div className="mt-2 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2 text-[13px] text-[var(--text-muted)]">
          <span className="truncate">
            {object.properties.sourceTitle ?? 'Vault Highlight'}
          </span>
          {object.properties.sourceUrl && (
            <a
              href={object.properties.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              onPointerDown={(e) => e.stopPropagation()}
              className="ml-2 inline-flex shrink-0 items-center gap-0.5 text-[var(--accent-primary)] hover:text-[var(--accent-text)]"
            >
              <ExternalLink className="h-2.5 w-2.5" />
            </a>
          )}
        </div>
      )}

      {object.type === 'note' && (
        <div className="mt-2 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2">
          <span className="tabular-nums text-[13px] text-[var(--text-muted)]">
            {object.properties && 'wordCount' in object.properties
              ? `${object.properties.wordCount ?? 0}w`
              : 'note'}
          </span>
          <button
            type="button"
            onClick={() => onOpenDocument(object.id)}
            className="text-[13px] font-medium text-[var(--accent-primary)] hover:text-[var(--accent-text)]"
          >
            Open Document →
          </button>
        </div>
      )}

      {/* Bottom-right resize handle */}
      <div
        data-resize="true"
        onPointerDown={handleResizePointerDown}
        aria-label="Resize card"
        className="absolute right-1 bottom-1 h-3 w-3 cursor-nwse-resize rounded-[6px] opacity-0 transition-opacity group-hover:opacity-100"
      >
        <svg viewBox="0 0 12 12" className="h-full w-full text-[var(--text-muted)]">
          <path
            d="M11 5L5 11M11 9L9 11"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </div>
      </motion.div>
    </div>
  );
}
