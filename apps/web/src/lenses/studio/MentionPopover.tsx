import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { TypedAetherObject } from '@aether/shared';
import { UserPlus, Users } from 'lucide-react';
import { useObjects } from '@/core/db';

export interface MentionPopoverProps {
  open: boolean;
  query: string;
  position: { top: number; left: number };
  onSelectPerson: (person: TypedAetherObject<'person'>) => void;
  onCreatePerson: (name: string) => void;
  onClose: () => void;
}

export function MentionPopover({
  open,
  query,
  position,
  onSelectPerson,
  onCreatePerson,
  onClose,
}: MentionPopoverProps) {
  const { data: people } = useObjects('person');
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

  const trimmed = query.trim();
  const q = trimmed.toLowerCase();
  const filtered = people.filter((p) =>
    q ? p.title.toLowerCase().includes(q) : true,
  );
  const exactMatch = people.some((p) => p.title.toLowerCase() === q);
  const showCreateOption = trimmed.length > 0 && !exactMatch;
  const totalOptions = filtered.length + (showCreateOption ? 1 : 0);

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

      if (event.key === 'Enter') {
        if (totalOptions === 0) return;
        event.preventDefault();
        event.stopPropagation();
        if (selectedIndex < filtered.length) {
          const person = filtered[selectedIndex];
          if (person) onSelectPerson(person);
        } else if (showCreateOption) {
          onCreatePerson(trimmed);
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
    showCreateOption,
    trimmed,
    onSelectPerson,
    onCreatePerson,
    onClose,
  ]);

  if (!open || totalOptions === 0 || typeof document === 'undefined') return null;

  const clampedTop = Math.min(Math.max(12, position.top), window.innerHeight - 280);
  const clampedLeft = Math.min(Math.max(12, position.left), window.innerWidth - 272);

  return createPortal(
    <div
      ref={popoverRef}
      role="listbox"
      aria-label="Mention person"
      style={{
        top: `${clampedTop}px`,
        left: `${clampedLeft}px`,
        boxShadow: 'var(--shadow-popover)',
      }}
      className="fixed z-[80] w-64 overflow-hidden rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5"
    >
      <div className="px-2 py-1 text-[13px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
        Mention Person
      </div>
      <div className="flex max-h-60 flex-col gap-0.5 overflow-y-auto">
        {filtered.map((person, idx) => {
          const isSelected = idx === selectedIndex;
          return (
            <button
              key={person.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              onMouseEnter={() => setSelectedIndex(idx)}
              onClick={() => onSelectPerson(person)}
              className={`flex items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left transition-colors ${
                isSelected
                  ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              <Users
                className={`h-3.5 w-3.5 shrink-0 ${
                  isSelected ? 'text-[var(--accent-primary)]' : 'text-[var(--text-muted)]'
                }`}
              />
              <div className="min-w-0">
                <div className="truncate text-xs font-medium">{person.title}</div>
                {(person.properties.role || person.properties.company) && (
                  <div className="truncate text-[13px] text-[var(--text-muted)]">
                    {[person.properties.role, person.properties.company]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>
            </button>
          );
        })}

        {showCreateOption && (
          <button
            type="button"
            role="option"
            aria-selected={selectedIndex === filtered.length}
            onMouseEnter={() => setSelectedIndex(filtered.length)}
            onClick={() => onCreatePerson(trimmed)}
            className={`flex items-center gap-2 rounded-[10px] px-2.5 py-2 text-left text-xs transition-colors ${
              selectedIndex === filtered.length
                ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
            <span>Create “@{trimmed}”</span>
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
