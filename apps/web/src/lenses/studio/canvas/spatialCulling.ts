import type { CanvasNodeMetadata } from '@aether/shared';

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface WorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export const DEFAULT_OVERSCAN_PX = 250;

export function computeVisibleWorldBounds(
  camera: CameraState,
  viewportWidth: number,
  viewportHeight: number,
  overscanPx: number = DEFAULT_OVERSCAN_PX,
): WorldBounds {
  const safeZoom = Math.max(camera.zoom, 0.05);
  const minX = (-camera.x - overscanPx) / safeZoom;
  const minY = (-camera.y - overscanPx) / safeZoom;
  const maxX = (viewportWidth - camera.x + overscanPx) / safeZoom;
  const maxY = (viewportHeight - camera.y + overscanPx) / safeZoom;

  return { minX, minY, maxX, maxY };
}

export function isBoxInBounds(
  box: Pick<CanvasNodeMetadata, 'x' | 'y' | 'width' | 'height'>,
  bounds: WorldBounds,
): boolean {
  return (
    box.x + box.width >= bounds.minX &&
    box.x <= bounds.maxX &&
    box.y + box.height >= bounds.minY &&
    box.y <= bounds.maxY
  );
}

export function filterVisibleNodes<
  T extends { metadata: CanvasNodeMetadata },
>(nodes: readonly T[], bounds: WorldBounds): T[] {
  return nodes.filter((node) => isBoxInBounds(node.metadata, bounds));
}
