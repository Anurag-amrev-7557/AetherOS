export interface SmartMenuCoords {
  top: number;
  left: number;
  flippedVertical: boolean;
  flippedHorizontal: boolean;
}

/**
 * Computes viewport-safe fixed coordinates for a floating menu or nested flyout,
 * automatically flipping upward or leftward when near viewport boundaries.
 */
export function computeSmartMenuPosition(
  anchorX: number,
  anchorY: number,
  menuWidth: number,
  menuHeight: number,
  padding = 12,
): SmartMenuCoords {
  if (typeof window === 'undefined') {
    return {
      top: anchorY,
      left: anchorX,
      flippedVertical: false,
      flippedHorizontal: false,
    };
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const flippedVertical = anchorY + menuHeight + padding > vh;
  const top = flippedVertical
    ? Math.max(padding, anchorY - menuHeight - 8)
    : Math.max(padding, anchorY);

  const flippedHorizontal = anchorX + menuWidth + padding > vw;
  const left = flippedHorizontal
    ? Math.max(padding, vw - menuWidth - padding)
    : Math.max(padding, anchorX);

  return { top, left, flippedVertical, flippedHorizontal };
}

/**
 * Computes viewport-safe fixed coordinates for a cascading 2nd/3rd-level flyout
 * anchored beside a parent menu item, flipping horizontally to the left side when
 * space on the right is insufficient and clamping vertically inside the viewport.
 */
export function computeFlyoutPosition(
  itemRect: { top: number; left: number; right: number; bottom: number },
  flyoutWidth: number,
  flyoutHeight: number,
  gap = 6,
  padding = 12,
): SmartMenuCoords {
  if (typeof window === 'undefined') {
    return {
      top: itemRect.top - 4,
      left: itemRect.right + gap,
      flippedVertical: false,
      flippedHorizontal: false,
    };
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;

  const fitsRight = itemRect.right + gap + flyoutWidth + padding <= vw;
  const fitsLeft = itemRect.left - gap - flyoutWidth >= padding;
  const flippedHorizontal = !fitsRight && fitsLeft;

  const left = fitsRight
    ? itemRect.right + gap
    : fitsLeft
      ? itemRect.left - gap - flyoutWidth
      : Math.max(padding, Math.min(vw - flyoutWidth - padding, itemRect.right + gap));

  const preferredTop = itemRect.top - 4;
  const flippedVertical = preferredTop + flyoutHeight + padding > vh;
  const top = flippedVertical
    ? Math.max(padding, vh - flyoutHeight - padding)
    : Math.max(padding, preferredTop);

  return { top, left, flippedVertical, flippedHorizontal };
}
