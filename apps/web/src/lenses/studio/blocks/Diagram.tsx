import dagre, { type GraphEdge, type Node } from '@dagrejs/dagre';
import { useId, useMemo } from 'react';

function draw(source: string, direction: string) {
  if (source.length > 4000 || source.split(/-+>|→|\n/).length > 100) return null;
  const graph = new dagre.graphlib.Graph();
  graph.setGraph({
    rankdir: direction === 'LR' ? 'LR' : 'TB',
    marginx: 10,
    marginy: 10,
    ranksep: 36,
    nodesep: 24,
  });
  const labels = new Map<string, string>();
  for (const line of source.split('\n')) {
    let previous = '';
    for (const label of line
      .split(/-+>|→/)
      .map((s) => s.trim())
      .filter(Boolean)) {
      const id = labels.get(label) ?? 'step' + labels.size;
      labels.set(label, id);
      graph.setNode(id, {
        label,
        width: Math.min(260, Math.max(104, label.length * 10 + 24)),
        height: 44,
      });
      if (previous) graph.setEdge(previous, id, {});
      previous = id;
    }
  }
  if (labels.size) dagre.layout(graph);
  return graph;
}

export default function Diagram({ source, direction }: { source: string; direction: string }) {
  const arrow = useId();
  const graph = useMemo(() => draw(source, direction), [source, direction]);
  if (!graph) return <p role="alert">Use up to 100 steps and 4,000 characters per chart.</p>;
  if (!graph.nodeCount()) return null;
  return (
    <div className="mt-2 max-h-[60vh] overflow-auto">
      <svg
        role="img"
        aria-label={source}
        className="mx-auto max-w-none"
        width={graph.graph().width}
        height={graph.graph().height}
      >
        <defs>
          <marker id={arrow} orient="auto" markerWidth="7" markerHeight="7" refX="7" refY="3.5">
            <path d="M0 0L7 3.5L0 7Z" fill="var(--text-secondary)" />
          </marker>
        </defs>
        {graph.edges().map((edge) => (
          <polyline
            key={edge.v + edge.w}
            points={(graph.edge(edge) as GraphEdge).points
              .map((p) => p.x + ',' + p.y)
              .join(' ')}
            stroke="var(--text-secondary)"
            strokeWidth="1.5"
            fill="none"
            markerEnd={'url(#' + arrow + ')'}
          />
        ))}
        {graph.nodes().map((id) => {
          const { x, y, width, height, label } = graph.node(id) as Node;
          return (
            <g key={id}>
              <rect
                x={x - width / 2}
                y={y - height / 2}
                width={width}
                height={height}
                rx="10"
                fill="var(--bg-active)"
                stroke="var(--accent-primary)"
              />
              <text
                x={x}
                y={y}
                dominantBaseline="central"
                textAnchor="middle"
                fontSize="13"
                fill="currentColor"
              >
                <title>{label}</title>
                {label && label.length > 26 ? label.slice(0, 25) + '…' : label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
