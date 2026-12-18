import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  Copy,
  FileText,
  Inbox,
  Library,
  Network,
  Pencil,
  Plus,
  Search,
  Star,
  Trash2,
  Users,
} from 'lucide-react';
import type { LensId, TypedAetherObject } from '@aether/shared';
import { useEdgesByRelation, useObjectMutations, useObjects } from '@/core/db';
import { useSupertags } from '@/core/supertags';
import { Tooltip } from '@/design/primitives';

export interface LibraryViewProps {
  onSelectLens: (lens: LensId) => void;
  onSelectNote: (noteId: string) => void;
  onSelectCanvas: (canvasId: string) => void;
}

type LibraryTab =
  | 'all'
  | 'notes'
  | 'vault'
  | 'canvases'
  | 'people'
  | 'shelf';

const TAB_TO_SUB_LENS: Partial<Record<LibraryTab, LensId>> = {
  vault: 'vault',
  people: 'people',
  shelf: 'shelf',
};

export function LibraryView({
  onSelectLens,
  onSelectNote,
  onSelectCanvas,
}: LibraryViewProps) {
  const { data: allObjects } = useObjects();
  const { createObject, updateObject, deleteObject } = useObjectMutations();
  const { supertags } = useSupertags();
  const { data: supertagEdges } = useEdgesByRelation('has_supertag');

  const [activeTab, setActiveTab] = useState<LibraryTab>('all');
  const [selectedSupertagId, setSelectedSupertagId] = useState<string | null>(
    null,
  );
  const [query, setQuery] = useState('');
  const [newMenuOpen, setNewMenuOpen] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const newMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!newMenuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (newMenuRef.current && !newMenuRef.current.contains(e.target as Node)) {
        setNewMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNewMenuOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [newMenuOpen]);

  const items = useMemo(() => {
    let base = allObjects;
    if (activeTab === 'notes') {
      base = base.filter((o) => o.type === 'note' || o.type === 'daily_note');
    } else if (activeTab === 'vault') {
      base = base.filter((o) => o.type === 'bookmark');
    } else if (activeTab === 'canvases') {
      base = base.filter((o) => o.type === 'canvas');
    } else if (activeTab === 'people') {
      base = base.filter((o) => o.type === 'person');
    } else if (activeTab === 'shelf') {
      base = base.filter((o) => o.type === 'shelf_item');
    }

    if (selectedSupertagId) {
      const taggedIds = new Set(
        supertagEdges
          .filter((e) => e.target_id === selectedSupertagId)
          .map((e) => e.source_id),
      );
      base = base.filter((o) => taggedIds.has(o.id));
    }

    const q = query.trim().toLowerCase();
    if (q) {
      base = base.filter(
        (o) =>
          o.title.toLowerCase().includes(q) ||
          o.content.toLowerCase().includes(q),
      );
    }

    return base;
  }, [allObjects, activeTab, selectedSupertagId, supertagEdges, query]);

  const handleOpenObject = (obj: TypedAetherObject) => {
    if (obj.type === 'note') onSelectNote(obj.id);
    else if (obj.type === 'daily_note') onSelectLens('now');
    else if (obj.type === 'canvas') onSelectCanvas(obj.id);
    else if (obj.type === 'bookmark') onSelectLens('vault');
    else if (obj.type === 'person') onSelectLens('people');
    else if (obj.type === 'task') onSelectLens('now');
    else onSelectLens('shelf');
  };

  const fullViewLens = TAB_TO_SUB_LENS[activeTab];

  return (
    <div className="min-h-full w-full bg-[var(--bg-canvas)] px-6 pt-8 pb-20 text-[var(--text-primary)] sm:px-10 lg:px-16">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BookOpen className="h-7 w-7 text-[var(--text-primary)]" strokeWidth={1.6} />
          <h1 className="notion-db-title">Library</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex h-9 w-60 items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter knowledge…"
              className="w-full bg-transparent text-[13.5px] focus:outline-none"
            />
          </div>

          {fullViewLens && (
            <button
              type="button"
              onClick={() => onSelectLens(fullViewLens)}
              className="notion-btn-secondary !h-9 !px-3 !text-[13px]"
            >
              <span>Open {activeTab} view</span>
              <ArrowUpRight className="h-4 w-4" />
            </button>
          )}

          <div ref={newMenuRef} className="relative">
            <button
              type="button"
              onClick={() => setNewMenuOpen((prev) => !prev)}
              className="notion-btn-blue !h-9 !px-3 !text-[13.5px]"
            >
              <Plus className="h-4 w-4" />
              <span>New</span>
              <ChevronDown className="h-4 w-4" />
            </button>

            {newMenuOpen && (
              <div
                style={{ boxShadow: 'var(--shadow-popover)' }}
                className="absolute top-11 right-0 z-40 w-44 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1 text-[13.5px]"
              >
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    void createObject({
                      type: 'note',
                      title: 'Untitled',
                      properties: { wordCount: 0 },
                    }).then((created) => onSelectNote(created.id));
                  }}
                  className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2.5 text-left hover:bg-[var(--bg-hover)]"
                >
                  <FileText className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>New Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    void createObject({
                      type: 'canvas',
                      title: 'Untitled Canvas',
                      properties: { viewportX: 0, viewportY: 0, zoom: 1 },
                    }).then((created) => onSelectCanvas(created.id));
                  }}
                  className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2.5 text-left hover:bg-[var(--bg-hover)]"
                >
                  <Network className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>New Canvas</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setNewMenuOpen(false);
                    void createObject({
                      type: 'person',
                      title: 'New Contact',
                      properties: { cadenceDays: 30, tags: [] },
                    }).then(() => onSelectLens('people'));
                  }}
                  className="flex h-8 w-full items-center gap-2 rounded-[10px] px-2.5 text-left hover:bg-[var(--bg-hover)]"
                >
                  <Users className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                  <span>New Person</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Unified Knowledge Tabs */}
      <div
        role="tablist"
        aria-label="Library sections"
        className="mb-3 flex flex-wrap items-center gap-1 border-b border-[var(--border-hairline)]"
      >
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'notes', label: 'Notes' },
            { id: 'vault', label: 'Vault' },
            { id: 'canvases', label: 'Canvases' },
            { id: 'people', label: 'People' },
            { id: 'shelf', label: 'Shelf' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`relative h-[36px] px-3 text-[14px] font-medium transition-colors ${
              activeTab === tab.id
                ? 'text-[var(--text-primary)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {tab.label}
            {activeTab === tab.id && (
              <span className="absolute right-1.5 bottom-0 left-1.5 h-[2px] rounded-full bg-[var(--text-primary)]" />
            )}
          </button>
        ))}
      </div>

      {/* #Supertag Filter Pills */}
      {supertags.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedSupertagId(null)}
            className={`inline-flex h-7 items-center rounded-full border px-2.5 text-[12.5px] font-medium transition-colors ${
              selectedSupertagId === null
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
            }`}
          >
            All tags
          </button>
          {supertags.map((tag) => {
            const active = selectedSupertagId === tag.id;
            return (
              <button
                key={tag.id}
                type="button"
                onClick={() =>
                  setSelectedSupertagId((prev) => (prev === tag.id ? null : tag.id))
                }
                style={
                  active
                    ? {
                        backgroundColor: `var(--pill-${tag.color}-bg)`,
                        color: `var(--pill-${tag.color}-fg)`,
                      }
                    : undefined
                }
                className={`inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-[12.5px] font-medium transition-colors ${
                  active
                    ? 'border-transparent'
                    : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                <span>{tag.icon}</span>
                <span>#{tag.name}</span>
              </button>
            );
          })}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-8 text-center">
          <p className="text-[15px] text-[var(--text-secondary)]">
            No items match this filter yet.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[var(--border-hairline)] rounded-[10px] border border-[var(--border-hairline)]">
          {items.map((obj) => {
            const TypeIcon =
              obj.type === 'canvas'
                ? Network
                : obj.type === 'bookmark'
                  ? Library
                  : obj.type === 'person'
                    ? Users
                    : obj.type === 'shelf_item'
                      ? Inbox
                      : FileText;
            return (
              <div
                key={obj.id}
                className="group flex h-[44px] w-full items-center justify-between gap-3 px-4 transition-colors hover:bg-[var(--bg-hover)]"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <TypeIcon className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                  {renamingId === obj.id ? (
                    <input
                      type="text"
                      autoFocus
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          void updateObject({
                            id: obj.id,
                            type: obj.type,
                            title: renameDraft.trim() || 'Untitled',
                          });
                          setRenamingId(null);
                        } else if (e.key === 'Escape') {
                          setRenamingId(null);
                        }
                      }}
                      onBlur={() => {
                        void updateObject({
                          id: obj.id,
                          type: obj.type,
                          title: renameDraft.trim() || 'Untitled',
                        });
                        setRenamingId(null);
                      }}
                      className="h-7 flex-1 rounded-[10px] border border-[var(--accent-primary)] bg-[var(--bg-canvas)] px-2 text-[14px] focus:outline-none"
                    />
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleOpenObject(obj)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <span className="truncate text-[14.5px] font-medium text-[var(--text-primary)]">
                        {obj.title || 'Untitled'}
                      </span>
                      {obj.pinned && (
                        <Star className="h-3.5 w-3.5 shrink-0 fill-[#FFA344] text-[#FFA344]" />
                      )}
                    </button>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <div className="flex items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100">
                    <Tooltip content="Rename" side="top">
                      <button
                        type="button"
                        onClick={() => {
                          setRenameDraft(obj.title || '');
                          setRenamingId(obj.id);
                        }}
                        aria-label={`Rename ${obj.title || 'item'}`}
                        className="flex h-8 w-8 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    </Tooltip>
                    <Tooltip content={obj.pinned ? 'Unfavorite' : 'Favorite'} side="top">
                      <button
                        type="button"
                        onClick={() => {
                          void updateObject({
                            id: obj.id,
                            type: obj.type,
                            pinned: !obj.pinned,
                          });
                        }}
                        aria-label={`Favorite ${obj.title || 'item'}`}
                        className="flex h-8 w-8 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
                      >
                        <Star
                          className={`h-4 w-4 ${
                            obj.pinned ? 'fill-[#FFA344] text-[#FFA344]' : ''
                          }`}
                        />
                      </button>
                    </Tooltip>
                    <Tooltip content="Duplicate" side="top">
                      <button
                        type="button"
                        onClick={() => {
                          void createObject({
                            type: obj.type,
                            title: `${obj.title || 'Untitled'} (Copy)`,
                            content: obj.content,
                            properties: obj.properties,
                          });
                        }}
                        aria-label={`Duplicate ${obj.title || 'item'}`}
                        className="flex h-8 w-8 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--text-primary)]"
                      >
                        <Copy className="h-4 w-4" />
                      </button>
                    </Tooltip>
                    <Tooltip content="Delete" side="top">
                      <button
                        type="button"
                        onClick={() => {
                          void deleteObject(obj.id, 'soft');
                        }}
                        aria-label={`Delete ${obj.title || 'item'}`}
                        className="flex h-8 w-8 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-active)] hover:text-[var(--text-danger)]"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </Tooltip>
                  </div>

                  <span className="notion-pill bg-[var(--bg-subtle)] text-[var(--text-secondary)] capitalize">
                    {obj.type.replace('_', ' ')}
                  </span>
                  <span className="hidden tabular-nums text-[12px] text-[var(--text-muted)] sm:inline">
                    {new Date(obj.updated_at).toLocaleDateString()}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
