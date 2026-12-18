import type {
  GraphObjectType,
  NeighborhoodEdge,
  NeighborhoodNode,
} from '@/core/graph';

export interface SimNode {
  id: string;
  type: GraphObjectType;
  title: string;
  hop: 0 | 1 | 2;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number | null;
  fy: number | null;
  radius: number;
}

export interface SimLink {
  id: string;
  source: SimNode;
  target: SimNode;
  relationType: string;
}

export interface SimulationConfig {
  width: number;
  height: number;
  onTick: (nodes: SimNode[], links: SimLink[]) => void;
}

export class LocalForceSimulation {
  private nodes: SimNode[] = [];
  private links: SimLink[] = [];
  private width: number;
  private height: number;
  private readonly onTick: (nodes: SimNode[], links: SimLink[]) => void;

  private alpha = 1;
  private alphaTarget = 0;
  private readonly alphaDecay = 0.045;
  private readonly velocityDecay = 0.62;
  private rafId: number | null = null;
  private isDestroyed = false;

  constructor(config: SimulationConfig) {
    this.width = config.width;
    this.height = config.height;
    this.onTick = config.onTick;
  }

  setData(rawNodes: NeighborhoodNode[], rawEdges: NeighborhoodEdge[]): void {
    const cx = this.width / 2;
    const cy = this.height / 2;
    const prevById = new Map(this.nodes.map((n) => [n.id, n]));

    const oneHopNodes = rawNodes.filter((n) => n.hop === 1);
    const twoHopNodes = rawNodes.filter((n) => n.hop === 2);

    const oneHopAngles = new Map<string, number>();
    oneHopNodes.forEach((n, idx) => {
      const angle =
        (idx / Math.max(1, oneHopNodes.length)) * Math.PI * 2 - Math.PI / 2;
      oneHopAngles.set(n.id, angle);
    });

    const ring1Radius = Math.min(this.width, this.height) * 0.27;
    const ring2Radius = Math.min(this.width, this.height) * 0.44;

    this.nodes = rawNodes.map((raw) => {
      const existing = prevById.get(raw.id);
      const radius = raw.hop === 0 ? 8 : raw.hop === 1 ? 6 : 4.5;

      if (raw.hop === 0) {
        return {
          ...raw,
          x: cx,
          y: cy,
          vx: 0,
          vy: 0,
          fx: cx,
          fy: cy,
          radius,
        };
      }

      if (existing) {
        return {
          ...existing,
          title: raw.title,
          type: raw.type,
          hop: raw.hop,
          radius,
        };
      }

      if (raw.hop === 1) {
        const angle = oneHopAngles.get(raw.id) ?? 0;
        return {
          ...raw,
          x: cx + Math.cos(angle) * ring1Radius,
          y: cy + Math.sin(angle) * ring1Radius,
          vx: 0,
          vy: 0,
          fx: null,
          fy: null,
          radius,
        };
      }

      const twoHopIdx = twoHopNodes.findIndex((n) => n.id === raw.id);
      const angle =
        (twoHopIdx / Math.max(1, twoHopNodes.length)) * Math.PI * 2 + 0.35;
      return {
        ...raw,
        x: cx + Math.cos(angle) * ring2Radius,
        y: cy + Math.sin(angle) * ring2Radius,
        vx: 0,
        vy: 0,
        fx: null,
        fy: null,
        radius,
      };
    });

    const nodeById = new Map(this.nodes.map((n) => [n.id, n]));
    this.links = rawEdges
      .map((e) => {
        const source = nodeById.get(e.source);
        const target = nodeById.get(e.target);
        if (!source || !target) return null;
        return {
          id: e.id,
          source,
          target,
          relationType: e.relationType,
        };
      })
      .filter((l): l is SimLink => l !== null);

    this.reheat(0.85);
  }

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    const centerNode = this.nodes.find((n) => n.hop === 0);
    if (centerNode) {
      centerNode.fx = width / 2;
      centerNode.fy = height / 2;
      centerNode.x = width / 2;
      centerNode.y = height / 2;
    }
    this.reheat(0.35);
  }

  reheat(alpha = 0.5): void {
    this.alpha = Math.max(this.alpha, alpha);
    this.startLoop();
  }

  setAlphaTarget(target: number): void {
    this.alphaTarget = target;
    if (target > 0) this.startLoop();
  }

  pinNode(nodeId: string, x: number, y: number): void {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (!node) return;
    node.fx = x;
    node.fy = y;
    node.x = x;
    node.y = y;
  }

  releaseNode(nodeId: string): void {
    const node = this.nodes.find((n) => n.id === nodeId);
    if (!node || node.hop === 0) return;
    node.fx = null;
    node.fy = null;
  }

  getNodes(): SimNode[] {
    return this.nodes;
  }

  getLinks(): SimLink[] {
    return this.links;
  }

  private startLoop(): void {
    if (this.rafId !== null || this.isDestroyed) return;
    const step = () => {
      if (this.isDestroyed) return;
      this.tick();
      this.onTick(this.nodes, this.links);

      if (this.alpha > 0.004 || this.alphaTarget > 0) {
        this.rafId = window.requestAnimationFrame(step);
      } else {
        this.rafId = null;
      }
    };
    this.rafId = window.requestAnimationFrame(step);
  }

  private tick(): void {
    this.alpha += (this.alphaTarget - this.alpha) * this.alphaDecay;

    const cx = this.width / 2;
    const cy = this.height / 2;
    const ring1Target = Math.min(this.width, this.height) * 0.27;
    const ring2Target = Math.min(this.width, this.height) * 0.44;
    const count = this.nodes.length;

    // 1. Pairwise Coulomb repulsion
    const repulsionStrength = 420;
    for (let i = 0; i < count; i++) {
      const a = this.nodes[i];
      if (!a) continue;
      for (let j = i + 1; j < count; j++) {
        const b = this.nodes[j];
        if (!b) continue;
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 1) {
          dx = (Math.random() - 0.5) * 2;
          dy = (Math.random() - 0.5) * 2;
          distSq = dx * dx + dy * dy;
        }
        const dist = Math.sqrt(distSq);
        const force = (repulsionStrength * this.alpha) / distSq;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;

        a.vx -= fx;
        a.vy -= fy;
        b.vx += fx;
        b.vy += fy;
      }
    }

    // 2. Hooke spring attraction along edges
    for (const link of this.links) {
      const { source, target } = link;
      const dx = target.x - source.x;
      const dy = target.y - source.y;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const idealLength =
        source.hop === 0 || target.hop === 0
          ? ring1Target
          : ring2Target - ring1Target;
      const displacement = dist - idealLength;
      const springForce = displacement * 0.045 * this.alpha;

      const fx = (dx / dist) * springForce;
      const fy = (dy / dist) * springForce;

      source.vx += fx;
      source.vy += fy;
      target.vx -= fx;
      target.vy -= fy;
    }

    // 3. Radial hop-shell centering + velocity integration + viewport clamping
    const padX = 24;
    const padY = 20;

    for (const node of this.nodes) {
      if (node.fx !== null && node.fy !== null) {
        node.x = node.fx;
        node.y = node.fy;
        node.vx = 0;
        node.vy = 0;
        continue;
      }

      const dx = node.x - cx;
      const dy = node.y - cy;
      const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy));
      const targetRadius = node.hop === 1 ? ring1Target : ring2Target;
      const radialPull = (targetRadius - dist) * 0.035 * this.alpha;

      node.vx += (dx / dist) * radialPull;
      node.vy += (dy / dist) * radialPull;

      node.vx *= this.velocityDecay;
      node.vy *= this.velocityDecay;

      node.x = Math.max(padX, Math.min(this.width - padX, node.x + node.vx));
      node.y = Math.max(padY, Math.min(this.height - padY, node.y + node.vy));
    }
  }

  destroy(): void {
    this.isDestroyed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
