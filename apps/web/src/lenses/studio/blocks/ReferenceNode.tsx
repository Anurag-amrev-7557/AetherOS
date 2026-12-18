import { getLocalBlob } from '@/core/storage/blobStore';
import { Node } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { useEffect, useState } from 'react';
import { Bookmark, Paperclip, Trash2 } from 'lucide-react';
import { getBlobUrl } from '@/core/storage';
import { PdfPreview } from '../PdfPreview';
import { action, panel, PreviewBody, WebReference } from '../ReferenceView';
import { safeLink } from '../references';

function Attachment({
  storageKey,
  userId,
  mime,
  title,
}: {
  storageKey: string;
  userId: string;
  mime: string;
  title: string;
}) {
  const [url, setUrl] = useState<string | null>();
  const [expanded, setExpanded] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const kind =
    mime === 'application/pdf'
      ? 'pdf'
      : mime.startsWith('audio/')
        ? 'audio'
        : mime.startsWith('video/')
          ? 'video'
          : /^(text\/|application\/json$)/.test(mime)
            ? 'text'
            : null;
  const [pdf, setPdf] = useState<Blob>();
  const [text, setText] = useState('');
  useEffect(() => {
    let stopped = false;
    let local: string | undefined;
    setUrl(undefined);
    // OPFS keys can end in .bin. Restore the original type for native players.
    async function load() {
      const cached = await getBlobUrl(storageKey, userId);
      if (stopped || !cached) return null;
      if (!kind) return cached;
      const blob = await getLocalBlob(storageKey, userId);
      if (!blob || stopped) return null;
      if (kind === 'pdf') {
        setPdf(blob);
        return cached;
      }
      if (kind === 'text') {
        const excerpt = await blob.slice(0, 32768).text();
        if (!stopped) setText(excerpt + (blob.size > 32768 ? '\n… (preview truncated)' : ''));
        return cached;
      }
      if (stopped) return null;
      local = URL.createObjectURL(blob.slice(0, blob.size, mime));
      return local;
    }
    void load()
      .catch(() => null)
      .then((result) => {
        if (!stopped) setUrl(result);
      });
    return () => {
      stopped = true;
      if (local) URL.revokeObjectURL(local);
    };
  }, [storageKey, userId, mime, kind, attempt]);
  if (url === undefined) return <span role="status">Loading file…</span>;
  if (!url)
    return (
      <button className={action} onClick={() => setAttempt(attempt + 1)}>
        File unavailable · Retry
      </button>
    );
  return (
    <>
      <a className={action} href={url} download={title}>
        Download
      </a>
      {kind && (
        <button
          className={action}
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Hide preview' : 'Preview'}
        </button>
      )}
      {expanded &&
        kind &&
        (kind === 'text' ? (
          <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words">{text}</pre>
        ) : kind === 'pdf' ? (
          pdf && <PdfPreview file={pdf} />
        ) : (
          <PreviewBody key={url} kind={kind} src={url} title={title} />
        ))}
    </>
  );
}

function ReferenceCard({
  node,
  extension,
  deleteNode,
  updateAttributes,
  selected,
}: NodeViewProps) {
  const { title, href, storageKey, mime, size } = node.attrs;
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState(false);
  const Icon = storageKey ? Paperclip : Bookmark;
  return (
    <NodeViewWrapper
      contentEditable={false}
      className={panel + ' my-3 min-w-0 ' + (selected ? 'ring-1 ring-current' : '')}
    >
      <div className="flex items-center gap-2">
        <Icon data-drag-handle size={16} className="shrink-0 cursor-grab" />
        <strong className="min-w-0 flex-1 break-words">{title}</strong>
        {!storageKey && (
          <button className={action} onClick={() => setEditing(!editing)}>
            {editing ? 'Cancel' : 'Edit'}
          </button>
        )}
        <button className={action} aria-label="Remove card" onClick={deleteNode}>
          <Trash2 size={14} />
        </button>
      </div>
      {storageKey ? (
        <>
          <div className="my-1 text-xs text-[var(--text-muted)]">
            {mime || 'File'} · {Math.ceil(size / 1024)} KB
          </div>
          <Attachment
            key={storageKey}
            storageKey={storageKey}
            mime={mime}
            title={title}
            userId={extension.options.userId}
          />
        </>
      ) : editing ? (
        <form
          className="mt-2 grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const url = safeLink(String(data.get('href')));
            if (!url || !/^https?:/i.test(url)) return setError(true);
            updateAttributes({
              href: url,
              title: String(data.get('title')).trim() || new URL(url).hostname,
            });
            setEditing(false);
            setError(false);
          }}
        >
          <input aria-label="Bookmark title" name="title" defaultValue={title} />
          <input aria-label="Bookmark URL" name="href" defaultValue={href} />
          {error && <span role="alert">Enter a web address.</span>}
          <button className={action}>Save bookmark</button>
        </form>
      ) : (
        <>
          <div className="my-1 max-h-20 select-text overflow-auto break-all text-xs text-[var(--text-secondary)]">
            {href}
          </div>
          <WebReference key={href} title={title} href={href} />
        </>
      )}
    </NodeViewWrapper>
  );
}

export const ReferenceNode = Node.create({
  name: 'referenceCard',
  group: 'block',
  atom: true,
  draggable: true,
  addOptions: () => ({ userId: '' }),
  addAttributes: () => ({
    title: { default: '' },
    href: { default: '' },
    storageKey: { default: '' },
    mime: { default: '' },
    size: { default: 0 },
  }),
  parseHTML: () => [{ tag: 'div[data-studio-reference]' }],
  renderHTML: ({ node, HTMLAttributes }) => [
    'div',
    { ...HTMLAttributes, 'data-studio-reference': '' },
    [node.attrs.title, node.attrs.href].filter(Boolean).join(' '),
  ],
  renderText: ({ node }) => [node.attrs.title, node.attrs.href].filter(Boolean).join(' '),
  addNodeView: () => ReactNodeViewRenderer(ReferenceCard),
});
