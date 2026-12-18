import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  ImagePlus,
  Maximize2,
  MessageSquareText,
  Moon,
  RotateCw,
  SlidersHorizontal,
  Trash2,
  WrapText,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { getBlobUrl, saveBlob } from '@/core/storage';
import { LOCAL_USER_ID } from '@/core/config/identity';
import { Tooltip } from '@/design/primitives';
import { computeSmartMenuPosition } from '@/core/ui/popoverPosition';

type ImageAlign = 'left' | 'center' | 'right';
type ImageWrap = 'block' | 'wrap-left' | 'wrap-right';
type ImageRadius = 'none' | 'md' | 'lg';
type ImageFrame = 'none' | 'hairline' | 'shadow' | 'polaroid';
type ImageAspect = 'auto' | '16:9' | '4:3' | '1:1';
type ActivePopover = 'layout' | 'style' | null;

const RADIUS_CLASS_MAP: Record<ImageRadius, string> = {
  none: 'rounded-[2px]',
  md: 'rounded-[10px]',
  lg: 'rounded-[20px]',
};

const FRAME_CLASS_MAP: Record<ImageFrame, string> = {
  none: 'border-transparent bg-transparent',
  hairline: 'border-[var(--border-hairline)] bg-[var(--bg-subtle)]',
  shadow:
    'border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[0_12px_32px_rgba(15,15,15,0.12)]',
  polaroid:
    'border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 pb-4 shadow-[0_10px_28px_rgba(15,15,15,0.1)]',
};

const ASPECT_CLASS_MAP: Record<ImageAspect, string> = {
  auto: 'max-h-[560px] object-contain',
  '16:9': 'aspect-video object-cover',
  '4:3': 'aspect-[4/3] object-cover',
  '1:1': 'aspect-square object-cover',
};

export function OpfsImageView({
  node,
  selected,
  updateAttributes,
  deleteNode,
  extension,
  editor,
  getPos,
}: NodeViewProps) {
  const userId = (extension.options.userId as string | undefined) ?? LOCAL_USER_ID;
  const rawSrc = String(node.attrs.src ?? '');
  const alt = String(node.attrs.alt ?? '');
  const align = (node.attrs.align as ImageAlign | undefined) ?? 'center';
  const wrap = (node.attrs.wrap as ImageWrap | undefined) ?? 'block';
  const radius = (node.attrs.radius as ImageRadius | undefined) ?? 'md';
  const frame = (node.attrs.frame as ImageFrame | undefined) ?? 'hairline';
  const aspect = (node.attrs.aspect as ImageAspect | undefined) ?? 'auto';
  const rotation = typeof node.attrs.rotation === 'number' ? node.attrs.rotation : 0;
  const dimDark = Boolean(node.attrs.dimDark);
  const storedWidth =
    typeof node.attrs.widthPercent === 'number' ? node.attrs.widthPercent : 100;
  const storedCaption = String(node.attrs.caption ?? '');

  const [resolvedUrl, setResolvedUrl] = useState<string>(() =>
    rawSrc.startsWith('opfs://') ? '' : rawSrc,
  );
  const [isResizing, setIsResizing] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const [activePopover, setActivePopover] = useState<ActivePopover>(null);
  const [toolbarPos, setToolbarPos] = useState<{
    top: number;
    left: number;
    placeBelow: boolean;
  } | null>(null);
  const [showCaptionInput, setShowCaptionInput] = useState(storedCaption.length > 0);
  const [captionDraft, setCaptionDraft] = useState(storedCaption);
  const [altDraft, setAltDraft] = useState(alt);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [message, setMessage] = useState('');
  const imageRef = useRef<HTMLImageElement>(null);
  const [copiedImage, setCopiedImage] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxZoom, setLightboxZoom] = useState(1);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const widthBoxRef = useRef<HTMLDivElement | null>(null);
  const toolbarPortalRef = useRef<HTMLDivElement | null>(null);
  const popoverPortalRef = useRef<HTMLDivElement | null>(null);
  const badgeRef = useRef<HTMLDivElement | null>(null);
  const hoverCloseTimerRef = useRef<number | null>(null);
  const captionInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);

  const isToolbarVisible =
    !isResizing && (selected || isHovered || activePopover !== null);

  const syncToolbarPosition = useCallback(() => {
    const box = widthBoxRef.current;
    if (!box) return;
    const rect = box.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    const toolbarWidth = toolbarPortalRef.current?.offsetWidth || 300;
    const placeBelow = rect.top < 116;
    const top = placeBelow
      ? Math.min(rect.bottom + 8, window.innerHeight - 52)
      : Math.max(58, rect.top - 44);
    const centeredLeft = rect.left + rect.width / 2 - toolbarWidth / 2;
    const left = Math.min(
      Math.max(12, centeredLeft),
      Math.max(12, window.innerWidth - toolbarWidth - 12),
    );
    setToolbarPos({ top, left, placeBelow });
  }, []);

  useLayoutEffect(() => {
    if (!isToolbarVisible) return;
    syncToolbarPosition();
  }, [isToolbarVisible, syncToolbarPosition, storedWidth, align, wrap]);

  useEffect(() => {
    if (!isToolbarVisible) return;
    window.addEventListener('scroll', syncToolbarPosition, true);
    window.addEventListener('resize', syncToolbarPosition);
    return () => {
      window.removeEventListener('scroll', syncToolbarPosition, true);
      window.removeEventListener('resize', syncToolbarPosition);
    };
  }, [isToolbarVisible, syncToolbarPosition]);

  const handleHoverEnter = () => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
      hoverCloseTimerRef.current = null;
    }
    setIsHovered(true);
  };

  const handleHoverLeave = () => {
    if (hoverCloseTimerRef.current !== null) {
      window.clearTimeout(hoverCloseTimerRef.current);
    }
    hoverCloseTimerRef.current = window.setTimeout(() => {
      setIsHovered(false);
    }, 170);
  };

  const isFloated = wrap !== 'block';
  const clampedWidth = isFloated ? Math.min(storedWidth, 72) : storedWidth;

  const getFloatHostEl = useCallback((): HTMLElement | null => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return null;
    const parent = wrapper.parentElement;
    if (parent && !parent.classList.contains('ProseMirror')) {
      return parent;
    }
    return wrapper;
  }, []);

  useEffect(() => {
    const floatEl = getFloatHostEl();
    if (!floatEl) return;
    if (isFloated) {
      floatEl.style.float = wrap === 'wrap-left' ? 'left' : 'right';
      floatEl.style.width = `${clampedWidth}%`;
      floatEl.style.maxWidth = '72%';
      floatEl.style.margin =
        wrap === 'wrap-left' ? '4px 22px 12px 0' : '4px 0 12px 22px';
      floatEl.style.clear = wrap === 'wrap-left' ? 'left' : 'right';
    } else {
      floatEl.style.float = '';
      floatEl.style.width = '';
      floatEl.style.maxWidth = '';
      floatEl.style.margin = '';
      floatEl.style.clear = '';
    }
    return () => {
      floatEl.style.float = '';
      floatEl.style.width = '';
      floatEl.style.maxWidth = '';
      floatEl.style.margin = '';
      floatEl.style.clear = '';
    };
  }, [getFloatHostEl, isFloated, clampedWidth, wrap]);

  const applyWrapMode = useCallback(
    (nextWrap: ImageWrap) => {
      const nextWidth =
        nextWrap === 'block'
          ? storedWidth
          : storedWidth > 65
            ? 42
            : storedWidth;

      if (nextWrap !== 'block' && typeof getPos === 'function') {
        const pos = getPos();
        if (typeof pos === 'number') {
          const { doc } = editor.state;
          const $pos = doc.resolve(pos);
          if ($pos.depth === 0) {
            const idx = $pos.index(0);
            const hasNextContent =
              idx + 1 < doc.childCount &&
              doc.child(idx + 1).textContent.trim().length > 0;
            const prevNode = idx > 0 ? doc.child(idx - 1) : null;
            const isPrevTextBlock =
              prevNode !== null &&
              prevNode.textContent.trim().length > 0 &&
              ['paragraph', 'bulletList', 'orderedList', 'taskList', 'blockquote'].includes(
                prevNode.type.name,
              );

            if (!hasNextContent && isPrevTextBlock && prevNode) {
              const prevStart = pos - prevNode.nodeSize;
              const updatedImage = node.type.create(
                { ...node.attrs, wrap: nextWrap, widthPercent: nextWidth },
                node.content,
                node.marks,
              );
              const tr = editor.state.tr;
              tr.replaceWith(prevStart, pos + node.nodeSize, [
                updatedImage,
                prevNode,
              ]);
              editor.view.dispatch(tr);
              return;
            }
          }
        }
      }

      updateAttributes({ wrap: nextWrap, widthPercent: nextWidth });
    },
    [editor, getPos, node, storedWidth, updateAttributes],
  );

  useEffect(() => {
    setCaptionDraft(storedCaption);
    if (storedCaption.length > 0) {
      setShowCaptionInput(true);
    }
  }, [storedCaption]);

  useEffect(() => {
    setAltDraft(alt);
  }, [alt]);

  useEffect(() => {
    setFailed(false);
    setMessage('');
    if (!rawSrc) {
      setFailed(true);
      setResolvedUrl('');
      return;
    }
    if (!rawSrc.startsWith('opfs://')) {
      setResolvedUrl(rawSrc);
      return;
    }
    let cancelled = false;
    const key = rawSrc.slice('opfs://'.length);
    setResolvedUrl('');
    void getBlobUrl(key, userId).catch(() => null).then((url) => {
      if (cancelled) return;
      if (url) setResolvedUrl(url);
      else setFailed(true);
    });
    return () => {
      cancelled = true;
    };
  }, [rawSrc, userId, attempt]);

  useEffect(() => {
    if (!lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxOpen(false);
      } else if (e.key === '+' || e.key === '=') {
        setLightboxZoom((z) => Math.min(2.5, Math.round((z + 0.25) * 100) / 100));
      } else if (e.key === '-') {
        setLightboxZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100));
      } else if (e.key === '0') {
        setLightboxZoom(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxOpen]);

  useEffect(() => {
    if (!activePopover) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      const inWrapper = wrapperRef.current?.contains(target);
      const inToolbar = toolbarPortalRef.current?.contains(target);
      const inPopover = popoverPortalRef.current?.contains(target);
      if (!inWrapper && !inToolbar && !inPopover) {
        setActivePopover(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePopover(null);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [activePopover]);

  // Space opens Lightbox when the image node is selected
  useEffect(() => {
    if (!selected || lightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        setLightboxZoom(1);
        setLightboxOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selected, lightboxOpen]);

  const startResize = useCallback(
    (side: 'left' | 'right', startEvent: React.MouseEvent) => {
      startEvent.preventDefault();
      startEvent.stopPropagation();

      const floatHost = getFloatHostEl();
      const targetEl = isFloated ? floatHost : widthBoxRef.current;
      const parentEl = isFloated
        ? floatHost?.parentElement
        : wrapperRef.current;
      if (!targetEl || !parentEl) return;

      const parentWidth = parentEl.getBoundingClientRect().width;
      if (!parentWidth) return;

      const startX = startEvent.clientX;
      const startWidthPct = storedWidth;
      let latestPct = startWidthPct;
      let rafId: number | null = null;
      setIsResizing(true);
      setActivePopover(null);

      const prevUserSelect = document.body.style.userSelect;
      const prevCursor = document.body.style.cursor;
      document.body.style.userSelect = 'none';
      document.body.style.cursor = 'ew-resize';

      const handleMove = (moveEvent: MouseEvent) => {
        const deltaX = moveEvent.clientX - startX;
        const multiplier = wrap === 'block' && align === 'center' ? 2 : 1;
        const signedDelta =
          side === 'right' ? deltaX * multiplier : -deltaX * multiplier;
        const nextPct = Math.round(
          Math.min(
            wrap === 'block' ? 100 : 72,
            Math.max(18, startWidthPct + (signedDelta / parentWidth) * 100),
          ),
        );
        latestPct = nextPct;
        if (rafId === null) {
          rafId = window.requestAnimationFrame(() => {
            rafId = null;
            targetEl.style.width = `${latestPct}%`;
            if (badgeRef.current) {
              badgeRef.current.textContent = `${latestPct}%`;
            }
          });
        }
      };

      const handleUp = () => {
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
        }
        window.removeEventListener('mousemove', handleMove);
        window.removeEventListener('mouseup', handleUp);
        document.body.style.userSelect = prevUserSelect;
        document.body.style.cursor = prevCursor;
        setIsResizing(false);
        updateAttributes({ widthPercent: latestPct });
      };

      window.addEventListener('mousemove', handleMove);
      window.addEventListener('mouseup', handleUp);
    },
    [align, getFloatHostEl, isFloated, storedWidth, updateAttributes, wrap],
  );

  const handleCopyImage = async () => {
    const img = imageRef.current;
    if (!img) return;
    setMessage('');
    try {
      // Convert to PNG, the clipboard format supported across browsers.
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas unavailable');
      context.drawImage(img, 0, 0);
      const png = new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('PNG encoding failed')), 'image/png'),
      );
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
      setCopiedImage(true);
      window.setTimeout(() => setCopiedImage(false), 1600);
    } catch {
      setMessage('Could not copy this image. Try downloading it.');
    }
  };

  const handleReplaceImage = async (file: File) => {
    try {
      const key = await saveBlob(file, userId);
      updateAttributes({ src: 'opfs://' + key, alt: file.name || alt });
      setAttempt(n => n + 1);
    } catch {
      setMessage('Could not save the replacement. Your original image is unchanged.');
    }
  };

  const ActiveWrapIcon =
    wrap === 'block' ? AlignJustify : WrapText;

  const popoverCoords =
    toolbarPos && activePopover
      ? computeSmartMenuPosition(
          toolbarPos.left + (activePopover === 'style' ? 72 : 0),
          toolbarPos.top + 42,
          activePopover === 'layout' ? 236 : 264,
          activePopover === 'layout' ? 210 : 290,
        )
      : null;

  return (
    <NodeViewWrapper
      ref={wrapperRef}
      data-image-wrap={wrap}
      className={
        isFloated
          ? 'relative z-[2] w-full'
          : `my-3 flex w-full flex-col ${
              align === 'left'
                ? 'items-start'
                : align === 'right'
                  ? 'items-end'
                  : 'items-center'
            }`
      }
    >
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleReplaceImage(file);
          e.target.value = '';
        }}
      />
      {message && <span role="status" className="text-xs">{message}</span>}
      <div
        ref={widthBoxRef}
        onMouseEnter={handleHoverEnter}
        onMouseLeave={handleHoverLeave}
        className={`group relative max-w-full ${
          isResizing
            ? 'select-none transition-none'
            : 'transition-[width] duration-150 ease-out'
        }`}
        style={{ width: isFloated ? '100%' : `${clampedWidth}%` }}
      >
        <div
          className={`relative w-full overflow-hidden border ${RADIUS_CLASS_MAP[radius]} ${FRAME_CLASS_MAP[frame]} ${
            selected || isResizing
              ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/20'
              : ''
          }`}
        >
          {failed ? (
            <div className="flex h-28 items-center justify-center gap-3 text-sm">
              Image unavailable
              <button type="button" onClick={() => setAttempt(n => n + 1)}>Retry</button>
              <button type="button" onClick={() => replaceInputRef.current?.click()}>Replace</button>
            </div>
          ) : resolvedUrl ? (
            <img
              ref={imageRef}
              onError={() => setFailed(true)}
              src={resolvedUrl}
              alt={alt}
              onDoubleClick={() => {
                setLightboxZoom(1);
                setLightboxOpen(true);
              }}
              draggable={false}
              style={
                rotation
                  ? { transform: `rotate(${rotation}deg)` }
                  : undefined
              }
              className={`block w-full transition-transform duration-200 ${ASPECT_CLASS_MAP[aspect]} ${
                frame === 'polaroid' ? 'rounded-[6px]' : ''
              } ${dimDark ? 'dark:brightness-[0.86] dark:contrast-[1.04]' : ''}`}
            />
          ) : (
            <div className="flex h-40 w-full items-center justify-center text-[13px] text-[var(--text-muted)]">
              Loading image…
            </div>
          )}

          {/* Left resize handle */}
          <button
            type="button"
            contentEditable={false}
            aria-label="Resize image left"
            onMouseDown={(e) => startResize('left', e)}
            className={`absolute top-1/2 left-1.5 z-10 h-10 w-1.5 -translate-y-1/2 cursor-ew-resize rounded-full border border-white/50 bg-black/50 transition-opacity duration-150 ${
              selected || isResizing
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100'
            }`}
          />

          {/* Right resize handle */}
          <button
            type="button"
            contentEditable={false}
            aria-label="Resize image right"
            onMouseDown={(e) => startResize('right', e)}
            className={`absolute top-1/2 right-1.5 z-10 h-10 w-1.5 -translate-y-1/2 cursor-ew-resize rounded-full border border-white/50 bg-black/50 transition-opacity duration-150 ${
              selected || isResizing
                ? 'opacity-100'
                : 'opacity-0 group-hover:opacity-100'
            }`}
          />

          {/* Live width percentage badge while resizing */}
          {isResizing && (
            <div
              ref={badgeRef}
              className="pointer-events-none absolute bottom-2 right-2 rounded-[6px] bg-black/75 px-1.5 py-0.5 font-mono text-[11px] font-medium text-white"
            >
              {clampedWidth}%
            </div>
          )}
        </div>
      </div>

      {/* Portaled Smart-Positioned Floating Toolbar */}
      {isToolbarVisible &&
        toolbarPos &&
        typeof document !== 'undefined' &&
        createPortal(
          <>
            <div
              ref={toolbarPortalRef}
              contentEditable={false}
              onMouseEnter={handleHoverEnter}
              onMouseLeave={handleHoverLeave}
              style={{
                top: `${toolbarPos.top}px`,
                left: `${toolbarPos.left}px`,
                boxShadow: 'var(--shadow-popover)',
              }}
              className="fixed z-[80] flex items-center gap-0.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 text-[var(--text-secondary)]"
            >
              <Tooltip content="Layout & Size" side="top">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    setActivePopover((prev) =>
                      prev === 'layout' ? null : 'layout',
                    )
                  }
                  aria-label="Layout and size"
                  className={`flex h-7 items-center gap-1 rounded-[8px] px-2 text-[12px] font-medium hover:bg-[var(--bg-hover)] ${
                    activePopover === 'layout'
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : ''
                  }`}
                >
                  <ActiveWrapIcon
                    className={`h-3.5 w-3.5 ${
                      wrap === 'wrap-right' ? '-scale-x-100' : ''
                    }`}
                  />
                  <span>Layout</span>
                  <ChevronDown className="h-3 w-3 opacity-60" />
                </button>
              </Tooltip>

              <Tooltip content="Style & Frame" side="top">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    setActivePopover((prev) =>
                      prev === 'style' ? null : 'style',
                    )
                  }
                  aria-label="Style and frame"
                  className={`flex h-7 items-center gap-1 rounded-[8px] px-2 text-[12px] font-medium hover:bg-[var(--bg-hover)] ${
                    activePopover === 'style'
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : ''
                  }`}
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>Style</span>
                </button>
              </Tooltip>

              <span className="mx-0.5 h-4 w-px bg-[var(--border-hairline)]" />

              <Tooltip content="Caption" side="top">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setShowCaptionInput(true);
                    window.requestAnimationFrame(() =>
                      captionInputRef.current?.focus(),
                    );
                  }}
                  aria-label="Caption"
                  className={`flex h-7 w-7 items-center justify-center rounded-[8px] hover:bg-[var(--bg-hover)] ${
                    showCaptionInput
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : ''
                  }`}
                >
                  <MessageSquareText className="h-4 w-4" />
                </button>
              </Tooltip>

              <Tooltip content={copiedImage ? 'Copied' : 'Copy image'} side="top">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    void handleCopyImage();
                  }}
                  aria-label="Copy image"
                  className="flex h-7 w-7 items-center justify-center rounded-[8px] hover:bg-[var(--bg-hover)]"
                >
                  {copiedImage ? (
                    <Check className="h-4 w-4 text-emerald-500" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </Tooltip>

              <Tooltip content="Zoom (Space)" side="top">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setLightboxZoom(1);
                    setLightboxOpen(true);
                  }}
                  aria-label="Zoom"
                  className="flex h-7 w-7 items-center justify-center rounded-[8px] hover:bg-[var(--bg-hover)]"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
              </Tooltip>

              <Tooltip content="Remove image" side="top">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={deleteNode}
                  aria-label="Remove image"
                  className="flex h-7 w-7 items-center justify-center rounded-[8px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-red-500"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </Tooltip>
            </div>

            {/* Layout Popover */}
            {activePopover === 'layout' && popoverCoords && (
              <div
                ref={popoverPortalRef}
                contentEditable={false}
                onMouseEnter={handleHoverEnter}
                onMouseLeave={handleHoverLeave}
                onMouseDown={(e) => e.stopPropagation()}
                style={{
                  top: `${popoverCoords.top}px`,
                  left: `${popoverCoords.left}px`,
                  boxShadow: 'var(--shadow-popover)',
                }}
                className="fixed z-[85] w-[236px] rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-[12px] text-[var(--text-primary)]"
              >
                <div className="mb-2.5">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Text Wrapping
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'block', label: 'Break', icon: AlignJustify },
                        { id: 'wrap-left', label: 'Wrap R', icon: WrapText },
                        { id: 'wrap-right', label: 'Wrap L', icon: WrapText },
                      ] as const
                    ).map((opt) => {
                      const Icon = opt.icon;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => applyWrapMode(opt.id)}
                          className={`flex h-7 items-center justify-center gap-1 rounded-[8px] border text-[11px] font-medium ${
                            wrap === opt.id
                              ? 'border-[var(--accent-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                              : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          <Icon
                            className={`h-3.5 w-3.5 ${
                              opt.id === 'wrap-right' ? '-scale-x-100' : ''
                            }`}
                          />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {wrap === 'block' && (
                  <div className="mb-2.5">
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                      Alignment
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'left', label: 'Left', icon: AlignLeft },
                          { id: 'center', label: 'Center', icon: AlignCenter },
                          { id: 'right', label: 'Right', icon: AlignRight },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateAttributes({ align: opt.id })}
                            className={`flex h-7 items-center justify-center gap-1 rounded-[8px] border text-[11px] font-medium ${
                              align === opt.id
                                ? 'border-[var(--accent-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                                : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                            }`}
                          >
                            <Icon className="h-3.5 w-3.5" />
                            <span>{opt.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Size
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[25, 50, 75, 100].map((pct) => {
                      const effective = isFloated && pct > 72 ? 65 : pct;
                      const active = Math.abs(clampedWidth - effective) <= 2;
                      return (
                        <button
                          key={pct}
                          type="button"
                          onClick={() =>
                            updateAttributes({ widthPercent: effective })
                          }
                          className={`h-6 rounded-[7px] border text-[11px] font-medium ${
                            active
                              ? 'border-[var(--accent-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                              : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                          }`}
                        >
                          {effective}%
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Style Popover */}
            {activePopover === 'style' && popoverCoords && (
              <div
                ref={popoverPortalRef}
                contentEditable={false}
                onMouseEnter={handleHoverEnter}
                onMouseLeave={handleHoverLeave}
                onMouseDown={(e) => e.stopPropagation()}
                style={{
                  top: `${popoverCoords.top}px`,
                  left: `${popoverCoords.left}px`,
                  boxShadow: 'var(--shadow-popover)',
                }}
                className="fixed z-[85] w-[264px] rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-[12px] text-[var(--text-primary)]"
              >
                <div className="mb-2.5">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Aspect Ratio
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['auto', '16:9', '4:3', '1:1'] as const).map((ratio) => (
                      <button
                        key={ratio}
                        type="button"
                        onClick={() => updateAttributes({ aspect: ratio })}
                        className={`h-6 rounded-[7px] border text-[11px] font-medium capitalize ${
                          aspect === ratio
                            ? 'border-[var(--accent-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        {ratio}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mb-2.5">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Frame & Corners
                  </div>
                  <div className="mb-1.5 grid grid-cols-4 gap-1">
                    {(
                      [
                        { id: 'none', label: 'None' },
                        { id: 'hairline', label: 'Line' },
                        { id: 'shadow', label: 'Float' },
                        { id: 'polaroid', label: 'Card' },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => updateAttributes({ frame: f.id })}
                        className={`h-6 rounded-[7px] border text-[11px] font-medium ${
                          frame === f.id
                            ? 'border-[var(--accent-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'none', label: 'Sharp' },
                        { id: 'md', label: 'Rounded' },
                        { id: 'lg', label: 'Soft' },
                      ] as const
                    ).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => updateAttributes({ radius: r.id })}
                        className={`h-6 rounded-[7px] border text-[11px] font-medium ${
                          radius === r.id
                            ? 'border-[var(--accent-primary)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                            : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                        }`}
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={dimDark}
                  onClick={() => updateAttributes({ dimDark: !dimDark })}
                  className="mb-2.5 flex h-7 w-full items-center justify-between rounded-[8px] border border-[var(--border-hairline)] px-2 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                >
                  <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <Moon className="h-3.5 w-3.5" />
                    <span>Dim in dark mode</span>
                  </span>
                  <span
                    className={`h-4 w-7 rounded-full p-0.5 transition-colors ${
                      dimDark ? 'bg-[var(--accent-primary)]' : 'bg-[var(--bg-active)]'
                    }`}
                  >
                    <span
                      className={`block h-3 w-3 rounded-full bg-white transition-transform ${
                        dimDark ? 'translate-x-3' : 'translate-x-0'
                      }`}
                    />
                  </span>
                </button>

                <div className="mb-2">
                  <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-[var(--text-muted)]">
                    Alt Text
                  </div>
                  <input
                    type="text"
                    value={altDraft}
                    placeholder="Describe this image…"
                    onChange={(e) => {
                      const next = e.target.value;
                      setAltDraft(next);
                      updateAttributes({ alt: next });
                    }}
                    className="h-7 w-full rounded-[8px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 text-[11px] text-[var(--text-primary)] focus:outline-none"
                  />
                </div>

                <div className="flex items-center gap-1.5 border-t border-[var(--border-hairline)] pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateAttributes({ rotation: (rotation + 90) % 360 })
                    }
                    className="flex flex-1 items-center justify-center gap-1 rounded-[8px] border border-[var(--border-hairline)] py-1 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                  >
                    <RotateCw className="h-3 w-3" />
                    Rotate 90°
                  </button>
                  <button
                    type="button"
                    onClick={() => replaceInputRef.current?.click()}
                    className="flex flex-1 items-center justify-center gap-1 rounded-[8px] border border-[var(--border-hairline)] py-1 text-[11px] font-medium hover:bg-[var(--bg-hover)]"
                  >
                    <ImagePlus className="h-3 w-3" />
                    Replace
                  </button>
                </div>

              </div>
            )}
          </>,
          document.body,
        )}

      {/* Optional inline caption */}
      {showCaptionInput && (
        <div
          style={{ width: isFloated ? '100%' : `${clampedWidth}%` }}
          className="mt-1.5 max-w-full"
        >
          <input
            ref={captionInputRef}
            type="text"
            value={captionDraft}
            placeholder="Write a caption…"
            onChange={(e) => {
              const next = e.target.value;
              setCaptionDraft(next);
              updateAttributes({ caption: next });
            }}
            onBlur={() => {
              if (!captionDraft.trim()) {
                setShowCaptionInput(false);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'Escape') {
                e.currentTarget.blur();
              }
            }}
            className={`w-full rounded-[6px] bg-transparent px-1 py-0.5 text-[13px] text-[var(--text-secondary)] placeholder:text-[var(--text-muted)] focus:outline-none ${
              isFloated || align === 'left'
                ? 'text-left'
                : align === 'right'
                  ? 'text-right'
                  : 'text-center'
            }`}
          />
        </div>
      )}

      {/* Interactive Fullscreen Lightbox */}
      {lightboxOpen &&
        resolvedUrl &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            onClick={() => setLightboxOpen(false)}
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/85 p-6"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative flex max-h-[92vh] max-w-[94vw] flex-col items-center gap-3"
            >
              <div className="flex items-center gap-1.5 rounded-[12px] border border-white/15 bg-black/60 p-1 text-white">
                <button
                  type="button"
                  onClick={() =>
                    setLightboxZoom((z) =>
                      Math.max(0.5, Math.round((z - 0.25) * 100) / 100),
                    )
                  }
                  aria-label="Zoom out"
                  className="flex h-7 w-7 items-center justify-center rounded-[8px] hover:bg-white/15"
                >
                  <ZoomOut className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setLightboxZoom(1)}
                  className="min-w-[44px] rounded-[8px] px-1.5 py-1 font-mono text-[11px] hover:bg-white/15"
                >
                  {Math.round(lightboxZoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setLightboxZoom((z) =>
                      Math.min(2.5, Math.round((z + 0.25) * 100) / 100),
                    )
                  }
                  aria-label="Zoom in"
                  className="flex h-7 w-7 items-center justify-center rounded-[8px] hover:bg-white/15"
                >
                  <ZoomIn className="h-3.5 w-3.5" />
                </button>
                <span className="mx-0.5 h-4 w-px bg-white/15" />
                <button
                  type="button"
                  onClick={() =>
                    updateAttributes({ rotation: (rotation + 90) % 360 })
                  }
                  aria-label="Rotate 90°"
                  className="flex h-7 w-7 items-center justify-center rounded-[8px] hover:bg-white/15"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void handleCopyImage();
                  }}
                  aria-label="Copy image"
                  className="flex h-7 w-7 items-center justify-center rounded-[8px] hover:bg-white/15"
                >
                  {copiedImage ? (
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                </button>
                <a
                  href={resolvedUrl}
                  download={alt || 'screenshot.png'}
                  className="inline-flex h-7 items-center gap-1 rounded-[8px] px-2.5 text-[11.5px] font-medium hover:bg-white/15"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </a>
                <button
                  type="button"
                  onClick={() => setLightboxOpen(false)}
                  aria-label="Close preview"
                  className="flex h-7 w-7 items-center justify-center rounded-[8px] hover:bg-white/15"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="max-h-[80vh] max-w-[90vw] overflow-auto rounded-[12px]">
                <img
                  src={resolvedUrl}
                  alt={alt}
                  style={{
                    transform: `${
                      rotation ? `rotate(${rotation}deg) ` : ''
                    }scale(${lightboxZoom})`,
                    transformOrigin: 'center center',
                  }}
                  className="max-h-[78vh] max-w-[88vw] rounded-[12px] object-contain shadow-2xl transition-transform duration-150"
                />
              </div>
              {message && <span role="status" className="text-xs text-white">{message}</span>}
              {captionDraft && (
                <p className="text-[13px] text-white/85">{captionDraft}</p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </NodeViewWrapper>
  );
}
