import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Supertag } from '@aether/shared';
import { Hash, Plus } from 'lucide-react';
import { useSupertags } from '@/core/supertags';

export interface SupertagPopoverProps {
  open: boolean;
  query: string;
  position: { top: number; left: number };
  onSelectSupertag: (supertag: Supertag) => void;
  onCreateSupertag: (name: string) => Promise<void> | void;
  onClose: () => void;
}

export function SupertagPopover({
  open,
  query,
  position,
  onSelectSupertag,
  onCreateSupertag,
  onClose,
}: SupertagPopoverProps) {
  const { supertags } = useSupertags();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return supertags;
    return supertags.filter((t) => t.name.toLowerCase().includes(q));
  }, [supertags, query]);

  const canCreate = useMemo(() => {
    const clean = query.trim().toLowerCase();
    if (!clean) return false;
    return !supertags.some((t) => t.name.toLowerCase() === clean);
  }, [supertags, query]);

  const totalOptions = filtered.length + (canCreate ? 1 : 0);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        event.stopPropagation();
        setSelectedIndex((prev) =>
          totalOptions > 0 ? (prev + 1) % totalOptions : 0,
        );
        return;
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        event.stopPropagation();
        setSelectedIndex((prev) =>
          totalOptions > 0 ? (prev - 1 + totalOptions) % totalOptions : 0,
        );
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        if (totalOptions === 0) return;
        event.preventDefault();
        event.stopPropagation();
        if (selectedIndex < filtered.length) {
          const chosen = filtered[selectedIndex];
          if (chosen) onSelectSupertag(chosen);
        } else if (canCreate) {
          void onCreateSupertag(query.trim());
        }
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
  }, [
    open,
    totalOptions,
    selectedIndex,
    filtered,
    canCreate,
    query,
    onSelectSupertag,
    onCreateSupertag,
    onClose,
  ]);

  if (!open || totalOptions === 0 || typeof document === 'undefined') return null;

  const clampedTop = Math.min(Math.max(12, position.top), window.innerHeight - 280);
  const clampedLeft = Math.min(Math.max(12, position.left), window.innerWidth - 272);

  return createPortal(
    <div
      ref={popoverRef}
      role="listbox"
      aria-label="Supertags"
      style={{
        top: `${clampedTop}px`,
        left: `${clampedLeft}px`,
        boxShadow: 'var(--shadow-popover)',
      }}
      className="fixed z-[80] w-64 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 text-[13.5px]"
    >
      <div className="mb-1 flex items-center gap-1.5 px-2 py-1 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
        <Hash className="h-3 w-3" />
        <span>Supertags</span>
      </div>

      <div className="max-h-56 space-y-0.5 overflow-y-auto">
        {filtered.map((tag, idx) => {
          const isSelected = idx === selectedIndex;
          return (
            <button
              key={tag.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => setSelectedIndex(idx)}
              onClick={() => onSelectSupertag(tag)}
              className={`flex h-8 w-full items-center justify-between rounded-[10px] px-2 text-left transition-colors ${
                isSelected
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <span className="flex items-center gap-2">
                <span
                  style={{
                    backgroundColor: `var(--pill-${tag.color}-bg)`,
                    color: `var(--pill-${tag.color}-fg)`,
                  }}
                  className="inline-flex h-6 items-center gap-1 rounded-[10px] px-2 text-[12.5px] font-medium"
                >
                  <span>{tag.icon}</span>
                  <span>#{tag.name}</span>
                </span>
              </span>
              <span className="text-[11.5px] text-[var(--text-muted)]">
                {tag.schema_properties.length} fields
              </span>
            </button>
          );
        })}

        {canCreate && (
          <button
            type="button"
            role="option"
            aria-selected={selectedIndex === filtered.length}
            onMouseEnter={() => setSelectedIndex(filtered.length)}
            onClick={() => void onCreateSupertag(query.trim())}
            className={`flex h-8 w-full items-center gap-2 rounded-[10px] px-2 text-left font-medium ${
              selectedIndex === filtered.length
                ? 'bg-[var(--bg-hover)] text-[var(--accent-text)]'
                : 'text-[var(--accent-text)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create "#{query.trim()}"</span>
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
