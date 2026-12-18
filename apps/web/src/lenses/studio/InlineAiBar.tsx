import { TextSelection } from '@tiptap/pm/state';
import { requestLink } from './StudioLinks';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import type { Editor } from '@tiptap/react';
import {
  Bold,
  Check,
  ChevronDown,
  Code,
  Italic,
  Link2,
  Loader2,
  RotateCcw,
  Sigma,
  Sparkles,
  Strikethrough,
  Underline,
  RemoveFormatting,
  X,
} from 'lucide-react';
import { generateStudioAi, type StudioAiAction } from '@/core/ai';
import { useDatabase } from '@/core/db';
import { NOTION_COLOR_SWATCHES } from './blocks/TextColorMark';

const UNIVERSAL_TEXT_PALETTE = [
  { label: 'Charcoal', hex: '#1F2328' },
  { label: 'Slate', hex: '#6E7781' },
  { label: 'Brown', hex: '#8B5E3C' },
  { label: 'Dark Red', hex: '#C00000' },
  { label: 'Crimson', hex: '#E11D48' },
  { label: 'Orange', hex: '#EA580C' },
  { label: 'Amber', hex: '#CA8A04' },
  { label: 'Green', hex: '#16A34A' },
  { label: 'Teal', hex: '#0D9488' },
  { label: 'Sky', hex: '#0284C7' },
  { label: 'Royal Blue', hex: '#2563EB' },
  { label: 'Indigo', hex: '#4F46E5' },
  { label: 'Purple', hex: '#9333EA' },
  { label: 'Pink', hex: '#DB2777' },
] as const;

const UNIVERSAL_HIGHLIGHT_PALETTE = [
  { label: 'Yellow', hex: '#FEF08A' },
  { label: 'Lime', hex: '#D9F99D' },
  { label: 'Cyan', hex: '#A5F3FC' },
  { label: 'Blue', hex: '#BFDBFE' },
  { label: 'Purple', hex: '#E9D5FF' },
  { label: 'Pink', hex: '#FBCFE8' },
  { label: 'Coral', hex: '#FECACA' },
] as const;

export interface InlineAiBarProps {
  open: boolean;
  editor: Editor;
  pageTitle: string;
  position: { top: number; left: number };
  selectionText?: string;
  selectionRange?: { from: number; to: number } | null;
  onClose: () => void;
}

const QUICK_CHIPS: Array<{ label: string; action: StudioAiAction; prompt: string }> = [
  { label: 'Continue writing', action: 'continue', prompt: 'Continue writing naturally from this page.' },
  { label: 'Summarize page', action: 'summarize', prompt: 'Summarize this page into key takeaways.' },
  { label: 'Extract action items', action: 'action_items', prompt: 'Extract concrete action items as a checklist.' },
  { label: 'Brainstorm ideas', action: 'brainstorm', prompt: 'Brainstorm related ideas and next steps.' },
];

export function InlineAiBar({
  open,
  editor,
  pageTitle,
  position,
  selectionText,
  selectionRange,
  onClose,
}: InlineAiBarProps) {
  const { db, session, userId } = useDatabase();
  const [prompt, setPrompt] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [generated, setGenerated] = useState<string | null>(null);
  const [sourceBadge, setSourceBadge] = useState<'cloud' | 'local-offline'>('local-offline');
  const [lastAction, setLastAction] = useState<StudioAiAction>('custom');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) {
      setPrompt('');
      setGenerated(null);
      setIsLoading(false);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  const runAi = async (action: StudioAiAction, customPrompt: string) => {
    setIsLoading(true);
    setLastAction(action);
    try {
      const result = await generateStudioAi({
        action,
        prompt: customPrompt || 'Assist with this page',
        selection: selectionText,
        documentText: editor.getText({ blockSeparator: '\n' }),
        pageTitle,
        db,
        userId,
        accessToken: session?.access_token ?? null,
      });
      setGenerated(result.text);
      setSourceBadge(result.source);
    } finally {
      setIsLoading(false);
    }
  };

  const applyGenerated = (mode: 'replace' | 'insert_below') => {
    if (!generated) return;
    const lines = generated
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const nodes = lines.map((line) => {
      if (/^[-*]\s*\[\s*\]\s+/.test(line)) {
        return {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { checked: false },
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: line.replace(/^[-*]\s*\[\s*\]\s+/, '') }],
                },
              ],
            },
          ],
        };
      }
      if (/^###\s+/.test(line)) {
        return {
          type: 'heading',
          attrs: { level: 3 },
          content: [{ type: 'text', text: line.replace(/^###\s+/, '') }],
        };
      }
      if (/^[-*]\s+/.test(line)) {
        return {
          type: 'bulletList',
          content: [
            {
              type: 'listItem',
              content: [
                {
                  type: 'paragraph',
                  content: [{ type: 'text', text: line.replace(/^[-*]\s+/, '') }],
                },
              ],
            },
          ],
        };
      }
      return {
        type: 'paragraph',
        content: [{ type: 'text', text: line }],
      };
    });

    if (mode === 'replace' && selectionRange) {
      editor
        .chain()
        .focus()
        .deleteRange(selectionRange)
        .insertContentAt(selectionRange.from, nodes)
        .run();
    } else if (selectionRange) {
      editor
        .chain()
        .focus()
        .insertContentAt(selectionRange.to, nodes)
        .run();
    } else {
      editor.chain().focus().insertContent(nodes).run();
    }
    onClose();
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div
          ref={panelRef}
          initial={{ opacity: 0, y: -4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.14 }}
          style={{
            top: position.top,
            left: position.left,
            boxShadow: 'var(--shadow-popover)',
          }}
          className="fixed z-[80] w-[min(560px,calc(100vw-2rem))] rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-[var(--text-primary)]"
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!prompt.trim() || isLoading) return;
              void runAi('custom', prompt.trim());
            }}
            className="flex items-center gap-2"
          >
            <Sparkles className="h-4 w-4 shrink-0 text-[var(--text-ai)]" />
            <input
              ref={inputRef}
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                selectionText
                  ? 'Ask AI to edit or transform selection…'
                  : 'Ask AI to write anything…'
              }
              className="h-8 flex-1 bg-transparent text-[14.5px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
            />
            {isLoading && (
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-primary)]" />
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close AI"
              className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </form>

          {!generated && (
            <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-[var(--border-hairline)] pt-2.5">
              {QUICK_CHIPS.map((chip) => (
                <button
                  key={chip.action}
                  type="button"
                  disabled={isLoading}
                  onClick={() => void runAi(chip.action, chip.prompt)}
                  className="inline-flex h-7 items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[12.5px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          )}

          {generated && (
            <div className="mt-3 rounded-[12px] border border-[#9A6DD7]/30 bg-[var(--pill-purple-bg)]/35 p-3">
              <div className="mb-1.5 flex items-center justify-between text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-ai)]">
                <span>AI Preview</span>
                <span>{sourceBadge === 'cloud' ? 'Cloud LLM' : 'Local Offline'}</span>
              </div>
              <pre className="max-h-52 overflow-y-auto whitespace-pre-wrap font-sans text-[14px] leading-[1.5] text-[var(--text-primary)]">
                {generated}
              </pre>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {selectionRange && (
                  <button
                    type="button"
                    onClick={() => applyGenerated('replace')}
                    className="notion-btn-blue !h-7 !px-3 !text-[12.5px]"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>Replace</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => applyGenerated('insert_below')}
                  className="notion-btn-blue !h-7 !px-3 !text-[12.5px]"
                >
                  <Check className="h-3.5 w-3.5" />
                  <span>Insert below</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void runAi(lastAction, prompt.trim() || 'Regenerate response')
                  }
                  className="notion-btn-secondary !h-7 !px-2.5 !text-[12.5px]"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Try again</span>
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="notion-btn-secondary !h-7 !px-2.5 !text-[12.5px]"
                >
                  <span>Discard</span>
                </button>
              </div>
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export interface SelectionAiToolbarProps {
  editor: Editor;
  pageTitle: string;
  onOpenAiWithResult: (
    action: StudioAiAction,
    prompt: string,
    selection: string,
    range: { from: number; to: number },
    position: { top: number; left: number },
  ) => void;
}

export function SelectionAiToolbar({
  editor,
  onOpenAiWithResult,
}: SelectionAiToolbarProps) {
  const [selectionState, setSelectionState] = useState<{
    open: boolean;
    top: number;
    left: number;
    text: string;
    from: number;
    to: number;
  }>({ open: false, top: 0, left: 0, text: '', from: 0, to: 0 });
  const [activeSubmenu, setActiveSubmenu] = useState<
    'ai' | 'turnInto' | 'color' | null
  >(null);
  const hoverTimerRef = useRef<number | null>(null);
  const colorInputActiveRef = useRef(false);
  const toolbarRef = useRef<HTMLDivElement | null>(null);

  const cancelHoverClose = () => {
    if (hoverTimerRef.current !== null) {
      window.clearTimeout(hoverTimerRef.current);
      hoverTimerRef.current = null;
    }
  };

  const openSubmenuHover = (menu: 'ai' | 'turnInto' | 'color') => {
    cancelHoverClose();
    setActiveSubmenu(menu);
  };

  const scheduleSubmenuClose = () => {
    if (colorInputActiveRef.current) return;
    cancelHoverClose();
    hoverTimerRef.current = window.setTimeout(() => {
      if (!colorInputActiveRef.current) {
        setActiveSubmenu(null);
      }
    }, 140);
  };

  useEffect(() => {
    let pointerDown = false;

    const updateSelection = () => {
      if (pointerDown || editor.isDestroyed) return;
      const { from, to, empty } = editor.state.selection;
      const text = editor.state.doc.textBetween(from, to, ' ').trim();
      if (empty || to <= from || !text || !(editor.state.selection instanceof TextSelection)) {
        setSelectionState((prev) => (prev.open ? { ...prev, open: false } : prev));
        setActiveSubmenu(null);
        return;
      }

      try {
        const coords = editor.view.coordsAtPos(from);
        const editorTop = editor.view.dom.getBoundingClientRect().top;
        if (coords.bottom < 0 || coords.top > window.innerHeight) {
          setSelectionState(prev => ({ ...prev, open: false }));
          return;
        }
        const placeBelow = coords.top < 130 || coords.top - editorTop < 52;
        const maxLeft = Math.max(16, window.innerWidth - 492);
        setSelectionState({
          open: true,
          top: placeBelow ? coords.bottom + 8 : Math.max(12, coords.top - 48),
          left: Math.min(Math.max(16, coords.left), maxLeft),
          text,
          from,
          to,
        });
      } catch {
        // Ignore transient coordinates
      }
    };

    const handleMouseDown = () => {
      pointerDown = true;
      setSelectionState((prev) => (prev.open ? { ...prev, open: false } : prev));
      setActiveSubmenu(null);
    };

    const handleMouseUp = () => {
      if (!pointerDown) return;
      pointerDown = false;
      window.requestAnimationFrame(updateSelection);
    };

    const dom = editor.view.dom;
    dom.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mouseup', handleMouseUp);
    const refresh = () => {
      if (toolbarRef.current) updateSelection();
    };
    window.addEventListener('scroll', refresh, true);
    window.addEventListener('resize', refresh);
    editor.on('selectionUpdate', updateSelection);
    editor.on('update', refresh);
    return () => {
      dom.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('scroll', refresh, true);
      window.removeEventListener('resize', refresh);
      editor.off('selectionUpdate', updateSelection);
      editor.off('update', refresh);
    };
  }, [editor]);

  useEffect(() => {
    if (!selectionState.open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeSubmenu) {
          setActiveSubmenu(null);
        } else {
          setSelectionState((prev) => ({ ...prev, open: false }));
        }
      }
    };
    const handlePointerDown = (e: MouseEvent) => {
      if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) {
        setActiveSubmenu(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('mousedown', handlePointerDown);
    };
  }, [selectionState.open, activeSubmenu]);

  if (!selectionState.open || typeof document === 'undefined') return null;

  const triggerSelectionAi = (action: StudioAiAction, prompt: string) => {
    setActiveSubmenu(null);
    setSelectionState((prev) => ({ ...prev, open: false }));
    onOpenAiWithResult(
      action,
      prompt,
      selectionState.text,
      { from: selectionState.from, to: selectionState.to },
      { top: selectionState.top + 44, left: selectionState.left },
    );
  };

  const currentColorAttrs = editor.getAttributes('textColor') as {
    color?: string | null;
    background?: string | null;
  };


  const applyTextColor = (color: string | null) => {
    if (!color && !currentColorAttrs.background) {
      editor.chain().focus().unsetMark('textColor').run();
    } else {
      editor
        .chain()
        .focus()
        .setMark('textColor', {
          color,
          background: currentColorAttrs.background ?? null,
        })
        .run();
    }
    setActiveSubmenu(null);
  };

  const applyBackgroundColor = (background: string | null) => {
    if (!background && !currentColorAttrs.color) {
      editor.chain().focus().unsetMark('textColor').run();
    } else {
      editor
        .chain()
        .focus()
        .setMark('textColor', {
          color: currentColorAttrs.color ?? null,
          background,
        })
        .run();
    }
    setActiveSubmenu(null);
  };

  const flipUp =
    typeof window !== 'undefined' && selectionState.top + 280 > window.innerHeight;
  const flipLeft =
    typeof window !== 'undefined' &&
    selectionState.left + 260 > window.innerWidth - 12;
  const slideY = flipUp ? 6 : -6;

  return createPortal(
    <motion.div
      ref={toolbarRef}
      initial={{ opacity: 0, scale: 0.96, y: 4 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
      style={{
        top: selectionState.top,
        left: selectionState.left,
        boxShadow: 'var(--shadow-popover)',
      }}
      className="fixed z-[85] flex max-w-[calc(100vw-32px)] flex-wrap items-center gap-0.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 text-[13px] text-[var(--text-primary)] select-none"
    >
      {/* Ask AI Menu */}
      <div
        onMouseEnter={() => openSubmenuHover('ai')}
        onMouseLeave={scheduleSubmenuClose}
        className="relative"
      >
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            setActiveSubmenu((prev) => (prev === 'ai' ? null : 'ai'))
          }
          className={`inline-flex h-7 items-center gap-1 rounded-[10px] px-2 font-medium text-[var(--text-ai)] ${
            activeSubmenu === 'ai' ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Ask AI</span>
        </button>

        <AnimatePresence>
          {activeSubmenu === 'ai' && (
            <motion.div
              key="selection-ai-menu"
              initial={{ opacity: 0, scale: 0.96, y: slideY }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: slideY }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              onMouseEnter={cancelHoverClose}
              onMouseLeave={scheduleSubmenuClose}
              style={{
                boxShadow: 'var(--shadow-popover)',
                transformOrigin: `${flipUp ? 'bottom' : 'top'} ${flipLeft ? 'right' : 'left'}`,
              }}
              className={`absolute z-50 w-56 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 text-[13px] ${
                flipUp ? 'bottom-9' : 'top-9'
              } ${flipLeft ? 'right-0' : 'left-0'}`}
            >
              {(
                [
                  { label: 'Improve writing', action: 'improve' },
                  { label: 'Fix spelling & grammar', action: 'fix_grammar' },
                  { label: 'Make shorter', action: 'shorter' },
                  { label: 'Summarize selection', action: 'summarize' },
                  { label: 'Turn into bullet list', action: 'bullet_list' },
                  { label: 'Custom prompt…', action: 'custom' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.action}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    triggerSelectionAi(
                      opt.action,
                      opt.action === 'custom' ? '' : opt.label,
                    )
                  }
                  className="flex w-full items-center rounded-[10px] px-2.5 py-1.5 text-left hover:bg-[var(--bg-hover)]"
                >
                  {opt.label}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="mx-0.5 h-4 w-px bg-[var(--border-hairline)]" />

      {/* Turn Into Menu */}
      <div
        onMouseEnter={() => openSubmenuHover('turnInto')}
        onMouseLeave={scheduleSubmenuClose}
        className="relative"
      >
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            setActiveSubmenu((prev) => (prev === 'turnInto' ? null : 'turnInto'))
          }
          className={`inline-flex h-7 items-center gap-1 rounded-[10px] px-2 font-medium text-[var(--text-primary)] ${
            activeSubmenu === 'turnInto' ? 'bg-[var(--bg-hover)]' : 'hover:bg-[var(--bg-hover)]'
          }`}
        >
          <span>Turn into</span>
          <ChevronDown className="h-3 w-3 text-[var(--text-secondary)]" />
        </button>

        <AnimatePresence>
          {activeSubmenu === 'turnInto' && (
            <motion.div
              key="selection-turn-into-menu"
              initial={{ opacity: 0, scale: 0.96, y: slideY }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: slideY }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              onMouseEnter={cancelHoverClose}
              onMouseLeave={scheduleSubmenuClose}
              style={{
                boxShadow: 'var(--shadow-popover)',
                transformOrigin: `${flipUp ? 'bottom' : 'top'} ${flipLeft ? 'right' : 'left'}`,
              }}
              className={`absolute z-50 max-h-72 w-48 overflow-y-auto rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1.5 text-[13px] ${
                flipUp ? 'bottom-9' : 'top-9'
              } ${flipLeft ? 'right-0' : 'left-0'}`}
            >
              {(
                [
                  {
                    label: 'Text',
                    active: editor.isActive('paragraph') && !editor.isActive('bulletList') && !editor.isActive('orderedList') && !editor.isActive('taskList'),
                    run: () => editor.chain().focus().clearNodes().run(),
                  },
                  {
                    label: 'Heading 1',
                    active: editor.isActive('heading', { level: 1 }),
                    run: () => editor.chain().focus().toggleHeading({ level: 1 }).run(),
                  },
                  {
                    label: 'Heading 2',
                    active: editor.isActive('heading', { level: 2 }),
                    run: () => editor.chain().focus().toggleHeading({ level: 2 }).run(),
                  },
                  {
                    label: 'Heading 3',
                    active: editor.isActive('heading', { level: 3 }),
                    run: () => editor.chain().focus().toggleHeading({ level: 3 }).run(),
                  },
                  {
                    label: 'Bullet list',
                    active: editor.isActive('bulletList'),
                    run: () => editor.chain().focus().toggleBulletList().run(),
                  },
                  {
                    label: 'Numbered list',
                    active: editor.isActive('orderedList'),
                    run: () => editor.chain().focus().toggleOrderedList().run(),
                  },
                  {
                    label: 'To-do list',
                    active: editor.isActive('taskList'),
                    run: () => editor.chain().focus().toggleTaskList().run(),
                  },
                  {
                    label: 'Toggle list',
                    active: editor.isActive('toggleList'),
                    run: () => editor.chain().focus().toggleWrap('toggleList').run(),
                  },
                  {
                    label: 'Callout',
                    active: editor.isActive('callout'),
                    run: () => editor.chain().focus().toggleWrap('callout').run(),
                  },
                  {
                    label: 'Quote',
                    active: editor.isActive('blockquote'),
                    run: () => editor.chain().focus().toggleBlockquote().run(),
                  },
                  {
                    label: 'Code block',
                    active: editor.isActive('codeBlock'),
                    run: () => editor.chain().focus().toggleCodeBlock().run(),
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    opt.run();
                    setActiveSubmenu(null);
                  }}
                  className="flex w-full items-center justify-between rounded-[10px] px-2.5 py-1.5 text-left font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                >
                  <span>{opt.label}</span>
                  {opt.active && <Check className="h-3.5 w-3.5 text-[var(--accent-primary)]" />}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="mx-0.5 h-4 w-px bg-[var(--border-hairline)]" />

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleBold().run()}
        aria-label="Bold"
        aria-pressed={editor.isActive('bold')}
        title="Bold (⌘B)"
        className={`flex h-7 w-7 items-center justify-center rounded-[10px] hover:bg-[var(--bg-hover)] ${
          editor.isActive('bold') ? 'bg-[var(--bg-active)] text-[var(--text-primary)]' : ''
        }`}
      >
        <Bold className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleItalic().run()}
        aria-label="Italic"
        aria-pressed={editor.isActive('italic')}
        title="Italic (⌘I)"
        className={`flex h-7 w-7 items-center justify-center rounded-[10px] hover:bg-[var(--bg-hover)] ${
          editor.isActive('italic') ? 'bg-[var(--bg-active)] text-[var(--text-primary)]' : ''
        }`}
      >
        <Italic className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={e => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        aria-label="Underline"
        aria-pressed={editor.isActive('underline')}
        title="Underline (⌘/Ctrl U)"
        className="flex h-7 w-7 items-center justify-center rounded-[10px] hover:bg-[var(--bg-hover)] aria-pressed:bg-[var(--bg-active)]"
      >
        <Underline className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleStrike().run()}
        aria-label="Strikethrough"
        aria-pressed={editor.isActive('strike')}
        title="Strikethrough"
        className={`flex h-7 w-7 items-center justify-center rounded-[10px] hover:bg-[var(--bg-hover)] ${
          editor.isActive('strike') ? 'bg-[var(--bg-active)] text-[var(--text-primary)]' : ''
        }`}
      >
        <Strikethrough className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => editor.chain().focus().toggleCode().run()}
        aria-label="Inline code"
        aria-pressed={editor.isActive('code')}
        title="Inline code (⌘E)"
        className={`flex h-7 w-7 items-center justify-center rounded-[10px] hover:bg-[var(--bg-hover)] ${
          editor.isActive('code') ? 'bg-[var(--bg-active)] text-[var(--text-primary)]' : ''
        }`}
      >
        <Code className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          editor.chain().focus().insertInlineMath(selectionState.text).run();
        }}
        aria-label="Convert to inline math"
        title="Inline Math ($…$)"
        className="flex h-7 w-7 items-center justify-center rounded-[10px] hover:bg-[var(--bg-hover)]"
      >
        <Sigma className="h-3.5 w-3.5" />
      </button>

      {/* Text & Highlight Color Picker */}
      <div
        onMouseEnter={() => openSubmenuHover('color')}
        onMouseLeave={scheduleSubmenuClose}
        className="relative"
      >
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            setActiveSubmenu((prev) => (prev === 'color' ? null : 'color'))
          }
          aria-label="Text color and highlight"
          title={activeSubmenu === 'color' ? undefined : 'Text color & highlight'}
          className={`flex h-7 w-7 items-center justify-center rounded-[10px] font-semibold hover:bg-[var(--bg-hover)] ${
            activeSubmenu === 'color' || currentColorAttrs.color || currentColorAttrs.background
              ? 'bg-[var(--bg-active)]'
              : ''
          }`}
          style={{
            backgroundColor: currentColorAttrs.background
              ? currentColorAttrs.background.startsWith('#') || currentColorAttrs.background.startsWith('rgb')
                ? currentColorAttrs.background
                : `var(--pill-${currentColorAttrs.background}-bg)`
              : undefined,
          }}
        >
          <span className="flex flex-col items-center leading-none">
            <span className="text-[12px] font-bold">A</span>
            <span
              className="mt-[1px] h-[2.5px] w-3.5 rounded-full"
              style={{
                backgroundColor: currentColorAttrs.color
                  ? (NOTION_COLOR_SWATCHES.find((c) => c.id === currentColorAttrs.color)?.textHex ??
                    currentColorAttrs.color)
                  : 'var(--text-primary)',
              }}
            />
          </span>
        </button>

        <AnimatePresence>
          {activeSubmenu === 'color' && (
            <motion.div
              key="selection-color-menu"
              initial={{ opacity: 0, scale: 0.96, y: slideY }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: slideY }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              onMouseEnter={cancelHoverClose}
              onMouseLeave={scheduleSubmenuClose}
              style={{
                boxShadow: 'var(--shadow-popover)',
                transformOrigin: `${flipUp ? 'bottom' : 'top'} right`,
              }}
              className={`absolute right-0 z-50 w-[252px] rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-[12px] ${
                flipUp ? 'bottom-9' : 'top-9'
              }`}
            >
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  Text color
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyTextColor(null)}
                  className={`rounded-[6px] px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                    !currentColorAttrs.color
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  Automatic
                </button>
              </div>
              <div className="mb-2 grid grid-cols-7 gap-1.5">
                {UNIVERSAL_TEXT_PALETTE.map((c) => {
                  const isActive =
                    currentColorAttrs.color?.toLowerCase() === c.hex.toLowerCase();
                  return (
                    <button
                      key={`fg-${c.hex}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyTextColor(c.hex)}
                      aria-label={`${c.label} text`}
                      style={{ backgroundColor: c.hex }}
                      className={`flex h-6 w-6 items-center justify-center rounded-full border border-black/10 transition-transform hover:scale-110 ${
                        isActive
                          ? 'ring-2 ring-[var(--accent-primary)] ring-offset-2 ring-offset-[var(--bg-elevated)]'
                          : ''
                      }`}
                    >
                      {isActive && <Check className="h-3 w-3 text-white" strokeWidth={2.5} />}
                    </button>
                  );
                })}
              </div>
              <label className="mb-3 flex cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-hairline)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]">
                <input
                  type="color"
                  value={
                    currentColorAttrs.color?.startsWith('#')
                      ? currentColorAttrs.color
                      : '#2563EB'
                  }
                  onFocus={() => {
                    colorInputActiveRef.current = true;
                  }}
                  onBlur={() => {
                    colorInputActiveRef.current = false;
                  }}
                  onChange={(e) => applyTextColor(e.target.value)}
                  className="h-4 w-4 cursor-pointer rounded-full border-0 bg-transparent p-0"
                />
                <span>Custom text color…</span>
              </label>

              <div className="mb-1.5 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  Highlight
                </span>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => applyBackgroundColor(null)}
                  className={`rounded-[6px] px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
                    !currentColorAttrs.background
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  No Color
                </button>
              </div>
              <div className="mb-2 grid grid-cols-7 gap-1.5">
                {UNIVERSAL_HIGHLIGHT_PALETTE.map((c) => {
                  const isActive =
                    currentColorAttrs.background?.toLowerCase() === c.hex.toLowerCase();
                  return (
                    <button
                      key={`bg-${c.hex}`}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => applyBackgroundColor(c.hex)}
                      aria-label={`${c.label} highlight`}
                      style={{ backgroundColor: c.hex }}
                      className={`flex h-6 w-6 items-center justify-center rounded-[6px] border border-black/10 transition-transform hover:scale-110 ${
                        isActive
                          ? 'ring-2 ring-[var(--accent-primary)] ring-offset-2 ring-offset-[var(--bg-elevated)]'
                          : ''
                      }`}
                    >
                      {isActive && <Check className="h-3 w-3 text-[#1F2328]" strokeWidth={2.5} />}
                    </button>
                  );
                })}
              </div>
              <label className="flex cursor-pointer items-center gap-2 rounded-[8px] border border-[var(--border-hairline)] px-2 py-1 text-[11px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]">
                <input
                  type="color"
                  value={
                    currentColorAttrs.background?.startsWith('#')
                      ? currentColorAttrs.background
                      : '#FEF08A'
                  }
                  onFocus={() => {
                    colorInputActiveRef.current = true;
                  }}
                  onBlur={() => {
                    colorInputActiveRef.current = false;
                  }}
                  onChange={(e) => applyBackgroundColor(e.target.value)}
                  className="h-4 w-4 cursor-pointer rounded border-0 bg-transparent p-0"
                />
                <span>Custom highlight…</span>
              </label>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <button
        type="button"
        onMouseDown={e => e.preventDefault()}
        onClick={() => editor.chain().focus().unsetAllMarks().run()}
        aria-label="Clear formatting"
        title="Clear formatting (⌘/Ctrl Shift M)"
        className="flex h-7 w-7 items-center justify-center rounded-[10px] hover:bg-[var(--bg-hover)]"
      >
        <RemoveFormatting className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onMouseDown={e => e.preventDefault()}
        onClick={() => requestLink(editor)}
        aria-label="Add link"
        title="Add or edit link (⌘/Ctrl K)"
        className="flex h-7 w-7 items-center justify-center rounded-lg hover:bg-[var(--bg-hover)]"
      >
        <Link2 className="h-3.5 w-3.5" />
      </button>
    </motion.div>,
    document.body,
  );
}
