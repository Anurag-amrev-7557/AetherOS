import { useEffect, useState } from 'react';

/**
 * Type-to-Focus Zen Chrome:
 * Detects active keyboard typing inside `.ProseMirror` and smoothly dims
 * surrounding chrome (`opacity: 0.25`, 220ms ease-out). Restores immediately on
 * `mousemove` or `Escape`.
 */
export function useZenTypingMode(enabled = true): boolean {
  const [zenActive, setZenActive] = useState(false);

  useEffect(() => {
    if (!enabled) {
      setZenActive(false);
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setZenActive(false);
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target as HTMLElement | null;
      if (!target?.closest('.ProseMirror')) return;

      if (
        event.key.length === 1 ||
        event.key === 'Enter' ||
        event.key === 'Backspace' ||
        event.key === 'Delete'
      ) {
        setZenActive(true);
      }
    };

    const handleMouseMove = () => {
      setZenActive((prev) => (prev ? false : prev));
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('mousemove', handleMouseMove);
    };
  }, [enabled]);

  return zenActive;
}
