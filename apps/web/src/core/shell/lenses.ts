import type { LensId } from '@aether/shared';
import {
  BookOpen,
  CalendarDays,
  Home,
  Inbox,
  Layers,
  Library,
  Network,
  Users,
  Gauge,
  type LucideIcon,
} from 'lucide-react';

export interface LensMeta {
  id: LensId;
  label: string;
  description: string;
  emptyTitle: string;
  emptyDescription: string;
  primaryActionLabel: string;
  shortcutDigit: '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7';
  icon: LucideIcon;
}

export const LENS_BY_ID: Record<LensId, LensMeta> = {
  now: {
    id: 'now',
    label: 'Now',
    description: 'Unified Daily Cockpit: Today Stream, Live Calendar & Auto-Scheduler.',
    emptyTitle: 'Ready for Today',
    emptyDescription: 'Stream notes, tasks, and scheduled blocks live here.',
    primaryActionLabel: 'Auto-Schedule Day',
    shortcutDigit: '1',
    icon: CalendarDays,
  },
  today: {
    id: 'today',
    label: 'Today',
    description: 'Automatic daily stream, scheduled Cockpit blocks, and #supertags.',
    emptyTitle: 'Start today’s stream',
    emptyDescription: 'Capture rapid notes, tasks, @mentions, and #supertags.',
    primaryActionLabel: 'New Entry',
    shortcutDigit: '0',
    icon: CalendarDays,
  },
  triage: {
    id: 'triage',
    label: 'Triage',
    description: 'Unified Linear-style inbox for Shelf captures, tasks, and unread articles.',
    emptyTitle: 'Triage Clear',
    emptyDescription: 'All captures, inbox tasks, and unread articles have been triaged.',
    primaryActionLabel: 'Go to Today',
    shortcutDigit: '7',
    icon: Layers,
  },
  home: {
    id: 'home',
    label: 'Home',
    description: 'Your daily command center: recent pages, upcoming events, and tasks.',
    emptyTitle: 'Welcome Home',
    emptyDescription: 'Recent notes, upcoming events, and tasks will appear here.',
    primaryActionLabel: 'New Page',
    shortcutDigit: '7',
    icon: Home,
  },
  library: {
    id: 'library',
    label: 'Library',
    description: 'Unified directory of pages, favorites, bookmarks, and databases.',
    emptyTitle: 'Library is empty',
    emptyDescription: 'Create a page or save a bookmark to organize your workspace.',
    primaryActionLabel: 'New Page',
    shortcutDigit: '2',
    icon: BookOpen,
  },
  shelf: {
    id: 'shelf',
    label: 'Shelf',
    description: 'Rapid capture inbox for clips, quotes, and fleeting thoughts.',
    emptyTitle: 'Your Shelf is clear',
    emptyDescription:
      'Capture links, excerpts, and raw ideas here before triaging them into the Vault.',
    primaryActionLabel: 'Capture to Shelf',
    shortcutDigit: '3',
    icon: Inbox,
  },
  vault: {
    id: 'vault',
    label: 'Vault',
    description: 'Long-form notes, bookmarks, and evergreen knowledge.',
    emptyTitle: 'No objects in Vault yet',
    emptyDescription:
      'Create structured notes and linked bookmarks stored locally in your Object Graph.',
    primaryActionLabel: 'New Note',
    shortcutDigit: '4',
    icon: Library,
  },
  studio: {
    id: 'studio',
    label: 'Studio',
    description: 'Spatial infinite canvas for synthesizing ideas and connections.',
    emptyTitle: 'Studio canvas is empty',
    emptyDescription:
      'Arrange notes, highlights, and entities spatially to map relationships.',
    primaryActionLabel: 'Open Command Palette',
    shortcutDigit: '5',
    icon: Network,
  },
  people: {
    id: 'people',
    label: 'People',
    description: 'Personal CRM and relationship graph across your notes.',
    emptyTitle: 'No contacts in People yet',
    emptyDescription:
      'Add collaborators, mentors, and contacts to link mentions and interactions.',
    primaryActionLabel: 'Add Person',
    shortcutDigit: '6',
    icon: Users,
  },
  cockpit: {
    id: 'cockpit',
    label: 'Cockpit',
    description: 'Daily execution view for scheduled tasks and focus blocks.',
    emptyTitle: 'Cockpit is ready for takeoff',
    emptyDescription:
      'Schedule tasks and time-boxed focus blocks from anywhere in Aether OS.',
    primaryActionLabel: 'New Task',
    shortcutDigit: '7',
    icon: Gauge,
  },
};

export const LENSES: readonly LensMeta[] = [
  LENS_BY_ID.shelf,
  LENS_BY_ID.vault,
  LENS_BY_ID.studio,
  LENS_BY_ID.people,
  LENS_BY_ID.cockpit,
] as const;
