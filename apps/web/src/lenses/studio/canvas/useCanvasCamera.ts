import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import {
  computeVisibleWorldBounds,
  type CameraState,
  type WorldBounds,
} from './spatialCulling';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 2.5;
const GRID_SPACING_PX = 24;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export interface UseCanvasCameraOptions {
  canvasId: string;
  initialCamera: CameraState;
  containerRef: RefObject<HTMLDivElement | null>;
  worldRef: RefObject<HTMLDivElement | null>;
  onCommitCamera: (camera: CameraState) => void;
  onZoomToFitRef?: RefObject<(() => void) | null>;
}

export function useCanvasCamera({
  canvasId,
  initialCamera,
  containerRef,
  worldRef,
  onCommitCamera,
}: UseCanvasCameraOptions) {
  const cameraRef = useRef<CameraState>({
    x: initialCamera.x,
    y: initialCamera.y,
    zoom: clampZoom(initialCamera.zoom),
  });
  const rafRef = useRef<number | null>(null);
  const commitTimerRef = useRef<number | null>(null);
  const spacePressedRef = useRef(false);
  const [zoomPercent, setZoomPercent] = useState(() =>
    Math.round(clampZoom(initialCamera.zoom) * 100),
  );
  const [visibleBounds, setVisibleBounds] = useState<WorldBounds>(() =>
    computeVisibleWorldBounds(cameraRef.current, 1440, 900),
  );

  const syncDomAndBounds = useCallback(() => {
    const cam = cameraRef.current;
    const worldEl = worldRef.current;
    const containerEl = containerRef.current;

    if (worldEl) {
      worldEl.style.transform = `translate3d(${cam.x}px, ${cam.y}px, 0) scale(${cam.zoom})`;
    }

    if (containerEl) {
      const scaledGrid = GRID_SPACING_PX * cam.zoom;
      containerEl.style.backgroundSize = `${scaledGrid}px ${scaledGrid}px`;
      containerEl.style.backgroundPosition = `${cam.x}px ${cam.y}px`;
      const bounds = computeVisibleWorldBounds(
        cam,
        containerEl.clientWidth || 1280,
        containerEl.clientHeight || 800,
      );
      setVisibleBounds(bounds);
    }

    setZoomPercent(Math.round(cam.zoom * 100));
  }, [containerRef, worldRef]);

  const scheduleApply = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      syncDomAndBounds();
    });

    if (commitTimerRef.current !== null) {
      window.clearTimeout(commitTimerRef.current);
    }
    commitTimerRef.current = window.setTimeout(() => {
      onCommitCamera({ ...cameraRef.current });
    }, 400);
  }, [syncDomAndBounds, onCommitCamera]);

  // Reset camera when switching canvas boards
  useEffect(() => {
    cameraRef.current = {
      x: initialCamera.x,
      y: initialCamera.y,
      zoom: clampZoom(initialCamera.zoom),
    };
    syncDomAndBounds();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasId]);

  useEffect(() => {
    const handleResize = () => syncDomAndBounds();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, [syncDomAndBounds]);

  // Spacebar tracking for Space+Drag panning
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        const target = event.target as HTMLElement | null;
        const isInput =
          target?.tagName === 'INPUT' ||
          target?.tagName === 'TEXTAREA' ||
          target?.isContentEditable;
        if (!isInput) {
          spacePressedRef.current = true;
        }
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === 'Space') {
        spacePressedRef.current = false;
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  // Wheel pan + Ctrl/Cmd+Wheel cursor-anchored zoom
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const cam = cameraRef.current;

      if (event.ctrlKey || event.metaKey) {
        const rect = container.getBoundingClientRect();
        const cursorX = event.clientX - rect.left;
        const cursorY = event.clientY - rect.top;

        const zoomFactor = Math.exp(-event.deltaY * 0.0025);
        const nextZoom = clampZoom(cam.zoom * zoomFactor);
        const scaleRatio = nextZoom / cam.zoom;

        cameraRef.current = {
          x: cursorX - (cursorX - cam.x) * scaleRatio,
          y: cursorY - (cursorY - cam.y) * scaleRatio,
          zoom: nextZoom,
        };
      } else {
        cameraRef.current = {
          x: cam.x - event.deltaX,
          y: cam.y - event.deltaY,
          zoom: cam.zoom,
        };
      }

      scheduleApply();
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => container.removeEventListener('wheel', handleWheel);
  }, [containerRef, scheduleApply]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
      if (commitTimerRef.current !== null) window.clearTimeout(commitTimerRef.current);
      onCommitCamera({ ...cameraRef.current });
    };
  }, [onCommitCamera]);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } => {
      const rect = containerRef.current?.getBoundingClientRect();
      const offsetX = rect ? clientX - rect.left : clientX;
      const offsetY = rect ? clientY - rect.top : clientY;
      const cam = cameraRef.current;
      return {
        x: (offsetX - cam.x) / cam.zoom,
        y: (offsetY - cam.y) / cam.zoom,
      };
    },
    [containerRef],
  );

  const panBy = useCallback(
    (dx: number, dy: number) => {
      const cam = cameraRef.current;
      cameraRef.current = {
        x: cam.x + dx,
        y: cam.y + dy,
        zoom: cam.zoom,
      };
      scheduleApply();
    },
    [scheduleApply],
  );

  const fitBoxes = useCallback(
    (
      boxes: readonly { x: number; y: number; width: number; height: number }[],
    ) => {
      const container = containerRef.current;
      if (!container || boxes.length === 0) {
        cameraRef.current = { x: 0, y: 0, zoom: 1 };
        scheduleApply();
        return;
      }

      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (const box of boxes) {
        minX = Math.min(minX, box.x);
        minY = Math.min(minY, box.y);
        maxX = Math.max(maxX, box.x + box.width);
        maxY = Math.max(maxY, box.y + box.height);
      }

      const padding = 80;
      const contentW = Math.max(1, maxX - minX);
      const contentH = Math.max(1, maxY - minY);
      const vw = container.clientWidth || 1280;
      const vh = container.clientHeight || 800;

      const zoom = clampZoom(
        Math.min((vw - padding * 2) / contentW, (vh - padding * 2) / contentH, 1.25),
      );

      const centerX = minX + contentW / 2;
      const centerY = minY + contentH / 2;

      cameraRef.current = {
        x: vw / 2 - centerX * zoom,
        y: vh / 2 - centerY * zoom,
        zoom,
      };
      scheduleApply();
    },
    [containerRef, scheduleApply],
  );

  return {
    cameraRef,
    visibleBounds,
    zoomPercent,
    spacePressedRef,
    screenToWorld,
    panBy,
    fitBoxes,
  };
}
