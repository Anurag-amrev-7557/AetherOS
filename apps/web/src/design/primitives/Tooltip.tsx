import {
  cloneElement,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';

export type TooltipSide = 'top' | 'bottom' | 'left' | 'right';

interface TooltipContextValue {
  isWarm: () => boolean;
  markOpened: () => void;
  markClosed: () => void;
}

const TooltipContext = createContext<TooltipContextValue>({
  isWarm: () => false,
  markOpened: () => {},
  markClosed: () => {},
});

export function TooltipProvider({ children }: { children: ReactNode }) {
  const openCountRef = useRef(0);
  const lastClosedAtRef = useRef(0);

  const isWarm = useCallback(() => {
    if (openCountRef.current > 0) return true;
    return Date.now() - lastClosedAtRef.current < 320;
  }, []);

  const markOpened = useCallback(() => {
    openCountRef.current += 1;
  }, []);

  const markClosed = useCallback(() => {
    openCountRef.current = Math.max(0, openCountRef.current - 1);
    lastClosedAtRef.current = Date.now();
  }, []);

  return (
    <TooltipContext.Provider value={{ isWarm, markOpened, markClosed }}>
      {children}
    </TooltipContext.Provider>
  );
}

export interface TooltipProps {
  content: ReactNode;
  shortcut?: string | readonly string[];
  description?: string;
  side?: TooltipSide;
  delayMs?: number;
  disabled?: boolean;
  children: ReactElement<Record<string, unknown>>;
}

interface Coordinates {
  top: number;
  left: number;
  resolvedSide: TooltipSide;
}

const OFFSET_PX = 8;
const VIEWPORT_PADDING = 8;

function computePosition(
  triggerRect: DOMRect,
  tipRect: DOMRect,
  preferredSide: TooltipSide,
): Coordinates {
  const vw = window.innerWidth;
  const vh = window.innerHeight;

  let resolvedSide = preferredSide;
  if (
    preferredSide === 'top' &&
    triggerRect.top - tipRect.height - OFFSET_PX < VIEWPORT_PADDING
  ) {
    resolvedSide = 'bottom';
  } else if (
    preferredSide === 'bottom' &&
    triggerRect.bottom + tipRect.height + OFFSET_PX > vh - VIEWPORT_PADDING
  ) {
    resolvedSide = 'top';
  } else if (
    preferredSide === 'left' &&
    triggerRect.left - tipRect.width - OFFSET_PX < VIEWPORT_PADDING
  ) {
    resolvedSide = 'right';
  } else if (
    preferredSide === 'right' &&
    triggerRect.right + tipRect.width + OFFSET_PX > vw - VIEWPORT_PADDING
  ) {
    resolvedSide = 'left';
  }

  let top = 0;
  let left = 0;

  if (resolvedSide === 'top') {
    top = triggerRect.top - tipRect.height - OFFSET_PX;
    left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
  } else if (resolvedSide === 'bottom') {
    top = triggerRect.bottom + OFFSET_PX;
    left = triggerRect.left + triggerRect.width / 2 - tipRect.width / 2;
  } else if (resolvedSide === 'left') {
    top = triggerRect.top + triggerRect.height / 2 - tipRect.height / 2;
    left = triggerRect.left - tipRect.width - OFFSET_PX;
  } else {
    top = triggerRect.top + triggerRect.height / 2 - tipRect.height / 2;
    left = triggerRect.right + OFFSET_PX;
  }

  top = Math.max(
    VIEWPORT_PADDING,
    Math.min(vh - tipRect.height - VIEWPORT_PADDING, top),
  );
  left = Math.max(
    VIEWPORT_PADDING,
    Math.min(vw - tipRect.width - VIEWPORT_PADDING, left),
  );

  return { top, left, resolvedSide };
}

function getMotionOffset(side: TooltipSide): { x: number; y: number } {
  switch (side) {
    case 'top':
      return { x: 0, y: 4 };
    case 'bottom':
      return { x: 0, y: -4 };
    case 'left':
      return { x: 4, y: 0 };
    case 'right':
      return { x: -4, y: 0 };
  }
}

export function Tooltip({
  content,
  shortcut,
  description,
  side = 'bottom',
  delayMs = 520,
  disabled = false,
  children,
}: TooltipProps) {
  const tooltipId = useId();
  const shouldReduceMotion = useReducedMotion();
  const { isWarm, markOpened, markClosed } = useContext(TooltipContext);

  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const tipRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const wasOpenRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const show = useCallback(() => {
    if (disabled || !content) return;
    clearTimer();
    const wait = isWarm() ? 140 : delayMs;
    timerRef.current = window.setTimeout(() => {
      setOpen(true);
    }, wait);
  }, [clearTimer, content, delayMs, disabled, isWarm]);

  const hide = useCallback(() => {
    clearTimer();
    setOpen(false);
  }, [clearTimer]);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      wasOpenRef.current = true;
      markOpened();
    } else if (!open && wasOpenRef.current) {
      wasOpenRef.current = false;
      markClosed();
    }
  }, [open, markOpened, markClosed]);

  useEffect(() => {
    return () => {
      clearTimer();
      if (wasOpenRef.current) {
        markClosed();
      }
    };
  }, [clearTimer, markClosed]);

  useEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }

    const update = () => {
      if (!triggerRef.current || !tipRef.current) return;
      const triggerRect = triggerRef.current.getBoundingClientRect();
      const tipRect = tipRef.current.getBoundingClientRect();
      setCoords(computePosition(triggerRect, tipRect, side));
    };

    const rafId = window.requestAnimationFrame(update);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') hide();
    };
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', update);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', update);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, side, hide, content]);

  const shortcutKeys = shortcut
    ? Array.isArray(shortcut)
      ? shortcut
      : [shortcut]
    : null;

  const childProps = children.props;
  const mergedTrigger = cloneElement(children, {
    ref: (node: HTMLElement | null) => {
      triggerRef.current = node;
      const childRef = (children as unknown as { ref?: unknown }).ref;
      if (typeof childRef === 'function') {
        (childRef as (n: HTMLElement | null) => void)(node);
      } else if (childRef && typeof childRef === 'object' && 'current' in childRef) {
        (childRef as { current: HTMLElement | null }).current = node;
      }
    },
    'aria-describedby': open ? tooltipId : childProps['aria-describedby'],
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
      show();
      if (typeof childProps.onMouseEnter === 'function') {
        (childProps.onMouseEnter as (ev: React.MouseEvent<HTMLElement>) => void)(e);
      }
    },
    onMouseLeave: (e: React.MouseEvent<HTMLElement>) => {
      hide();
      if (typeof childProps.onMouseLeave === 'function') {
        (childProps.onMouseLeave as (ev: React.MouseEvent<HTMLElement>) => void)(e);
      }
    },
    onFocus: (e: React.FocusEvent<HTMLElement>) => {
      show();
      if (typeof childProps.onFocus === 'function') {
        (childProps.onFocus as (ev: React.FocusEvent<HTMLElement>) => void)(e);
      }
    },
    onBlur: (e: React.FocusEvent<HTMLElement>) => {
      hide();
      if (typeof childProps.onBlur === 'function') {
        (childProps.onBlur as (ev: React.FocusEvent<HTMLElement>) => void)(e);
      }
    },
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      hide();
      if (typeof childProps.onPointerDown === 'function') {
        (childProps.onPointerDown as (ev: React.PointerEvent<HTMLElement>) => void)(e);
      }
    },
  });

  const motionOffset = getMotionOffset(coords?.resolvedSide ?? side);

  return (
    <>
      {mergedTrigger}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && content && (
              <motion.div
                ref={tipRef}
                id={tooltipId}
                role="tooltip"
                initial={
                  shouldReduceMotion
                    ? false
                    : {
                        opacity: 0,
                        scale: 0.96,
                        x: motionOffset.x,
                        y: motionOffset.y,
                      }
                }
                animate={{
                  opacity: coords ? 1 : 0,
                  scale: 1,
                  x: 0,
                  y: 0,
                  transition: shouldReduceMotion
                    ? { duration: 0 }
                    : { duration: 0.14, ease: [0.16, 1, 0.3, 1] },
                }}
                exit={
                  shouldReduceMotion
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        scale: 0.97,
                        transition: { duration: 0.1, ease: 'easeIn' },
                      }
                }
                style={{
                  position: 'fixed',
                  top: coords?.top ?? -9999,
                  left: coords?.left ?? -9999,
                  boxShadow: 'var(--shadow-menu)',
                  pointerEvents: 'none',
                }}
                className="z-[90] max-w-[260px] rounded-[10px] border border-white/10 bg-[#1f1f1f] px-3 py-1.5 text-[#f4f4f6] select-none dark:bg-[#2a2a2a]"
              >
                <div className="flex items-center gap-2 text-[12.5px] font-medium leading-snug">
                  <span>{content}</span>
                  {shortcutKeys && shortcutKeys.length > 0 && (
                    <span className="inline-flex items-center gap-0.5">
                      {shortcutKeys.map((k, idx) => (
                        <kbd
                          key={`${k}-${idx}`}
                          className="rounded-[10px] border border-white/15 bg-white/10 px-1 py-0.5 font-mono text-[10.5px] font-medium leading-none text-white/80"
                        >
                          {k}
                        </kbd>
                      ))}
                    </span>
                  )}
                </div>
                {description && (
                  <p className="mt-0.5 text-[11.5px] leading-snug text-white/65">
                    {description}
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body,
        )}
    </>
  );
}
