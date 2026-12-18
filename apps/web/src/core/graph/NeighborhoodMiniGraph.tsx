import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Maximize2, Minimize2, Network, RotateCcw } from 'lucide-react';
import { useNeighborhoodGraph, type GraphObjectType } from './useNeighborhoodGraph';
import { LocalForceSimulation, type SimLink, type SimNode } from './forceSimulation';

export interface NeighborhoodMiniGraphProps {
  centerObjectId: string;
  refreshTrigger?: number;
  onNavigateObject: (objectId: string, objectType: GraphObjectType) => void;
}

const NODE_COLORS: Record<GraphObjectType, string> = {
  note: 'var(--text-primary)',
  bookmark: '#34D399',
  highlight: '#FBBF24',
  person: '#F472B6',
  task: '#38BDF8',
  shelf_item: '#A78BFA',
  canvas: '#6E7BF2',
};

const TYPE_LABELS: Record<GraphObjectType, string> = {
  note: 'Note',
  bookmark: 'Vault',
  highlight: 'Highlight',
  person: 'Person',
  task: 'Task',
  shelf_item: 'Shelf',
  canvas: 'Canvas',
};

export function NeighborhoodMiniGraph({
  centerObjectId,
  refreshTrigger = 0,
  onNavigateObject,
}: NeighborhoodMiniGraphProps) {
  const [maxDepth, setMaxDepth] = useState<1 | 2>(2);
  const [isExpanded, setIsExpanded] = useState(false);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);

  const width = isExpanded ? 540 : 292;
  const height = isExpanded ? 380 : 210;

  const { nodes, edges } = useNeighborhoodGraph({
    centerObjectId,
    maxDepth,
    refreshTrigger,
  });

  const simRef = useRef<LocalForceSimulation | null>(null);
  const nodeElementsRef = useRef<Map<string, SVGGElement>>(new Map());
  const linkElementsRef = useRef<Map<string, SVGLineElement>>(new Map());
  const svgRef = useRef<SVGSVGElement | null>(null);

  const dragStateRef = useRef<{
    nodeId: string;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);

  // Direct DOM synchronization on every simulation frame (zero React re-renders)
  const syncDomFromSimulation = useCallback(
    (simNodes: SimNode[], simLinks: SimLink[]) => {
      for (const n of simNodes) {
        const el = nodeElementsRef.current.get(n.id);
        if (el) {
          el.setAttribute(
            'transform',
            `translate(${n.x.toFixed(1)}, ${n.y.toFixed(1)})`,
          );
        }
      }
      for (const l of simLinks) {
        const lineEl = linkElementsRef.current.get(l.id);
        if (lineEl) {
          lineEl.setAttribute('x1', l.source.x.toFixed(1));
          lineEl.setAttribute('y1', l.source.y.toFixed(1));
          lineEl.setAttribute('x2', l.target.x.toFixed(1));
          lineEl.setAttribute('y2', l.target.y.toFixed(1));
        }
      }
    },
    [],
  );

  // Initialize simulation once
  useEffect(() => {
    const sim = new LocalForceSimulation({
      width: 292,
      height: 210,
      onTick: syncDomFromSimulation,
    });
    simRef.current = sim;
    return () => {
      sim.destroy();
      simRef.current = null;
    };
  }, [syncDomFromSimulation]);

  // Update simulation dimensions when compact/expanded changes
  useEffect(() => {
    simRef.current?.resize(width, height);
  }, [width, height]);

  // Feed updated SQLite neighborhood graph into simulation
  useEffect(() => {
    simRef.current?.setData(nodes, edges);
  }, [nodes, edges]);

  const toSvgCoords = (clientX: number, clientY: number) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return { x: width / 2, y: height / 2 };
    return {
      x: Math.max(16, Math.min(width - 16, clientX - rect.left)),
      y: Math.max(16, Math.min(height - 16, clientY - rect.top)),
    };
  };

  const handleNodePointerDown = (
    e: ReactPointerEvent<SVGGElement>,
    nodeId: string,
    hop: 0 | 1 | 2,
  ) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      nodeId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    if (hop !== 0) {
      simRef.current?.setAlphaTarget(0.35);
    }
  };

  const handleNodePointerMove = (
    e: ReactPointerEvent<SVGGElement>,
    nodeId: string,
    hop: 0 | 1 | 2,
  ) => {
    const drag = dragStateRef.current;
    if (!drag || drag.nodeId !== nodeId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (Math.hypot(dx, dy) > 4) {
      drag.moved = true;
    }

    if (drag.moved && hop !== 0) {
      const pt = toSvgCoords(e.clientX, e.clientY);
      simRef.current?.pinNode(nodeId, pt.x, pt.y);
    }
  };

  const handleNodePointerUp = (
    e: ReactPointerEvent<SVGGElement>,
    nodeId: string,
    nodeType: GraphObjectType,
    hop: 0 | 1 | 2,
  ) => {
    const drag = dragStateRef.current;
    dragStateRef.current = null;

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (hop !== 0) {
      simRef.current?.releaseNode(nodeId);
      simRef.current?.setAlphaTarget(0);
    }

    if (drag && !drag.moved) {
      if (hop === 0) {
        simRef.current?.reheat(0.6);
      } else {
        onNavigateObject(nodeId, nodeType);
      }
    }
  };

  const highlightedIds = new Set<string>();
  if (hoveredNodeId) {
    highlightedIds.add(hoveredNodeId);
    for (const e of edges) {
      if (e.source === hoveredNodeId) highlightedIds.add(e.target);
      if (e.target === hoveredNodeId) highlightedIds.add(e.source);
    }
  }

  const hoveredNode = hoveredNodeId
    ? nodes.find((n) => n.id === hoveredNodeId) ?? null
    : null;

  return (
    <div
      className={
        isExpanded
          ? 'fixed inset-0 z-50 flex items-center justify-center bg-[var(--bg-canvas)]/90 p-6'
          : 'border-b border-[var(--border-hairline)] p-3'
      }
      onClick={isExpanded ? () => setIsExpanded(false) : undefined}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`flex flex-col overflow-hidden rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] ${
          isExpanded ? 'w-[540px] shadow-2xl' : 'w-full'
        }`}
      >
        {/* Mini-Graph Control Bar */}
        <div className="flex h-8 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5">
          <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-secondary)]">
            <Network className="h-3 w-3 text-[var(--accent-primary)]" />
            <span>Local Web</span>
            <span className="tabular-nums text-[13px] text-[var(--text-muted)]">
              {Math.max(0, nodes.length - 1)}n · {edges.length}e
            </span>
          </div>

          <div className="flex items-center gap-1">
            <div className="flex rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 tabular-nums text-[13px]">
              <button
                type="button"
                onClick={() => setMaxDepth(1)}
                className={`rounded-[10px] px-1.5 py-0.5 transition-colors ${
                  maxDepth === 1
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                1H
              </button>
              <button
                type="button"
                onClick={() => setMaxDepth(2)}
                className={`rounded-[10px] px-1.5 py-0.5 transition-colors ${
                  maxDepth === 2
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                2H
              </button>
            </div>

            <button
              type="button"
              onClick={() => simRef.current?.reheat(0.75)}
              title="Re-layout Graph"
              aria-label="Re-layout Graph"
              className="rounded-[10px] p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={() => setIsExpanded((prev) => !prev)}
              title={isExpanded ? 'Collapse Graph' : 'Expand Graph'}
              aria-label={isExpanded ? 'Collapse Graph' : 'Expand Graph'}
              className="rounded-[10px] p-1 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              {isExpanded ? (
                <Minimize2 className="h-3 w-3" />
              ) : (
                <Maximize2 className="h-3 w-3" />
              )}
            </button>
          </div>
        </div>

        {/* Interactive SVG Force Canvas */}
        <div className="relative" style={{ width, height }}>
          {nodes.length <= 1 ? (
            <div className="flex h-full w-full flex-col items-center justify-center px-6 text-center">
              <p className="text-[13px] text-[var(--text-secondary)]">Isolated Node</p>
              <p className="mt-1 text-[13px] text-[var(--text-muted)]">
                Type <code className="text-[var(--text-secondary)]">[[</code> or{' '}
                <code className="text-[var(--text-secondary)]">@</code> in the editor to grow this web.
              </p>
            </div>
          ) : (
            <svg
              ref={svgRef}
              width={width}
              height={height}
              viewBox={`0 0 ${width} ${height}`}
              aria-label="Local Neighborhood Mini-Graph"
              className="block touch-none select-none"
            >
              {/* Radial Hop Guide Rings */}
              <circle
                cx={width / 2}
                cy={height / 2}
                r={Math.min(width, height) * 0.27}
                fill="none"
                stroke="var(--border-hairline)"
                strokeWidth="1"
                strokeDasharray="2 3"
              />
              {maxDepth === 2 && (
                <circle
                  cx={width / 2}
                  cy={height / 2}
                  r={Math.min(width, height) * 0.44}
                  fill="none"
                  stroke="var(--border-hairline)"
                  strokeWidth="1"
                  strokeDasharray="2 4"
                  opacity="0.65"
                />
              )}

              {/* Graph Edges */}
              <g>
                {edges.map((edge) => {
                  const isEdgeHighlighted =
                    hoveredNodeId !== null &&
                    (edge.source === hoveredNodeId ||
                      edge.target === hoveredNodeId);
                  const isDimmed = hoveredNodeId !== null && !isEdgeHighlighted;

                  return (
                    <line
                      key={edge.id}
                      ref={(el) => {
                        if (el) linkElementsRef.current.set(edge.id, el);
                        else linkElementsRef.current.delete(edge.id);
                      }}
                      x1={width / 2}
                      y1={height / 2}
                      x2={width / 2}
                      y2={height / 2}
                      stroke={isEdgeHighlighted ? '#6E7BF2' : '#2A2A35'}
                      strokeWidth={isEdgeHighlighted ? 1.5 : 1}
                      opacity={isDimmed ? 0.2 : isEdgeHighlighted ? 0.95 : 0.75}
                    />
                  );
                })}
              </g>

              {/* Graph Nodes */}
              <g>
                {nodes.map((node) => {
                  const isCenter = node.hop === 0;
                  const radius = isCenter ? 8 : node.hop === 1 ? 6 : 4.5;
                  const fill = isCenter ? '#6E7BF2' : NODE_COLORS[node.type];
                  const isDimmed =
                    hoveredNodeId !== null && !highlightedIds.has(node.id);

                  return (
                    <g
                      key={node.id}
                      ref={(el) => {
                        if (el) nodeElementsRef.current.set(node.id, el);
                        else nodeElementsRef.current.delete(node.id);
                      }}
                      transform={`translate(${width / 2}, ${height / 2})`}
                      onPointerEnter={() => setHoveredNodeId(node.id)}
                      onPointerLeave={() =>
                        setHoveredNodeId((prev) =>
                          prev === node.id ? null : prev,
                        )
                      }
                      onPointerDown={(e) =>
                        handleNodePointerDown(e, node.id, node.hop)
                      }
                      onPointerMove={(e) =>
                        handleNodePointerMove(e, node.id, node.hop)
                      }
                      onPointerUp={(e) =>
                        handleNodePointerUp(e, node.id, node.type, node.hop)
                      }
                      style={{
                        cursor: isCenter ? 'grab' : 'pointer',
                        opacity: isDimmed ? 0.25 : node.hop === 2 ? 0.8 : 1,
                      }}
                    >
                      <circle r={14} fill="transparent" />

                      {isCenter && (
                        <circle
                          r={13}
                          fill="none"
                          stroke="#6E7BF2"
                          strokeWidth="1"
                          opacity="0.45"
                        />
                      )}

                      <circle
                        r={radius}
                        fill={fill}
                        stroke="var(--bg-canvas)"
                        strokeWidth="1.5"
                      />

                      {(isExpanded || node.hop === 1) && (
                        <text
                          y={radius + 11}
                          textAnchor="middle"
                          fill={
                            hoveredNodeId === node.id ? 'var(--text-primary)' : 'var(--text-secondary)'
                          }
                          fontSize={isExpanded ? '10' : '9'}
                          fontFamily="Inter, sans-serif"
                          pointerEvents="none"
                        >
                          {node.title.length > (isExpanded ? 20 : 12)
                            ? `${node.title.slice(0, isExpanded ? 19 : 11)}…`
                            : node.title}
                        </text>
                      )}
                    </g>
                  );
                })}
              </g>
            </svg>
          )}

          {hoveredNode && (
            <div className="pointer-events-none absolute right-2 bottom-2 left-2 flex items-center justify-between gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5">
              <div className="flex min-w-0 items-center gap-1.5">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      hoveredNode.hop === 0
                        ? '#6E7BF2'
                        : NODE_COLORS[hoveredNode.type],
                  }}
                />
                <span className="truncate text-[13px] font-medium text-[var(--text-primary)]">
                  {hoveredNode.title}
                </span>
              </div>
              <span className="shrink-0 tabular-nums text-[9px] uppercase tracking-wider text-[var(--text-secondary)]">
                {TYPE_LABELS[hoveredNode.type]} · {hoveredNode.hop}H
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
