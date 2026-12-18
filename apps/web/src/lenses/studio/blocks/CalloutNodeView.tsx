import { useEffect, useRef, useState } from 'react';
import { NodeViewContent, NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { Palette } from 'lucide-react';
import type { CalloutColor } from './CalloutNode';

const CALLOUT_ICONS = ['💡', '📌', '⚠️', '✅', '🔥', '📖'];

const CALLOUT_COLORS: Array<{ id: CalloutColor; label: string; bg: string; fg?: string }> = [
  { id: 'default', label: 'Default', bg: 'var(--bg-surface)' },
  { id: 'gray', label: 'Gray', bg: 'var(--pill-gray-bg)', fg: 'var(--pill-gray-fg)' },
  { id: 'brown', label: 'Brown', bg: 'var(--pill-brown-bg)', fg: 'var(--pill-brown-fg)' },
  { id: 'orange', label: 'Orange', bg: 'var(--pill-orange-bg)', fg: 'var(--pill-orange-fg)' },
  { id: 'yellow', label: 'Yellow', bg: 'var(--pill-yellow-bg)', fg: 'var(--pill-yellow-fg)' },
  { id: 'green', label: 'Green', bg: 'var(--pill-green-bg)', fg: 'var(--pill-green-fg)' },
  { id: 'blue', label: 'Blue', bg: 'var(--pill-blue-bg)', fg: 'var(--pill-blue-fg)' },
  { id: 'purple', label: 'Purple', bg: 'var(--pill-purple-bg)', fg: 'var(--pill-purple-fg)' },
  { id: 'pink', label: 'Pink', bg: 'var(--pill-pink-bg)', fg: 'var(--pill-pink-fg)' },
  { id: 'red', label: 'Red', bg: 'var(--pill-red-bg)', fg: 'var(--pill-red-fg)' },
];

export function CalloutNodeView({ node, updateAttributes }: NodeViewProps) {
  const icon = (node.attrs.icon as string) || '💡';
  const color = (node.attrs.color as CalloutColor) || 'default';
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);

  const colorSpec =
    CALLOUT_COLORS.find((c) => c.id === color) ?? {
      id: 'default' as const,
      label: 'Default',
      bg: 'var(--bg-surface)',
    };

  useEffect(() => {
    if (!pickerOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [pickerOpen]);

  return (
    <NodeViewWrapper className="my-2">
      <div
        style={{
          backgroundColor: colorSpec.bg,
          color: colorSpec.fg ?? 'var(--text-primary)',
        }}
        className="group relative flex items-start gap-3 rounded-[12px] border border-[var(--border-hairline)] px-4 py-3.5 transition-colors duration-150"
      >
        <div ref={pickerRef} className="relative shrink-0" contentEditable={false}>
          <button
            type="button"
            onClick={() => setPickerOpen((prev) => !prev)}
            title="Change callout icon & tint"
            className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[18px] transition-colors hover:bg-[var(--bg-hover)]"
          >
            {icon}
          </button>

          {pickerOpen && (
            <div
              style={{ boxShadow: 'var(--shadow-menu)' }}
              className="absolute top-9 left-0 z-50 w-56 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-[var(--text-primary)]"
            >
              <div className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Icon
              </div>
              <div className="mb-2.5 flex items-center gap-1">
                {CALLOUT_ICONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      updateAttributes({ icon: emoji });
                      setPickerOpen(false);
                    }}
                    className={`flex h-7 w-7 items-center justify-center rounded-[10px] text-[16px] hover:bg-[var(--bg-hover)] ${
                      icon === emoji ? 'bg-[var(--bg-active)]' : ''
                    }`}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                <Palette className="h-3 w-3" />
                <span>Background</span>
              </div>
              <div className="grid grid-cols-5 gap-1.5">
                {CALLOUT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    title={c.label}
                    onClick={() => {
                      updateAttributes({ color: c.id });
                      setPickerOpen(false);
                    }}
                    style={{ backgroundColor: c.bg }}
                    className={`h-6 w-full rounded-[10px] border ${
                      color === c.id
                        ? 'border-[var(--accent-primary)] ring-1 ring-[var(--accent-primary)]'
                        : 'border-[var(--border-hairline)]'
                    }`}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 text-[16px] leading-[1.5]">
          <NodeViewContent />
        </div>
      </div>
    </NodeViewWrapper>
  );
}
