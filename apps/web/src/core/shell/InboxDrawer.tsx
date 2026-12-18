import { useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AtSign,
  Bell,
  CheckCheck,
  ChevronsLeft,
  Clock,
  Inbox as InboxIcon,
  MessageSquare,
  Zap,
} from 'lucide-react';
import type { InboxNotificationKind } from '@aether/shared';
import { useInboxNotifications } from '@/core/db';

export interface InboxDrawerProps {
  open: boolean;
  anchorLeft?: number;
  onClose: () => void;
  onNavigateObject?: (objectId: string) => void;
}

type InboxFilter = 'all' | 'unread' | 'mentions';

const KIND_ICON: Record<InboxNotificationKind, typeof Bell> = {
  mention: AtSign,
  reminder: Clock,
  comment: MessageSquare,
  automation: Zap,
};

export function InboxDrawer({
  open,
  anchorLeft = 0,
  onClose,
  onNavigateObject,
}: InboxDrawerProps) {
  const shouldReduceMotion = useReducedMotion();
  const {
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useInboxNotifications();
  const [filter, setFilter] = useState<InboxFilter>('all');

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === 'unread') return !n.is_read;
      if (filter === 'mentions') return n.kind === 'mention';
      return true;
    });
  }, [notifications, filter]);

  const drawerTransition = shouldReduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 420, damping: 38, mass: 0.9 };

  return (
    <AnimatePresence>
      {open && (
        <div
          style={{ left: anchorLeft }}
          className="fixed top-0 right-0 bottom-0 z-30 overflow-hidden"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={drawerTransition}
            onClick={onClose}
            className="absolute inset-0 bg-black/15"
          />
          <motion.aside
            aria-label="Inbox notifications"
            initial={shouldReduceMotion ? false : { x: '-100%', opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { x: '-100%', opacity: 0 }}
            transition={drawerTransition}
            style={{ boxShadow: 'var(--shadow-drawer)' }}
            className="relative z-10 flex h-full w-[360px] max-w-[92vw] flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-[var(--text-primary)] will-change-transform"
          >
            {/* Header */}
            <div className="flex h-[52px] shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-4">
              <div className="flex items-center gap-2">
                <InboxIcon className="h-[18px] w-[18px] text-[var(--text-secondary)]" />
                <span className="text-[15px] font-semibold">Inbox</span>
                {unreadCount > 0 && (
                  <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 tabular-nums text-[11.5px] font-semibold text-[var(--accent-text)]">
                    {unreadCount}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => void markAllNotificationsRead()}
                    title="Mark all as read"
                    className="inline-flex h-8 items-center gap-1 rounded-[10px] px-2 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span>Mark read</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  title="Collapse Inbox"
                  aria-label="Collapse Inbox"
                  className="flex h-8 w-8 items-center justify-center rounded-[10px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                >
                  <ChevronsLeft className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex items-center gap-1 border-b border-[var(--border-hairline)] px-3 py-2">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'unread', label: 'Unread' },
                  { id: 'mentions', label: 'Mentions' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`h-[30px] rounded-[10px] px-2.5 text-[13px] font-medium transition-colors ${
                    filter === tab.id
                      ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Notification List */}
            <div className="flex-1 overflow-y-auto p-2">
              {filtered.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center px-6 text-center">
                  <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[var(--text-muted)]">
                    <CheckCheck className="h-5 w-5" />
                  </div>
                  <p className="text-[15px] font-semibold text-[var(--text-primary)]">
                    You&apos;re all caught up
                  </p>
                  <p className="mt-1 text-[13.5px] text-[var(--text-secondary)]">
                    Mentions, reminders, and workspace updates appear here.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-1">
                  {filtered.map((item) => {
                    const KindIcon = KIND_ICON[item.kind];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          void markNotificationRead(item.id, true);
                          if (item.object_id && onNavigateObject) {
                            onNavigateObject(item.object_id);
                            onClose();
                          }
                        }}
                        className={`flex w-full items-start gap-2.5 rounded-[12px] px-3 py-2.5 text-left transition-colors hover:bg-[var(--bg-hover)] ${
                          item.is_read ? 'opacity-75' : 'bg-[var(--bg-subtle)]'
                        }`}
                      >
                        <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
                          <KindIcon className="h-3.5 w-3.5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[14px] font-medium text-[var(--text-primary)]">
                              {item.title}
                            </span>
                            {!item.is_read && (
                              <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--accent-primary)]" />
                            )}
                          </div>
                          <p className="mt-0.5 line-clamp-2 text-[13px] text-[var(--text-secondary)]">
                            {item.body}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
