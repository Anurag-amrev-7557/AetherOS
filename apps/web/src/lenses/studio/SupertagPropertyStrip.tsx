import { useMemo, useState } from 'react';
import type { Supertag, TypedAetherEdge } from '@aether/shared';
import { ChevronDown, Plus, X } from 'lucide-react';
import { useEdges } from '@/core/db';
import { useSupertags } from '@/core/supertags';

export interface SupertagPropertyStripProps {
  objectId: string;
}

export function SupertagPropertyStrip({ objectId }: SupertagPropertyStripProps) {
  const { supertags, attachSupertagToObject, updateSupertagValues, detachSupertag } =
    useSupertags();
  const { data: outgoingEdges } = useEdges(objectId, 'outgoing');
  const [collapsed, setCollapsed] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  const attached = useMemo(() => {
    const tagMap = new Map(supertags.map((t) => [t.id, t]));
    return outgoingEdges
      .filter((e) => e.relation_type === 'has_supertag')
      .map((edge) => {
        const tag = tagMap.get(edge.target_id);
        return tag
          ? {
              edge: edge as TypedAetherEdge<'has_supertag'>,
              tag,
            }
          : null;
      })
      .filter(
        (entry): entry is { edge: TypedAetherEdge<'has_supertag'>; tag: Supertag } =>
          entry !== null,
      );
  }, [outgoingEdges, supertags]);

  const unattachedTags = useMemo(() => {
    const attachedIds = new Set(attached.map((a) => a.tag.id));
    return supertags.filter((t) => !attachedIds.has(t.id));
  }, [supertags, attached]);

  if (attached.length === 0) {
    return null;
  }

  return (
    <div className="mb-4 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-[13.5px]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="flex h-6 w-6 items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)]"
            aria-label={collapsed ? 'Expand supertag properties' : 'Collapse supertag properties'}
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-150 ${
                collapsed ? '-rotate-90' : ''
              }`}
            />
          </button>

          {attached.map(({ edge, tag }) => (
            <span
              key={edge.id}
              style={{
                backgroundColor: `var(--pill-${tag.color}-bg)`,
                color: `var(--pill-${tag.color}-fg)`,
              }}
              className="inline-flex h-6 items-center gap-1 rounded-[10px] px-2 text-[12.5px] font-medium"
            >
              <span>{tag.icon}</span>
              <span>#{tag.name}</span>
              <button
                type="button"
                onClick={() => void detachSupertag(edge.id)}
                aria-label={`Remove #${tag.name}`}
                className="ml-0.5 opacity-70 hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}

          {unattachedTags.length > 0 && (
            <div className="relative">
              <button
                type="button"
                onClick={() => setAddOpen((prev) => !prev)}
                className="inline-flex h-6 items-center gap-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                <Plus className="h-3 w-3" />
                <span>Add tag</span>
              </button>

              {addOpen && (
                <div
                  style={{ boxShadow: 'var(--shadow-popover)' }}
                  className="absolute top-7 left-0 z-40 w-44 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-1"
                >
                  {unattachedTags.map((tag) => (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() => {
                        void attachSupertagToObject(objectId, tag.id);
                        setAddOpen(false);
                      }}
                      className="flex h-7 w-full items-center gap-2 rounded-[10px] px-2 text-left text-[12.5px] hover:bg-[var(--bg-hover)]"
                    >
                      <span>{tag.icon}</span>
                      <span>#{tag.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {!collapsed && (
        <div className="mt-2.5 grid grid-cols-1 gap-2 border-t border-[var(--border-hairline)] pt-2.5 sm:grid-cols-2">
          {attached.flatMap(({ edge, tag }) =>
            tag.schema_properties.map((field) => {
              const currentValues = edge.metadata.values ?? {};
              const rawVal = currentValues[field.key];

              const saveField = (nextVal: unknown) => {
                void updateSupertagValues(edge.id, {
                  ...currentValues,
                  [field.key]: nextVal,
                });
              };

              return (
                <div
                  key={`${edge.id}-${field.key}`}
                  className="flex items-center gap-2"
                >
                  <span className="w-24 shrink-0 truncate text-[12.5px] font-medium text-[var(--text-secondary)]">
                    {field.label}
                  </span>

                  {field.type === 'select' && field.options?.length ? (
                    <select
                      value={String(rawVal ?? '')}
                      onChange={(e) => saveField(e.target.value)}
                      className="h-7 flex-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12.5px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
                    >
                      <option value="">Select…</option>
                      {field.options.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : field.type === 'checkbox' ? (
                    <input
                      type="checkbox"
                      checked={Boolean(rawVal)}
                      onChange={(e) => saveField(e.target.checked)}
                    />
                  ) : (
                    <input
                      type={
                        field.type === 'number'
                          ? 'number'
                          : field.type === 'date'
                            ? 'date'
                            : 'text'
                      }
                      defaultValue={rawVal !== undefined && rawVal !== null ? String(rawVal) : ''}
                      onBlur={(e) => {
                        const val =
                          field.type === 'number'
                            ? e.target.value === ''
                              ? null
                              : Number(e.target.value)
                            : e.target.value;
                        saveField(val);
                      }}
                      placeholder={`Enter ${field.label.toLowerCase()}…`}
                      className="h-7 flex-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12.5px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[var(--accent-primary)] focus:outline-none"
                    />
                  )}
                </div>
              );
            }),
          )}
        </div>
      )}
    </div>
  );
}
