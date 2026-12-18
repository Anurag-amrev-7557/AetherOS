import { insertStudioBlock } from './insertStudioBlock';
import { requestLink } from './StudioLinks';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { Editor } from '@tiptap/react';
import {
  ClipboardList,
  Database,
  LayoutTemplate,
  Mic,
  MoreHorizontal,
  Sparkles,
} from 'lucide-react';
import { useDatabaseTemplates } from '@/core/db';

export interface BlankPageStarterBarProps {
  visible: boolean;
  editor: Editor;
  onStartTranscribing: () => void;
  onAskAi: () => void;
  onAttach: () => void;
}

export function BlankPageStarterBar({
  visible,
  editor,
  onStartTranscribing,
  onAskAi,
  onAttach,
}: BlankPageStarterBarProps) {
  const { templates } = useDatabaseTemplates('studio-notes');
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const templatesRef = useRef<HTMLDivElement | null>(null);
  const moreRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!templatesOpen && !moreOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (templatesOpen && templatesRef.current && !templatesRef.current.contains(target)) {
        setTemplatesOpen(false);
      }
      if (moreOpen && moreRef.current && !moreRef.current.contains(target)) {
        setMoreOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTemplatesOpen(false);
        setMoreOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [templatesOpen, moreOpen]);

  const insertEmbeddedDatabase = () => {
    editor
      .chain()
      .focus()
      .insertContent([
        {
          type: 'callout',
          attrs: { icon: '🗂️', color: 'gray' },
          content: [
            {
              type: 'heading',
              attrs: { level: 3 },
              content: [{ type: 'text', text: 'Inline Project Tracker' }],
            },
            {
              type: 'taskList',
              content: [
                {
                  type: 'taskItem',
                  attrs: { checked: false },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Milestone 1 — Scope & owners' }],
                    },
                  ],
                },
                {
                  type: 'taskItem',
                  attrs: { checked: false },
                  content: [
                    {
                      type: 'paragraph',
                      content: [{ type: 'text', text: 'Milestone 2 — Review & ship' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
        { type: 'paragraph' },
      ])
      .run();
  };

  const insertEmbeddedForm = () => {
    editor
      .chain()
      .focus()
      .insertContent([
        {
          type: 'callout',
          attrs: { icon: '📝', color: 'blue' },
          content: [
            {
              type: 'heading',
              attrs: { level: 3 },
              content: [{ type: 'text', text: 'Intake Form' }],
            },
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Submitter: ' }],
            },
            {
              type: 'paragraph',
              content: [{ type: 'text', text: 'Summary / Request: ' }],
            },
          ],
        },
        {
          type: 'actionButton',
          attrs: {
            label: 'Submit to Cockpit',
            actionType: 'create_task',
            payload: 'Follow up on form submission',
          },
        },
      ])
      .run();
  };

  const applyTemplate = (templateTitle: string, bodyContent: string) => {
    editor
      .chain()
      .focus()
      .insertContent([
        {
          type: 'heading',
          attrs: { level: 2 },
          content: [{ type: 'text', text: templateTitle }],
        },
        {
          type: 'paragraph',
          content: [{ type: 'text', text: bodyContent || 'Template ready — fill in details below.' }],
        },
      ])
      .run();
    setTemplatesOpen(false);
  };

  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="mt-auto flex flex-col items-center pt-10 pb-2 select-none"
        >
          <span className="mb-2.5 text-[13px] font-medium text-[var(--text-secondary)]">
            Get started with
          </span>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={onStartTranscribing}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[13.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <Mic className="h-3.5 w-3.5 text-[#E255A1]" />
              <span>Start transcribing</span>
            </button>

            <button
              type="button"
              onClick={onAskAi}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[13.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#9A6DD7]" />
              <span>Ask AI</span>
            </button>

            <button
              type="button"
              onClick={insertEmbeddedDatabase}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[13.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <Database className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Database</span>
            </button>

            <button
              type="button"
              onClick={insertEmbeddedForm}
              className="inline-flex h-[34px] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[13.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
            >
              <ClipboardList className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
              <span>Form</span>
            </button>

            <div ref={templatesRef} className="relative">
              <button
                type="button"
                onClick={() => setTemplatesOpen((prev) => !prev)}
                className="inline-flex h-[34px] items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 text-[13.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
              >
                <LayoutTemplate className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Templates</span>
              </button>

              {templatesOpen && (
                <div
                  style={{ boxShadow: 'var(--shadow-popover)' }}
                  className="absolute bottom-11 left-0 z-50 w-64 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 text-[13.5px]"
                >
                  <div className="px-2 py-1 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                    Database Templates
                  </div>
                  {templates.length > 0 ? (
                    templates.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyTemplate(tpl.title, tpl.body_markdown)}
                        className="flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <span>{tpl.icon ?? '📄'}</span>
                        <span className="truncate">{tpl.title}</span>
                      </button>
                    ))
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          applyTemplate(
                            'Weekly Review',
                            'Wins, blockers, and top 3 priorities for next week.',
                          )
                        }
                        className="flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <span>📅</span>
                        <span>Weekly Review</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          applyTemplate(
                            'Project Brief',
                            'Problem statement, goals, non-goals, and milestones.',
                          )
                        }
                        className="flex w-full items-center gap-2 rounded-[10px] px-2 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <span>🧭</span>
                        <span>Project Brief</span>
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>

            <div ref={moreRef} className="relative">
              <button
                type="button"
                aria-label="More starters"
                onClick={() => setMoreOpen((prev) => !prev)}
                className="inline-flex h-[34px] w-[34px] items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>

              {moreOpen && (
                <div
                  style={{ boxShadow: 'var(--shadow-popover)' }}
                  className="absolute right-0 bottom-11 z-50 w-52 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 text-[13.5px]"
                >
                  {[
                    { label: 'Attach files', run: onAttach },
                    { label: 'Web bookmark', run: () => requestLink(editor, true) },
                    { label: 'Flowchart', run: () => insertStudioBlock(editor, 'flowchart') },
                  ].map(({ label, run }) => (
                    <button
                      key={label}
                      type="button"
                      className="flex w-full items-center rounded-[10px] px-2 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                      onClick={() => { setMoreOpen(false); run(); }}
                    >
                      {label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().insertTableOfContents().run();
                      setMoreOpen(false);
                    }}
                    className="flex w-full items-center rounded-[10px] px-2 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    Table of Contents
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().insertColumns(2).run();
                      setMoreOpen(false);
                    }}
                    className="flex w-full items-center rounded-[10px] px-2 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    2 Columns
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().setCallout().run();
                      setMoreOpen(false);
                    }}
                    className="flex w-full items-center rounded-[10px] px-2 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    Callout
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().insertMathBlock('E = mc^2').run();
                      setMoreOpen(false);
                    }}
                    className="flex w-full items-center rounded-[10px] px-2 py-1.5 text-left text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                  >
                    Math Equation
                  </button>
                </div>
              )}
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
