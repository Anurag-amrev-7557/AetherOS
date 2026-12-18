import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type {
  CanvasAnchor,
  CanvasNodeMetadata,
  TypedAetherEdge,
  TypedAetherObject,
} from '@aether/shared';
import { Maximize2, Plus, Search } from 'lucide-react';
import {
  useEdges,
  useEdgesByRelation,
  useObjectMutations,
  useObjects,
} from '@/core/db';
import { Badge, KbdShortcut } from '@/design/primitives';
import { CanvasNodeCard } from './CanvasNodeCard';
import { ConnectorLayer, type RubberBandState } from './ConnectorLayer';
import { filterVisibleNodes, type CameraState } from './spatialCulling';
import { useCanvasCamera } from './useCanvasCamera';

export interface SpatialCanvasProps {
  canvas: TypedAetherObject<'canvas'>;
  onOpenDocument: (noteId: string) => void;
}

export function SpatialCanvas({ canvas, onOpenDocument }: SpatialCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const worldRef = useRef<HTMLDivElement | null>(null);

  const { data: outgoingEdges } = useEdges(canvas.id, 'outgoing');
  const { data: allLinks } = useEdgesByRelation('canvas_link');
  const { data: allObjects } = useObjects();
  const {
    createObject,
    updateObject,
    createEdge,
    updateEdgeMetadata,
    deleteEdge,
  } = useObjectMutations();

  const [selectedNodeEdgeId, setSelectedNodeEdgeId] = useState<string | null>(
    null,
  );
  const [selectedObjectId, setSelectedObjectId] = useState<string | null>(null);
  const [selectedLinkId, setSelectedLinkId] = useState<string | null>(null);
  const [rubberBand, setRubberBand] = useState<RubberBandState | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState('');

  const handleCommitCamera = useCallback(
    (cam: CameraState) => {
      void updateObject({
        id: canvas.id,
        type: 'canvas',
        properties: {
          viewportX: cam.x,
          viewportY: cam.y,
          zoom: cam.zoom,
        },
      });
    },
    [canvas.id, updateObject],
  );

  const {
    cameraRef,
    visibleBounds,
    zoomPercent,
    spacePressedRef,
    screenToWorld,
    panBy,
    fitBoxes,
  } = useCanvasCamera({
    canvasId: canvas.id,
    initialCamera: {
      x: canvas.properties.viewportX,
      y: canvas.properties.viewportY,
      zoom: canvas.properties.zoom,
    },
    containerRef,
    worldRef,
    onCommitCamera: handleCommitCamera,
  });

  const canvasNodeEdges = useMemo(
    () =>
      outgoingEdges.filter(
        (edge): edge is TypedAetherEdge<'canvas_node'> =>
          edge.relation_type === 'canvas_node',
      ),
    [outgoingEdges],
  );

  const canvasLinks = useMemo(
    () => allLinks.filter((link) => link.metadata.canvasId === canvas.id),
    [allLinks, canvas.id],
  );

  const objectById = useMemo(() => {
    const map = new Map<string, TypedAetherObject>();
    for (const obj of allObjects) {
      map.set(obj.id, obj);
    }
    return map;
  }, [allObjects]);

  const nodeBoxByObjectId = useMemo(() => {
    const map = new Map<string, CanvasNodeMetadata>();
    for (const edge of canvasNodeEdges) {
      map.set(edge.target_id, edge.metadata);
    }
    return map;
  }, [canvasNodeEdges]);

  const visibleNodeEdges = useMemo(
    () => filterVisibleNodes(canvasNodeEdges, visibleBounds),
    [canvasNodeEdges, visibleBounds],
  );

  const handleFitAll = useCallback(() => {
    fitBoxes(canvasNodeEdges.map((edge) => edge.metadata));
  }, [canvasNodeEdges, fitBoxes]);

  // Keyboard shortcuts: Shift+1 zoom-to-fit, Enter open selected note, Delete/Backspace remove selected link
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable;
      if (isInput) return;

      if (event.shiftKey && (event.key === '1' || event.code === 'Digit1')) {
        event.preventDefault();
        handleFitAll();
        return;
      }

      if (event.key === 'Enter' && selectedObjectId) {
        const obj = objectById.get(selectedObjectId);
        if (obj?.type === 'note') {
          event.preventDefault();
          onOpenDocument(obj.id);
        }
        return;
      }

      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        selectedLinkId
      ) {
        event.preventDefault();
        void deleteEdge(selectedLinkId);
        setSelectedLinkId(null);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    handleFitAll,
    selectedObjectId,
    selectedLinkId,
    objectById,
    onOpenDocument,
    deleteEdge,
  ]);

  const handleBackgroundPointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
  ) => {
    setSelectedNodeEdgeId(null);
    setSelectedObjectId(null);
    setSelectedLinkId(null);
    setPickerOpen(false);

    const isPanGesture =
      event.button === 1 || (event.button === 0 && spacePressedRef.current);
    if (!isPanGesture && event.button !== 0) return;

    // Allow panning with middle-click, Space+Drag, or dragging empty canvas background
    let lastX = event.clientX;
    let lastY = event.clientY;

    const handleMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - lastX;
      const dy = moveEvent.clientY - lastY;
      lastX = moveEvent.clientX;
      lastY = moveEvent.clientY;
      panBy(dx, dy);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handleBackgroundDoubleClick = async (
    event: ReactMouseEvent<HTMLDivElement>,
  ) => {
    const target = event.target as HTMLElement;
    if (target.closest('[data-canvas-node-id]')) return;

    const worldPos = screenToWorld(event.clientX, event.clientY);
    const createdNote = await createObject({
      type: 'note',
      title: 'Canvas Note',
      content: '',
      properties: { icon: 'file-text', wordCount: 0 },
    });

    const maxZ = canvasNodeEdges.reduce(
      (acc, edge) => Math.max(acc, edge.metadata.zIndex),
      0,
    );

    const edge = await createEdge({
      sourceId: canvas.id,
      targetId: createdNote.id,
      relationType: 'canvas_node',
      metadata: {
        x: Math.round(worldPos.x - 140),
        y: Math.round(worldPos.y - 90),
        width: 280,
        height: 180,
        zIndex: maxZ + 1,
      },
    });

    setSelectedNodeEdgeId(edge.id);
    setSelectedObjectId(createdNote.id);
  };

  const handleStartLinkDrag = (
    sourceObjectId: string,
    anchor: CanvasAnchor,
    clientX: number,
    clientY: number,
  ) => {
    const startWorld = screenToWorld(clientX, clientY);
    setRubberBand({
      sourceObjectId,
      sourceAnchor: anchor,
      cursorX: startWorld.x,
      cursorY: startWorld.y,
    });

    const handleMove = (moveEvent: PointerEvent) => {
      const pos = screenToWorld(moveEvent.clientX, moveEvent.clientY);
      setRubberBand({
        sourceObjectId,
        sourceAnchor: anchor,
        cursorX: pos.x,
        cursorY: pos.y,
      });
    };

    const handleUp = (upEvent: PointerEvent) => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      setRubberBand(null);

      const el = document.elementFromPoint(upEvent.clientX, upEvent.clientY);
      const nodeEl = el?.closest('[data-canvas-node-id]') as HTMLElement | null;
      const targetObjectId = nodeEl?.dataset.canvasNodeId;
      if (!targetObjectId || targetObjectId === sourceObjectId) {
        return;
      }

      const anchorAttr = (el as HTMLElement | null)?.dataset.anchor as
        | CanvasAnchor
        | undefined;

      void createEdge({
        sourceId: sourceObjectId,
        targetId: targetObjectId,
        relationType: 'canvas_link',
        metadata: {
          canvasId: canvas.id,
          sourceAnchor: anchor,
          targetAnchor: anchorAttr ?? 'left',
        },
      });
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const handlePlaceExistingObject = async (obj: TypedAetherObject) => {
    setPickerOpen(false);
    setPickerQuery('');

    if (nodeBoxByObjectId.has(obj.id)) {
      return;
    }

    const container = containerRef.current;
    const centerWorld = screenToWorld(
      (container?.getBoundingClientRect().left ?? 0) +
        (container?.clientWidth ?? 800) / 2,
      (container?.getBoundingClientRect().top ?? 0) +
        (container?.clientHeight ?? 600) / 2,
    );

    const maxZ = canvasNodeEdges.reduce(
      (acc, edge) => Math.max(acc, edge.metadata.zIndex),
      0,
    );

    const edge = await createEdge({
      sourceId: canvas.id,
      targetId: obj.id,
      relationType: 'canvas_node',
      metadata: {
        x: Math.round(centerWorld.x - 140),
        y: Math.round(centerWorld.y - 90),
        width: 280,
        height: 180,
        zIndex: maxZ + 1,
      },
    });

    setSelectedNodeEdgeId(edge.id);
    setSelectedObjectId(obj.id);
  };

  const placeableObjects = useMemo(() => {
    const allowed = new Set(['note', 'shelf_item', 'task', 'person', 'highlight']);
    const q = pickerQuery.trim().toLowerCase();
    return allObjects.filter((obj) => {
      if (!allowed.has(obj.type)) return false;
      if (nodeBoxByObjectId.has(obj.id)) return false;
      if (!q) return true;
      return (
        obj.title.toLowerCase().includes(q) ||
        obj.type.toLowerCase().includes(q)
      );
    });
  }, [allObjects, nodeBoxByObjectId, pickerQuery]);

  return (
    <div
      ref={containerRef}
      onPointerDown={handleBackgroundPointerDown}
      onDoubleClick={(e) => {
        void handleBackgroundDoubleClick(e);
      }}
      style={{
        backgroundColor: 'var(--bg-canvas)',
        backgroundImage: 'radial-gradient(circle, var(--border-strong) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }}
      className="relative h-full w-full overflow-hidden select-none"
    >
      {/* Top-right floating Place Object action */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute top-4 right-4 z-30 flex items-center gap-2"
      >
        <div className="relative">
          <button
            type="button"
            onClick={() => setPickerOpen((prev) => !prev)}
            className="inline-flex h-8 items-center gap-1.5 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>Place Object</span>
          </button>

          {pickerOpen && (
            <div className="absolute top-10 right-0 z-40 w-72 overflow-hidden rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] shadow-2xl">
              <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] px-3 py-2">
                <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  type="text"
                  value={pickerQuery}
                  onChange={(e) => setPickerQuery(e.target.value)}
                  placeholder="Filter notes, shelf, tasks…"
                  className="w-full bg-transparent text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              </div>
              <div className="flex max-h-60 flex-col gap-0.5 overflow-y-auto p-1.5">
                {placeableObjects.length === 0 ? (
                  <p className="py-4 text-center text-xs text-[var(--text-muted)]">
                    No available objects to place.
                  </p>
                ) : (
                  placeableObjects.slice(0, 15).map((obj) => (
                    <button
                      key={obj.id}
                      type="button"
                      onClick={() => {
                        void handlePlaceExistingObject(obj);
                      }}
                      className="flex items-center justify-between rounded-[10px] px-2.5 py-2 text-left text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                    >
                      <span className="truncate font-medium">
                        {obj.title || 'Untitled'}
                      </span>
                      <Badge tone="neutral" className="ml-2 shrink-0 text-[13px]">
                        {obj.type}
                      </Badge>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* GPU-composited World Layer */}
      <div
        ref={worldRef}
        style={{
          transformOrigin: '0 0',
          willChange: 'transform',
        }}
        className="absolute top-0 left-0 h-0 w-0"
      >
        <ConnectorLayer
          links={canvasLinks}
          nodeBoxByObjectId={nodeBoxByObjectId}
          selectedLinkId={selectedLinkId}
          rubberBand={rubberBand}
          onSelectLink={(linkId) => {
            setSelectedLinkId(linkId);
            setSelectedNodeEdgeId(null);
            setSelectedObjectId(null);
          }}
        />

        {visibleNodeEdges.map((edge) => {
          const obj = objectById.get(edge.target_id);
          if (!obj) return null;

          return (
            <CanvasNodeCard
              key={edge.id}
              edgeId={edge.id}
              object={obj}
              metadata={edge.metadata}
              zoom={cameraRef.current.zoom}
              selected={edge.id === selectedNodeEdgeId}
              onSelect={(edgeId, objId) => {
                setSelectedNodeEdgeId(edgeId);
                setSelectedObjectId(objId);
                setSelectedLinkId(null);
              }}
              onUpdateGeometry={(edgeId, nextMeta) => {
                void updateEdgeMetadata(edgeId, 'canvas_node', nextMeta);
              }}
              onRemoveFromCanvas={(edgeId) => {
                void deleteEdge(edgeId);
              }}
              onOpenDocument={onOpenDocument}
              onStartLinkDrag={handleStartLinkDrag}
            />
          );
        })}
      </div>

      {/* Bottom-left camera HUD */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-4 left-4 z-30 flex items-center gap-2 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
      >
        <span className="tabular-nums text-[var(--text-primary)]">{zoomPercent}%</span>
        <span className="text-[var(--text-muted)]">·</span>
        <span className="tabular-nums text-[13px]">
          {visibleNodeEdges.length}/{canvasNodeEdges.length} nodes
        </span>
        <span className="text-[var(--text-muted)]">·</span>
        <button
          type="button"
          onClick={handleFitAll}
          className="inline-flex items-center gap-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <Maximize2 className="h-3 w-3" />
          <span>Fit</span>
          <KbdShortcut keys={['⇧', '1']} />
        </button>
      </div>
    </div>
  );
}
