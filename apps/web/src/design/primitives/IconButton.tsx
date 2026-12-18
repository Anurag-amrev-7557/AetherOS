import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Tooltip, type TooltipSide } from './Tooltip';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  label: string;
  shortcut?: string | readonly string[];
  tooltipSide?: TooltipSide;
  active?: boolean;
  children: ReactNode;
}

export function IconButton({
  label,
  shortcut,
  tooltipSide = 'bottom',
  active = false,
  className = '',
  type = 'button',
  children,
  ...rest
}: IconButtonProps) {
  const stateClasses = active
    ? 'bg-[var(--aether-bg-active)] text-[var(--aether-text-primary)]'
    : 'bg-transparent text-[var(--aether-text-secondary)] hover:bg-[var(--aether-bg-interactive)] hover:text-[var(--aether-text-primary)]';

  return (
    <Tooltip content={label} shortcut={shortcut} side={tooltipSide}>
      <button
        type={type}
        aria-label={label}
        className={`inline-flex h-8 w-8 items-center justify-center rounded-[10px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-primary)] disabled:pointer-events-none disabled:opacity-40 ${stateClasses} ${className}`.trim()}
        {...rest}
      >
        {children}
      </button>
    </Tooltip>
  );
}
