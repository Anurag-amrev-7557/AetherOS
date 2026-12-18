import { PdfPreview } from './PdfPreview';
import { useEffect, useState } from 'react';
import { safeLink, webPreview } from './references';
import { ExternalLink, Copy, Check } from 'lucide-react';

export const action =
  'inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium hover:bg-[var(--bg-hover)] disabled:opacity-50';
export const panel =
  'rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-sm text-[var(--text-primary)]';

export function LinkActions({ href }: { href: string }) {
  const [status, setStatus] = useState('');
  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(''), 2200);
    return () => clearTimeout(timer);
  }, [status]);
  const url = safeLink(href);
  if (!url) return <span className="text-xs">Unsupported address</span>;
  return (
    <>
      <a className={action} href={url} target="_blank" rel="noopener noreferrer">
        <ExternalLink size={14} /> Open
      </a>
      <button
        type="button"
        className={action}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setStatus('Copied');
          } catch {
            setStatus('Copy failed');
          }
        }}
      >
        {status === 'Copied' ? <Check size={14} /> : <Copy size={14} />} {status || 'Copy'}
      </button>
    </>
  );
}

export function PreviewBody({
  kind,
  src,
  title,
}: {
  kind: 'pdf' | 'image' | 'audio' | 'video';
  src: string;
  title: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div role="status">Preview unavailable. Use the source above.</div>;
  const props = {
    src,
    onError: () => setFailed(true),
    className: 'w-full max-h-[55vh] rounded-lg object-contain',
  };
  if (kind === 'image') return <img {...props} alt={title} referrerPolicy="no-referrer" />;
  if (kind === 'audio') return <audio {...props} controls />;
  if (kind === 'video') return <video {...props} controls />;
  return <PdfPreview file={src} />;
}

export function WebReference({ href, title }: { href: string; title: string }) {
  const [expanded, setExpanded] = useState(false);
  const preview = webPreview(href);
  return (
    <>
      <div className="flex flex-wrap items-center gap-1">
        <LinkActions href={href} />
        {preview && (
          <button
            type="button"
            className={action}
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? 'Hide preview' : 'Preview'}
          </button>
        )}
      </div>
      {expanded && preview && (
        <>
          <PreviewBody {...preview} title={title} />
          <div className="mt-1 text-xs text-[var(--text-muted)]">
            If the preview is blocked or requires sign-in, use Open.
          </div>
        </>
      )}
    </>
  );
}
