import type { Dispatch, RefObject, SetStateAction } from 'react';
import { FileText } from 'lucide-react';

export interface NotionDatabaseInlineCreateRowProps {
  gridTemplateColumns: string;
  inlineInputRef: RefObject<HTMLInputElement | null>;
  inlineTitle: string;
  setInlineTitle: Dispatch<SetStateAction<string>>;
  isSubmittingInline: boolean;
  inlinePlaceholder: string;
  onCommit: (keepOpenForNext?: boolean) => Promise<void>;
  onCancel: () => void;
}

export function NotionDatabaseInlineCreateRow({
  gridTemplateColumns,
  inlineInputRef,
  inlineTitle,
  setInlineTitle,
  isSubmittingInline,
  inlinePlaceholder,
  onCommit,
  onCancel,
}: NotionDatabaseInlineCreateRowProps) {
  return (
    <div
      style={{ gridTemplateColumns }}
      className="grid min-h-[42px] border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
    >
      <div className="px-3 py-1.5 flex items-center gap-2.5 col-span-full">
        <FileText className="w-4 h-4 text-[var(--accent-primary)] shrink-0" />
        <input
          ref={inlineInputRef}
          type="text"
          value={inlineTitle}
          disabled={isSubmittingInline}
          onChange={(event) => setInlineTitle(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void onCommit(true);
            } else if (event.key === 'Escape') {
              onCancel();
            }
          }}
          onBlur={() => {
            void onCommit(false);
          }}
          placeholder={inlinePlaceholder}
          className="w-full bg-transparent text-[length:var(--text-ui)] font-medium text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
        />
        <span className="shrink-0 text-[length:var(--text-caption)] text-[var(--text-secondary)] hidden sm:inline">
          Enter to save · Esc to cancel
        </span>
      </div>
    </div>
  );
}
