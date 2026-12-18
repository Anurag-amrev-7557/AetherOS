import type { HTMLAttributes, ReactNode } from 'react';

export type SurfaceVariant = 'canvas' | 'elevated' | 'interactive';

export interface SurfaceProps extends HTMLAttributes<HTMLDivElement> {
  variant?: SurfaceVariant;
  bordered?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<SurfaceVariant, string> = {
  canvas: 'bg-[var(--aether-bg-canvas)]',
  elevated: 'bg-[var(--aether-bg-surface)]',
  interactive: 'bg-[var(--aether-bg-interactive)]',
};

/**
 * Crisp opaque surface container with 1px hairline border.
 * Never uses backdrop-filter blur.
 */
export function Surface({
  variant = 'elevated',
  bordered = true,
  className = '',
  children,
  ...rest
}: SurfaceProps) {
  const borderClass = bordered ? 'border border-[var(--aether-border-hairline)]' : '';
  return (
    <div
      className={`${VARIANT_CLASSES[variant]} ${borderClass} ${className}`.trim()}
      {...rest}
    >
      {children}
    </div>
  );
}
