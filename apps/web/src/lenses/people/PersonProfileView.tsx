import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import type { TypedAetherObject } from '@aether/shared';
import {
  CheckSquare,
  FileText,
  Highlighter,
  Mail,
  MessageSquarePlus,
  Trash2,
  X,
} from 'lucide-react';
import { useEdges, useObjectMutations, useObjects } from '@/core/db';
import { Badge, IconButton, Surface } from '@/design/primitives';
import { PersonAvatar } from './PersonAvatar';

export interface PersonProfileViewProps {
  person: TypedAetherObject<'person'> | null;
  onClose: () => void;
  onNotify: (message: string) => void;
}

const CADENCE_OPTIONS = [7, 14, 30, 90] as const;

export function PersonProfileView({
  person,
  onClose,
  onNotify,
}: PersonProfileViewProps) {
  const shouldReduceMotion = useReducedMotion();
  const asideRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!person) return;
    const handlePointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (asideRef.current && target && !asideRef.current.contains(target)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [person, onClose]);

  const drawerTransition = shouldReduceMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 420, damping: 38, mass: 0.9 };

  return (
    <AnimatePresence>
      {person && (
        <div className="pointer-events-none fixed top-0 right-0 bottom-0 z-30 w-[420px] max-w-full overflow-hidden">
          <motion.aside
            ref={asideRef}
            aria-label={`${person.title} profile`}
            initial={shouldReduceMotion ? false : { x: '100%', opacity: 0.6 }}
            animate={{ x: 0, opacity: 1 }}
            exit={shouldReduceMotion ? { opacity: 0 } : { x: '100%', opacity: 0 }}
            transition={drawerTransition}
            style={{ boxShadow: 'var(--shadow-drawer-right)' }}
            className="pointer-events-auto absolute top-0 right-0 bottom-0 flex w-[380px] max-w-[92vw] flex-col overflow-y-auto border-l border-[var(--border-hairline)] bg-[var(--bg-elevated)] will-change-transform"
          >
            <PersonProfileContent
              person={person}
              onClose={onClose}
              onNotify={onNotify}
            />
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

function PersonProfileContent({
  person,
  onClose,
  onNotify,
}: {
  person: TypedAetherObject<'person'>;
  onClose: () => void;
  onNotify: (message: string) => void;
}) {
  const { data: incomingEdges } = useEdges(person.id, 'incoming');
  const { data: allObjects } = useObjects();
  const { createObject, updateObject, deleteObject, createEdge } =
    useObjectMutations();

  const [interactionNote, setInteractionNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const objectById = useMemo(() => {
    const map = new Map<string, TypedAetherObject>();
    for (const obj of allObjects) {
      map.set(obj.id, obj);
    }
    return map;
  }, [allObjects]);

  const timelineItems = useMemo(() => {
    return incomingEdges
      .map((edge) => {
        const source = objectById.get(edge.source_id);
        if (!source) return null;
        return { edge, source };
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
      .sort(
        (a, b) =>
          Date.parse(b.edge.created_at) - Date.parse(a.edge.created_at),
      );
  }, [incomingEdges, objectById]);

  const handleCadenceChange = async (cadenceDays: number) => {
    await updateObject({
      id: person.id,
      type: 'person',
      properties: {
        ...person.properties,
        cadenceDays,
      },
    });
    onNotify(`Updated ${person.title}'s cadence to ${cadenceDays}d`);
  };

  const handleLogInteraction = async (event: FormEvent) => {
    event.preventDefault();
    const text = interactionNote.trim();
    if (!text || submitting) return;

    setSubmitting(true);
    try {
      const now = new Date().toISOString();
      const createdNote = await createObject({
        type: 'note',
        title: `Check-in with ${person.title}`,
        content: text,
        properties: {
          icon: 'file-text',
          wordCount: text.split(/\s+/).filter(Boolean).length,
        },
      });

      await createEdge({
        sourceId: createdNote.id,
        targetId: person.id,
        relationType: 'mentions',
        metadata: {
          contextSnippet: text.slice(0, 140),
          mentionedAt: now,
        },
      });

      await updateObject({
        id: person.id,
        type: 'person',
        properties: {
          ...person.properties,
          lastContactedAt: now,
        },
      });

      setInteractionNote('');
      onNotify(`Logged interaction with ${person.title}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateFollowUpTask = async () => {
    const task = await createObject({
      type: 'task',
      title: `Follow up with ${person.title}`,
      content: '',
      properties: {
        status: 'inbox',
        priority: 'medium',
        estimatedMinutes: 15,
      },
    });

    await createEdge({
      sourceId: task.id,
      targetId: person.id,
      relationType: 'mentions',
      metadata: {
        contextSnippet: `Follow-up task for ${person.title}`,
        mentionedAt: new Date().toISOString(),
      },
    });

    onNotify(`Created follow-up task in Cockpit`);
  };

  const handleDeletePerson = async () => {
    await deleteObject(person.id, 'hard');
    onClose();
  };

  const cadenceDays = person.properties.cadenceDays ?? 30;

  return (
    <>
      <div className="flex h-[48px] shrink-0 items-center justify-between border-b border-[var(--border-hairline)] px-4">
        <span className="text-xs font-semibold tracking-tight text-[var(--text-primary)]">
          Contact Profile
        </span>
        <div className="flex items-center gap-1">
          <IconButton
            label={`Delete ${person.title}`}
            onClick={() => {
              void handleDeletePerson();
            }}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </IconButton>
          <IconButton label="Close profile" onClick={onClose}>
            <X className="h-4 w-4" />
          </IconButton>
        </div>
      </div>

      <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-4">
        <div className="flex items-start gap-3">
          <PersonAvatar
            name={person.title}
            avatarUrl={person.properties.avatarUrl}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold text-[var(--text-primary)]">
              {person.title}
            </h2>
            {(person.properties.role || person.properties.company) && (
              <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
                {[person.properties.role, person.properties.company]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            )}
            {person.properties.email && (
              <div className="mt-1.5 flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                <Mail className="h-3 w-3" />
                <span className="truncate">{person.properties.email}</span>
              </div>
            )}
          </div>
        </div>

        <Surface variant="interactive" className="rounded-[14px] p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">Catch-up Cadence</span>
            <div className="flex items-center gap-1">
              {CADENCE_OPTIONS.map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => {
                    void handleCadenceChange(days);
                  }}
                  className={`rounded-[10px] px-2 py-0.5 font-mono text-[13px] transition-colors ${
                    cadenceDays === days
                      ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                  }`}
                >
                  {days}d
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2 flex items-center justify-between text-xs">
            <span className="text-[var(--text-secondary)]">Last Contacted</span>
            <span className="font-mono text-[13px] text-[var(--text-primary)]">
              {person.properties.lastContactedAt
                ? new Date(person.properties.lastContactedAt).toLocaleDateString()
                : 'Never'}
            </span>
          </div>
        </Surface>

        <div className="flex flex-col gap-2">
          <form
            onSubmit={(e) => {
              void handleLogInteraction(e);
            }}
            className="flex flex-col gap-2"
          >
            <textarea
              value={interactionNote}
              onChange={(e) => setInteractionNote(e.target.value)}
              rows={2}
              placeholder={`Log an interaction with ${person.title}…`}
              aria-label="Log interaction"
              className="w-full rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
            />
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => {
                  void handleCreateFollowUpTask();
                }}
                className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--accent-primary)] hover:text-[var(--text-primary)]"
              >
                <CheckSquare className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                <span>Create Follow-Up Task</span>
              </button>

              <button
                type="submit"
                disabled={!interactionNote.trim() || submitting}
                className="inline-flex h-8 items-center gap-1.5 rounded-[10px] border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--accent-soft)] disabled:opacity-40"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                <span>Log Interaction</span>
              </button>
            </div>
          </form>
        </div>

        <div className="flex flex-col gap-2">
          <div className="text-[13px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
            Interaction Timeline ({timelineItems.length})
          </div>
          {timelineItems.length === 0 ? (
            <p className="rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4 text-center text-xs text-[var(--text-muted)]">
              Mention @{person.title} in any Studio note or log an interaction above.
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {timelineItems.map(({ edge, source }) => {
                const Icon =
                  source.type === 'task'
                    ? CheckSquare
                    : source.type === 'highlight'
                      ? Highlighter
                      : FileText;
                return (
                  <div
                    key={edge.id}
                    className="flex flex-col gap-1.5 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-[var(--text-primary)]">
                        <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                        <span className="truncate">{source.title}</span>
                      </span>
                      <Badge tone="neutral" className="shrink-0 text-[13px]">
                        {source.type}
                      </Badge>
                    </div>
                    {edge.relation_type === 'mentions' &&
                      'contextSnippet' in edge.metadata &&
                      edge.metadata.contextSnippet && (
                        <p className="line-clamp-2 text-[13px] text-[var(--text-secondary)]">
                          {edge.metadata.contextSnippet}
                        </p>
                      )}
                    <span className="font-mono text-[13px] text-[var(--text-muted)]">
                      {new Date(edge.created_at).toLocaleString()}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
