import type {
  CanvasAnchor,
  CanvasNodeMetadata,
  TypedAetherEdge,
} from '@aether/shared';

export interface RubberBandState {
  sourceObjectId: string;
  sourceAnchor: CanvasAnchor;
  cursorX: number;
  cursorY: number;
}

export interface ConnectorLayerProps {
  links: readonly TypedAetherEdge<'canvas_link'>[];
  nodeBoxByObjectId: ReadonlyMap<string, CanvasNodeMetadata>;
  selectedLinkId: string | null;
  rubberBand: RubberBandState | null;
  onSelectLink: (linkId: string) => void;
}

function getAnchorPoint(
  box: CanvasNodeMetadata,
  anchor: CanvasAnchor,
): { x: number; y: number } {
  switch (anchor) {
    case 'top':
      return { x: box.x + box.width / 2, y: box.y };
    case 'right':
      return { x: box.x + box.width, y: box.y + box.height / 2 };
    case 'bottom':
      return { x: box.x + box.width / 2, y: box.y + box.height };
    case 'left':
      return { x: box.x, y: box.y + box.height / 2 };
  }
}

function getAnchorControlOffset(
  anchor: CanvasAnchor,
  distance: number,
): { dx: number; dy: number } {
  const offset = Math.max(48, Math.min(180, distance * 0.45));
  switch (anchor) {
    case 'top':
      return { dx: 0, dy: -offset };
    case 'right':
      return { dx: offset, dy: 0 };
    case 'bottom':
      return { dx: 0, dy: offset };
    case 'left':
      return { dx: -offset, dy: 0 };
  }
}

function buildCubicBezierPath(
  p1: { x: number; y: number },
  a1: CanvasAnchor,
  p2: { x: number; y: number },
  a2: CanvasAnchor,
): string {
  const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const c1 = getAnchorControlOffset(a1, dist);
  const c2 = getAnchorControlOffset(a2, dist);
  return `M ${p1.x} ${p1.y} C ${p1.x + c1.dx} ${p1.y + c1.dy}, ${p2.x + c2.dx} ${p2.y + c2.dy}, ${p2.x} ${p2.y}`;
}

export function ConnectorLayer({
  links,
  nodeBoxByObjectId,
  selectedLinkId,
  rubberBand,
  onSelectLink,
}: ConnectorLayerProps) {
  const rubberSourceBox = rubberBand
    ? nodeBoxByObjectId.get(rubberBand.sourceObjectId)
    : undefined;

  return (
    <svg
      className="pointer-events-none absolute top-0 left-0 h-px w-px overflow-visible"
      aria-label="Canvas connectors"
    >
      {links.map((link) => {
        const sourceBox = nodeBoxByObjectId.get(link.source_id);
        const targetBox = nodeBoxByObjectId.get(link.target_id);
        if (!sourceBox || !targetBox) return null;

        const sourceAnchor = link.metadata.sourceAnchor ?? 'right';
        const targetAnchor = link.metadata.targetAnchor ?? 'left';
        const p1 = getAnchorPoint(sourceBox, sourceAnchor);
        const p2 = getAnchorPoint(targetBox, targetAnchor);
        const pathData = buildCubicBezierPath(p1, sourceAnchor, p2, targetAnchor);
        const isSelected = link.id === selectedLinkId;

        return (
          <g key={link.id} className="pointer-events-auto cursor-pointer">
            <path
              d={pathData}
              fill="none"
              stroke="transparent"
              strokeWidth={14}
              onClick={(e) => {
                e.stopPropagation();
                onSelectLink(link.id);
              }}
            />
            <path
              d={pathData}
              fill="none"
              stroke={isSelected ? '#6E7BF2' : '#5E5E6E'}
              strokeWidth={isSelected ? 2.5 : 1.75}
              strokeLinecap="round"
            />
          </g>
        );
      })}

      {rubberBand && rubberSourceBox && (
        <path
          d={buildCubicBezierPath(
            getAnchorPoint(rubberSourceBox, rubberBand.sourceAnchor),
            rubberBand.sourceAnchor,
            { x: rubberBand.cursorX, y: rubberBand.cursorY },
            'left',
          )}
          fill="none"
          stroke="#6E7BF2"
          strokeWidth={2}
          strokeDasharray="6 4"
          strokeLinecap="round"
        />
      )}
    </svg>
  );
}
