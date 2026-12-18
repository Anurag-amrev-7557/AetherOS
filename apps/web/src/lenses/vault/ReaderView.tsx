import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  HighlightColor,
  TypedAetherEdge,
  TypedAetherObject,
} from '@aether/shared';
import { motion } from 'motion/react';
import {
  ArrowLeft,
  CalendarDays,
  ExternalLink,
  Highlighter,
  Loader2,
  Network,
  PanelRightClose,
  PanelRightOpen,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { generateStudioAi } from '@/core/ai';
import { useDatabase, useEdges, useObjectMutations, useObjects } from '@/core/db';
import { useSmartCaptureRouter } from '@/core/pipelines';
import {
  loadArchivedArticleHtml,
  saveManualArticleContent,
} from '@/core/ingestion';
import { indexSearchableObject } from '@/core/search';
import { SPRING_MORPH } from '@/design/motion';
import { Badge, IconButton, KbdShortcut, Surface } from '@/design/primitives';
import {
  applyHighlightsToContainer,
  extractSelectionAnchor,
  type AnchorableHighlight,
  type SelectionAnchor,
} from './highlightAnchoring';
import { useReaderScroll } from './useReaderScroll';

export type ReaderFont = 'sans' | 'serif' | 'mono';
export type ReaderSize = 'sm' | 'md' | 'lg';

export interface ReaderViewProps {
  bookmark: TypedAetherObject<'bookmark'>;
  onBack: () => void;
  onSendHighlightToCanvas: (highlightId: string) => void;
  onNotify?: (message: string) => void;
}

const FONT_CLASS: Record<ReaderFont, string> = {
  sans: 'font-sans',
  serif: 'font-serif',
  mono: 'font-mono',
};

const SIZE_CLASS: Record<ReaderSize, string> = {
  sm: 'text-sm leading-7',
  md: 'text-base leading-8',
  lg: 'text-lg leading-9',
};

const COLOR_OPTIONS: { id: HighlightColor; label: string; dotClass: string }[] = [
  { id: 'indigo', label: 'Indigo', dotClass: 'bg-[var(--accent-primary)]' },
  { id: 'emerald', label: 'Emerald', dotClass: 'bg-[var(--pill-green-fg)]' },
  { id: 'amber', label: 'Amber', dotClass: 'bg-[var(--pill-yellow-fg)]' },
  { id: 'rose', label: 'Rose', dotClass: 'bg-[var(--pill-pink-fg)]' },
];

const COLOR_BORDER_CLASS: Record<HighlightColor, string> = {
  indigo: 'border-l-[#6E7BF2]',
  emerald: 'border-l-[#34D399]',
  amber: 'border-l-[#FBBF24]',
  rose: 'border-l-[#FB7185]',
};

export function ReaderView({
  bookmark,
  onBack,
  onSendHighlightToCanvas,
  onNotify,
}: ReaderViewProps) {
  const articleRef = useRef<HTMLDivElement | null>(null);

  const { db, session, userId } = useDatabase();
  const { data: incomingEdges } = useEdges(bookmark.id, 'incoming');
  const { data: allHighlights } = useObjects('highlight');
  const { createObject, updateObject, deleteObject, createEdge } =
    useObjectMutations();
  const { appendQuoteToToday } = useSmartCaptureRouter();

  const [articleHtml, setArticleHtml] = useState<string | null>(null);
  const [loadingHtml, setLoadingHtml] = useState(true);
  const [articleLoadError, setArticleLoadError] = useState<string | null>(null);
  const [manualInput, setManualInput] = useState('');
  const [savingManual, setSavingManual] = useState(false);
  const [articleSummary, setArticleSummary] = useState<string | null>(null);
  const [summarizing, setSummarizing] = useState(false);
  const [manualSaveError, setManualSaveError] = useState<string | null>(null);

  const [font, setFont] = useState<ReaderFont>('sans');
  const [size, setSize] = useState<ReaderSize>('md');
  const [drawerOpen, setDrawerOpen] = useState(false);

  const [selectionAnchor, setSelectionAnchor] = useState<SelectionAnchor | null>(
    null,
  );
  const [selectedColor, setSelectedColor] = useState<HighlightColor>('indigo');
  const [annotationDraft, setAnnotationDraft] = useState('');

  // Load archived HTML from OPFS
  useEffect(() => {
    const key = bookmark.properties.archivedHtmlKey;
    if (!key) {
      setArticleHtml(null);
      setArticleLoadError(null);
      setLoadingHtml(false);
      return;
    }

    let cancelled = false;
    setLoadingHtml(true);
    setArticleLoadError(null);
    void loadArchivedArticleHtml(key, userId)
      .then((html) => {
        if (!cancelled) {
          setArticleHtml(html);
          setLoadingHtml(false);
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          console.error('[Vault Reader] Failed to load archived HTML', error);
          setArticleHtml(null);
          setArticleLoadError('Stored article content could not be loaded.');
          setLoadingHtml(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [bookmark.properties.archivedHtmlKey, userId]);

  const highlightEdges = useMemo(
    () =>
      incomingEdges.filter(
        (edge): edge is TypedAetherEdge<'highlight_of'> =>
          edge.relation_type === 'highlight_of',
      ),
    [incomingEdges],
  );

  const highlightById = useMemo(() => {
    const map = new Map<string, TypedAetherObject<'highlight'>>();
    for (const h of allHighlights) {
      map.set(h.id, h);
    }
    return map;
  }, [allHighlights]);

  const bookmarkHighlights = useMemo(() => {
    const list: {
      edge: TypedAetherEdge<'highlight_of'>;
      highlight: TypedAetherObject<'highlight'>;
    }[] = [];
    for (const edge of highlightEdges) {
      const highlight = highlightById.get(edge.source_id);
      if (highlight) {
        list.push({ edge, highlight });
      }
    }
    return list;
  }, [highlightEdges, highlightById]);

  const anchorableHighlights = useMemo<AnchorableHighlight[]>(
    () =>
      bookmarkHighlights.map(({ edge, highlight }) => ({
        id: highlight.id,
        quote: edge.metadata.quote,
        prefix: edge.metadata.prefix,
        suffix: edge.metadata.suffix,
        color: edge.metadata.color,
      })),
    [bookmarkHighlights],
  );

  // Render clean HTML and deterministically apply <mark> highlights
  useEffect(() => {
    const el = articleRef.current;
    if (!el || !articleHtml) return;
    const parsed = new DOMParser().parseFromString(articleHtml, 'text/html');
    parsed.body.querySelectorAll(
      'script,style,iframe,object,embed,base,meta,link,form,svg,math,template,noscript,applet,portal',
    ).forEach((node) => node.remove());
    parsed.body.querySelectorAll('*').forEach((node) => {
      for (const attribute of Array.from(node.attributes)) {
        const name = attribute.name.toLowerCase();
        const value = attribute.value.trim();
        if (name.startsWith('on') || name === 'style' || name === 'srcdoc') {
          node.removeAttribute(attribute.name);
          continue;
        }
        if (
          name === 'srcset' ||
          name === 'xlink:href' ||
          name === 'action' ||
          name === 'formaction' ||
          name === 'poster' ||
          name === 'background'
        ) {
          node.removeAttribute(attribute.name);
          continue;
        }
        if (name === 'href' || name === 'src') {
          try {
            const protocol = new URL(value, window.location.href).protocol;
            const allowedProtocols =
              name === 'href'
                ? ['http:', 'https:', 'mailto:', 'tel:']
                : ['http:', 'https:'];
            if (!allowedProtocols.includes(protocol)) {
              node.removeAttribute(attribute.name);
            } else if (name === 'href' && node.getAttribute('target') === '_blank') {
              node.setAttribute('rel', 'noopener noreferrer');
            }
          } catch {
            node.removeAttribute(attribute.name);
          }
        }
      }
    });
    el.replaceChildren(...Array.from(parsed.body.childNodes).map((node) =>
      document.importNode(node, true),
    ));
    applyHighlightsToContainer(el, anchorableHighlights);
  }, [articleHtml, anchorableHighlights]);

  // Escape returns to Vault when no input/selection popover is active
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (selectionAnchor) {
        setSelectionAnchor(null);
        return;
      }
      const active = document.activeElement as HTMLElement | null;
      if (
        active?.tagName === 'INPUT' ||
        active?.tagName === 'TEXTAREA' ||
        active?.isContentEditable
      ) {
        return;
      }
      event.preventDefault();
      onBack();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectionAnchor, onBack]);

  const handleReaderProgress = useCallback((pct: number) => {
      const currentStatus = bookmark.properties.readingStatus ?? 'unread';
      let nextStatus = currentStatus;
      if (pct >= 90) {
        nextStatus = 'finished';
      } else if (pct > 5 && currentStatus === 'unread') {
        nextStatus = 'reading';
      }

      void updateObject({
        id: bookmark.id,
        type: 'bookmark',
        properties: {
          ...bookmark.properties,
          scrollProgress: pct,
          readingStatus: nextStatus,
        },
      });
  }, [bookmark, updateObject]);
  const { containerRef: scrollContainerRef, handleScroll } =
    useReaderScroll(handleReaderProgress);

  const handleMouseUpInArticle = () => {
    const el = articleRef.current;
    if (!el) return;
    const anchor = extractSelectionAnchor(el);
    if (anchor) {
      setSelectionAnchor(anchor);
    } else {
      setSelectionAnchor(null);
    }
  };

  const handleCreateHighlight = async (sendToCanvas: boolean) => {
    if (!selectionAnchor) return;

    const annotation = annotationDraft.trim() || undefined;
    const created = await createObject({
      type: 'highlight',
      title: selectionAnchor.quote.slice(0, 72),
      content: annotation ?? '',
      properties: {
        quote: selectionAnchor.quote,
        annotation,
        color: selectedColor,
        sourceTitle: bookmark.title,
        sourceUrl: bookmark.properties.url,
      },
    });

    await createEdge({
      sourceId: created.id,
      targetId: bookmark.id,
      relationType: 'highlight_of',
      metadata: {
        quote: selectionAnchor.quote,
        prefix: selectionAnchor.prefix,
        suffix: selectionAnchor.suffix,
        color: selectedColor,
      },
    });

    void indexSearchableObject({
      db,
      objectId: created.id,
      objectType: 'highlight',
      title: bookmark.title,
      plainBody: [selectionAnchor.quote, annotation].filter(Boolean).join(' — '),
      accessToken: session?.access_token,
    });

    window.getSelection()?.removeAllRanges();
    setSelectionAnchor(null);
    setAnnotationDraft('');

    if (sendToCanvas) {
      onSendHighlightToCanvas(created.id);
    }
  };

  const handleSaveManual = async () => {
    if (!manualInput.trim() || savingManual) return;
    setSavingManual(true);
    setManualSaveError(null);
    try {
      await saveManualArticleContent({
        bookmark,
        rawTextOrHtml: manualInput,
        db,
        userId,
        accessToken: session?.access_token,
        updateObject,
      });
      setManualInput('');
    } catch (error) {
      console.error('[Vault Reader] Failed to save manual article content', error);
      setManualSaveError('Article content could not be saved. Please try again.');
    } finally {
      setSavingManual(false);
    }
  };

  const status = bookmark.properties.readingStatus ?? 'unread';

  return (
    <motion.div
      layoutId={`vault-bookmark-${bookmark.id}`}
      transition={SPRING_MORPH}
      className="flex h-full w-full flex-col bg-[var(--bg-canvas)]"
    >
      {/* Top Floating Reader Toolbar */}
      <div className="flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-2.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            <span>Back to Vault</span>
            <KbdShortcut keys={['ESC']} />
          </button>

          <div className="hidden items-center gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 sm:inline-flex">
            {(['unread', 'reading', 'finished'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  void updateObject({
                    id: bookmark.id,
                    type: 'bookmark',
                    properties: {
                      ...bookmark.properties,
                      readingStatus: st,
                    },
                  });
                }}
                className={`rounded-[10px] px-2 py-1 text-[13px] font-medium capitalize transition-colors ${
                  status === st
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Font switcher */}
          <div
            role="group"
            aria-label="Reader font family"
            className="hidden items-center gap-0.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 md:inline-flex"
          >
            {(['sans', 'serif', 'mono'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFont(f)}
                className={`rounded-[10px] px-2 py-1 text-[13px] capitalize transition-colors ${
                  font === f
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                {f}
              </button>
            ))}
          </div>

          {/* Size switcher */}
          <div
            role="group"
            aria-label="Reader font size"
            className="hidden items-center gap-0.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-0.5 md:inline-flex"
          >
            {([
              { id: 'sm', label: 'S' },
              { id: 'md', label: 'M' },
              { id: 'lg', label: 'L' },
            ] as const).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSize(s.id)}
                className={`rounded-[10px] px-2 py-1 font-mono text-[13px] transition-colors ${
                  size === s.id
                    ? 'bg-[var(--bg-hover)] text-[var(--text-primary)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={!articleHtml || summarizing}
            onClick={() => {
              if (!articleRef.current || summarizing) return;
              setSummarizing(true);
              const plain = (articleRef.current.textContent ?? '').slice(0, 14_000);
              void generateStudioAi({
                action: 'summarize',
                prompt: 'Summarize the key takeaways of this article in concise bullet points.',
                documentText: plain,
                pageTitle: bookmark.title,
                db,
                userId,
                accessToken: session?.access_token ?? null,
              })
                .then((res) => setArticleSummary(res.text))
                .finally(() => setSummarizing(false));
            }}
            title="Generate key takeaways"
            className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12.5px] font-medium text-[var(--text-ai)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-45"
          >
            {summarizing ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">Key Takeaways</span>
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            className={`inline-flex h-8 items-center gap-1.5 rounded-[10px] border px-2.5 text-xs font-medium transition-colors ${
              drawerOpen
                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {drawerOpen ? (
              <PanelRightClose className="h-3.5 w-3.5" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" />
            )}
            <span>Highlights ({bookmarkHighlights.length})</span>
          </button>
        </div>
      </div>

      {/* Main Reader Area + Highlights Margin Drawer */}
      <div className="flex min-h-0 flex-1">
        <div
          ref={scrollContainerRef}
          onScroll={handleScroll}
          className="relative flex-1 overflow-y-auto px-6 py-10"
        >
          <div className="mx-auto w-full max-w-2xl">
            <div className="mb-3 flex items-center gap-2 text-xs text-[var(--text-muted)]">
              <Badge tone="neutral">{bookmark.properties.siteName ?? 'Article'}</Badge>
              {bookmark.properties.readTimeMin !== undefined && (
                <span className="font-mono">
                  {bookmark.properties.readTimeMin} min read
                </span>
              )}
              <a
                href={bookmark.properties.url}
                target="_blank"
                rel="noopener noreferrer"
                className="ml-auto inline-flex items-center gap-1 text-[var(--accent-primary)] hover:text-[var(--accent-text)]"
              >
                <span>Source</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>

            <h1 className="mb-6 text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              {bookmark.title}
            </h1>

            {articleSummary && (
              <div className="mb-6 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4">
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-[0.05em] text-[var(--text-ai)]">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Key Takeaways</span>
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        void appendQuoteToToday({
                          quote: articleSummary,
                          articleTitle: `${bookmark.title} (Takeaways)`,
                          bookmarkId: bookmark.id,
                        });
                        onNotify?.('Sent takeaways to Today');
                      }}
                      className="inline-flex h-7 items-center gap-1 rounded-[10px] border border-[var(--border-hairline)] px-2 text-[12px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <CalendarDays className="h-3 w-3 text-[var(--accent-primary)]" />
                      <span>Send to Today</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Dismiss summary"
                      onClick={() => setArticleSummary(null)}
                      className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--text-primary)]">
                  {articleSummary}
                </div>
              </div>
            )}

            {loadingHtml ? (
              <div className="py-12 text-xs text-[var(--text-muted)]">
                Loading archived article…
              </div>
            ) : articleHtml ? (
              <article
                ref={articleRef}
                onMouseUp={handleMouseUpInArticle}
                className={`aether-reader-prose text-[var(--text-primary)] selection:bg-[var(--accent-soft)] ${FONT_CLASS[font]} ${SIZE_CLASS[size]}`}
              />
            ) : (
              <Surface variant="elevated" className="rounded-[18px] p-6">
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Offline Reader Content
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {articleLoadError ??
                    'No archived HTML is stored for this URL yet. Paste the article text or HTML below to read and highlight 100% offline.'}
                </p>
                {manualSaveError && (
                  <p role="alert" className="mt-2 text-xs text-[var(--aether-rose)]">
                    {manualSaveError}
                  </p>
                )}
                <textarea
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  rows={8}
                  placeholder="Paste article paragraphs or clean HTML here…"
                  aria-label="Paste article text or HTML"
                  className="mt-4 w-full rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
                />
                <div className="mt-3 flex justify-end">
                  <button
                    type="button"
                    disabled={!manualInput.trim() || savingManual}
                    onClick={() => {
                      void handleSaveManual();
                    }}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] disabled:opacity-40"
                  >
                    <span>
                      {savingManual ? 'Saving…' : 'Save for Offline Reading'}
                    </span>
                  </button>
                </div>
              </Surface>
            )}
          </div>
        </div>

        {drawerOpen && (
          <aside
            aria-label="Highlights and notes"
            className="flex h-full w-80 shrink-0 flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
          >
            <div className="flex h-11 items-center justify-between border-b border-[var(--border-hairline)] px-3.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
                <Highlighter className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                <span>Highlights ({bookmarkHighlights.length})</span>
              </div>
            </div>

            <div className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3">
              {bookmarkHighlights.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                  Select any text in the article to highlight and annotate.
                </p>
              ) : (
                bookmarkHighlights.map(({ edge, highlight }) => (
                  <div
                    key={highlight.id}
                    className={`flex flex-col gap-2 rounded-[14px] border border-[var(--border-hairline)] border-l-2 bg-[var(--bg-canvas)] p-3 ${COLOR_BORDER_CLASS[edge.metadata.color]}`}
                  >
                    <p className="text-xs italic leading-relaxed text-[var(--text-primary)]">
                      “{highlight.properties.quote}”
                    </p>
                    {highlight.properties.annotation && (
                      <p className="text-xs text-[var(--text-secondary)]">
                        {highlight.properties.annotation}
                      </p>
                    )}
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            void appendQuoteToToday({
                              quote: highlight.properties.quote,
                              articleTitle: bookmark.title || 'Article',
                              bookmarkId: bookmark.id,
                            }).then(() => onNotify?.('Added to Today'));
                          }}
                          className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--accent-primary)] hover:text-[var(--accent-text)]"
                        >
                          <CalendarDays className="h-3 w-3" />
                          <span>Send to Today</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onSendHighlightToCanvas(highlight.id)}
                          className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        >
                          <Network className="h-3 w-3" />
                          <span>Canvas</span>
                        </button>
                      </div>
                      <IconButton
                        label="Delete highlight"
                        onClick={() => {
                          void deleteObject(highlight.id, 'hard');
                        }}
                        className="h-6 w-6"
                      >
                        <Trash2 className="h-3 w-3" />
                      </IconButton>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Floating Text-Selection Highlight Popover */}
      {selectionAnchor && (
        <div
          style={{
            top: `${Math.max(56, selectionAnchor.rect.top - 108)}px`,
            left: `${Math.min(
              Math.max(16, selectionAnchor.rect.left),
              window.innerWidth - 336,
            )}px`,
          }}
          className="fixed z-50 flex w-80 flex-col gap-2 rounded-[18px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3 shadow-2xl"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              {COLOR_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-label={`Highlight color ${opt.label}`}
                  onClick={() => setSelectedColor(opt.id)}
                  className={`flex h-6 w-6 items-center justify-center rounded-full border ${
                    selectedColor === opt.id
                      ? 'border-[var(--accent-primary)] bg-[var(--bg-hover)]'
                      : 'border-[var(--border-hairline)] bg-[var(--bg-canvas)]'
                  }`}
                >
                  <span className={`h-3 w-3 rounded-full ${opt.dotClass}`} />
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setSelectionAnchor(null)}
              className="text-[13px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
          </div>

          <input
            type="text"
            value={annotationDraft}
            onChange={(e) => setAnnotationDraft(e.target.value)}
            placeholder="Optional note or annotation…"
            aria-label="Highlight annotation"
            className="h-8 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />

          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => {
                const quote = selectionAnchor.quote;
                void (async () => {
                  await handleCreateHighlight(false);
                  await appendQuoteToToday({
                    quote,
                    articleTitle: bookmark.title || 'Article',
                    bookmarkId: bookmark.id,
                  });
                  onNotify?.('Added to Today');
                })();
              }}
              className="inline-flex h-7 items-center gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-2 text-[12.5px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
            >
              <CalendarDays className="h-3 w-3 text-[var(--accent-primary)]" />
              <span>Send to Today</span>
            </button>
            <button
              type="button"
              onClick={() => {
                void handleCreateHighlight(false);
              }}
              className="inline-flex h-7 items-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-2.5 text-[12.5px] font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
            >
              Highlight
            </button>
            <button
              type="button"
              onClick={() => {
                void handleCreateHighlight(true);
              }}
              className="inline-flex h-7 items-center gap-1 rounded-[10px] border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-2 text-[12.5px] font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)]"
            >
              <Network className="h-3 w-3 text-[var(--accent-text)]" />
              <span>Canvas</span>
            </button>
          </div>
        </div>
      )}
    </motion.div>
  );
}
