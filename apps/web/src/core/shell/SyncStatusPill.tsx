import type { SyncStatus } from '@aether/shared';

export interface SyncStatusPillProps {
  status: SyncStatus;
  onClick?: () => void;
}

interface StatusPresentation {
  label: string;
  dotClass: string;
  pillClass: string;
}

const STATUS_MAP: Record<SyncStatus, StatusPresentation> = {
  'local-only': {
    label: 'Local',
    dotClass: 'bg-[var(--text-secondary)]',
    pillClass:
      'border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-secondary)]',
  },
  synced: {
    label: 'Synced',
    dotClass: 'bg-[var(--pill-green-fg)]',
    pillClass:
      'border-transparent bg-[var(--pill-green-bg)] text-[var(--pill-green-fg)]',
  },
  syncing: {
    label: 'Syncing',
    dotClass: 'bg-[var(--accent-primary)] animate-pulse',
    pillClass:
      'border-transparent bg-[var(--accent-soft)] text-[var(--accent-text)]',
  },
  offline: {
    label: 'Offline',
    dotClass: 'bg-[var(--pill-yellow-fg)]',
    pillClass:
      'border-transparent bg-[var(--pill-yellow-bg)] text-[var(--pill-yellow-fg)]',
  },
};

export function SyncStatusPill({ status, onClick }: SyncStatusPillProps) {
  const presentation = STATUS_MAP[status];

  return (
    <button
      type="button"
      onClick={onClick}
      role="status"
      aria-live="polite"
      aria-label={`Sync status: ${presentation.label}. Click for account and cloud sync.`}
      className={`inline-flex h-[32px] items-center gap-2 rounded-[10px] border px-3 text-[13px] font-medium leading-none transition-colors hover:bg-[var(--bg-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] ${presentation.pillClass}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${presentation.dotClass}`}
      />
      <span>{presentation.label}</span>
    </button>
  );
}
