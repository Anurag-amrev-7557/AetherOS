import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { TypedAetherObject } from '@aether/shared';
import { BookOpen, FileText, Highlighter } from 'lucide-react';
import { useObjects } from '@/core/db';
import { Badge } from '@/design/primitives';

export interface WikiLinkPopoverProps {
  open: boolean;
  activeNoteId: string;
  query: string;
  position: { top: number; left: number };
  onSelectObject: (target: TypedAetherObject) => void;
  onClose: () => void;
}

const ALLOWED_TYPES = new Set(['note', 'bookmark', 'highlight']);

export function WikiLinkPopover({
  open,
  activeNoteId,
  query,
  position,
  onSelectObject,
  onClose,
}: WikiLinkPopoverProps) {
  const { data: allObjects } = useObjects();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allObjects
      .filter((obj) => {
        if (!ALLOWED_TYPES.has(obj.type)) return false;
        if (obj.id === activeNoteId) return false;
        if (!q) return true;
        return (
          obj.title.toLowerCase().includes(q) ||
          obj.content.toLowerCase().includes(q)
        );
      })
      .slice(0, 10);
  }, [allObjects, activeNoteId, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        event.stopPropagation();
        setSelectedIndex((prev) =>
          filtered.length > 0 ? (prev + 1) % filtered.length : 0,
        );
        return;
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault();
        event.stopPropagation();
        setSelectedIndex((prev) =>
          filtered.length > 0
            ? (prev - 1 + filtered.length) % filtered.length
            : 0,
        );
        return;
      }

      if (event.key === 'Enter') {
        const chosen = filtered[selectedIndex];
        if (!chosen) return;
        event.preventDefault();
        event.stopPropagation();
        onSelectObject(chosen);
        return;
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, filtered, selectedIndex, onSelectObject, onClose]);

  if (!open || filtered.length === 0 || typeof document === 'undefined') return null;

  const clampedTop = Math.min(Math.max(12, position.top), window.innerHeight - 280);
  const clampedLeft = Math.min(Math.max(12, position.left), window.innerWidth - 304);

  return createPortal(
    <div
      ref={popoverRef}
      role="listbox"
      aria-label="Link object"
      style={{
        top: `${clampedTop}px`,
        left: `${clampedLeft}px`,
        boxShadow: 'var(--shadow-popover)',
      }}
      className="fixed z-[80] w-72 overflow-hidden rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
    >
      <div className="px-2 py-1 text-[13px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
        Link Object [[
      </div>
      <div className="flex max-h-60 flex-col gap-0.5 overflow-y-auto">
        {filtered.map((obj, idx) => {
          const isSelected = idx === selectedIndex;
          const Icon =
            obj.type === 'bookmark'
              ? BookOpen
              : obj.type === 'highlight'
                ? Highlighter
                : FileText;
          return (
            <button
              key={obj.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => setSelectedIndex(idx)}
              onClick={() => onSelectObject(obj)}
              className={`flex items-center justify-between gap-2 rounded-[10px] px-2.5 py-2 text-left transition-colors ${
                isSelected
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <span className="flex min-w-0 items-center gap-2">
                <Icon
                  className={`h-3.5 w-3.5 shrink-0 ${
                    isSelected ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                  }`}
                />
                <span className="truncate text-xs font-medium">
                  {obj.title || 'Untitled'}
                </span>
              </span>
              <Badge tone="neutral" className="shrink-0 text-[13px]">
                {obj.type}
              </Badge>
            </button>
          );
        })}
      </div>
    </div>,
    document.body,
  );
}
