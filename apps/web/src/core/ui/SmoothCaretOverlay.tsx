import { useEffect, useRef } from 'react';

interface CaretGeometry {
  x: number;
  y: number;
  height: number;
  color: string;
}

const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'email',
  'url',
  'tel',
  'password',
]);

const MIRROR_STYLE_PROPS = [
  'boxSizing',
  'fontFamily',
  'fontSize',
  'fontStyle',
  'fontVariant',
  'fontWeight',
  'letterSpacing',
  'lineHeight',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'textAlign',
  'textIndent',
  'textTransform',
  'wordSpacing',
  'tabSize',
] as const;

function isSupportedInput(el: Element | null): el is HTMLInputElement | HTMLTextAreaElement {
  if (!el) return false;
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement) {
    return (
      TEXT_INPUT_TYPES.has((el.type || 'text').toLowerCase()) &&
      !el.readOnly &&
      !el.disabled
    );
  }
  return false;
}

function getContentEditableRoot(el: Element | null): HTMLElement | null {
  if (!(el instanceof HTMLElement)) return null;
  if (el.isContentEditable) {
    return el.closest<HTMLElement>('[contenteditable="true"]') ?? el;
  }
  return null;
}

function measureInputCaret(
  el: HTMLInputElement | HTMLTextAreaElement,
  mirror: HTMLDivElement,
): CaretGeometry | null {
  const start = el.selectionStart;
  const end = el.selectionEnd;
  if (start === null || end === null || start !== end) return null;

  const rect = el.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return null;

  const style = window.getComputedStyle(el);
  const isTextarea = el instanceof HTMLTextAreaElement;

  for (const prop of MIRROR_STYLE_PROPS) {
    mirror.style[prop] = style[prop];
  }

  mirror.style.width = isTextarea ? `${el.clientWidth}px` : 'auto';
  mirror.style.whiteSpace = isTextarea ? 'pre-wrap' : 'pre';
  mirror.style.wordWrap = isTextarea ? 'break-word' : 'normal';
  mirror.style.overflowWrap = isTextarea ? 'break-word' : 'normal';

  mirror.textContent = el.value.slice(0, start);

  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.appendChild(marker);

  const fontSize = parseFloat(style.fontSize) || 14;
  const caretH = Math.max(12, Math.round(fontSize * 1.12));

  const x = rect.left + marker.offsetLeft - el.scrollLeft;

  let y: number;
  if (isTextarea) {
    const lineBoxH = marker.offsetHeight || fontSize * 1.25;
    y = rect.top + marker.offsetTop - el.scrollTop + (lineBoxH - caretH) * 0.5;
  } else {
    // Single-line <input> centers text vertically within its box
    const borderTop = parseFloat(style.borderTopWidth) || 0;
    const borderBottom = parseFloat(style.borderBottomWidth) || 0;
    const padTop = parseFloat(style.paddingTop) || 0;
    const padBottom = parseFloat(style.paddingBottom) || 0;
    const contentTop = rect.top + borderTop + padTop;
    const contentH = rect.height - borderTop - borderBottom - padTop - padBottom;
    y = contentTop + (contentH - caretH) * 0.5;
  }

  const padLeft = parseFloat(style.paddingLeft) || 0;
  const padRight = parseFloat(style.paddingRight) || 0;
  if (x < rect.left + padLeft - 2 || x > rect.right - padRight + 2) {
    return null;
  }
  if (y + caretH < rect.top - 2 || y > rect.bottom + 2) {
    return null;
  }

  return {
    x,
    y,
    height: caretH,
    color: style.color || 'var(--text-primary)',
  };
}

function measureContentEditableCaret(root: HTMLElement): CaretGeometry | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return null;

  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer)) return null;

  const anchorEl =
    range.startContainer instanceof HTMLElement
      ? range.startContainer
      : range.startContainer.parentElement ?? root;
  const anchorStyle = window.getComputedStyle(anchorEl);
  const fontSize = parseFloat(anchorStyle.fontSize) || 16;
  const caretH = Math.max(13, Math.round(fontSize * 1.12));

  let caretRect: DOMRect | null = null;
  const clientRects = range.getClientRects();
  if (clientRects.length > 0) {
    const candidate = clientRects[clientRects.length - 1];
    if (candidate && candidate.height > 0) {
      caretRect = candidate;
    }
  }

  if (!caretRect) {
    const bounding = range.getBoundingClientRect();
    if (bounding.height > 0) {
      caretRect = bounding;
    }
  }

  if (!caretRect) {
    const blockRect = anchorEl.getBoundingClientRect();
    const padLeft = parseFloat(anchorStyle.paddingLeft) || 0;
    const padTop = parseFloat(anchorStyle.paddingTop) || 0;
    const lineH = parseFloat(anchorStyle.lineHeight) || fontSize * 1.35;
    caretRect = new DOMRect(
      blockRect.left + padLeft,
      blockRect.top + padTop,
      0,
      lineH,
    );
  }

  const rootRect = root.getBoundingClientRect();
  if (
    caretRect.bottom < rootRect.top - 4 ||
    caretRect.top > rootRect.bottom + 4
  ) {
    return null;
  }

  const y = caretRect.top + (caretRect.height - caretH) * 0.5;

  return {
    x: caretRect.left,
    y,
    height: caretH,
    color: anchorStyle.color || 'var(--text-primary)',
  };
}

export function SmoothCaretOverlay() {
  const caretElRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const mirror = document.createElement('div');
    mirror.setAttribute('aria-hidden', 'true');
    mirror.style.position = 'fixed';
    mirror.style.top = '-9999px';
    mirror.style.left = '-9999px';
    mirror.style.visibility = 'hidden';
    mirror.style.pointerEvents = 'none';
    mirror.style.zIndex = '-1';
    document.body.appendChild(mirror);

    let activeEl: HTMLElement | null = null;
    let composing = false;
    let visible = false;
    let isActivelyTyping = false;
    let target: CaretGeometry = { x: 0, y: 0, height: 18, color: 'currentColor' };
    let current = { x: 0, y: 0, height: 18 };
    let lastElRect: { top: number; left: number; height: number } | null = null;
    let settleUntil = 0;
    let lastFrameTime = performance.now();
    let animRaf: number | null = null;
    let measureRaf: number | null = null;
    let settleRaf: number | null = null;
    let typingTimer: number | null = null;

    const setCaretVisible = (show: boolean) => {
      const el = caretElRef.current;
      if (!el) return;
      if (show) {
        el.style.display = 'block';
      } else {
        el.style.display = 'none';
      }
    };

    const clearActiveAttr = () => {
      if (activeEl) {
        activeEl.removeAttribute('data-smooth-caret');
        activeEl = null;
      }
      lastElRect = null;
      visible = false;
      setCaretVisible(false);
      if (animRaf !== null) {
        window.cancelAnimationFrame(animRaf);
        animRaf = null;
      }
      if (settleRaf !== null) {
        window.cancelAnimationFrame(settleRaf);
        settleRaf = null;
      }
    };

    const bumpTypingState = () => {
      isActivelyTyping = true;
      const el = caretElRef.current;
      if (el) el.classList.remove('aether-smooth-caret-idle');
      if (typingTimer !== null) window.clearTimeout(typingTimer);
      typingTimer = window.setTimeout(() => {
        isActivelyTyping = false;
        caretElRef.current?.classList.add('aether-smooth-caret-idle');
      }, 480);
    };

    const tickAnimation = (now: number) => {
      animRaf = null;
      if (!visible) return;
      const el = caretElRef.current;
      if (!el) return;

      const dt = Math.min(0.05, Math.max(0.004, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      // Faster responsiveness during active typing so the caret never trails behind new letters;
      // silky glide during cursor navigation/clicks.
      const rate = isActivelyTyping ? 46 : 24;
      const factor = 1 - Math.exp(-rate * dt);
      current.x += (target.x - current.x) * factor;
      current.y += (target.y - current.y) * factor;
      current.height += (target.height - current.height) * factor;

      const settled =
        Math.abs(target.x - current.x) < 0.08 &&
        Math.abs(target.y - current.y) < 0.08 &&
        Math.abs(target.height - current.height) < 0.08;

      if (settled) {
        current.x = target.x;
        current.y = target.y;
        current.height = target.height;
      }

      el.style.transform = `translate3d(${current.x.toFixed(2)}px, ${current.y.toFixed(2)}px, 0)`;
      el.style.height = `${current.height.toFixed(1)}px`;
      el.style.backgroundColor = target.color;

      if (!settled) {
        animRaf = window.requestAnimationFrame(tickAnimation);
      }
    };

    const startGlide = () => {
      if (animRaf !== null) {
        window.cancelAnimationFrame(animRaf);
        animRaf = null;
      }
      // Step immediately on the current frame so the caret moves alongside the typed glyph
      lastFrameTime = performance.now() - 16;
      tickAnimation(performance.now());
    };

    const measureNow = () => {
      measureRaf = null;
      if (composing) {
        clearActiveAttr();
        return;
      }

      const active = document.activeElement;
      if (!(active instanceof HTMLElement)) {
        clearActiveAttr();
        return;
      }

      let next: CaretGeometry | null = null;
      let targetEl: HTMLElement | null = null;

      if (isSupportedInput(active)) {
        targetEl = active;
        next = measureInputCaret(active, mirror);
      } else {
        const editableRoot = getContentEditableRoot(active);
        if (editableRoot) {
          targetEl = editableRoot;
          next = measureContentEditableCaret(editableRoot);
        }
      }

      if (!next || !targetEl) {
        clearActiveAttr();
        return;
      }

      const switchedTarget = activeEl !== targetEl;
      const rectNow = targetEl.getBoundingClientRect();
      const containerMoved =
        !switchedTarget &&
        lastElRect !== null &&
        (Math.abs(rectNow.top - lastElRect.top) > 0.1 ||
          Math.abs(rectNow.left - lastElRect.left) > 0.1 ||
          Math.abs(rectNow.height - lastElRect.height) > 0.1);

      if (switchedTarget) {
        if (activeEl) activeEl.removeAttribute('data-smooth-caret');
        targetEl.setAttribute('data-smooth-caret', 'on');
        activeEl = targetEl;
      }
      lastElRect = { top: rectNow.top, left: rectNow.left, height: rectNow.height };

      target = next;

      // Snap immediately when first focusing/entering an element or when its container is animating
      if (!visible || switchedTarget || containerMoved) {
        current = { x: next.x, y: next.y, height: next.height };
        visible = true;
        setCaretVisible(true);
        const el = caretElRef.current;
        if (el) {
          el.style.transform = `translate3d(${current.x.toFixed(2)}px, ${current.y.toFixed(2)}px, 0)`;
          el.style.height = `${current.height.toFixed(1)}px`;
          el.style.backgroundColor = target.color;
        }
      } else {
        startGlide();
      }
    };

    const runSettleTrack = () => {
      settleRaf = null;
      if (!activeEl) return;
      measureNow();
      if (performance.now() < settleUntil) {
        settleRaf = window.requestAnimationFrame(runSettleTrack);
      }
    };

    const scheduleMeasure = (markTyping = false, immediate = false) => {
      if (markTyping) bumpTypingState();
      if (immediate) {
        if (measureRaf !== null) {
          window.cancelAnimationFrame(measureRaf);
          measureRaf = null;
        }
        measureNow();
        return;
      }
      if (measureRaf !== null) return;
      measureRaf = window.requestAnimationFrame(measureNow);
    };

    const ensureSettleTrack = () => {
      settleUntil = Math.max(settleUntil, performance.now() + 450);
      if (settleRaf === null) {
        settleRaf = window.requestAnimationFrame(runSettleTrack);
      }
    };

    const onSelectionChange = () => {
      scheduleMeasure(false, true);
      if (document.activeElement && isSupportedInput(document.activeElement)) {
        ensureSettleTrack();
      }
    };
    const onInput = () => scheduleMeasure(true, true);
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.key.startsWith('Arrow') ||
        e.key === 'Home' ||
        e.key === 'End' ||
        e.key === 'Backspace' ||
        e.key === 'Delete' ||
        e.key.length === 1
      ) {
        scheduleMeasure(true, false);
      }
    };
    const onKeyUp = () => scheduleMeasure(false);
    const onMouseUp = () => scheduleMeasure(false);
    const onFocusIn = () => {
      scheduleMeasure(false, true);
      ensureSettleTrack();
    };
    const onFocusOut = () => clearActiveAttr();
    const onScroll = () => scheduleMeasure(false);
    const onResize = () => scheduleMeasure(false);
    const onCompositionStart = () => {
      composing = true;
      clearActiveAttr();
    };
    const onCompositionEnd = () => {
      composing = false;
      scheduleMeasure(true);
    };

    document.addEventListener('selectionchange', onSelectionChange);
    document.addEventListener('input', onInput, true);
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('keyup', onKeyUp, true);
    document.addEventListener('mouseup', onMouseUp, true);
    document.addEventListener('focusin', onFocusIn, true);
    document.addEventListener('focusout', onFocusOut, true);
    document.addEventListener('compositionstart', onCompositionStart, true);
    document.addEventListener('compositionend', onCompositionEnd, true);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);

    return () => {
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('input', onInput, true);
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('keyup', onKeyUp, true);
      document.removeEventListener('mouseup', onMouseUp, true);
      document.removeEventListener('focusin', onFocusIn, true);
      document.removeEventListener('focusout', onFocusOut, true);
      document.removeEventListener('compositionstart', onCompositionStart, true);
      document.removeEventListener('compositionend', onCompositionEnd, true);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);

      if (animRaf !== null) window.cancelAnimationFrame(animRaf);
      if (measureRaf !== null) window.cancelAnimationFrame(measureRaf);
      if (settleRaf !== null) window.cancelAnimationFrame(settleRaf);
      if (typingTimer !== null) window.clearTimeout(typingTimer);
      clearActiveAttr();
      mirror.remove();
    };
  }, []);

  return (
    <div
      ref={caretElRef}
      aria-hidden="true"
      style={{ display: 'none' }}
      className="aether-smooth-caret aether-smooth-caret-idle"
    />
  );
}
