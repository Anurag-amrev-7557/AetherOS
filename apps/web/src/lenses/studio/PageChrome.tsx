import { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Smile, Type, X } from 'lucide-react';

export const CURATED_ICONS = [
  '📝', '⚡', '🧠', '📚', '🔬', '🧭', '✨', '🎯',
  '🗂️', '🧩', '🛠️', '🌱', '📌', '💡', '🔖', '🚀',
  '🎨', '📐', '💬', '🗓️', '✅', '🔥', '🌊', '🎧',
] as const;

export interface CoverPreset {
  id: string;
  label: string;
  background: string;
}

export const CURATED_COVERS: readonly CoverPreset[] = [
  {
    id: 'warm-ember',
    label: 'Warm Ember',
    background: 'linear-gradient(135deg, #2D1F1B 0%, #563228 50%, #241917 100%)',
  },
  {
    id: 'notion-slate',
    label: 'Notion Slate',
    background: 'linear-gradient(135deg, #1F242D 0%, #2C3748 50%, #191E24 100%)',
  },
  {
    id: 'sage-moss',
    label: 'Sage Moss',
    background: 'linear-gradient(135deg, #1B2922 0%, #243D30 50%, #16211B 100%)',
  },
  {
    id: 'amber-dusk',
    label: 'Amber Dusk',
    background: 'linear-gradient(135deg, #332719 0%, #564328 50%, #241C14 100%)',
  },
  {
    id: 'plum-ink',
    label: 'Plum Ink',
    background: 'linear-gradient(135deg, #271E30 0%, #3B2C4A 50%, #1C1622 100%)',
  },
  {
    id: 'arch-grid',
    label: 'Architectural Grid',
    background:
      'radial-gradient(circle at 20% 50%, rgba(35,131,226,0.22) 0%, transparent 55%), linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px), #1F1F23',
  },
] as const;

export interface PageCoverProps {
  coverId?: string;
  onChangeCover: (coverId: string) => void;
  onRemoveCover: () => void;
}

export function PageCover({
  coverId,
  onChangeCover,
  onRemoveCover,
}: PageCoverProps) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [pickerOpen]);

  if (!coverId) return null;

  const preset =
    CURATED_COVERS.find((c) => c.id === coverId) ?? CURATED_COVERS[0];

  return (
    <div
      style={{
        background: preset?.background,
        backgroundSize:
          coverId === 'arch-grid'
            ? '100% 100%, 24px 24px, 24px 24px, 100% 100%'
            : undefined,
      }}
      className="group relative h-36 w-full shrink-0 border-b border-[var(--border-hairline)]"
    >
      <div
        className={`absolute right-6 bottom-3 flex items-center gap-1.5 transition-opacity duration-150 ${
          pickerOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={() => setPickerOpen((prev) => !prev)}
          style={{ boxShadow: 'var(--shadow-menu)' }}
          className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
        >
          Change cover
        </button>
        <button
          type="button"
          onClick={onRemoveCover}
          style={{ boxShadow: 'var(--shadow-menu)' }}
          className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[12.5px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          Remove
        </button>
      </div>

      {pickerOpen && (
        <div
          ref={pickerRef}
          style={{ boxShadow: 'var(--shadow-popover)' }}
          className="absolute right-6 top-36 z-40 mt-1.5 w-64 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5"
        >
          <div className="mb-2 flex items-center justify-between text-[12.5px] font-medium text-[var(--text-secondary)]">
            <span>Select Cover</span>
            <button
              type="button"
              onClick={() => setPickerOpen(false)}
              className="rounded-[8px] p-0.5 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {CURATED_COVERS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  onChangeCover(c.id);
                  setPickerOpen(false);
                }}
                style={{ background: c.background }}
                className={`h-10 rounded-[10px] border text-[12px] font-medium text-white/90 transition-colors hover:border-[var(--accent-primary)] ${
                  c.id === coverId
                    ? 'border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]'
                    : 'border-[var(--border-hairline)]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export interface PageChromeHeaderProps {
  icon?: string;
  cover?: string;
  subtitle?: string;
  showSubtitleInput: boolean;
  onSelectIcon: (icon: string | undefined) => void;
  onAddDefaultCover: () => void;
  onToggleSubtitle: () => void;
}

export function PageChromeHeader({
  icon,
  cover,
  subtitle,
  showSubtitleInput,
  onSelectIcon,
  onAddDefaultCover,
  onToggleSubtitle,
}: PageChromeHeaderProps) {
  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const hasVisibleIcon = Boolean(icon && icon !== 'file-text');

  useEffect(() => {
    if (!iconPickerOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setIconPickerOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIconPickerOpen(false);
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [iconPickerOpen]);

  return (
    <div ref={pickerRef} className="group/chrome relative mb-1.5">
      {hasVisibleIcon && (
        <div className={`relative inline-block ${cover ? '-mt-11 mb-2.5' : 'mb-2'}`}>
          <button
            type="button"
            onClick={() => setIconPickerOpen((prev) => !prev)}
            title="Change page icon"
            className={`flex h-14 w-14 items-center justify-center rounded-[14px] text-[38px] leading-none transition-colors hover:bg-[var(--bg-hover)] ${
              cover
                ? 'border border-[var(--border-hairline)] bg-[var(--bg-canvas)] shadow-sm'
                : ''
            }`}
          >
            {icon}
          </button>
        </div>
      )}

      {/* Hover-revealed Notion page chrome actions (aligned flush with page title) */}
      <div
        className={`-ml-2 flex flex-wrap items-center gap-0.5 py-0.5 transition-opacity duration-150 ${
          iconPickerOpen
            ? 'opacity-100'
            : 'opacity-0 group-hover/chrome:opacity-100 group-hover/pageheader:opacity-100 focus-within:opacity-100'
        }`}
      >
        <button
          type="button"
          onClick={() => setIconPickerOpen((prev) => !prev)}
          className="inline-flex h-7 items-center gap-1.5 rounded-[8px] px-2 text-[12.5px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <Smile className="h-3.5 w-3.5" />
          <span>{hasVisibleIcon ? 'Change icon' : 'Add icon'}</span>
        </button>

        {!cover && (
          <button
            type="button"
            onClick={onAddDefaultCover}
            className="inline-flex h-7 items-center gap-1.5 rounded-[8px] px-2 text-[12.5px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span>Add cover</span>
          </button>
        )}

        {!subtitle && !showSubtitleInput && (
          <button
            type="button"
            onClick={onToggleSubtitle}
            className="inline-flex h-7 items-center gap-1.5 rounded-[8px] px-2 text-[12.5px] font-medium text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Type className="h-3.5 w-3.5" />
            <span>Add description</span>
          </button>
        )}
      </div>

      {iconPickerOpen && (
        <div
          style={{ boxShadow: 'var(--shadow-popover)' }}
          className="absolute top-full left-0 z-40 mt-1.5 w-[264px] rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5"
        >
          <div className="mb-2 flex items-center justify-between px-0.5 text-[12px] font-medium text-[var(--text-secondary)]">
            <span>Select Icon</span>
            {hasVisibleIcon && (
              <button
                type="button"
                onClick={() => {
                  onSelectIcon(undefined);
                  setIconPickerOpen(false);
                }}
                className="rounded-[6px] px-1.5 py-0.5 text-[11.5px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                Remove
              </button>
            )}
          </div>
          <div className="grid grid-cols-8 gap-1">
            {CURATED_ICONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                onClick={() => {
                  onSelectIcon(emoji);
                  setIconPickerOpen(false);
                }}
                className={`flex h-7 w-7 items-center justify-center rounded-[8px] text-[16px] transition-colors hover:bg-[var(--bg-hover)] ${
                  icon === emoji ? 'bg-[var(--bg-active)]' : ''
                }`}
              >
                {emoji}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
