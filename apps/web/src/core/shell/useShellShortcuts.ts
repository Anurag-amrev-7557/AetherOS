import { useEffect } from 'react';
import type { LensId } from '@aether/shared';
import { LENSES } from './lenses';

export interface ShellShortcutOptions {
  activeLens: LensId;
  onOpenPalette: () => void;
  onToggleInspector: () => void;
  onOpenCockpitFocus: () => void;
  onToggleRail: () => void;
  onToggleContextRail?: () => void;
  onSelectLens: (lens: LensId) => void;
}

export function useShellShortcuts(options: ShellShortcutOptions): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!event.metaKey && !event.ctrlKey) return;
      const key = event.key.toLowerCase();
      if (key === 'k') {
        event.preventDefault();
        options.onOpenPalette();
      } else if (event.shiftKey && key === 'd') {
        event.preventDefault();
        options.onToggleInspector();
      } else if (event.shiftKey && key === 'f') {
        event.preventDefault();
        options.onOpenCockpitFocus();
      } else if (event.shiftKey && key === 'b') {
        event.preventDefault();
        options.onToggleContextRail?.();
      } else if (!event.shiftKey && key === 't') {
        event.preventDefault();
        options.onSelectLens('triage');
      } else if (event.key === '\\') {
        if (options.activeLens !== 'studio') {
          event.preventDefault();
          options.onToggleRail();
        }
      } else {
        const lens = LENSES.find((candidate) =>
          candidate.shortcutDigit === event.key,
        );
        if (lens) {
          event.preventDefault();
          options.onSelectLens(lens.id);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [options]);
}
