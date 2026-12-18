import type { HTMLAttributes, ReactNode } from 'react';

export type BadgeTone = 'neutral' | 'accent' | 'success' | 'warning';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  children: ReactNode;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    'bg-[var(--aether-bg-interactive)] text-[var(--aether-text-secondary)] border-transparent',
  accent:
    'bg-[var(--aether-accent-muted)] text-[var(--aether-accent)] border-transparent',
  success:
    'bg-[var(--aether-success-bg)] text-[var(--aether-success)] border-transparent',
  warning:
    'bg-[var(--aether-warning-bg)] text-[var(--aether-warning)] border-transparent',
};

export function Badge({
  tone = 'neutral',
  className = '',
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={`inline-flex h-[24px] items-center gap-1 rounded-[10px] border px-2 text-[13px] font-medium tracking-tight ${TONE_CLASSES[tone]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </span>
  );
}
