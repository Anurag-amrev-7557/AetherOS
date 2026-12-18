import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  FileText,
  Link2,
  Plus,
  Quote,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  GraphObjectType,
  IncomingMentionItem,
  RelatedObjectItem,
  VaultSourceItem,
} from '@/core/graph';
import { SPRING_SNAPPY } from '@/design/motion';
import { NeighborhoodMiniGraph } from './graph/NeighborhoodMiniGraph';

export interface ContextDrawerProps {
  isOpen: boolean;
  centerObjectId: string;
  refreshTrigger?: number;
  onClose: () => void;
  incomingMentions: IncomingMentionItem[];
  vaultSources: VaultSourceItem[];
  relatedNotes: RelatedObjectItem[];
  isLoadingRelated: boolean;
  onOpenNote: (noteId: string) => void;
  onOpenVaultArticle: (bookmarkId: string) => void;
  onNavigateObject: (objectId: string, objectType: GraphObjectType) => void;
  onInsertQuoteToEditor: (quote: string, sourceTitle: string) => void;
  onLinkRelatedObject: (targetId: string, targetTitle: string) => void;
}

export function ContextDrawer({
  isOpen,
  centerObjectId,
  refreshTrigger = 0,
  onClose,
  incomingMentions,
  vaultSources,
  relatedNotes,
  isLoadingRelated,
  onOpenNote,
  onOpenVaultArticle,
  onNavigateObject,
  onInsertQuoteToEditor,
  onLinkRelatedObject,
}: ContextDrawerProps) {
  const [openSections, setOpenSections] = useState({
    mentions: true,
    vault: true,
    related: true,
  });

  const toggleSection = (key: keyof typeof openSections) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const similarityMode = relatedNotes[0]?.mode ?? 'lexical';

  return (
    <AnimatePresence initial={false}>
      {isOpen && (
        <motion.aside
          key="studio-context-drawer"
          initial={{ opacity: 0, x: 24 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 24 }}
          transition={SPRING_SNAPPY}
          aria-label="Backlinks and Related Objects"
          className="flex h-full w-80 shrink-0 flex-col overflow-hidden border-l border-[var(--aether-border-hairline)] bg-[var(--aether-bg-sidebar)] select-none"
        >
          {/* Drawer Header */}
          <div className="flex h-11 items-center justify-between border-b border-[var(--aether-border-hairline)] px-3.5">
            <div className="flex items-center gap-2 text-xs font-medium text-[var(--aether-text-primary)]">
              <Link2 className="h-3.5 w-3.5 text-[var(--accent-text)]" />
              <span>Connections</span>
              <span className="tabular-nums text-[13px] text-[var(--aether-text-secondary)]">
                {incomingMentions.length + vaultSources.length}
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              title="Close Connections (Cmd+Shift+B)"
              className="rounded-[10px] p-1 text-[var(--aether-text-secondary)] transition-colors hover:bg-[var(--aether-bg-interactive)] hover:text-[var(--aether-text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Scrollable Sections */}
          <div className="flex-1 divide-y divide-[var(--aether-border-hairline)] overflow-y-auto">
            <NeighborhoodMiniGraph
              centerObjectId={centerObjectId}
              refreshTrigger={refreshTrigger}
              onNavigateObject={onNavigateObject}
            />

            {/* 1. Incoming Mentions & Backlinks */}
            <section className="p-3">
              <button
                type="button"
                onClick={() => toggleSection('mentions')}
                className="flex w-full items-center justify-between py-1 text-left text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <span className="flex items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                  Incoming Mentions
                </span>
                <span className="flex items-center gap-1.5 tabular-nums text-[13px] text-[var(--text-muted)]">
                  {incomingMentions.length}
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-150 ${
                      openSections.mentions ? 'rotate-0' : '-rotate-90'
                    }`}
                  />
                </span>
              </button>

              {openSections.mentions && (
                <div className="mt-2 space-y-1.5">
                  {incomingMentions.length === 0 ? (
                    <p className="px-1 py-1.5 text-[13px] text-[var(--text-muted)]">
                      No incoming links yet. Use{' '}
                      <code className="text-[var(--text-secondary)]">[[</code> in any note to link here.
                    </p>
                  ) : (
                    incomingMentions.map((item) => (
                      <button
                        key={item.edgeId}
                        type="button"
                        onClick={() => onOpenNote(item.sourceId)}
                        className="group w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--bg-hover)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {item.sourceTitle}
                          </span>
                          <ArrowUpRight className="h-3 w-3 shrink-0 text-[var(--text-muted)] group-hover:text-[var(--accent-primary)]" />
                        </div>
                        {item.contextSnippet && (
                          <p className="mt-1 line-clamp-2 text-[13px] leading-relaxed text-[var(--text-secondary)]">
                            {item.contextSnippet}
                          </p>
                        )}
                      </button>
                    ))
                  )}
                </div>
              )}
            </section>

            {/* 2. Source Vault Articles */}
            <section className="p-3">
              <button
                type="button"
                onClick={() => toggleSection('vault')}
                className="flex w-full items-center justify-between py-1 text-left text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <span className="flex items-center gap-1.5">
                  <BookOpen className="h-3.5 w-3.5 text-[var(--pill-green-fg)]" />
                  Source Vault Articles
                </span>
                <span className="flex items-center gap-1.5 tabular-nums text-[13px] text-[var(--text-muted)]">
                  {vaultSources.length}
                  <ChevronDown
                    className={`h-3.5 w-3.5 transition-transform duration-150 ${
                      openSections.vault ? 'rotate-0' : '-rotate-90'
                    }`}
                  />
                </span>
              </button>

              {openSections.vault && (
                <div className="mt-2 space-y-2">
                  {vaultSources.length === 0 ? (
                    <p className="px-1 py-1.5 text-[13px] text-[var(--text-muted)]">
                      Cite a Vault article or highlight via{' '}
                      <code className="text-[var(--text-secondary)]">[[</code> to anchor sources here.
                    </p>
                  ) : (
                    vaultSources.map((src, idx) => (
                      <div
                        key={`${src.bookmarkId}-${idx}`}
                        className="space-y-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenVaultArticle(src.bookmarkId)}
                            className="line-clamp-2 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:text-[var(--pill-green-fg)]"
                          >
                            {src.title}
                          </button>
                        </div>

                        <div className="flex items-center gap-2 tabular-nums text-[13px] text-[var(--text-muted)]">
                          <span className="truncate">{src.siteName}</span>
                          {src.readTimeMin !== null && (
                            <span>· {src.readTimeMin}m</span>
                          )}
                        </div>

                        {src.highlightQuote && (
                          <blockquote className="line-clamp-3 border-l-2 border-[var(--accent-primary)] pl-2 text-[13px] italic text-[var(--text-secondary)]">
                            “{src.highlightQuote}”
                          </blockquote>
                        )}

                        <div className="flex items-center gap-1.5 pt-1">
                          <button
                            type="button"
                            onClick={() => onOpenVaultArticle(src.bookmarkId)}
                            className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-2 py-0.5 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--pill-green-fg)]"
                          >
                            Open Reader
                          </button>
                          {src.highlightQuote && (
                            <button
                              type="button"
                              onClick={() => {
                                if (src.highlightQuote) {
                                  onInsertQuoteToEditor(
                                    src.highlightQuote,
                                    src.title,
                                  );
                                }
                              }}
                              className="flex items-center gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-2 py-0.5 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
                            >
                              <Quote className="h-2.5 w-2.5" />
                              Cite
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>

            {/* 3. Semantically Related Notes */}
            <section className="p-3">
              <button
                type="button"
                onClick={() => toggleSection('related')}
                className="flex w-full items-center justify-between py-1 text-left text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <span className="flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-[var(--pill-yellow-fg)]" />
                  Related Notes
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-1.5 py-0.5 tabular-nums text-[9px] uppercase tracking-wider text-[var(--text-secondary)]">
                    {similarityMode}
                  </span>
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150 ${
                      openSections.related ? 'rotate-0' : '-rotate-90'
                    }`}
                  />
                </span>
              </button>

              {openSections.related && (
                <div className="mt-2 space-y-1.5">
                  {isLoadingRelated && relatedNotes.length === 0 ? (
                    <p className="px-1 py-1.5 text-[13px] text-[var(--text-muted)]">
                      Scanning graph neighbors…
                    </p>
                  ) : relatedNotes.length === 0 ? (
                    <p className="px-1 py-1.5 text-[13px] text-[var(--text-muted)]">
                      Write a few sentences to surface conceptually related notes.
                    </p>
                  ) : (
                    relatedNotes.map((rel) => (
                      <div
                        key={rel.objectId}
                        className="group rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              rel.objectType === 'bookmark'
                                ? onOpenVaultArticle(rel.objectId)
                                : onOpenNote(rel.objectId)
                            }
                            className="truncate text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:text-[var(--accent-primary)]"
                          >
                            {rel.title}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onLinkRelatedObject(rel.objectId, rel.title)
                            }
                            title="Insert [[WikiLink]] to connect"
                            className="flex shrink-0 items-center gap-0.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-1.5 py-0.5 tabular-nums text-[13px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            <Plus className="h-2.5 w-2.5" />
                            Link
                          </button>
                        </div>
                        {rel.snippet && (
                          <p className="mt-1 line-clamp-2 text-[13px] text-[var(--text-secondary)]">
                            {rel.snippet}
                          </p>
                        )}
                      </div>
                    ))
                  )}
                </div>
              )}
            </section>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
