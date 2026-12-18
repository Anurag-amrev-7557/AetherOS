import { insertStudioBlock } from './insertStudioBlock';
import { requestLink } from './StudioLinks';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Editor } from '@tiptap/react';
import { computeSmartMenuPosition } from '@/core/ui/popoverPosition';
import {
  AlertTriangle,
  Bookmark,
  Link2,
  Paperclip,
  Workflow,
  Calendar,
  CheckCircle2,
  CheckSquare,
  ChevronRightSquare,
  ClipboardList,
  Clock,
  Code2,
  Columns2,
  Columns3,
  Columns4,
  FilePlus2,
  Heading1,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Lightbulb,
  List,
  ListOrdered,
  ListTree,
  Maximize2,
  MessageSquareQuote,
  Mic,
  Minus,
  MousePointerClick,
  Palette,
  Quote,
  RefreshCw,
  Search,
  Sigma,
  Sparkles,
  Table2,
  Type,
  X,
  type LucideIcon,
} from 'lucide-react';

export type SlashSection =
  | 'Basic blocks'
  | 'Media & Math'
  | 'Advanced & AI'
  | 'Page & Customize';

export interface SlashCommandContext {
  editor: Editor;
  onCreateSyncedBlock?: () => Promise<void> | void;
  onCreateSubpage?: () => Promise<void> | void;
  onOpenAi?: () => void;
  onInsertNotetaker?: () => void;
  onInsertImage?: (allFiles?: boolean) => void;
  onUpdateNoteStyle?: (patch: { font?: 'sans' | 'serif' | 'mono' }) => void;
  onToggleFullWidth?: () => void;
  onToggleSmallText?: () => void;
  onAddCover?: () => void;
}

export interface SlashCommandItem {
  id: string;
  section: SlashSection;
  label: string;
  keywords: string[];
  description: string;
  icon: LucideIcon;
  execute: (ctx: SlashCommandContext) => void;
}

export const SLASH_COMMANDS: readonly SlashCommandItem[] = [
  // Basic blocks
  {
    id: 'h1',
    section: 'Basic blocks',
    label: 'Heading 1',
    keywords: ['h1', 'title'],
    description: 'Large section title',
    icon: Heading1,
    execute: ({ editor }) => editor.chain().focus().toggleHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    section: 'Basic blocks',
    label: 'Heading 2',
    keywords: ['h2', 'subtitle'],
    description: 'Medium section heading',
    icon: Heading2,
    execute: ({ editor }) => editor.chain().focus().toggleHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    section: 'Basic blocks',
    label: 'Heading 3',
    keywords: ['h3'],
    description: 'Small section heading',
    icon: Heading3,
    execute: ({ editor }) => editor.chain().focus().toggleHeading({ level: 3 }).run(),
  },
  {
    id: 'bullet',
    section: 'Basic blocks',
    label: 'Bullet List',
    keywords: ['ul', 'list'],
    description: 'Unordered list of items',
    icon: List,
    execute: ({ editor }) => editor.chain().focus().toggleBulletList().run(),
  },
  {
    id: 'ordered',
    section: 'Basic blocks',
    label: 'Numbered List',
    keywords: ['ol', 'numbers'],
    description: 'Ordered step-by-step list',
    icon: ListOrdered,
    execute: ({ editor }) => editor.chain().focus().toggleOrderedList().run(),
  },
  {
    id: 'task',
    section: 'Basic blocks',
    label: 'To-do List',
    keywords: ['todo', 'checkbox', 'task'],
    description: 'Interactive to-do checkboxes',
    icon: CheckSquare,
    execute: ({ editor }) => editor.chain().focus().toggleTaskList().run(),
  },
  {
    id: 'toggle',
    section: 'Basic blocks',
    label: 'Toggle List',
    keywords: ['toggle', 'collapse', 'accordion'],
    description: 'Collapsible nested content',
    icon: ChevronRightSquare,
    execute: ({ editor }) =>
      editor.chain().focus().setToggleBlock({ headingLevel: 0 }).run(),
  },
  {
    id: 'toggle1',
    section: 'Basic blocks',
    label: 'Toggle Heading 1',
    keywords: ['toggle1', 'h1'],
    description: 'Collapsible large heading',
    icon: Heading1,
    execute: ({ editor }) =>
      editor.chain().focus().setToggleBlock({ headingLevel: 1 }).run(),
  },
  {
    id: 'toggle2',
    section: 'Basic blocks',
    label: 'Toggle Heading 2',
    keywords: ['toggle2', 'h2'],
    description: 'Collapsible medium heading',
    icon: Heading2,
    execute: ({ editor }) =>
      editor.chain().focus().setToggleBlock({ headingLevel: 2 }).run(),
  },
  {
    id: 'toggle3',
    section: 'Basic blocks',
    label: 'Toggle Heading 3',
    keywords: ['toggle3', 'h3'],
    description: 'Collapsible small heading',
    icon: Heading3,
    execute: ({ editor }) =>
      editor.chain().focus().setToggleBlock({ headingLevel: 3 }).run(),
  },
  {
    id: 'callout',
    section: 'Basic blocks',
    label: 'Callout',
    keywords: ['callout', 'note', 'banner'],
    description: 'Highlighted info box with icon',
    icon: MessageSquareQuote,
    execute: ({ editor }) => editor.chain().focus().setCallout().run(),
  },
  {
    id: 'quote',
    section: 'Basic blocks',
    label: 'Quote',
    keywords: ['blockquote'],
    description: 'Capture a quote or excerpt',
    icon: Quote,
    execute: ({ editor }) => editor.chain().focus().toggleBlockquote().run(),
  },
  {
    id: 'page',
    section: 'Basic blocks',
    label: 'Subpage Card',
    keywords: ['page', 'subpage', 'nested', 'card'],
    description: 'Create a nested Craft-style subpage',
    icon: FilePlus2,
    execute: ({ onCreateSubpage }) => {
      void onCreateSubpage?.();
    },
  },
  {
    id: 'today',
    section: 'Basic blocks',
    label: 'Today’s Date',
    keywords: ['date', 'today', 'now', 'timestamp'],
    description: 'Insert formatted current date',
    icon: Calendar,
    execute: ({ editor }) => {
      const formatted = new Date().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      editor.chain().focus().insertContent(`${formatted} `).run();
    },
  },
  {
    id: 'divider',
    section: 'Basic blocks',
    label: 'Divider',
    keywords: ['hr', 'line'],
    description: 'Subtle 1px hairline separator',
    icon: Minus,
    execute: ({ editor }) => editor.chain().focus().setHorizontalRule().run(),
  },

  // Media & Math
  {
    id: 'table',
    section: 'Media & Math',
    label: 'Table',
    keywords: ['table', 'grid', 'rows', 'columns'],
    description: 'Insert a simple 3×3 table',
    icon: Table2,
    execute: ({ editor }) =>
      editor
        .chain()
        .focus()
        .insertTable({ rows: 3, cols: 3, withHeaderRow: true })
        .run(),
  },
  {
    id: 'image',
    section: 'Media & Math',
    label: 'Image',
    keywords: ['image', 'photo', 'picture', 'upload'],
    description: 'Upload an image stored locally in OPFS',
    icon: ImageIcon,
    execute: ({ onInsertImage }) => {
      onInsertImage?.();
    },
  },
  {
    id: 'link',
    section: 'Media & Math',
    label: 'Link',
    keywords: ['hyperlink', 'url'],
    description: 'Add a clickable text link',
    icon: Link2,
    execute: ({ editor }) => requestLink(editor),
  },
  {
    id: 'bookmark',
    section: 'Media & Math',
    label: 'Web Bookmark',
    keywords: ['bookmark', 'link', 'url', 'web', 'embed', 'youtube', 'drive', 'reference'],
    description: 'Save a web page, Drive file or video as a card',
    icon: Bookmark,
    execute: ({ editor }) => requestLink(editor, true),
  },
  {
    id: 'file',
    section: 'Media & Math',
    label: 'Attach files',
    keywords: ['attachment', 'upload', 'document', 'audio', 'video', 'pdf', 'media'],
    description: 'Add PDFs, recordings, datasets or other files',
    icon: Paperclip,
    execute: ({ onInsertImage }) => onInsertImage?.(true),
  },
  {
    id: 'flowchart',
    section: 'Media & Math',
    label: 'Flowchart',
    keywords: ['diagram', 'process', 'graph'],
    description: 'Draw paths and branches from text',
    icon: Workflow,
    execute: ({ editor }) => insertStudioBlock(editor, 'flowchart'),
  },
  {
    id: 'code',
    section: 'Media & Math',
    label: 'Code Block',
    keywords: ['code', 'snippet'],
    description: 'Syntax-highlighted code fence',
    icon: Code2,
    execute: ({ editor }) => editor.chain().focus().toggleCodeBlock().run(),
  },
  {
    id: 'math',
    section: 'Media & Math',
    label: 'Block Equation',
    keywords: ['math', 'katex', 'latex', 'formula'],
    description: 'Render KaTeX display equation',
    icon: Sigma,
    execute: ({ editor }) => editor.chain().focus().insertMathBlock('E = mc^2').run(),
  },
  {
    id: '2col',
    section: 'Media & Math',
    label: '2 Columns',
    keywords: ['2col', 'columns', 'split'],
    description: 'Split block into 2 columns',
    icon: Columns2,
    execute: ({ editor }) => editor.chain().focus().insertColumns(2).run(),
  },
  {
    id: '3col',
    section: 'Media & Math',
    label: '3 Columns',
    keywords: ['3col', 'columns'],
    description: 'Split block into 3 columns',
    icon: Columns3,
    execute: ({ editor }) => editor.chain().focus().insertColumns(3).run(),
  },
  {
    id: '4col',
    section: 'Media & Math',
    label: '4 Columns',
    keywords: ['4col', 'columns'],
    description: 'Split block into 4 columns',
    icon: Columns4,
    execute: ({ editor }) => editor.chain().focus().insertColumns(4).run(),
  },

  // Advanced & AI
  {
    id: 'ai',
    section: 'Advanced & AI',
    label: 'Ask AI',
    keywords: ['ai', 'ask', 'write', 'summarize'],
    description: 'Draft, summarize, or extract tasks',
    icon: Sparkles,
    execute: ({ onOpenAi }) => onOpenAi?.(),
  },
  {
    id: 'meet',
    section: 'Advanced & AI',
    label: 'AI Meeting Notes',
    keywords: ['meet', 'notetaker', 'transcribe', 'voice'],
    description: 'Live transcript & action items',
    icon: Mic,
    execute: ({ editor, onInsertNotetaker }) => {
      if (onInsertNotetaker) {
        onInsertNotetaker();
      } else {
        editor.chain().focus().insertNotetakerBlock({ autoStart: false }).run();
      }
    },
  },
  {
    id: 'synced',
    section: 'Advanced & AI',
    label: 'Synced Block',
    keywords: ['synced', 'mirror', 'reuse'],
    description: 'Two-way synced block across pages',
    icon: RefreshCw,
    execute: ({ onCreateSyncedBlock }) => {
      void onCreateSyncedBlock?.();
    },
  },
  {
    id: 'toc',
    section: 'Advanced & AI',
    label: 'Table of Contents',
    keywords: ['toc', 'outline', 'headings'],
    description: 'Auto-updating page outline',
    icon: ListTree,
    execute: ({ editor }) => editor.chain().focus().insertTableOfContents().run(),
  },
  {
    id: 'button',
    section: 'Advanced & AI',
    label: 'Action Button',
    keywords: ['button', 'action', 'automation'],
    description: 'Trigger template, task, or log',
    icon: MousePointerClick,
    execute: ({ editor }) => editor.chain().focus().insertActionButton().run(),
  },
  {
    id: 'time',
    section: 'Basic blocks',
    label: 'Current Time',
    keywords: ['time', 'clock', 'now', 'timestamp'],
    description: 'Insert formatted current time',
    icon: Clock,
    execute: ({ editor }) => {
      const formatted = new Date().toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      editor.chain().focus().insertContent(`${formatted} `).run();
    },
  },
  {
    id: 'tip-callout',
    section: 'Basic blocks',
    label: 'Tip Callout',
    keywords: ['tip', 'idea', 'callout', 'lightbulb'],
    description: 'Amber callout for helpful tips',
    icon: Lightbulb,
    execute: ({ editor }) =>
      editor.chain().focus().setCallout({ icon: '💡', color: 'yellow' }).run(),
  },
  {
    id: 'warning-callout',
    section: 'Basic blocks',
    label: 'Warning Callout',
    keywords: ['warning', 'alert', 'caution', 'callout'],
    description: 'Red-tinted warning banner',
    icon: AlertTriangle,
    execute: ({ editor }) =>
      editor.chain().focus().setCallout({ icon: '⚠️', color: 'red' }).run(),
  },
  {
    id: 'success-callout',
    section: 'Basic blocks',
    label: 'Success Callout',
    keywords: ['success', 'done', 'check', 'callout'],
    description: 'Green-tinted completion banner',
    icon: CheckCircle2,
    execute: ({ editor }) =>
      editor.chain().focus().setCallout({ icon: '✅', color: 'green' }).run(),
  },
  {
    id: 'meeting-template',
    section: 'Advanced & AI',
    label: 'Meeting Agenda',
    keywords: ['meeting', 'agenda', 'template', 'notes'],
    description: 'Insert Agenda, Decisions & Action Items',
    icon: ClipboardList,
    execute: ({ editor }) =>
      editor
        .chain()
        .focus()
        .insertContent([
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Agenda' }] },
          { type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph' }] }] },
          { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Action Items' }] },
          { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [{ type: 'paragraph' }] }] },
        ])
        .run(),
  },

  // Page & Customize
  {
    id: 'full-width',
    section: 'Page & Customize',
    label: 'Toggle Full Width',
    keywords: ['width', 'full', 'wide', 'layout', 'customize'],
    description: 'Expand or constrain page prose width',
    icon: Maximize2,
    execute: ({ onToggleFullWidth }) => onToggleFullWidth?.(),
  },
  {
    id: 'small-text',
    section: 'Page & Customize',
    label: 'Toggle Small Text',
    keywords: ['small', 'compact', 'font', 'size', 'customize'],
    description: 'Switch between standard & compact text',
    icon: Type,
    execute: ({ onToggleSmallText }) => onToggleSmallText?.(),
  },
  {
    id: 'font-sans',
    section: 'Page & Customize',
    label: 'Font: Sans',
    keywords: ['sans', 'font', 'typography', 'customize'],
    description: 'Use clean modern Sans typography',
    icon: Type,
    execute: ({ onUpdateNoteStyle }) => onUpdateNoteStyle?.({ font: 'sans' }),
  },
  {
    id: 'font-serif',
    section: 'Page & Customize',
    label: 'Font: Serif',
    keywords: ['serif', 'font', 'editorial', 'typography', 'customize'],
    description: 'Use editorial Serif typography',
    icon: Type,
    execute: ({ onUpdateNoteStyle }) => onUpdateNoteStyle?.({ font: 'serif' }),
  },
  {
    id: 'font-mono',
    section: 'Page & Customize',
    label: 'Font: Mono',
    keywords: ['mono', 'monospace', 'font', 'code', 'customize'],
    description: 'Use technical Monospace typography',
    icon: Code2,
    execute: ({ onUpdateNoteStyle }) => onUpdateNoteStyle?.({ font: 'mono' }),
  },
  {
    id: 'add-cover',
    section: 'Page & Customize',
    label: 'Add Page Cover',
    keywords: ['cover', 'banner', 'header', 'theme', 'customize'],
    description: 'Add a curated cover header to this page',
    icon: Palette,
    execute: ({ onAddCover }) => onAddCover?.(),
  },
] as const;

const SECTION_ORDER: SlashSection[] = [
  'Basic blocks',
  'Media & Math',
  'Advanced & AI',
  'Page & Customize',
];

export interface SlashCommandMenuProps {
  editor: Editor;
  open: boolean;
  query: string;
  position: { top: number; left: number };
  range: { from: number; to: number } | null;
  onCreateSyncedBlock?: () => Promise<void> | void;
  onCreateSubpage?: () => Promise<void> | void;
  onOpenAi?: () => void;
  onInsertNotetaker?: () => void;
  onInsertImage?: (allFiles?: boolean) => void;
  onUpdateNoteStyle?: (patch: { font?: 'sans' | 'serif' | 'mono' }) => void;
  onToggleFullWidth?: () => void;
  onToggleSmallText?: () => void;
  onAddCover?: () => void;
  onClose: () => void;
}

export function SlashCommandMenu({
  editor,
  open,
  query,
  position,
  range,
  onCreateSyncedBlock,
  onCreateSubpage,
  onOpenAi,
  onInsertNotetaker,
  onInsertImage,
  onUpdateNoteStyle,
  onToggleFullWidth,
  onToggleSmallText,
  onAddCover,
  onClose,
}: SlashCommandMenuProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [localSearch, setLocalSearch] = useState('');
  const menuRef = useRef<HTMLDivElement | null>(null);

  const effectiveQuery = (localSearch.trim() || query).trim().toLowerCase();

  const filtered = useMemo(() => {
    const ordered = SECTION_ORDER.flatMap(section => SLASH_COMMANDS.filter(item => item.section === section));
    if (!effectiveQuery) return ordered;
    const exact = ordered.find(item => item.id === effectiveQuery);
    if (exact) return [exact];
    return ordered.filter(
      (item) =>
        item.id.includes(effectiveQuery) ||
        item.label.toLowerCase().includes(effectiveQuery) ||
        item.description.toLowerCase().includes(effectiveQuery) ||
        item.keywords.some((kw) => kw.includes(effectiveQuery)),
    );
  }, [effectiveQuery]);

  useEffect(() => {
    if (open) setLocalSearch('');
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [effectiveQuery, open]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || (!filtered.length && !localSearch.trim())) return;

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
        if (!chosen || !range) return;
        event.preventDefault();
        event.stopPropagation();
        editor.chain().focus().deleteRange(range).run();
        chosen.execute({
          editor,
          onCreateSyncedBlock,
          onCreateSubpage,
          onOpenAi,
          onInsertNotetaker,
          onInsertImage,
          onUpdateNoteStyle,
          onToggleFullWidth,
          onToggleSmallText,
          onAddCover,
        });
        onClose();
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
    filtered,
    localSearch,
    selectedIndex,
    range,
    editor,
    onCreateSyncedBlock,
    onCreateSubpage,
    onOpenAi,
    onInsertNotetaker,
    onInsertImage,
    onUpdateNoteStyle,
    onToggleFullWidth,
    onToggleSmallText,
    onAddCover,
    onClose,
  ]);

  useEffect(() => {
    if (open) menuRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selectedIndex, open]);

  if (!open || !range || (filtered.length === 0 && !localSearch.trim())) {
    return null;
  }

  let runningIdx = 0;

  const smartPos = computeSmartMenuPosition(position.left, position.top, 320, 380);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      ref={menuRef}
      role="listbox"
      aria-label="Slash commands"
      style={{
        top: `${smartPos.top}px`,
        left: `${smartPos.left}px`,
        boxShadow: 'var(--shadow-popover)',
      }}
      className="fixed z-[80] w-[320px] overflow-hidden rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2"
    >
      <div className="mb-2 flex h-9 items-center gap-2.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-input)] px-3.5 focus-within:border-[var(--border-strong)]">
        <Search className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
        <input
          type="text"
          value={localSearch}
          onChange={(e) => setLocalSearch(e.target.value)}
          placeholder="Search commands…"
          aria-label="Search slash commands"
          className="w-full bg-transparent text-[13.5px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
        />
        {localSearch && (
          <button
            type="button"
            onClick={() => setLocalSearch('')}
            aria-label="Clear command search"
            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      <div className="max-h-72 overflow-y-auto pr-0.5">
        {filtered.length === 0 ? (
          <p className="px-2 py-4 text-center text-[12.5px] text-[var(--text-muted)]">
            No matching commands
          </p>
        ) : (
          SECTION_ORDER.map((section) => {
          const sectionItems = filtered.filter((item) => item.section === section);
          if (sectionItems.length === 0) return null;

          return (
            <div key={section} className="mb-1.5 last:mb-0">
              <div className="px-2 py-1 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                {section}
              </div>
              <div className="flex flex-col gap-0.5">
                {sectionItems.map((item) => {
                  const idx = runningIdx;
                  runningIdx += 1;
                  const Icon = item.icon;
                  const isSelected = idx === selectedIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onMouseEnter={() => setSelectedIndex(idx)}
                      onClick={() => {
                        editor.chain().focus().deleteRange(range).run();
                        item.execute({
                          editor,
                          onCreateSyncedBlock,
                          onCreateSubpage,
                          onOpenAi,
                          onInsertNotetaker,
                          onInsertImage,
                          onUpdateNoteStyle,
                          onToggleFullWidth,
                          onToggleSmallText,
                          onAddCover,
                        });
                        onClose();
                      }}
                      className={`flex items-center gap-2.5 rounded-[10px] px-2 py-1.5 text-left transition-colors ${
                        isSelected
                          ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                        <Icon
                          className={`h-4 w-4 ${
                            isSelected
                              ? 'text-[var(--accent-primary)]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                          aria-hidden="true"
                        />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[14px] font-semibold leading-tight text-[var(--text-primary)]">
                          {item.label}
                        </div>
                        <div className="truncate text-[13px] text-[var(--text-secondary)]">
                          {item.description}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })
        )}
      </div>
    </div>,
    document.body,
  );
}
