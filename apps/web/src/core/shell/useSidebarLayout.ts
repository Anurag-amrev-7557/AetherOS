import { useEffect, useState } from 'react';

const SIDEBAR_WIDTH_KEY = 'aether-sidebar-width';
const RAIL_COLLAPSED_KEY = 'aether-rail-collapsed';

export interface SidebarLayoutState {
  collapsed: boolean;
  width: number;
  isResizing: boolean;
  setCollapsed: (value: boolean | ((previous: boolean) => boolean)) => void;
  setWidth: (value: number) => void;
  setIsResizing: (value: boolean) => void;
  toggleCollapsed: () => void;
}

function readNumber(key: string, fallback: number, min: number, max: number): number {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) && value >= min && value <= max ? value : fallback;
  } catch {
    return fallback;
  }
}

export function useSidebarLayout(): SidebarLayoutState {
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem(RAIL_COLLAPSED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [width, setWidth] = useState(() =>
    readNumber(SIDEBAR_WIDTH_KEY, 256, 220, 380),
  );
  const [isResizing, setIsResizing] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_WIDTH_KEY, String(width));
      localStorage.setItem(RAIL_COLLAPSED_KEY, String(collapsed));
    } catch {
      // Storage is optional; layout remains usable in memory.
    }
  }, [width, collapsed]);

  return {
    collapsed,
    width,
    isResizing,
    setCollapsed,
    setWidth,
    setIsResizing,
    toggleCollapsed: () => setCollapsed((previous) => !previous),
  };
}
