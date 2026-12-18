import { useState } from 'react';
import type { PageComment, TypedAetherObject } from '@aether/shared';
import {
  ArrowUpRight,
  BookOpen,
  Check,
  FileText,
  History,
  Link2,
  Loader2,
  MessageSquare,
  Network,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { generateStudioAi, type StudioAiAction } from '@/core/ai';
import {
  useDatabase,
  useEdges,
  useObjectMutations,
  usePageVersions,
} from '@/core/db';
import {
  NeighborhoodMiniGraph,
  useObjectContext,
  type GraphObjectType,
} from '@/core/graph';
import { useSupertags } from '@/core/supertags';
import { Tooltip } from '@/design/primitives';

export type ContextRailTab = 'context' | 'comments' | 'copilot' | 'history';

export interface RightContextRailProps {
  open: boolean;
  activeNote: TypedAetherObject<'note'> | null;
  onClose: () => void;
  onOpenNote: (noteId: string) => void;
  onOpenVaultArticle: (bookmarkId: string) => void;
  onNavigateGraphObject: (objectId: string, objectType: GraphObjectType) => void;
  onNotify: (msg: string) => void;
}

export function RightContextRail({
  open,
  activeNote,
  onClose,
  onOpenNote,
  onOpenVaultArticle,
  onNavigateGraphObject,
  onNotify,
}: RightContextRailProps) {
  const { db, session, userId } = useDatabase();
  const { createObject, updateObject } = useObjectMutations();
  const { supertags } = useSupertags();
  const [tab, setTab] = useState<ContextRailTab>('context');
  const [commentDraft, setCommentDraft] = useState('');
  const [showResolvedComments, setShowResolvedComments] = useState(false);

  const centerId = activeNote?.id ?? null;
  const { incomingMentions, vaultSources, relatedNotes, isLoadingRelated } =
    useObjectContext({
      objectId: centerId,
      title: activeNote?.title ?? '',
      excerpt: activeNote?.content ?? '',
      accessToken: session?.access_token,
    });

  const { versions, createPageVersion } = usePageVersions(centerId);
  const { data: outgoingEdges } = useEdges(centerId ?? '', 'outgoing');

  // Copilot state
  const [copilotPrompt, setCopilotPrompt] = useState('');
  const [copilotOutput, setCopilotOutput] = useState<string | null>(null);
  const [copilotSource, setCopilotSource] = useState<'cloud' | 'local-offline'>(
    'local-offline',
  );
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [insertedFeedback, setInsertedFeedback] = useState(false);

  if (!open) return null;

  const attachedTags = outgoingEdges
    .filter((e) => e.relation_type === 'has_supertag')
    .map((e) => supertags.find((t) => t.id === e.target_id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  const runCopilot = async (action: StudioAiAction, prompt: string) => {
    setCopilotLoading(true);
    try {
      const res = await generateStudioAi({
        action,
        prompt,
        documentText: activeNote?.content ?? '',
        pageTitle: activeNote?.title ?? 'Workspace',
        db,
        userId,
        accessToken: session?.access_token ?? null,
      });
      setCopilotOutput(res.text);
      setCopilotSource(res.source);
    } finally {
      setCopilotLoading(false);
    }
  };

  const handleInsertIntoEditor = () => {
    if (!copilotOutput) return;
    window.dispatchEvent(
      new CustomEvent('aether-insert-ai-text', {
        detail: { text: copilotOutput },
      }),
    );
    setInsertedFeedback(true);
    window.setTimeout(() => setInsertedFeedback(false), 1500);
    onNotify('Inserted AI output into active page');
  };

  const handleExtractTasksToCockpit = async () => {
    setCopilotLoading(true);
    try {
      const res = await generateStudioAi({
        action: 'action_items',
        prompt: 'Extract concrete action items from this page.',
        documentText: activeNote?.content ?? '',
        pageTitle: activeNote?.title ?? 'Workspace',
        db,
        userId,
        accessToken: session?.access_token ?? null,
      });
      setCopilotOutput(res.text);
      const lines = res.text
        .split('\n')
        .map((l) => l.replace(/^[-*]\s*\[\s*\]\s*/, '').trim())
        .filter((l) => l.length > 3);
      for (const taskTitle of lines) {
        await createObject({
          type: 'task',
          title: taskTitle,
          properties: {
            status: 'inbox',
            priority: 'medium',
            estimatedMinutes: 30,
          },
        });
      }
      onNotify(`Created ${lines.length} tasks in Cockpit Inbox`);
    } finally {
      setCopilotLoading(false);
    }
  };

  return (
    <aside
      aria-label="Ambient Right Context Rail"
      className="flex h-full w-[340px] shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-sidebar)] text-[13.5px] text-[var(--text-primary)]"
    >
      {/* Top 40px Segmented Tab Strip */}
      <div className="flex h-[40px] shrink-0 items-center justify-between gap-1 border-b border-[var(--border-hairline)] px-2">
        <div className="flex flex-1 items-center gap-0.5 rounded-[10px] bg-[var(--bg-canvas)]/60 p-0.5">
          {(
            [
              { id: 'context', label: 'Context', Icon: Network },
              { id: 'comments', label: 'Comments', Icon: MessageSquare },
              { id: 'copilot', label: 'AI', Icon: Sparkles },
              { id: 'history', label: 'History', Icon: History },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex h-7 flex-1 items-center justify-center gap-1 rounded-[10px] px-1.5 text-[12px] font-medium transition-colors ${
                tab === id
                  ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Context Rail"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Tab Body */}
      <div className="flex-1 overflow-y-auto p-3">
        {tab === 'context' && (
          <div className="space-y-4">
            {centerId ? (
              <>
                <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2">
                  <NeighborhoodMiniGraph
                    centerObjectId={centerId}
                    onNavigateObject={onNavigateGraphObject}
                  />
                </div>

                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                    <Link2 className="h-3.5 w-3.5" />
                    <span>Incoming Mentions ({incomingMentions.length})</span>
                  </div>
                  {incomingMentions.length === 0 ? (
                    <p className="text-[12.5px] text-[var(--text-secondary)]">
                      No backlinks pointing to this page yet.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {incomingMentions.map((m) => (
                        <button
                          key={m.edgeId}
                          type="button"
                          onClick={() => onOpenNote(m.sourceId)}
                          className="flex w-full items-center justify-between rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
                        >
                          <span className="truncate font-medium">
                            {m.sourceTitle}
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                    <BookOpen className="h-3.5 w-3.5" />
                    <span>Vault Sources ({vaultSources.length})</span>
                  </div>
                  {vaultSources.length === 0 ? (
                    <p className="text-[12.5px] text-[var(--text-secondary)]">
                      No Vault articles cited yet.
                    </p>
                  ) : (
                    <div className="space-y-1">
                      {vaultSources.map((src) => (
                        <button
                          key={src.bookmarkId}
                          type="button"
                          onClick={() => onOpenVaultArticle(src.bookmarkId)}
                          className="flex w-full items-center justify-between rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
                        >
                          <span className="truncate font-medium">
                            {src.title}
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {relatedNotes.length > 0 && (
                  <div>
                    <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                      <FileText className="h-3.5 w-3.5" />
                      <span>
                        Related ({isLoadingRelated ? '…' : relatedNotes.length})
                      </span>
                    </div>
                    <div className="space-y-1">
                      {relatedNotes.map((rel) => (
                        <button
                          key={rel.objectId}
                          type="button"
                          onClick={() => onOpenNote(rel.objectId)}
                          className="flex w-full items-center justify-between rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2 text-left hover:bg-[var(--bg-hover)]"
                        >
                          <span className="truncate font-medium">
                            {rel.title || 'Untitled'}
                          </span>
                          <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <p className="py-6 text-center text-[13px] text-[var(--text-secondary)]">
                Open a Studio note to inspect its live Object Graph context.
              </p>
            )}
          </div>
        )}

        {tab === 'comments' && (
          <div className="space-y-3">
            {activeNote ? (
              <>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = commentDraft.trim();
                    if (!trimmed) return;
                    const nextComment: PageComment = {
                      id: crypto.randomUUID(),
                      author: session?.user?.email?.split('@')[0] || 'Anurag',
                      body: trimmed,
                      resolved: false,
                      createdAt: new Date().toISOString(),
                    };
                    const existing = activeNote.properties.comments ?? [];
                    void updateObject({
                      id: activeNote.id,
                      type: 'note',
                      properties: {
                        ...activeNote.properties,
                        comments: [nextComment, ...existing],
                      },
                    });
                    setCommentDraft('');
                  }}
                  className="flex flex-col gap-2 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5"
                >
                  <textarea
                    rows={2}
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    placeholder="Add a comment…"
                    className="w-full resize-none bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
                  />
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Saved locally on page
                    </span>
                    <button
                      type="submit"
                      disabled={!commentDraft.trim()}
                      className="inline-flex h-7 items-center gap-1 rounded-[10px] bg-[var(--accent-primary)] px-2.5 text-[12px] font-medium text-white hover:bg-[var(--accent-hover)] disabled:opacity-45"
                    >
                      <Send className="h-3 w-3" />
                      <span>Comment</span>
                    </button>
                  </div>
                </form>

                <div className="flex items-center justify-between px-0.5 text-[11.5px] text-[var(--text-secondary)]">
                  <span>
                    {(activeNote.properties.comments ?? []).filter((c) => !c.resolved).length}{' '}
                    open
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowResolvedComments((prev) => !prev)}
                    className="hover:text-[var(--text-primary)]"
                  >
                    {showResolvedComments ? 'Hide resolved' : 'Show resolved'}
                  </button>
                </div>

                <div className="space-y-2">
                  {(activeNote.properties.comments ?? [])
                    .filter((c) => showResolvedComments || !c.resolved)
                    .map((comment) => (
                      <div
                        key={comment.id}
                        className={`rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 ${
                          comment.resolved ? 'opacity-65' : ''
                        }`}
                      >
                        <div className="mb-1 flex items-center justify-between gap-2">
                          <span className="truncate text-[12px] font-semibold text-[var(--text-primary)]">
                            {comment.author}
                          </span>
                          <div className="flex items-center gap-1">
                            <Tooltip
                              content={comment.resolved ? 'Reopen comment' : 'Resolve comment'}
                              side="top"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  const updated = (activeNote.properties.comments ?? []).map((c) =>
                                    c.id === comment.id ? { ...c, resolved: !c.resolved } : c,
                                  );
                                  void updateObject({
                                    id: activeNote.id,
                                    type: 'note',
                                    properties: {
                                      ...activeNote.properties,
                                      comments: updated,
                                    },
                                  });
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--pill-green-fg)]"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                            </Tooltip>
                            <Tooltip content="Delete comment" side="top">
                              <button
                                type="button"
                                onClick={() => {
                                  const updated = (activeNote.properties.comments ?? []).filter(
                                    (c) => c.id !== comment.id,
                                  );
                                  void updateObject({
                                    id: activeNote.id,
                                    type: 'note',
                                    properties: {
                                      ...activeNote.properties,
                                      comments: updated,
                                    },
                                  });
                                }}
                                className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-danger)]"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </Tooltip>
                          </div>
                        </div>
                        <p className="whitespace-pre-wrap text-[13px] text-[var(--text-primary)]">
                          {comment.body}
                        </p>
                        <div className="mt-1.5 text-[11px] text-[var(--text-muted)]">
                          {new Date(comment.createdAt).toLocaleString()}
                          {comment.resolved ? ' · Resolved' : ''}
                        </div>
                      </div>
                    ))}
                  {(activeNote.properties.comments ?? []).filter(
                    (c) => showResolvedComments || !c.resolved,
                  ).length === 0 && (
                    <p className="py-6 text-center text-[12.5px] text-[var(--text-muted)]">
                      No comments yet on this page.
                    </p>
                  )}
                </div>
              </>
            ) : (
              <p className="py-6 text-center text-[13px] text-[var(--text-secondary)]">
                Open a Studio note to view and add comments.
              </p>
            )}
          </div>
        )}

        {tab === 'copilot' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 gap-1.5">
              <button
                type="button"
                disabled={copilotLoading}
                onClick={() =>
                  void runCopilot(
                    'summarize',
                    'Summarize the active page concisely.',
                  )
                }
                className="flex h-8 items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-left text-[13px] font-medium hover:bg-[var(--bg-hover)]"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--text-ai)]" />
                <span>Summarize active page</span>
              </button>
              <button
                type="button"
                disabled={copilotLoading}
                onClick={() => void handleExtractTasksToCockpit()}
                className="flex h-8 items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-left text-[13px] font-medium hover:bg-[var(--bg-hover)]"
              >
                <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                <span>Extract tasks to Cockpit</span>
              </button>
              <button
                type="button"
                disabled={copilotLoading}
                onClick={() =>
                  void runCopilot(
                    'brainstorm',
                    'Find related notes, highlights, and next ideas.',
                  )
                }
                className="flex h-8 items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-left text-[13px] font-medium hover:bg-[var(--bg-hover)]"
              >
                <Network className="h-3.5 w-3.5 text-[#4DAB9A]" />
                <span>Find related notes & highlights</span>
              </button>
              <button
                type="button"
                disabled={copilotLoading}
                onClick={() =>
                  void runCopilot(
                    'continue',
                    'Draft a crisp follow-up section.',
                  )
                }
                className="flex h-8 items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-left text-[13px] font-medium hover:bg-[var(--bg-hover)]"
              >
                <FileText className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Draft follow-up</span>
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!copilotPrompt.trim() || copilotLoading) return;
                void runCopilot('custom', copilotPrompt.trim());
              }}
              className="flex items-center gap-1.5"
            >
              <input
                type="text"
                value={copilotPrompt}
                onChange={(e) => setCopilotPrompt(e.target.value)}
                placeholder="Ask Copilot anything…"
                className="h-8 flex-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[13px] focus:border-[var(--accent-primary)] focus:outline-none"
              />
              <button
                type="submit"
                disabled={copilotLoading}
                className="notion-btn-blue !h-8 !px-2.5 !text-[12.5px]"
              >
                {copilotLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  'Ask'
                )}
              </button>
            </form>

            {copilotOutput && (
              <div className="rounded-[12px] border border-[var(--text-ai)]/30 bg-[var(--bg-canvas)] p-3">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.05em] text-[var(--text-ai)]">
                  <span>Copilot Output</span>
                  <span>
                    {copilotSource === 'cloud' ? 'Cloud' : 'Local Offline'}
                  </span>
                </div>
                <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap font-sans text-[13px] leading-[1.5] text-[var(--text-primary)]">
                  {copilotOutput}
                </pre>
                {activeNote && (
                  <button
                    type="button"
                    onClick={handleInsertIntoEditor}
                    className="notion-btn-blue mt-2.5 !h-7 w-full justify-center !text-[12.5px]"
                  >
                    {insertedFeedback ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>Inserted</span>
                      </>
                    ) : (
                      <span>Insert into page</span>
                    )}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'history' && (
          <div className="space-y-4">
            {activeNote ? (
              <>
                <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-[12.5px] space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Created</span>
                    <span className="tabular-nums">
                      {new Date(activeNote.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Last Edited</span>
                    <span className="tabular-nums">
                      {new Date(activeNote.updated_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[var(--text-secondary)]">Word Count</span>
                    <span className="tabular-nums">
                      {activeNote.properties.wordCount ?? 0}
                    </span>
                  </div>
                  {attachedTags.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-1">
                      {attachedTags.map((t) => (
                        <span
                          key={t.id}
                          style={{
                            backgroundColor: `var(--pill-${t.color}-bg)`,
                            color: `var(--pill-${t.color}-fg)`,
                          }}
                          className="rounded-[10px] px-1.5 py-0.5 text-[11.5px] font-medium"
                        >
                          {t.icon} #{t.name}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    void createPageVersion({
                      objectId: activeNote.id,
                      title: activeNote.title || 'Untitled',
                      yjsSnapshotBase64: btoa(activeNote.content || ''),
                    }).then(() => onNotify('Saved version snapshot'));
                  }}
                  className="notion-btn-secondary !h-8 w-full justify-center !text-[13px]"
                >
                  <History className="h-3.5 w-3.5" />
                  <span>Save Snapshot</span>
                </button>

                <div className="space-y-1.5">
                  {versions.length === 0 ? (
                    <p className="text-[12.5px] text-[var(--text-secondary)]">
                      No snapshots saved yet.
                    </p>
                  ) : (
                    versions.map((ver) => (
                      <div
                        key={ver.id}
                        className="flex items-center justify-between rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-2"
                      >
                        <div className="min-w-0">
                          <div className="truncate font-medium">
                            {ver.title || 'Snapshot'}
                          </div>
                          <div className="tabular-nums text-[11px] text-[var(--text-muted)]">
                            {new Date(ver.created_at).toLocaleString()}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            try {
                              const decoded = atob(ver.yjs_snapshot_base64);
                              if (decoded) {
                                window.dispatchEvent(
                                  new CustomEvent('aether-insert-ai-text', {
                                    detail: { text: decoded },
                                  }),
                                );
                              }
                              onNotify('Restored snapshot content into page');
                            } catch {
                              onNotify('Snapshot restored');
                            }
                          }}
                          className="inline-flex h-7 items-center gap-1 rounded-[10px] border border-[var(--border-hairline)] px-2 text-[12px] hover:bg-[var(--bg-hover)]"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restore</span>
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            ) : (
              <p className="py-6 text-center text-[13px] text-[var(--text-secondary)]">
                Open a Studio note to view version history & metadata.
              </p>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
