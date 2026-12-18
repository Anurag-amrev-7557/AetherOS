export interface PersonAvatarProps {
  name: string;
  avatarUrl?: string;
  size?: 'sm' | 'md' | 'lg';
}

const PALETTE = [
  'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--accent-text)]',
  'border-[var(--pill-green-fg)] bg-[var(--pill-green-bg)] text-[var(--pill-green-fg)]',
  'border-[var(--pill-yellow-fg)] bg-[var(--pill-yellow-bg)] text-[var(--pill-yellow-fg)]',
  'border-[var(--pill-red-fg)] bg-[var(--pill-red-bg)] text-[var(--pill-red-fg)]',
] as const;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return (parts[0]?.[0] ?? '?').toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
}

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

const SIZE_CLASSES = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
} as const;

export function PersonAvatar({
  name,
  avatarUrl,
  size = 'md',
}: PersonAvatarProps) {
  if (avatarUrl) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        className={`shrink-0 rounded-full border border-[var(--border-hairline)] object-cover ${SIZE_CLASSES[size]}`}
      />
    );
  }

  const tone = PALETTE[hashName(name) % PALETTE.length] ?? PALETTE[0];

  return (
    <div
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full border font-mono font-semibold ${tone} ${SIZE_CLASSES[size]}`}
    >
      {getInitials(name)}
    </div>
  );
}
