import type { TypedAetherObject } from '@aether/shared';
import { motion } from 'motion/react';
import { BookOpen, Clock, Highlighter, Trash2 } from 'lucide-react';
import { SPRING_MORPH } from '@/design/motion';
import { Badge, IconButton } from '@/design/primitives';

export interface BookmarkCardProps {
  bookmark: TypedAetherObject<'bookmark'>;
  highlightCount: number;
  onOpen: (bookmarkId: string) => void;
  onDelete: (bookmarkId: string) => void;
}

function hashDomain(domain: string): number {
  let hash = 2166136261;
  for (let i = 0; i < domain.length; i++) {
    hash ^= domain.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function DomainPatternHeader({ domain }: { domain: string }) {
  const seed = hashDomain(domain);
  const offsetA = 20 + (seed % 40);
  const offsetB = 40 + ((seed >> 6) % 60);
  const radius = 16 + ((seed >> 12) % 20);

  return (
    <div className="relative h-24 w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
      <svg
        viewBox="0 0 320 96"
        className="h-full w-full"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <line x1="0" y1={offsetA} x2="320" y2={offsetA} stroke="var(--border-hairline)" strokeWidth="1" />
        <line x1={offsetB * 2} y1="0" x2={offsetB * 2} y2="96" stroke="var(--border-hairline)" strokeWidth="1" />
        <circle
          cx={60 + (seed % 180)}
          cy="48"
          r={radius}
          fill="none"
          stroke="var(--accent-primary)"
          strokeOpacity="0.35"
          strokeWidth="1.25"
        />
        <rect
          x={180 - (seed % 90)}
          y="22"
          width="52"
          height="52"
          rx="6"
          fill="none"
          stroke="var(--text-secondary)"
          strokeOpacity="0.35"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
}

const STATUS_BADGE_TONE = {
  unread: 'neutral',
  reading: 'accent',
  finished: 'success',
} as const;

export function BookmarkCard({
  bookmark,
  highlightCount,
  onOpen,
  onDelete,
}: BookmarkCardProps) {
  const domain = bookmark.properties.siteName || 'link';
  const progress = Math.max(0, Math.min(100, bookmark.properties.scrollProgress ?? 0));
  const status = bookmark.properties.readingStatus ?? 'unread';

  return (
    <motion.article
      layoutId={`vault-bookmark-${bookmark.id}`}
      transition={SPRING_MORPH}
      onClick={() => onOpen(bookmark.id)}
      className="group relative mb-5 flex cursor-pointer break-inside-avoid flex-col overflow-hidden rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] transition-transform duration-150 hover:-translate-y-0.5 hover:border-[var(--border-strong)]"
    >
      {bookmark.properties.coverImage ? (
        <div className="h-36 w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
          <img
            src={bookmark.properties.coverImage}
            alt={bookmark.title}
            className="h-full w-full object-cover"
          />
        </div>
      ) : (
        <DomainPatternHeader domain={domain} />
      )}

      <div className="flex flex-col gap-3 p-5">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-mono text-[13px] text-[var(--text-secondary)]">
            {domain}
          </span>
          <div className="flex items-center gap-1.5">
            <Badge tone={STATUS_BADGE_TONE[status]} className="capitalize">
              {status}
            </Badge>
            <IconButton
              label={`Delete ${bookmark.title}`}
              onClick={(e) => {
                e.stopPropagation();
                onDelete(bookmark.id);
              }}
              className="opacity-0 transition-opacity group-hover:opacity-100"
            >
              <Trash2 className="h-4 w-4" />
            </IconButton>
          </div>
        </div>

        <h3 className="line-clamp-2 text-[16px] font-semibold leading-snug text-[var(--text-primary)]">
          {bookmark.title || domain}
        </h3>

        {bookmark.content && bookmark.content !== bookmark.properties.url && (
          <p className="line-clamp-3 text-[14px] leading-relaxed text-[var(--text-secondary)]">
            {bookmark.content}
          </p>
        )}

        <div className="mt-1 flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
          <div className="flex items-center gap-3">
            {bookmark.properties.readTimeMin !== undefined && (
              <span className="inline-flex items-center gap-1 font-mono">
                <Clock className="h-3 w-3" />
                {bookmark.properties.readTimeMin}m
              </span>
            )}
            {highlightCount > 0 && (
              <span className="inline-flex items-center gap-1 font-mono text-[var(--accent-text)]">
                <Highlighter className="h-3 w-3" />
                {highlightCount}
              </span>
            )}
          </div>

          <span className="inline-flex items-center gap-1 font-medium text-[var(--accent-text)] opacity-0 transition-opacity group-hover:opacity-100">
            <BookOpen className="h-3 w-3" />
            Read
          </span>
        </div>
      </div>

      {/* Bottom 2px reading-progress bar */}
      <div className="h-0.5 w-full bg-[var(--border-hairline)]">
        <div
          className="h-full bg-[var(--accent-primary)]"
          style={{ width: `${progress}%` }}
        />
      </div>
    </motion.article>
  );
}
