import { Plus } from 'lucide-react';

export interface NotionDatabaseEmptyStateProps {
  headline: string;
  description: string;
  newButtonLabel: string;
  onCreate?: () => void;
}

export function NotionDatabaseEmptyState({
  headline,
  description,
  newButtonLabel,
  onCreate,
}: NotionDatabaseEmptyStateProps) {
  return (
    <div className="mt-8 rounded-[20px] bg-[var(--bg-surface)] border border-[var(--border-hairline)] p-8 sm:p-12 flex flex-col items-start gap-4">
      <h2 className="notion-h2">{headline}</h2>
      <p className="max-w-xl text-[length:var(--text-body)] text-[var(--text-secondary)]">
        {description}
      </p>
      {onCreate && (
        <button
          type="button"
          onClick={onCreate}
          className="notion-btn-editorial mt-1"
        >
          <Plus className="w-4 h-4" />
          <span>Create first {newButtonLabel.toLowerCase()}</span>
        </button>
      )}
    </div>
  );
}
