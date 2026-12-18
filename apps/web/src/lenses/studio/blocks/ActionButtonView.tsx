import { useEffect, useRef, useState } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { Check, Play, Settings2 } from 'lucide-react';
import { useObjectMutations } from '@/core/db';
import type { ActionButtonKind } from './ActionButtonNode';

export function ActionButtonView({
  node,
  updateAttributes,
  editor,
  getPos,
}: NodeViewProps) {
  const label = (node.attrs.label as string) || 'Log Check-In';
  const actionType = (node.attrs.actionType as ActionButtonKind) || 'append_log';
  const payload = (node.attrs.payload as string) || '';

  const { createObject } = useObjectMutations();
  const [configOpen, setConfigOpen] = useState(false);
  const [ranFeedback, setRanFeedback] = useState(false);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!configOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setConfigOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfigOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [configOpen]);

  const handleTrigger = async () => {
    const pos = typeof getPos === 'function' ? getPos() : undefined;
    const insertAt = typeof pos === 'number' ? pos + node.nodeSize : editor.state.doc.content.size;

    if (actionType === 'insert_template') {
      editor
        .chain()
        .focus()
        .insertContentAt(insertAt, [
          {
            type: 'heading',
            attrs: { level: 3 },
            content: [{ type: 'text', text: payload || 'Daily Standup' }],
          },
          {
            type: 'taskList',
            content: [
              {
                type: 'taskItem',
                attrs: { checked: false },
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Top priority today' }] }],
              },
              {
                type: 'taskItem',
                attrs: { checked: false },
                content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Blockers or open questions' }] }],
              },
            ],
          },
        ])
        .run();
    } else if (actionType === 'create_task') {
      await createObject({
        type: 'task',
        title: payload.trim() || label,
        properties: {
          status: 'inbox',
          priority: 'medium',
          estimatedMinutes: 30,
        },
      });
    } else {
      const stamp = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      editor
        .chain()
        .focus()
        .insertContentAt(insertAt, {
          type: 'paragraph',
          content: [
            {
              type: 'text',
              text: `[${stamp}] ${payload.trim() || 'Log entry recorded.'}`,
            },
          ],
        })
        .run();
    }

    setRanFeedback(true);
    window.setTimeout(() => setRanFeedback(false), 1400);
  };

  return (
    <NodeViewWrapper className="relative my-2" contentEditable={false}>
      <div className="inline-flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void handleTrigger()}
          className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[14px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] active:scale-[0.99]"
        >
          {ranFeedback ? (
            <Check className="h-3.5 w-3.5 text-[#4DAB9A]" />
          ) : (
            <Play className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          )}
          <span>{ranFeedback ? 'Done' : label}</span>
        </button>

        <div ref={popoverRef} className="relative">
          <button
            type="button"
            onClick={() => setConfigOpen((prev) => !prev)}
            aria-label="Configure button"
            className="flex h-9 w-9 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <Settings2 className="h-4 w-4" />
          </button>

          {configOpen && (
            <div
              style={{ boxShadow: 'var(--shadow-popover)' }}
              className="absolute top-11 left-0 z-50 w-72 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-[13.5px] text-[var(--text-primary)]"
            >
              <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                Button Action
              </div>
              <label className="mb-2 block">
                <span className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                  Label
                </span>
                <input
                  type="text"
                  value={label}
                  onChange={(e) => updateAttributes({ label: e.target.value })}
                  className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 text-[13.5px] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </label>

              <label className="mb-2 block">
                <span className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                  Action
                </span>
                <select
                  value={actionType}
                  onChange={(e) =>
                    updateAttributes({ actionType: e.target.value as ActionButtonKind })
                  }
                  className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 text-[13.5px] focus:border-[var(--accent-primary)] focus:outline-none"
                >
                  <option value="append_log">Append timestamped log entry</option>
                  <option value="insert_template">Insert template blocks</option>
                  <option value="create_task">Create Cockpit task</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                  {actionType === 'create_task'
                    ? 'Task title'
                    : actionType === 'insert_template'
                      ? 'Section heading'
                      : 'Log prefix'}
                </span>
                <input
                  type="text"
                  value={payload}
                  onChange={(e) => updateAttributes({ payload: e.target.value })}
                  placeholder="Optional text…"
                  className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 text-[13.5px] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </label>
            </div>
          )}
        </div>
      </div>
    </NodeViewWrapper>
  );
}
