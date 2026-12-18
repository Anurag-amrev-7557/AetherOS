import { useEffect, useState } from 'react';
import type { TypedAetherObject } from '@aether/shared';
import {
  BookmarkPlus,
  Check,
  Code2,
  Copy,
  ExternalLink,
  FileOutput,
  FileText,
  Image as ImageIcon,
  Link2,
  Pin,
  PinOff,
  Trash2,
} from 'lucide-react';
import { getBlobUrl } from '@/core/storage';
import { useDatabase } from '@/core/db';
import { Badge, IconButton, Surface } from '@/design/primitives';

export interface ShelfCardProps {
  item: TypedAetherObject<'shelf_item'>;
  nowMs: number;
  onTogglePin: (item: TypedAetherObject<'shelf_item'>) => void;
  onPromoteToNote: (item: TypedAetherObject<'shelf_item'>) => void;
  onSaveToVault: (item: TypedAetherObject<'shelf_item'>) => void;
  onDelete: (item: TypedAetherObject<'shelf_item'>) => void;
}

function formatExpiryBadge(
  item: TypedAetherObject<'shelf_item'>,
  nowMs: number,
): { label: string; tone: 'neutral' | 'accent' | 'warning' } {
  if (item.archived) {
    return { label: 'Expired', tone: 'warning' };
  }
  if (item.pinned || !item.properties.expiresAt) {
    return { label: 'Pinned', tone: 'accent' };
  }
  const expiresMs = Date.parse(item.properties.expiresAt);
  const diffMs = expiresMs - nowMs;
  if (diffMs <= 0) {
    return { label: 'Expiring', tone: 'warning' };
  }
  const hoursLeft = Math.floor(diffMs / (60 * 60 * 1000));
  if (hoursLeft >= 1) {
    return { label: `${hoursLeft}h left`, tone: 'neutral' };
  }
  const minsLeft = Math.max(1, Math.ceil(diffMs / (60 * 1000)));
  return { label: `${minsLeft}m left`, tone: 'warning' };
}

const KIND_ICON = {
  text: FileText,
  link: Link2,
  code: Code2,
  image: ImageIcon,
} as const;

export function ShelfCard({
  item,
  nowMs,
  onTogglePin,
  onPromoteToNote,
  onSaveToVault,
  onDelete,
}: ShelfCardProps) {
  const { userId } = useDatabase();
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const storageKey = item.properties.storageKey;
  useEffect(() => {
    if (item.properties.kind !== 'image' || !storageKey) {
      setImageUrl(null);
      return;
    }

    let cancelled = false;
    void getBlobUrl(storageKey, userId).then((url) => {
      if (!cancelled) {
        setImageUrl(url);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [item.properties.kind, storageKey, userId]);

  const handleCopy = async () => {
    const textToCopy = item.content || item.title;
    if (!textToCopy) return;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard write may be denied in headless contexts
    }
  };

  const KindIcon = KIND_ICON[item.properties.kind];
  const expiry = formatExpiryBadge(item, nowMs);

  return (
    <Surface
      variant="elevated"
      className="group flex flex-col justify-between rounded-[12px] p-5 transition-colors duration-150 hover:border-[var(--border-strong)]"
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <KindIcon className="h-[18px] w-[18px] shrink-0 text-[var(--accent-primary)]" aria-hidden="true" />
            <span className="truncate text-[16px] font-semibold text-[var(--text-primary)]">
              {item.title || 'Untitled'}
            </span>
          </div>
          <Badge tone={expiry.tone} className="shrink-0">
            {expiry.label}
          </Badge>
        </div>

        {item.properties.kind === 'image' && (
          <div className="overflow-hidden rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            {imageUrl ? (
              <img
                src={imageUrl}
                alt={item.title}
                className="max-h-48 w-full object-cover"
              />
            ) : (
              <div className="flex h-32 items-center justify-center text-xs text-[var(--text-secondary)]">
                Loading image…
              </div>
            )}
          </div>
        )}

        {item.properties.kind === 'code' && (
          <div className="overflow-hidden rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-2.5 py-1 text-[13px] font-mono uppercase tracking-wider text-[var(--text-secondary)]">
              <span>{item.properties.language ?? 'plaintext'}</span>
            </div>
            <pre className="max-h-40 overflow-auto p-2.5 font-mono text-xs leading-relaxed text-[var(--text-primary)]">
              <code>{item.content}</code>
            </pre>
          </div>
        )}

        {item.properties.kind === 'link' && (
          <a
            href={item.content}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
          >
            <span className="truncate font-mono">{item.content}</span>
            <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
          </a>
        )}

        {item.properties.kind === 'text' && item.content && (
          <p className="line-clamp-5 whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--text-secondary)]">
            {item.content}
          </p>
        )}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-[var(--border-hairline)] pt-3">
        <div className="flex items-center gap-1">
          <IconButton
            label={item.pinned ? 'Unpin item' : 'Pin item (prevent expiry)'}
            active={item.pinned}
            onClick={() => onTogglePin(item)}
          >
            {item.pinned ? (
              <PinOff className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
            ) : (
              <Pin className="h-3.5 w-3.5" />
            )}
          </IconButton>

          <IconButton
            label="Copy content"
            onClick={() => {
              void handleCopy();
            }}
          >
            {copied ? (
              <Check className="h-3.5 w-3.5 text-[var(--pill-green-fg)]" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
          </IconButton>

          <IconButton
            label="Delete item"
            onClick={() => onDelete(item)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </IconButton>
        </div>

        <div className="flex items-center gap-1.5">
          {item.properties.kind === 'link' && (
            <button
              type="button"
              onClick={() => onSaveToVault(item)}
              className="notion-btn-secondary"
            >
              <BookmarkPlus className="h-4 w-4 text-[var(--accent-primary)]" />
              <span>Save to Vault</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onPromoteToNote(item)}
            className="notion-btn-blue"
          >
            <FileOutput className="h-4 w-4" />
            <span>Promote to Note</span>
          </button>
        </div>
      </div>
    </Surface>
  );
}
