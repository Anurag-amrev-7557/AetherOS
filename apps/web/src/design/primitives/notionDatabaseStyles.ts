import type React from 'react';
import type { NotionPillColor } from './notionDatabaseTypes';

export const NOTION_PILL_STYLES: Record<
  NotionPillColor,
  React.CSSProperties
> = {
  gray: { backgroundColor: 'var(--pill-gray-bg)', color: 'var(--pill-gray-fg)' },
  brown: { backgroundColor: 'var(--pill-brown-bg)', color: 'var(--pill-brown-fg)' },
  orange: { backgroundColor: 'var(--pill-orange-bg)', color: 'var(--pill-orange-fg)' },
  yellow: { backgroundColor: 'var(--pill-yellow-bg)', color: 'var(--pill-yellow-fg)' },
  green: { backgroundColor: 'var(--pill-green-bg)', color: 'var(--pill-green-fg)' },
  blue: { backgroundColor: 'var(--pill-blue-bg)', color: 'var(--pill-blue-fg)' },
  purple: { backgroundColor: 'var(--pill-purple-bg)', color: 'var(--pill-purple-fg)' },
  pink: { backgroundColor: 'var(--pill-pink-bg)', color: 'var(--pill-pink-fg)' },
  red: { backgroundColor: 'var(--pill-red-bg)', color: 'var(--pill-red-fg)' },
};
