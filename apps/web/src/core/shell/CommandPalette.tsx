import { useMemo, useState, type ReactNode } from 'react';
import type { LensId, ObjectType } from '@aether/shared';
import { Command } from 'cmdk';
import {
  BookOpen,
  CheckSquare,
  Download,
  FilePlus2,
  FileText,
  Highlighter,
  Inbox,
  MessageSquare,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserPlus,
  type LucideIcon,
} from 'lucide-react';
import { useDatabase } from '@/core/db';
import {
  useHybridSearch,
  type MatchSource,
  type SearchableObjectType,
} from '@/core/search';
import { Badge, KbdShortcut } from '@/design/primitives';
import { LENSES } from './lenses';

export interface QuickAction {
  id: string;
  label: string;
  objectType: ObjectType;
  targetLens: LensId;
  shortcut: readonly string[];
  icon: LucideIcon;
}

export const QUICK_ACTIONS: readonly QuickAction[] = [
  {
    id: 'new-note',
    label: 'New Note',
    objectType: 'note',
    targetLens: 'studio',
    shortcut: ['⌘', 'N'],
    icon: FilePlus2,
  },
  {
    id: 'capture-shelf',
    label: 'Capture to Shelf',
    objectType: 'shelf_item',
    targetLens: 'shelf',
    shortcut: ['⌘', '⇧', 'C'],
    icon: Inbox,
  },
  {
    id: 'new-task',
    label: 'New Task',
    objectType: 'task',
    targetLens: 'cockpit',
    shortcut: ['⌘', 'T'],
    icon: CheckSquare,
  },
  {
    id: 'add-person',
    label: 'Add Person',
    objectType: 'person',
    targetLens: 'people',
    shortcut: ['⌘', 'P'],
    icon: UserPlus,
  },
] as const;

type ScopeFilter = 'all' | 'note' | 'bookmark' | 'highlight';

const SCOPE_PILLS: { id: ScopeFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'note', label: 'Notes' },
  { id: 'bookmark', label: 'Vault' },
  { id: 'highlight', label: 'Highlights' },
];

const OBJECT_TYPE_TO_LENS: Record<ObjectType, LensId> = {
  note: 'studio',
  daily_note: 'today',
  bookmark: 'vault',
  highlight: 'vault',
  shelf_item: 'shelf',
  canvas: 'studio',
  person: 'people',
  task: 'cockpit',
  synced_block: 'studio',
};

const MATCH_SOURCE_BADGE: Record<
  MatchSource,
  { label: string; tone: 'neutral' | 'accent' | 'success' }
> = {
  exact: { label: 'Exact', tone: 'neutral' },
  semantic: { label: 'Semantic', tone: 'accent' },
  hybrid: { label: 'Hybrid', tone: 'success' },
};

const RESULT_ICON: Record<SearchableObjectType, LucideIcon> = {
  note: FileText,
  bookmark: BookOpen,
  highlight: Highlighter,
};

function renderHighlightedSnippet(snippet: string): ReactNode {
  if (!snippet) return null;
  const parts = snippet.split(/(\[\[.*?\]\])/g);
  return parts.map((part, idx) => {
    if (part.startsWith('[[') && part.endsWith(']]')) {
      const inner = part.slice(2, -2);
      return (
        <mark
          key={idx}
          className="rounded-[10px] bg-[var(--accent-soft)] px-0.5 text-[var(--accent-text)]"
        >
          {inner}
        </mark>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelectLens: (lens: LensId) => void;
  onSelectObject: (type: ObjectType, id: string, targetLens: LensId) => void;
  onTriggerAction: (action: QuickAction, customTitle?: string) => void;
  onOpenBackup: (tab: 'export' | 'import' | 'restore') => void;
  onOpenTrash?: () => void;
  onOpenComments?: () => void;
  onSmartCapture?: (rawInput: string) => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  onSelectLens,
  onSelectObject,
  onTriggerAction,
  onOpenBackup,
  onOpenTrash,
  onOpenComments,
  onSmartCapture,
}: CommandPaletteProps) {
  const { session } = useDatabase();
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<ScopeFilter>('all');

  const searchTypes = useMemo<SearchableObjectType[]>(
    () =>
      scope === 'all'
        ? ['note', 'bookmark', 'highlight']
        : [scope],
    [scope],
  );

  const { results, isSearchingSemantic } = useHybridSearch({
    query,
    types: searchTypes,
    accessToken: session?.access_token,
  });

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      setQuery('');
    }
    onOpenChange(nextOpen);
  };

  const trimmed = query.trim();
  const qLower = trimmed.toLowerCase();

  const filteredLenses = useMemo(
    () =>
      LENSES.filter((lens) =>
        qLower
          ? lens.label.toLowerCase().includes(qLower) ||
            lens.description.toLowerCase().includes(qLower)
          : true,
      ),
    [qLower],
  );

  return (
    <Command.Dialog
      open={open}
      onOpenChange={handleOpenChange}
      shouldFilter={false}
      label="Aether OS Command Palette"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 pt-[14vh]"
    >
      <div
        className="w-full max-w-2xl overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
        style={{ boxShadow: 'var(--shadow-modal)' }}
      >
        <div className="flex h-[52px] items-center gap-3 border-b border-[var(--border-hairline)] px-4">
          <Search
            className="h-5 w-5 shrink-0 text-[var(--text-secondary)]"
            aria-hidden="true"
          />
          <Command.Input
            value={query}
            onValueChange={setQuery}
            placeholder="Search notes, Vault articles, highlights, or switch lens…"
            className="w-full bg-transparent text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
          />
          {isSearchingSemantic && (
            <Sparkles
              className="h-4 w-4 shrink-0 animate-pulse text-[var(--accent-primary)]"
              aria-label="Searching semantic index"
            />
          )}
          <KbdShortcut keys={['ESC']} />
        </div>

        {/* Scope filter pills */}
        <div className="flex items-center gap-2 border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4 py-2.5">
          {SCOPE_PILLS.map((pill) => (
            <button
              key={pill.id}
              type="button"
              onClick={() => setScope(pill.id)}
              className={`h-[28px] rounded-[10px] border px-2.5 text-[13px] font-medium transition-colors ${
                scope === pill.id
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              {pill.label}
            </button>
          ))}
        </div>

        <Command.List className="max-h-[420px] overflow-y-auto p-2.5">
          <Command.Empty className="py-10 text-center text-[14px] text-[var(--text-secondary)]">
            No matching objects or commands.
          </Command.Empty>

          {trimmed.length > 0 && onSmartCapture && (
            <Command.Group
              heading="Smart Capture"
              className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[13px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-[var(--text-secondary)]"
            >
              <Command.Item
                value={`smart-capture-${trimmed}`}
                onSelect={() => {
                  onSmartCapture(trimmed);
                  handleOpenChange(false);
                }}
                className="flex min-h-[42px] cursor-pointer items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[14.5px] text-[var(--text-primary)] aria-selected:bg-[var(--bg-active)]"
              >
                <span>Smart-capture: “{trimmed}”</span>
                <span className="font-mono text-[12px] text-[var(--text-muted)]">
                  Auto-route ↵
                </span>
              </Command.Item>
            </Command.Group>
          )}

          {trimmed.length > 0 && results.length > 0 && (
            <>
              <Command.Group
                heading="Hybrid Search Results"
                className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-[13px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-[var(--text-secondary)]"
              >
                {results.map((res) => {
                  const Icon = RESULT_ICON[res.objectType];
                  const matchMeta = MATCH_SOURCE_BADGE[res.matchSource];
                  return (
                    <Command.Item
                      key={res.objectId}
                      value={`${res.objectType}-${res.objectId}`}
                      onSelect={() => {
                        onSelectObject(
                          res.objectType,
                          res.objectId,
                          OBJECT_TYPE_TO_LENS[res.objectType],
                        );
                        handleOpenChange(false);
                      }}
                      className="flex min-h-[42px] cursor-pointer flex-col justify-center gap-1 rounded-[10px] px-3 py-2 text-[15px] text-[var(--text-secondary)] aria-selected:bg-[var(--bg-active)] aria-selected:text-[var(--text-primary)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-2.5">
                          <Icon
                            className="h-[18px] w-[18px] shrink-0 text-[var(--accent-primary)]"
                            aria-hidden="true"
                          />
                          <span className="truncate font-medium text-[var(--text-primary)]">
                            {res.title}
                          </span>
                        </span>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <Badge tone={matchMeta.tone}>
                            {matchMeta.label}
                          </Badge>
                          <Badge tone="neutral">
                            {res.objectType}
                          </Badge>
                        </div>
                      </div>
                      {res.snippet && (
                        <p className="line-clamp-2 pl-7 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                          {renderHighlightedSnippet(res.snippet)}
                        </p>
                      )}
                    </Command.Item>
                  );
                })}
              </Command.Group>
              <Command.Separator className="my-2 h-px bg-[var(--border-hairline)]" />
            </>
          )}

          <Command.Group
            heading="Quick Actions"
            className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-[13px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-[var(--text-secondary)]"
          >
            {QUICK_ACTIONS.map((action) => {
              const Icon = action.icon;
              return (
                <Command.Item
                  key={action.id}
                  value={action.id}
                  onSelect={() => {
                    onTriggerAction(action, trimmed || undefined);
                    handleOpenChange(false);
                  }}
                  className="flex min-h-[42px] cursor-pointer items-center justify-between rounded-[10px] px-3 py-2 text-[15px] text-[var(--text-secondary)] aria-selected:bg-[var(--bg-active)] aria-selected:text-[var(--text-primary)]"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-[18px] w-[18px] text-[var(--accent-primary)]" aria-hidden="true" />
                    <span>
                      {action.label}
                      {trimmed ? `: “${trimmed}”` : ''}
                    </span>
                  </span>
                  <KbdShortcut keys={action.shortcut} />
                </Command.Item>
              );
            })}
            <Command.Item
              value="export-workspace-backup"
              onSelect={() => {
                onOpenBackup('export');
                handleOpenChange(false);
              }}
              className="flex min-h-[42px] cursor-pointer items-center justify-between rounded-[10px] px-3 py-2 text-[15px] text-[var(--text-secondary)] aria-selected:bg-[var(--bg-active)] aria-selected:text-[var(--text-primary)]"
            >
              <span className="flex items-center gap-2.5">
                <Download className="h-[18px] w-[18px] text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Export Workspace Backup (.aether.zip)</span>
              </span>
            </Command.Item>

            <Command.Item
              value="import-markdown-notion-zip"
              onSelect={() => {
                onOpenBackup('import');
                handleOpenChange(false);
              }}
              className="flex min-h-[42px] cursor-pointer items-center justify-between rounded-[10px] px-3 py-2 text-[15px] text-[var(--text-secondary)] aria-selected:bg-[var(--bg-active)] aria-selected:text-[var(--text-primary)]"
            >
              <span className="flex items-center gap-2.5">
                <Upload className="h-[18px] w-[18px] text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Import Markdown or Notion ZIP</span>
              </span>
            </Command.Item>

            <Command.Item
              value="restore-from-backup"
              onSelect={() => {
                onOpenBackup('restore');
                handleOpenChange(false);
              }}
              className="flex min-h-[42px] cursor-pointer items-center justify-between rounded-[10px] px-3 py-2 text-[15px] text-[var(--text-secondary)] aria-selected:bg-[var(--bg-active)] aria-selected:text-[var(--text-primary)]"
            >
              <span className="flex items-center gap-2.5">
                <Upload className="h-[18px] w-[18px] text-[var(--accent-primary)]" aria-hidden="true" />
                <span>Restore from Backup (.aether.zip)</span>
              </span>
            </Command.Item>

            {onOpenTrash && (
              <Command.Item
                value="open-trash-recovery"
                onSelect={() => {
                  onOpenTrash();
                  handleOpenChange(false);
                }}
                className="flex min-h-[42px] cursor-pointer items-center justify-between rounded-[10px] px-3 py-2 text-[15px] text-[var(--text-secondary)] aria-selected:bg-[var(--bg-active)] aria-selected:text-[var(--text-primary)]"
              >
                <span className="flex items-center gap-2.5">
                  <Trash2 className="h-[18px] w-[18px] text-[var(--text-secondary)]" aria-hidden="true" />
                  <span>Open Trash & Recovery</span>
                </span>
              </Command.Item>
            )}

            {onOpenComments && (
              <Command.Item
                value="open-page-comments-context"
                onSelect={() => {
                  onOpenComments();
                  handleOpenChange(false);
                }}
                className="flex min-h-[42px] cursor-pointer items-center justify-between rounded-[10px] px-3 py-2 text-[15px] text-[var(--text-secondary)] aria-selected:bg-[var(--bg-active)] aria-selected:text-[var(--text-primary)]"
              >
                <span className="flex items-center gap-2.5">
                  <MessageSquare className="h-[18px] w-[18px] text-[var(--text-secondary)]" aria-hidden="true" />
                  <span>Toggle Context & Comments Rail</span>
                </span>
                <KbdShortcut keys={['⌘', '⇧', 'B']} />
              </Command.Item>
            )}
          </Command.Group>

          {filteredLenses.length > 0 && (
            <>
              <Command.Separator className="my-2 h-px bg-[var(--border-hairline)]" />
              <Command.Group
                heading="Switch Lens"
                className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-2 [&_[cmdk-group-heading]]:text-[13px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-[var(--text-secondary)]"
              >
                {filteredLenses.map((lens) => {
                  const Icon = lens.icon;
                  return (
                    <Command.Item
                      key={lens.id}
                      value={`lens-${lens.id}`}
                      onSelect={() => {
                        onSelectLens(lens.id);
                        handleOpenChange(false);
                      }}
                      className="flex min-h-[42px] cursor-pointer items-center justify-between rounded-[10px] px-3 py-2 text-[15px] text-[var(--text-secondary)] aria-selected:bg-[var(--bg-active)] aria-selected:text-[var(--text-primary)]"
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon className="h-[18px] w-[18px] text-[var(--text-secondary)]" aria-hidden="true" />
                        <span>{lens.label}</span>
                      </span>
                      <KbdShortcut keys={['⌘', lens.shortcutDigit]} />
                    </Command.Item>
                  );
                })}
              </Command.Group>
            </>
          )}
        </Command.List>
      </div>
    </Command.Dialog>
  );
}
