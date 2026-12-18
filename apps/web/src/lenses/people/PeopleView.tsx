import { useMemo, useState } from 'react';
import type { TypedAetherObject } from '@aether/shared';
import { Users } from 'lucide-react';
import { useObjectMutations, useObjects } from '@/core/db';
import {
  NotionDatabaseView,
  type NotionColumnDef,
  type NotionPillColor,
  type NotionSelectOption,
} from '@/design/primitives';
import { PersonProfileView } from './PersonProfileView';

export interface PeopleViewProps {
  selectedPersonId?: string | null;
  onSelectPersonId?: (id: string | null) => void;
  onOpenCommandPalette: () => void;
  onNotify: (message: string) => void;
}

const TAG_COLORS: readonly NotionPillColor[] = [
  'blue',
  'purple',
  'pink',
  'orange',
  'green',
];

function hashName(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return (parts[0]?.slice(0, 2) ?? '?').toUpperCase();
  return `${parts[0]?.[0] ?? ''}${parts[parts.length - 1]?.[0] ?? ''}`.toUpperCase();
}

function getCatchUpStatus(
  person: TypedAetherObject<'person'>,
): 'Needs Catch-Up' | 'On Track' | 'New' {
  const last = person.properties.lastContactedAt;
  if (!last) return 'New';
  const cadenceDays = person.properties.cadenceDays ?? 30;
  const parsedLast = Date.parse(last);
  if (Number.isNaN(parsedLast)) return 'New';
  const elapsedDays = (Date.now() - parsedLast) / (24 * 60 * 60 * 1000);
  return elapsedDays > cadenceDays ? 'Needs Catch-Up' : 'On Track';
}

export function PeopleView({
  selectedPersonId: controlledPersonId,
  onSelectPersonId,
  onNotify,
}: PeopleViewProps) {
  const { data: people } = useObjects('person');
  const { createObject, updateObject } = useObjectMutations();

  const [internalPersonId, setInternalPersonId] = useState<string | null>(null);
  const selectedPersonId =
    controlledPersonId !== undefined ? controlledPersonId : internalPersonId;
  const setSelectedPersonId = onSelectPersonId ?? setInternalPersonId;

  const selectedPerson =
    people.find((p) => p.id === selectedPersonId) ?? null;

  const tagOptions = useMemo<NotionSelectOption[]>(() => {
    const uniqueTags = new Set<string>();
    for (const p of people) {
      for (const t of p.properties.tags ?? []) {
        if (t.trim()) uniqueTags.add(t.trim());
      }
    }
    return Array.from(uniqueTags)
      .sort()
      .map((tag) => ({
        value: tag,
        label: tag,
        color: TAG_COLORS[hashName(tag) % TAG_COLORS.length] ?? 'blue',
      }));
  }, [people]);

  const columns = useMemo<NotionColumnDef<TypedAetherObject<'person'>>[]>(
    () => [
      {
        id: 'name',
        label: 'Name',
        type: 'title',
        width: 'minmax(220px, 1.8fr)',
        accessor: (p) => p.title,
      },
      {
        id: 'catchUpStatus',
        label: 'Status',
        type: 'select',
        width: '145px',
        options: [
          { value: 'Needs Catch-Up', label: 'Needs Catch-Up', color: 'yellow' },
          { value: 'On Track', label: 'On Track', color: 'green' },
          { value: 'New', label: 'New', color: 'blue' },
        ],
        accessor: (p) => getCatchUpStatus(p),
      },
      {
        id: 'role',
        label: 'Role',
        type: 'text',
        width: '160px',
        accessor: (p) => p.properties.role ?? '',
      },
      {
        id: 'company',
        label: 'Company',
        type: 'text',
        width: '160px',
        accessor: (p) => p.properties.company ?? '',
      },
      {
        id: 'cadenceDays',
        label: 'Cadence',
        type: 'select',
        width: '130px',
        options: [
          { value: '7', label: 'Every 7d', color: 'red' },
          { value: '14', label: 'Every 14d', color: 'orange' },
          { value: '30', label: 'Every 30d', color: 'blue' },
          { value: '90', label: 'Every 90d', color: 'gray' },
        ],
        accessor: (p) => String(p.properties.cadenceDays ?? 30),
        onUpdate: (p, next) => {
          const days = Number(next);
          if (!Number.isFinite(days) || days <= 0) return;
          return updateObject({
            id: p.id,
            type: 'person',
            properties: {
              ...p.properties,
              cadenceDays: days,
            },
          });
        },
      },
      {
        id: 'lastContactedAt',
        label: 'Last Contact',
        type: 'date',
        width: '140px',
        accessor: (p) =>
          p.properties.lastContactedAt
            ? new Date(p.properties.lastContactedAt).toISOString().slice(0, 10)
            : '',
      },
      {
        id: 'tags',
        label: 'Tags',
        type: 'multi_select',
        width: '160px',
        options: tagOptions,
        accessor: (p) => p.properties.tags ?? [],
      },
    ],
    [tagOptions, updateObject],
  );

  const handleCreatePerson = async (rawName: string) => {
    const name = rawName.trim();
    if (!name) return;

    const created = await createObject({
      type: 'person',
      title: name,
      content: '',
      properties: {
        cadenceDays: 30,
        tags: [],
      },
    });
    setSelectedPersonId(created.id);
    onNotify(`Added "${created.title}" to People`);
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-[var(--bg-canvas)]">
      <div className="min-w-0 flex-1 overflow-y-auto">
        <NotionDatabaseView
          title="People"
        icon={<Users className="h-7 w-7" strokeWidth={1.6} />}
        items={people}
        columns={columns}
        defaultView="table"
        newButtonLabel="New Contact"
        inlinePlaceholder="Full name (e.g. Alex Rivera)…"
        emptyHeadline="Build your relationship graph"
        emptyDescription="Add contacts here or type @Name inside any Studio note to automatically link meetings, notes, and follow-up cadences."
        onOpenItem={(person) => setSelectedPersonId(person.id)}
        onCreateItem={handleCreatePerson}
        getItemIcon={(person) => (
          <span
            aria-hidden="true"
            className="inline-flex h-[22px] w-[22px] items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] text-[10.5px] font-semibold text-[var(--text-primary)]"
          >
            {getInitials(person.title || 'U')}
          </span>
        )}
        />
      </div>

      <PersonProfileView
        person={selectedPerson}
        onClose={() => setSelectedPersonId(null)}
        onNotify={onNotify}
      />
    </div>
  );
}
