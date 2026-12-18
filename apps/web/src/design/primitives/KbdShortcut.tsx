export interface KbdShortcutProps {
  keys: readonly string[];
  className?: string;
}

export function KbdShortcut({ keys, className = '' }: KbdShortcutProps) {
  return (
    <span className={`inline-flex items-center gap-0.5 ${className}`.trim()}>
      {keys.map((key, index) => (
        <kbd
          key={`${key}-${index}`}
          className="inline-flex h-[24px] min-w-[24px] items-center justify-center rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-1.5 font-mono text-[12px] font-medium leading-none text-[var(--text-secondary)]"
        >
          {key}
        </kbd>
      ))}
    </span>
  );
}
