import type { LensId } from '@aether/shared';

export interface EmptyStateIllustrationProps {
  lens: LensId;
  className?: string;
}

/**
 * Minimalist geometric architectural line-art SVG illustrations for each lens.
 */
export function EmptyStateIllustration({
  lens,
  className = 'h-36 w-36',
}: EmptyStateIllustrationProps) {
  switch (lens) {
    case 'shelf':
      return (
        <svg
          viewBox="0 0 160 160"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect
            x="24"
            y="28"
            width="112"
            height="104"
            rx="8"
            stroke="var(--border-strong)"
            strokeWidth="1.5"
          />
          <line x1="24" y1="62" x2="136" y2="62" stroke="var(--border-strong)" strokeWidth="1.25" />
          <line x1="24" y1="98" x2="136" y2="98" stroke="var(--border-strong)" strokeWidth="1.25" />
          <rect
            x="36"
            y="38"
            width="52"
            height="14"
            rx="3"
            fill="var(--bg-surface)"
            stroke="#5E5E6E"
            strokeWidth="1.25"
          />
          <rect
            x="36"
            y="72"
            width="76"
            height="16"
            rx="3"
            fill="var(--bg-surface)"
            stroke="#6E7BF2"
            strokeWidth="1.25"
          />
          <circle cx="122" cy="80" r="4" stroke="#6E7BF2" strokeWidth="1.25" />
          <rect
            x="36"
            y="108"
            width="60"
            height="14"
            rx="3"
            fill="var(--bg-surface)"
            stroke="#5E5E6E"
            strokeWidth="1.25"
          />
        </svg>
      );

    case 'vault':
      return (
        <svg
          viewBox="0 0 160 160"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <polygon
            points="80,22 132,52 132,108 80,138 28,108 28,52"
            stroke="var(--border-strong)"
            strokeWidth="1.5"
          />
          <polygon
            points="80,40 116,61 116,99 80,120 44,99 44,61"
            fill="var(--bg-surface)"
            stroke="#5E5E6E"
            strokeWidth="1.25"
          />
          <circle cx="80" cy="80" r="14" stroke="#6E7BF2" strokeWidth="1.5" />
          <circle cx="80" cy="80" r="3" fill="#6E7BF2" />
          <line x1="80" y1="40" x2="80" y2="66" stroke="var(--border-strong)" strokeWidth="1.25" />
          <line x1="80" y1="94" x2="80" y2="120" stroke="var(--border-strong)" strokeWidth="1.25" />
          <line x1="44" y1="61" x2="68" y2="73" stroke="var(--border-strong)" strokeWidth="1.25" />
          <line x1="116" y1="61" x2="92" y2="73" stroke="var(--border-strong)" strokeWidth="1.25" />
        </svg>
      );

    case 'studio':
      return (
        <svg
          viewBox="0 0 160 160"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect
            x="20"
            y="24"
            width="120"
            height="112"
            rx="8"
            stroke="var(--border-strong)"
            strokeWidth="1.5"
          />
          <path
            d="M52 54 C72 54, 72 98, 96 98"
            stroke="#6E7BF2"
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
          <rect
            x="30"
            y="42"
            width="36"
            height="24"
            rx="4"
            fill="var(--bg-surface)"
            stroke="#5E5E6E"
            strokeWidth="1.25"
          />
          <rect
            x="96"
            y="84"
            width="36"
            height="28"
            rx="4"
            fill="var(--bg-surface)"
            stroke="#6E7BF2"
            strokeWidth="1.25"
          />
          <rect
            x="40"
            y="96"
            width="32"
            height="20"
            rx="4"
            fill="var(--bg-surface)"
            stroke="#5E5E6E"
            strokeWidth="1.25"
          />
          <circle cx="110" cy="48" r="10" stroke="var(--border-strong)" strokeWidth="1.25" />
        </svg>
      );

    case 'people':
      return (
        <svg
          viewBox="0 0 160 160"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <circle cx="80" cy="80" r="52" stroke="var(--border-strong)" strokeWidth="1.25" />
          <line x1="80" y1="50" x2="48" y2="98" stroke="var(--border-strong)" strokeWidth="1.25" />
          <line x1="80" y1="50" x2="112" y2="98" stroke="var(--border-strong)" strokeWidth="1.25" />
          <line x1="48" y1="98" x2="112" y2="98" stroke="#5E5E6E" strokeWidth="1.25" />
          <circle
            cx="80"
            cy="50"
            r="12"
            fill="var(--bg-surface)"
            stroke="#6E7BF2"
            strokeWidth="1.5"
          />
          <circle
            cx="48"
            cy="98"
            r="10"
            fill="var(--bg-surface)"
            stroke="#5E5E6E"
            strokeWidth="1.25"
          />
          <circle
            cx="112"
            cy="98"
            r="10"
            fill="var(--bg-surface)"
            stroke="#5E5E6E"
            strokeWidth="1.25"
          />
          <circle cx="80" cy="50" r="3" fill="#6E7BF2" />
        </svg>
      );

    case 'cockpit':
      return (
        <svg
          viewBox="0 0 160 160"
          fill="none"
          aria-hidden="true"
          className={className}
        >
          <rect
            x="22"
            y="28"
            width="116"
            height="104"
            rx="8"
            stroke="var(--border-strong)"
            strokeWidth="1.5"
          />
          <line x1="60" y1="28" x2="60" y2="132" stroke="var(--border-strong)" strokeWidth="1.25" />
          <line x1="22" y1="64" x2="138" y2="64" stroke="var(--border-strong)" strokeWidth="1.25" />
          <line x1="22" y1="98" x2="138" y2="98" stroke="var(--border-strong)" strokeWidth="1.25" />
          <rect
            x="68"
            y="38"
            width="48"
            height="16"
            rx="3"
            fill="var(--bg-surface)"
            stroke="#6E7BF2"
            strokeWidth="1.25"
          />
          <rect
            x="84"
            y="72"
            width="44"
            height="16"
            rx="3"
            fill="var(--bg-surface)"
            stroke="#5E5E6E"
            strokeWidth="1.25"
          />
          <rect
            x="68"
            y="106"
            width="36"
            height="16"
            rx="3"
            fill="var(--bg-surface)"
            stroke="#5E5E6E"
            strokeWidth="1.25"
          />
          <circle cx="41" cy="46" r="4" stroke="#5E5E6E" strokeWidth="1.25" />
          <circle cx="41" cy="80" r="4" stroke="#6E7BF2" strokeWidth="1.25" />
          <circle cx="41" cy="114" r="4" stroke="#5E5E6E" strokeWidth="1.25" />
        </svg>
      );
  }
}
