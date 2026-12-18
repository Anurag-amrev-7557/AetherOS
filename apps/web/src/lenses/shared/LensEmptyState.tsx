import type { LensId, ObjectType } from '@aether/shared';
import { useObjects } from '@/core/db';
import { LENS_BY_ID } from '@/core/shell/lenses';
import { EmptyStateIllustration } from '@/design/illustrations/EmptyStateIllustration';
import { Badge, KbdShortcut, Surface } from '@/design/primitives';

export interface LensViewProps {
  onOpenCommandPalette: () => void;
}

export interface LensEmptyStateProps {
  lensId: LensId;
  onOpenCommandPalette: () => void;
}

const LENS_PRIMARY_OBJECT_TYPE: Record<LensId, ObjectType> = {
  now: 'daily_note',
  today: 'daily_note',
  triage: 'shelf_item',
  home: 'note',
  library: 'note',
  shelf: 'shelf_item',
  vault: 'note',
  studio: 'canvas',
  people: 'person',
  cockpit: 'task',
};

export function LensEmptyState({
  lensId,
  onOpenCommandPalette,
}: LensEmptyStateProps) {
  const lens = LENS_BY_ID[lensId];
  const objectType = LENS_PRIMARY_OBJECT_TYPE[lensId];
  const { data: objects, loading } = useObjects(objectType);

  if (!loading && objects.length > 0) {
    return (
      <div className="mx-auto flex h-full w-full max-w-3xl flex-col gap-4 p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
              {lens.label}
            </h2>
            <Badge tone="accent">{objects.length}</Badge>
          </div>
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="inline-flex h-8 items-center gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors duration-150 hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <span>{lens.primaryActionLabel}</span>
            <KbdShortcut keys={['⌘', 'K']} />
          </button>
        </div>

        <div className="flex flex-col gap-2">
          {objects.map((obj) => (
            <Surface
              key={obj.id}
              variant="elevated"
              className="flex items-center justify-between rounded-[14px] px-4 py-3"
            >
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-[var(--text-primary)]">
                  {obj.title || 'Untitled'}
                </div>
                <div className="mt-0.5 font-mono text-[13px] text-[var(--text-muted)]">
                  {obj.id} · {new Date(obj.updated_at).toLocaleString()}
                </div>
              </div>
              <Badge tone="neutral">{obj.type}</Badge>
            </Surface>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full items-center justify-center p-6">
      <Surface
        variant="elevated"
        className="flex w-full max-w-md flex-col items-center rounded-[18px] p-8 text-center"
      >
        <EmptyStateIllustration lens={lensId} className="mb-4 h-36 w-36" />

        <Badge tone="accent" className="mb-3">
          {lens.label} Lens
        </Badge>

        <h2 className="text-lg font-semibold tracking-tight text-[var(--text-primary)]">
          {lens.emptyTitle}
        </h2>

        <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
          {lens.emptyDescription}
        </p>

        <div className="mt-6 flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenCommandPalette}
            className="inline-flex h-9 items-center gap-2 rounded-[10px] border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-3.5 text-xs font-medium text-[var(--text-primary)] transition-colors duration-150 hover:bg-[var(--accent-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6E7BF2]"
          >
            <span>{lens.primaryActionLabel}</span>
            <KbdShortcut keys={['⌘', 'K']} />
          </button>

          <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
            <span>Switch:</span>
            <KbdShortcut keys={['⌘', lens.shortcutDigit]} />
          </div>
        </div>
      </Surface>
    </div>
  );
}
