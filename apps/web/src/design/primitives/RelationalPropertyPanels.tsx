import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AutomationAction,
  AutomationTriggerType,
  CustomPropertyType,
  DatabaseAutomation,
  DatabaseProperty,
  ObjectType,
  RollupAggregation,
  TypedAetherObject,
  TypedAetherEdge,
} from '@aether/shared';
import {
  Check,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import { evaluateNotionFormula, type FormulaValue } from '@/core/database';

export const DATABASE_TARGET_OPTIONS: Array<{
  id: string;
  label: string;
  objectType: ObjectType;
}> = [
  { id: 'vault', label: 'Vault Bookmarks', objectType: 'bookmark' },
  { id: 'people', label: 'People Graph', objectType: 'person' },
  { id: 'cockpit', label: 'Cockpit Tasks', objectType: 'task' },
  { id: 'shelf', label: 'Shelf Items', objectType: 'shelf_item' },
  { id: 'studio', label: 'Studio Notes', objectType: 'note' },
];

export function resolveObjectTypeForDatabase(databaseId: string): ObjectType {
  const lower = databaseId.toLowerCase();
  if (lower.includes('vault') || lower.includes('bookmark')) return 'bookmark';
  if (lower.includes('people') || lower.includes('person')) return 'person';
  if (lower.includes('cockpit') || lower.includes('task')) return 'task';
  if (lower.includes('shelf')) return 'shelf_item';
  return 'note';
}

const PROPERTY_TYPES: Array<{ id: CustomPropertyType; label: string }> = [
  { id: 'text', label: 'Text' },
  { id: 'number', label: 'Number' },
  { id: 'select', label: 'Select' },
  { id: 'date', label: 'Date' },
  { id: 'checkbox', label: 'Checkbox' },
  { id: 'url', label: 'URL' },
  { id: 'relation', label: 'Relation' },
  { id: 'rollup', label: 'Rollup' },
  { id: 'formula', label: 'Formula Σ' },
  { id: 'button', label: 'Button' },
];

const ROLLUP_AGGREGATIONS: Array<{ id: RollupAggregation; label: string }> = [
  { id: 'count_all', label: 'Count all' },
  { id: 'count_values', label: 'Count values' },
  { id: 'count_unique', label: 'Count unique' },
  { id: 'count_empty', label: 'Count empty' },
  { id: 'percent_empty', label: 'Percent empty (%)' },
  { id: 'percent_not_empty', label: 'Percent not empty (%)' },
  { id: 'sum', label: 'Sum' },
  { id: 'average', label: 'Average' },
  { id: 'min', label: 'Min' },
  { id: 'max', label: 'Max' },
  { id: 'show_original', label: 'Show original' },
];

export interface EditPropertiesPanelProps {
  databaseId: string;
  customProperties: DatabaseProperty[];
  automations: DatabaseAutomation[];
  sampleRowProps?: Record<string, FormulaValue>;
  onCreateProperty: (input: {
    name: string;
    type: CustomPropertyType;
    config?: Record<string, unknown>;
  }) => Promise<unknown>;
  onDeleteProperty: (id: string) => Promise<void>;
}

export function EditPropertiesPanel({
  databaseId,
  customProperties,
  automations,
  sampleRowProps,
  onCreateProperty,
  onDeleteProperty,
}: EditPropertiesPanelProps) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<CustomPropertyType>('relation');

  // Relation config
  const [targetDatabaseId, setTargetDatabaseId] = useState(() =>
    databaseId === 'people' ? 'cockpit' : 'people',
  );
  const [twoWay, setTwoWay] = useState(true);
  const [reversePropertyName, setReversePropertyName] = useState('');

  // Rollup config
  const relationProps = customProperties.filter((p) => p.type === 'relation');
  const [relationPropertyId, setRelationPropertyId] = useState(
    relationProps[0]?.id ?? '',
  );
  const [targetPropertyKey, setTargetPropertyKey] = useState('title');
  const [aggregation, setAggregation] = useState<RollupAggregation>('count_all');

  // Formula config
  const [expression, setExpression] = useState(
    'if(prop("Read Min") > 10, "Deep Read", "Quick Read")',
  );
  const [outputFormat, setOutputFormat] = useState<
    'text' | 'number' | 'percent' | 'date' | 'boolean'
  >('text');

  // Button config
  const [buttonLabel, setButtonLabel] = useState('Run action');
  const [automationId, setAutomationId] = useState(automations[0]?.id ?? '');

  // Number config
  const [displayAs, setDisplayAs] = useState<'number' | 'percent' | 'bar' | 'ring'>(
    'number',
  );
  const [barColor, setBarColor] = useState<
    'blue' | 'green' | 'yellow' | 'purple' | 'pink'
  >('blue');

  const formulaPreview = useMemo(() => {
    if (type !== 'formula') return null;
    return evaluateNotionFormula(expression, {
      getProperty: (propName) => sampleRowProps?.[propName] ?? null,
    });
  }, [type, expression, sampleRowProps]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    let config: Record<string, unknown> = {};
    if (type === 'relation') {
      config = {
        targetDatabaseId,
        twoWay,
        reversePropertyName: reversePropertyName.trim() || undefined,
      };
    } else if (type === 'rollup') {
      config = {
        relationPropertyId: relationPropertyId || relationProps[0]?.id || '',
        targetPropertyKey: targetPropertyKey.trim() || 'title',
        aggregation,
      };
    } else if (type === 'formula') {
      config = {
        expression,
        outputFormat,
      };
    } else if (type === 'button') {
      config = {
        label: buttonLabel.trim() || 'Run',
        automationId: automationId || undefined,
      };
    } else if (type === 'number') {
      config = {
        displayAs,
        barColor,
      };
    }

    await onCreateProperty({
      name: name.trim(),
      type,
      config,
    });

    setName('');
    setReversePropertyName('');
    setAdding(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <span className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
          Custom Properties ({customProperties.length})
        </span>
        <button
          type="button"
          onClick={() => setAdding((prev) => !prev)}
          className="inline-flex h-7 items-center gap-1 rounded-[10px] bg-[var(--accent-soft)] px-2 text-[12.5px] font-medium text-[var(--accent-text)] hover:opacity-90"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New property</span>
        </button>
      </div>

      {customProperties.length === 0 && !adding && (
        <p className="text-[13px] text-[var(--text-secondary)]">
          Add Relation, Rollup, Formula Σ, Button, or Number progress properties to this database.
        </p>
      )}

      <div className="space-y-1.5">
        {customProperties.map((prop) => (
          <div
            key={prop.id}
            className="flex items-center justify-between rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-2"
          >
            <div className="min-w-0">
              <div className="truncate text-[13.5px] font-medium text-[var(--text-primary)]">
                {prop.name}
              </div>
              <div className="text-[11.5px] uppercase tracking-wider text-[var(--text-muted)]">
                {prop.type}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onDeleteProperty(prop.id)}
              aria-label={`Delete ${prop.name}`}
              className="flex h-7 w-7 items-center justify-center rounded-[10px] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[#E255A1]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      {adding && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="space-y-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3"
        >
          <div>
            <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
              Property name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Linked Tasks, Read Tier…"
              className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[13px] focus:border-[var(--accent-primary)] focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
              Type
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as CustomPropertyType)}
              className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[13px]"
            >
              {PROPERTY_TYPES.map((pt) => (
                <option key={pt.id} value={pt.id}>
                  {pt.label}
                </option>
              ))}
            </select>
          </div>

          {type === 'relation' && (
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-2">
              <label className="block">
                <span className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                  Target database
                </span>
                <select
                  value={targetDatabaseId}
                  onChange={(e) => setTargetDatabaseId(e.target.value)}
                  className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[13px]"
                >
                  {DATABASE_TARGET_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex items-center gap-2 text-[12.5px]">
                <input
                  type="checkbox"
                  checked={twoWay}
                  onChange={(e) => setTwoWay(e.target.checked)}
                />
                <span>Show on target database (Two-way)</span>
              </label>

              {twoWay && (
                <input
                  type="text"
                  value={reversePropertyName}
                  onChange={(e) => setReversePropertyName(e.target.value)}
                  placeholder="Reverse property name (optional)"
                  className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12.5px]"
                />
              )}
            </div>
          )}

          {type === 'rollup' && (
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-2">
              <label className="block">
                <span className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                  Relation property
                </span>
                <select
                  value={relationPropertyId || relationProps[0]?.id || ''}
                  onChange={(e) => setRelationPropertyId(e.target.value)}
                  className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[13px]"
                >
                  {relationProps.length === 0 ? (
                    <option value="">Create a Relation property first</option>
                  ) : (
                    relationProps.map((rp) => (
                      <option key={rp.id} value={rp.id}>
                        {rp.name}
                      </option>
                    ))
                  )}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                  Target property key
                </span>
                <input
                  type="text"
                  value={targetPropertyKey}
                  onChange={(e) => setTargetPropertyKey(e.target.value)}
                  placeholder="title, status, readTimeMin…"
                  className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12.5px]"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                  Calculate
                </span>
                <select
                  value={aggregation}
                  onChange={(e) =>
                    setAggregation(e.target.value as RollupAggregation)
                  }
                  className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[13px]"
                >
                  {ROLLUP_AGGREGATIONS.map((agg) => (
                    <option key={agg.id} value={agg.id}>
                      {agg.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {type === 'formula' && (
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-2">
              <label className="block">
                <span className="mb-1 flex items-center gap-1 text-[12px] text-[var(--text-secondary)]">
                  <Sparkles className="h-3 w-3 text-[#9A6DD7]" />
                  <span>Expression</span>
                </span>
                <textarea
                  rows={3}
                  value={expression}
                  onChange={(e) => setExpression(e.target.value)}
                  className="w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-2 font-mono text-[12px] focus:border-[var(--accent-primary)] focus:outline-none"
                />
              </label>

              {formulaPreview && (
                <div className="rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12px]">
                  <span className="text-[var(--text-muted)]">Preview: </span>
                  {formulaPreview.error ? (
                    <span className="text-[#E255A1]">{formulaPreview.error}</span>
                  ) : (
                    <span className="text-[#4DAB9A]">
                      {String(formulaPreview.value ?? 'null')}
                    </span>
                  )}
                </div>
              )}

              <select
                value={outputFormat}
                onChange={(e) =>
                  setOutputFormat(
                    e.target.value as
                      | 'text'
                      | 'number'
                      | 'percent'
                      | 'date'
                      | 'boolean',
                  )
                }
                className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[13px]"
              >
                <option value="text">Format: Text</option>
                <option value="number">Format: Number</option>
                <option value="percent">Format: Percent (%)</option>
                <option value="date">Format: Date</option>
                <option value="boolean">Format: Boolean</option>
              </select>
            </div>
          )}

          {type === 'button' && (
            <div className="space-y-2 border-t border-[var(--border-hairline)] pt-2">
              <input
                type="text"
                value={buttonLabel}
                onChange={(e) => setButtonLabel(e.target.value)}
                placeholder="Button label"
                className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2.5 text-[12.5px]"
              />
              <select
                value={automationId}
                onChange={(e) => setAutomationId(e.target.value)}
                className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12.5px]"
              >
                <option value="">Any button_clicked automation</option>
                {automations.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {type === 'number' && (
            <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-hairline)] pt-2">
              <select
                value={displayAs}
                onChange={(e) =>
                  setDisplayAs(
                    e.target.value as 'number' | 'percent' | 'bar' | 'ring',
                  )
                }
                className="h-8 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12.5px]"
              >
                <option value="number">Number</option>
                <option value="percent">Percent</option>
                <option value="bar">Progress bar</option>
                <option value="ring">Progress ring</option>
              </select>
              <select
                value={barColor}
                onChange={(e) =>
                  setBarColor(
                    e.target.value as
                      | 'blue'
                      | 'green'
                      | 'yellow'
                      | 'purple'
                      | 'pink',
                  )
                }
                className="h-8 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[12.5px]"
              >
                <option value="blue">Blue</option>
                <option value="green">Green</option>
                <option value="yellow">Yellow</option>
                <option value="purple">Purple</option>
                <option value="pink">Pink</option>
              </select>
            </div>
          )}

          <div className="flex gap-2">
            <button type="submit" className="notion-btn-blue h-8 flex-1 justify-center">
              Add property
            </button>
            <button
              type="button"
              onClick={() => setAdding(false)}
              className="notion-btn-secondary h-8 px-3"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export interface AutomationsPopoverProps {
  open: boolean;
  automations: DatabaseAutomation[];
  onClose: () => void;
  onCreateAutomation: (input: {
    name: string;
    trigger_type: AutomationTriggerType;
    trigger_config?: Record<string, unknown>;
    actions: AutomationAction[];
  }) => Promise<unknown>;
  onToggleAutomation: (id: string, isEnabled: boolean) => Promise<void>;
  onDeleteAutomation: (id: string) => Promise<void>;
}

export function AutomationsPopover({
  open,
  automations,
  onClose,
  onCreateAutomation,
  onToggleAutomation,
  onDeleteAutomation,
}: AutomationsPopoverProps) {
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [triggerType, setTriggerType] =
    useState<AutomationTriggerType>('button_clicked');
  const [triggerPropKey, setTriggerPropKey] = useState('');
  const [actionType, setActionType] = useState<
    'set_property' | 'create_task' | 'create_notification'
  >('create_notification');
  const [setPropKey, setSetPropKey] = useState('readingStatus');
  const [setPropVal, setSetPropVal] = useState('finished');
  const [taskPrefix, setTaskPrefix] = useState('Follow up');
  const [notifTitle, setNotifTitle] = useState('Database Automation');
  const [notifBody, setNotifBody] = useState('Action executed cleanly.');

  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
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
  }, [open, onClose]);

  if (!open) return null;

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const actions: AutomationAction[] =
      actionType === 'set_property'
        ? [{ type: 'set_property', propertyKey: setPropKey, value: setPropVal }]
        : actionType === 'create_task'
          ? [{ type: 'create_task', titleTemplate: taskPrefix, priority: 'medium' }]
          : [{ type: 'create_notification', title: notifTitle, body: notifBody }];

    await onCreateAutomation({
      name: name.trim(),
      trigger_type: triggerType,
      trigger_config:
        triggerType === 'property_edited' && triggerPropKey.trim()
          ? { propertyKey: triggerPropKey.trim() }
          : {},
      actions,
    });

    setName('');
    setCreating(false);
  };

  return (
    <div
      ref={popoverRef}
      style={{ boxShadow: 'var(--shadow-popover)' }}
      className="absolute top-[42px] right-0 z-40 w-[340px] rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-3 text-[13.5px] text-[var(--text-primary)]"
    >
      <div className="mb-2.5 flex items-center justify-between">
        <div className="flex items-center gap-1.5 font-semibold">
          <Zap className="h-4 w-4 text-[#FFA344]" />
          <span>Automations</span>
        </div>
        <button
          type="button"
          onClick={() => setCreating((prev) => !prev)}
          className="inline-flex h-7 items-center gap-1 rounded-[10px] bg-[var(--accent-soft)] px-2 text-[12.5px] font-medium text-[var(--accent-text)]"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New</span>
        </button>
      </div>

      {automations.length === 0 && !creating && (
        <p className="py-2 text-[12.5px] text-[var(--text-secondary)]">
          Automate property updates, Cockpit tasks, or Inbox notifications on triggers.
        </p>
      )}

      <div className="max-h-56 space-y-1.5 overflow-y-auto">
        {automations.map((auto) => (
          <div
            key={auto.id}
            className="flex items-center justify-between gap-2 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-2"
          >
            <div className="min-w-0 flex-1">
              <div className="truncate font-medium">{auto.name}</div>
              <div className="text-[11.5px] text-[var(--text-secondary)]">
                {auto.trigger_type.replace('_', ' ')} · {auto.run_count} runs
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={auto.is_enabled}
                onChange={(e) =>
                  void onToggleAutomation(auto.id, e.target.checked)
                }
                aria-label={`Toggle ${auto.name}`}
              />
              <button
                type="button"
                onClick={() => void onDeleteAutomation(auto.id)}
                aria-label={`Delete ${auto.name}`}
                className="text-[var(--text-muted)] hover:text-[#E255A1]"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ))}
      </div>

      {creating && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="mt-2.5 space-y-2 border-t border-[var(--border-hairline)] pt-2.5"
        >
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Automation name…"
            className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 text-[13px]"
          />

          <div>
            <span className="mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              When
            </span>
            <select
              value={triggerType}
              onChange={(e) =>
                setTriggerType(e.target.value as AutomationTriggerType)
              }
              className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 text-[12.5px]"
            >
              <option value="button_clicked">Button clicked</option>
              <option value="property_edited">Property edited</option>
              <option value="page_added">Page added</option>
            </select>
          </div>

          {triggerType === 'property_edited' && (
            <input
              type="text"
              value={triggerPropKey}
              onChange={(e) => setTriggerPropKey(e.target.value)}
              placeholder="Property key (optional)"
              className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 text-[12.5px]"
            />
          )}

          <div>
            <span className="mb-1 block text-[11.5px] font-semibold uppercase tracking-[0.04em] text-[var(--text-muted)]">
              Then
            </span>
            <select
              value={actionType}
              onChange={(e) =>
                setActionType(
                  e.target.value as
                    | 'set_property'
                    | 'create_task'
                    | 'create_notification',
                )
              }
              className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 text-[12.5px]"
            >
              <option value="create_notification">Send Inbox notification</option>
              <option value="set_property">Set property</option>
              <option value="create_task">Create Cockpit task</option>
            </select>
          </div>

          {actionType === 'set_property' && (
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="text"
                value={setPropKey}
                onChange={(e) => setSetPropKey(e.target.value)}
                placeholder="Property key"
                className="h-8 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 text-[12.5px]"
              />
              <input
                type="text"
                value={setPropVal}
                onChange={(e) => setSetPropVal(e.target.value)}
                placeholder="New value"
                className="h-8 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2 text-[12.5px]"
              />
            </div>
          )}

          {actionType === 'create_task' && (
            <input
              type="text"
              value={taskPrefix}
              onChange={(e) => setTaskPrefix(e.target.value)}
              placeholder="Task title prefix"
              className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 text-[12.5px]"
            />
          )}

          {actionType === 'create_notification' && (
            <div className="space-y-1.5">
              <input
                type="text"
                value={notifTitle}
                onChange={(e) => setNotifTitle(e.target.value)}
                placeholder="Notification title"
                className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 text-[12.5px]"
              />
              <input
                type="text"
                value={notifBody}
                onChange={(e) => setNotifBody(e.target.value)}
                placeholder="Notification body"
                className="h-8 w-full rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2.5 text-[12.5px]"
              />
            </div>
          )}

          <div className="flex gap-2">
            <button type="submit" className="notion-btn-blue h-8 flex-1 justify-center">
              Save rule
            </button>
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="notion-btn-secondary h-8 px-3"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export interface RelationCellPickerProps {
  rowId: string;
  property: DatabaseProperty;
  allObjects: TypedAetherObject[];
  relationEdges: TypedAetherEdge<'db_relation'>[];
  onLink: (targetId: string) => Promise<void>;
  onUnlink: (edgeId: string) => Promise<void>;
}

export function RelationCellPicker({
  rowId,
  property,
  allObjects,
  relationEdges,
  onLink,
  onUnlink,
}: RelationCellPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  const targetDbId =
    typeof property.config.targetDatabaseId === 'string'
      ? property.config.targetDatabaseId
      : 'people';
  const targetType = resolveObjectTypeForDatabase(targetDbId);

  const linkedEdges = useMemo(
    () =>
      relationEdges.filter(
        (e) =>
          (e.source_id === rowId || e.target_id === rowId) &&
          (e.metadata.propertyId === property.id ||
            e.metadata.reversePropertyId === property.id),
      ),
    [relationEdges, rowId, property.id],
  );

  const linkedObjects = useMemo(() => {
    const map = new Map(allObjects.map((o) => [o.id, o]));
    return linkedEdges
      .map((edge) => {
        const otherId =
          edge.source_id === rowId ? edge.target_id : edge.source_id;
        const obj = map.get(otherId);
        return obj ? { edge, obj } : null;
      })
      .filter(
        (entry): entry is { edge: TypedAetherEdge<'db_relation'>; obj: TypedAetherObject } =>
          entry !== null,
      );
  }, [linkedEdges, allObjects, rowId]);

  const candidates = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allObjects
      .filter((o) => o.type === targetType && o.id !== rowId)
      .filter((o) => !q || o.title.toLowerCase().includes(q))
      .slice(0, 20);
  }, [allObjects, targetType, rowId, query]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <div
      ref={wrapperRef}
      className="relative flex w-full items-center"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="flex min-h-[26px] w-full flex-wrap items-center gap-1 rounded-[10px] px-1 py-0.5 text-left hover:bg-[var(--bg-hover)]"
      >
        {linkedObjects.length === 0 ? (
          <span className="text-[12.5px] text-[var(--text-muted)]">
            + Link
          </span>
        ) : (
          linkedObjects.map(({ obj }) => (
            <span
              key={obj.id}
              className="inline-flex h-6 max-w-[140px] items-center truncate rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 text-[12px] font-medium text-[var(--text-primary)]"
            >
              {obj.title || 'Untitled'}
            </span>
          ))
        )}
      </button>

      {open && (
        <div
          style={{ boxShadow: 'var(--shadow-popover)' }}
          className="absolute top-full left-0 z-50 mt-1 w-64 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2 text-[13px]"
        >
          <div className="mb-2 flex items-center gap-1.5 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-input)] px-2">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${targetDbId}…`}
              className="h-7 w-full bg-transparent text-[12.5px] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-[var(--text-muted)]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="max-h-48 space-y-0.5 overflow-y-auto">
            {candidates.length === 0 ? (
              <p className="px-2 py-1.5 text-[12px] text-[var(--text-muted)]">
                No matching items found.
              </p>
            ) : (
              candidates.map((cand) => {
                const existing = linkedObjects.find((l) => l.obj.id === cand.id);
                return (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => {
                      if (existing) {
                        void onUnlink(existing.edge.id);
                      } else {
                        void onLink(cand.id);
                      }
                    }}
                    className="flex h-7 w-full items-center justify-between rounded-[10px] px-2 text-left hover:bg-[var(--bg-hover)]"
                  >
                    <span className="truncate text-[var(--text-primary)]">
                      {cand.title || 'Untitled'}
                    </span>
                    {existing && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
