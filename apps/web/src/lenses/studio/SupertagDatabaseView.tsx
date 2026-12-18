import { useMemo } from 'react';
import type { Supertag, TypedAetherEdge, TypedAetherObject } from '@aether/shared';
import { FileText } from 'lucide-react';
import { useEdgesByRelation, useObjectMutations, useObjects } from '@/core/db';
import { useSupertags } from '@/core/supertags';
import { NotionDatabaseView, type NotionColumnDef } from '@/design/primitives';

export interface SupertagDatabaseViewProps {
  supertag: Supertag;
  onOpenNote: (objectId: string, objectType: 'note' | 'daily_note') => void;
}

interface SupertagRowItem {
  id: string;
  object: TypedAetherObject;
  edge: TypedAetherEdge<'has_supertag'>;
}

export function SupertagDatabaseView({
  supertag,
  onOpenNote,
}: SupertagDatabaseViewProps) {
  const { data: allObjects } = useObjects();
  const { data: supertagEdges } = useEdgesByRelation('has_supertag');
  const { createObject } = useObjectMutations();
  const { attachSupertagToObject, updateSupertagValues } = useSupertags();

  const items = useMemo<SupertagRowItem[]>(() => {
    const objMap = new Map(allObjects.map((o) => [o.id, o]));
    return supertagEdges
      .filter((e) => e.target_id === supertag.id)
      .map((edge) => {
        const obj = objMap.get(edge.source_id);
        if (!obj) return null;
        return {
          id: obj.id,
          object: obj,
          edge: edge as TypedAetherEdge<'has_supertag'>,
        };
      })
      .filter((item): item is SupertagRowItem => item !== null);
  }, [allObjects, supertagEdges, supertag.id]);

  const columns = useMemo<NotionColumnDef<SupertagRowItem>[]>(() => {
    const titleCol: NotionColumnDef<SupertagRowItem> = {
      id: 'title',
      label: 'Name',
      type: 'title',
      width: 'minmax(240px, 2fr)',
      accessor: (item) => item.object.title || 'Untitled',
      sortValue: (item) => item.object.title.toLowerCase(),
    };

    const dynamicCols: NotionColumnDef<SupertagRowItem>[] =
      supertag.schema_properties.map((field) => {
        if (field.type === 'select' && field.options?.length) {
          return {
            id: field.key,
            label: field.label,
            type: 'select',
            width: '150px',
            options: field.options.map((opt) => ({
              value: opt,
              label: opt,
              color: 'blue',
            })),
            accessor: (item) => item.edge.metadata.values?.[field.key] ?? '',
            onUpdate: async (item, nextVal) => {
              await updateSupertagValues(item.edge.id, {
                ...(item.edge.metadata.values ?? {}),
                [field.key]: nextVal,
              });
            },
          };
        }

        if (field.type === 'checkbox') {
          return {
            id: field.key,
            label: field.label,
            type: 'checkbox',
            width: '110px',
            accessor: (item) => Boolean(item.edge.metadata.values?.[field.key]),
            onUpdate: async (item, nextVal) => {
              await updateSupertagValues(item.edge.id, {
                ...(item.edge.metadata.values ?? {}),
                [field.key]: Boolean(nextVal),
              });
            },
          };
        }

        return {
          id: field.key,
          label: field.label,
          type:
            field.type === 'number'
              ? 'number'
              : field.type === 'date'
                ? 'date'
                : 'text',
          width: '150px',
          accessor: (item) => item.edge.metadata.values?.[field.key] ?? '',
        };
      });

    return [titleCol, ...dynamicCols];
  }, [supertag.schema_properties, updateSupertagValues]);

  return (
    <div className="h-full overflow-y-auto px-6 py-8 sm:px-10 lg:px-16">
      <NotionDatabaseView
        databaseId={`supertag:${supertag.id}`}
        title={`${supertag.icon} #${supertag.name}`}
        description={`Every note tagged with #${supertag.name}.`}
        items={items}
        columns={columns}
        newButtonLabel={`New #${supertag.name}`}
        getItemIcon={() => (
          <FileText className="h-4 w-4 text-[var(--text-secondary)]" />
        )}
        onOpenItem={(item) =>
          onOpenNote(
            item.object.id,
            item.object.type === 'daily_note' ? 'daily_note' : 'note',
          )
        }
        onCreateItem={async (title) => {
          const created = await createObject({
            type: 'note',
            title: title || `Untitled #${supertag.name}`,
            properties: {},
          });
          await attachSupertagToObject(created.id, supertag.id, {});
          onOpenNote(created.id, 'note');
        }}
      />
    </div>
  );
}
