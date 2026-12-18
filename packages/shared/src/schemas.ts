import { z } from 'zod';

export const ObjectTypeSchema = z.enum([
  'note',
  'daily_note',
  'bookmark',
  'person',
  'task',
  'shelf_item',
  'canvas',
  'highlight',
  'synced_block',
]);
export type ObjectType =
  | 'note'
  | 'daily_note'
  | 'bookmark'
  | 'person'
  | 'task'
  | 'shelf_item'
  | 'canvas'
  | 'highlight'
  | 'synced_block';

export const EdgeRelationTypeSchema = z.enum([
  'mentions',
  'references',
  'derived_from',
  'canvas_node',
  'canvas_link',
  'highlight_of',
  'scheduled_for',
  'db_relation',
  'has_supertag',
  'extracted_from',
]);
export type EdgeRelationType =
  | 'mentions'
  | 'references'
  | 'derived_from'
  | 'canvas_node'
  | 'canvas_link'
  | 'highlight_of'
  | 'scheduled_for'
  | 'db_relation'
  | 'has_supertag'
  | 'extracted_from';

export const LensIdSchema = z.enum([
  'now',
  'today',
  'triage',
  'home',
  'library',
  'shelf',
  'vault',
  'studio',
  'people',
  'cockpit',
]);
export type LensId =
  | 'now'
  | 'today'
  | 'triage'
  | 'home'
  | 'library'
  | 'shelf'
  | 'vault'
  | 'studio'
  | 'people'
  | 'cockpit';

export const SyncStatusSchema = z.enum([
  'local-only',
  'synced',
  'syncing',
  'offline',
]);
export type SyncStatus = 'local-only' | 'synced' | 'syncing' | 'offline';

// --- Object Properties (Discriminated by type) ---

export const PageCommentSchema = z.object({
  id: z.string().uuid(),
  author: z.string().default('Anurag'),
  body: z.string().min(1),
  resolved: z.boolean().default(false),
  createdAt: z.string(),
});
export type PageComment = z.infer<typeof PageCommentSchema>;

export const NotePropertiesSchema = z.object({
  icon: z.string().optional(),
  cover: z.string().optional(),
  subtitle: z.string().optional(),
  font: z.enum(['sans', 'serif', 'mono']).optional(),
  smallText: z.boolean().optional(),
  fullWidth: z.boolean().optional(),
  pageWidth: z.enum(['standard', 'wide', 'full']).optional(),
  wordCount: z.number().int().nonnegative().optional(),
  parentId: z.string().uuid().optional(),
  locked: z.boolean().optional(),
  comments: z.array(PageCommentSchema).optional(),
});
export type NoteProperties = z.infer<typeof NotePropertiesSchema>;

export const HighlightColorSchema = z.enum([
  'indigo',
  'emerald',
  'amber',
  'rose',
]);
export type HighlightColor = z.infer<typeof HighlightColorSchema>;

export const BookmarkPropertiesSchema = z.object({
  url: z.string().url(),
  siteName: z.string().optional(),
  author: z.string().optional(),
  publishedAt: z.string().optional(),
  favicon: z.string().optional(),
  coverImage: z.string().optional(),
  readTimeMin: z.number().nonnegative().optional(),
  archivedHtmlKey: z.string().optional(),
  readingStatus: z.enum(['unread', 'reading', 'finished']).default('unread'),
  scrollProgress: z.number().min(0).max(100).default(0),
  tags: z.array(z.string()).default([]),
});
export type BookmarkProperties = z.infer<typeof BookmarkPropertiesSchema>;

export const HighlightPropertiesSchema = z.object({
  quote: z.string().min(1),
  annotation: z.string().optional(),
  color: HighlightColorSchema.default('indigo'),
  sourceTitle: z.string().optional(),
  sourceUrl: z.string().optional(),
});
export type HighlightProperties = z.infer<typeof HighlightPropertiesSchema>;

export const PersonPropertiesSchema = z.object({
  email: z.string().email().optional().or(z.literal('')),
  role: z.string().optional(),
  company: z.string().optional(),
  cadenceDays: z.number().int().positive().default(30),
  lastContactedAt: z.string().optional(),
  avatarUrl: z.string().optional(),
  tags: z.array(z.string()).default([]),
});
export type PersonProperties = z.infer<typeof PersonPropertiesSchema>;

export const TaskPropertiesSchema = z.object({
  status: z.enum(['inbox', 'scheduled', 'done']).default('inbox'),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  dueDate: z.string().datetime().optional(),
  estimatedMinutes: z.number().int().positive().optional(),
});
export type TaskProperties = z.infer<typeof TaskPropertiesSchema>;

export const ShelfItemPropertiesSchema = z.object({
  kind: z.enum(['text', 'link', 'code', 'image']).default('text'),
  language: z.string().optional(),
  storageKey: z.string().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});
export type ShelfItemProperties = z.infer<typeof ShelfItemPropertiesSchema>;

export const CanvasPropertiesSchema = z.object({
  viewportX: z.number().default(0),
  viewportY: z.number().default(0),
  zoom: z.number().min(0.1).max(4).default(1),
});
export type CanvasProperties = z.infer<typeof CanvasPropertiesSchema>;

export const SyncedBlockPropertiesSchema = z.object({
  originNoteId: z.string().uuid().optional(),
  linkedNoteIds: z.array(z.string().uuid()).default([]),
});
export type SyncedBlockProperties = z.infer<typeof SyncedBlockPropertiesSchema>;

export const DailyNotePropertiesSchema = z.object({
  dateKey: z.string(),
  mood: z.string().optional(),
  icon: z.string().optional(),
  cover: z.string().optional(),
  subtitle: z.string().optional(),
  font: z.enum(['sans', 'serif', 'mono']).optional(),
  smallText: z.boolean().optional(),
  fullWidth: z.boolean().optional(),
  pageWidth: z.enum(['standard', 'wide', 'full']).optional(),
  wordCount: z.number().int().nonnegative().optional(),
  locked: z.boolean().optional(),
});
export type DailyNoteProperties = z.infer<typeof DailyNotePropertiesSchema>;

export const ObjectPropertiesUnionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('note'), properties: NotePropertiesSchema }),
  z.object({ type: z.literal('daily_note'), properties: DailyNotePropertiesSchema }),
  z.object({ type: z.literal('bookmark'), properties: BookmarkPropertiesSchema }),
  z.object({ type: z.literal('person'), properties: PersonPropertiesSchema }),
  z.object({ type: z.literal('task'), properties: TaskPropertiesSchema }),
  z.object({ type: z.literal('shelf_item'), properties: ShelfItemPropertiesSchema }),
  z.object({ type: z.literal('canvas'), properties: CanvasPropertiesSchema }),
  z.object({ type: z.literal('highlight'), properties: HighlightPropertiesSchema }),
  z.object({ type: z.literal('synced_block'), properties: SyncedBlockPropertiesSchema }),
]);
export type ObjectPropertiesByType = {
  note: NoteProperties;
  daily_note: DailyNoteProperties;
  bookmark: BookmarkProperties;
  person: PersonProperties;
  task: TaskProperties;
  shelf_item: ShelfItemProperties;
  canvas: CanvasProperties;
  highlight: HighlightProperties;
  synced_block: SyncedBlockProperties;
};
export type ObjectProperties = ObjectPropertiesByType[ObjectType];

export const OBJECT_PROPERTIES_SCHEMA_MAP: {
  [K in ObjectType]: z.ZodTypeAny;
} = {
  note: NotePropertiesSchema,
  daily_note: DailyNotePropertiesSchema,
  bookmark: BookmarkPropertiesSchema,
  person: PersonPropertiesSchema,
  task: TaskPropertiesSchema,
  shelf_item: ShelfItemPropertiesSchema,
  canvas: CanvasPropertiesSchema,
  highlight: HighlightPropertiesSchema,
  synced_block: SyncedBlockPropertiesSchema,
};

export function parseObjectProperties<T extends ObjectType>(
  type: T,
  raw: unknown,
): ObjectPropertiesByType[T] {
  const schema = OBJECT_PROPERTIES_SCHEMA_MAP[type];
  return schema.parse(raw) as ObjectPropertiesByType[T];
}

// --- Edge Metadata (Discriminated by relation_type) ---

export const MentionsMetadataSchema = z.object({
  contextSnippet: z.string().optional(),
  mentionedAt: z.string(),
});
export type MentionsMetadata = z.infer<typeof MentionsMetadataSchema>;

export const ReferencesMetadataSchema = z.object({
  contextSnippet: z.string().optional(),
  linkedAt: z.string(),
});
export type ReferencesMetadata = z.infer<typeof ReferencesMetadataSchema>;

export const CanvasNodeMetadataSchema = z.object({
  x: z.number(),
  y: z.number(),
  width: z.number().positive(),
  height: z.number().positive(),
  zIndex: z.number().int(),
});
export type CanvasNodeMetadata = z.infer<typeof CanvasNodeMetadataSchema>;

export const CanvasAnchorSchema = z.enum(['top', 'right', 'bottom', 'left']);
export type CanvasAnchor = z.infer<typeof CanvasAnchorSchema>;

export const CanvasLinkMetadataSchema = z.object({
  canvasId: z.string().uuid(),
  sourceAnchor: CanvasAnchorSchema.optional(),
  targetAnchor: CanvasAnchorSchema.optional(),
  label: z.string().optional(),
});
export type CanvasLinkMetadata = z.infer<typeof CanvasLinkMetadataSchema>;

export const HighlightOfMetadataSchema = z.object({
  quote: z.string(),
  prefix: z.string().optional(),
  suffix: z.string().optional(),
  color: HighlightColorSchema.default('indigo'),
});
export type HighlightOfMetadata = z.infer<typeof HighlightOfMetadataSchema>;

export const ScheduledForMetadataSchema = z.object({
  timeBlockId: z.string().uuid(),
});
export type ScheduledForMetadata = z.infer<typeof ScheduledForMetadataSchema>;

export const DerivedFromMetadataSchema = z.object({
  contextSnippet: z.string().optional(),
  derivedAt: z.string().datetime(),
});
export type DerivedFromMetadata = z.infer<typeof DerivedFromMetadataSchema>;

export const DbRelationMetadataSchema = z.object({
  propertyId: z.string(),
  reversePropertyId: z.string().optional(),
});
export type DbRelationMetadata = z.infer<typeof DbRelationMetadataSchema>;

export const HasSupertagMetadataSchema = z.object({
  values: z.record(z.string(), z.unknown()).default({}),
});
export type HasSupertagMetadata = z.infer<typeof HasSupertagMetadataSchema>;

export const ExtractedFromMetadataSchema = z.object({
  docTaskIndex: z.number().int().nonnegative(),
});
export type ExtractedFromMetadata = z.infer<typeof ExtractedFromMetadataSchema>;

export const EdgeMetadataUnionSchema = z.discriminatedUnion('relation_type', [
  z.object({ relation_type: z.literal('mentions'), metadata: MentionsMetadataSchema }),
  z.object({ relation_type: z.literal('references'), metadata: ReferencesMetadataSchema }),
  z.object({ relation_type: z.literal('derived_from'), metadata: DerivedFromMetadataSchema }),
  z.object({ relation_type: z.literal('canvas_node'), metadata: CanvasNodeMetadataSchema }),
  z.object({ relation_type: z.literal('canvas_link'), metadata: CanvasLinkMetadataSchema }),
  z.object({ relation_type: z.literal('highlight_of'), metadata: HighlightOfMetadataSchema }),
  z.object({ relation_type: z.literal('scheduled_for'), metadata: ScheduledForMetadataSchema }),
  z.object({ relation_type: z.literal('db_relation'), metadata: DbRelationMetadataSchema }),
  z.object({ relation_type: z.literal('has_supertag'), metadata: HasSupertagMetadataSchema }),
  z.object({ relation_type: z.literal('extracted_from'), metadata: ExtractedFromMetadataSchema }),
]);

export type EdgeMetadataByRelation = {
  mentions: MentionsMetadata;
  references: ReferencesMetadata;
  derived_from: DerivedFromMetadata;
  canvas_node: CanvasNodeMetadata;
  canvas_link: CanvasLinkMetadata;
  highlight_of: HighlightOfMetadata;
  scheduled_for: ScheduledForMetadata;
  db_relation: DbRelationMetadata;
  has_supertag: HasSupertagMetadata;
  extracted_from: ExtractedFromMetadata;
};
export type EdgeMetadata = EdgeMetadataByRelation[EdgeRelationType];

export const EDGE_METADATA_SCHEMA_MAP: {
  [K in EdgeRelationType]: z.ZodTypeAny;
} = {
  mentions: MentionsMetadataSchema,
  references: ReferencesMetadataSchema,
  derived_from: DerivedFromMetadataSchema,
  canvas_node: CanvasNodeMetadataSchema,
  canvas_link: CanvasLinkMetadataSchema,
  highlight_of: HighlightOfMetadataSchema,
  scheduled_for: ScheduledForMetadataSchema,
  db_relation: DbRelationMetadataSchema,
  has_supertag: HasSupertagMetadataSchema,
  extracted_from: ExtractedFromMetadataSchema,
};

export function parseEdgeMetadata<R extends EdgeRelationType>(
  relationType: R,
  raw: unknown,
): EdgeMetadataByRelation[R] {
  const schema = EDGE_METADATA_SCHEMA_MAP[relationType];
  return schema.parse(raw) as EdgeMetadataByRelation[R];
}

// --- Core Entities ---

export const AetherObjectSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string(),
  type: ObjectTypeSchema,
  title: z.string(),
  content: z.string().default(''),
  properties: z.record(z.string(), z.unknown()),
  pinned: z.boolean().default(false),
  archived: z.boolean().default(false),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
  deleted_at: z.string().datetime().nullable().optional(),
});

export interface TypedAetherObject<T extends ObjectType = ObjectType> {
  id: string;
  user_id: string;
  type: T;
  title: string;
  content: string;
  properties: ObjectPropertiesByType[T];
  pinned: boolean;
  archived: boolean;
  created_at: string;
  updated_at: string;
  deleted_at?: string | null;
}

export const AetherEdgeSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string(),
  source_id: z.string().uuid(),
  target_id: z.string().uuid(),
  relation_type: EdgeRelationTypeSchema,
  metadata: z.record(z.string(), z.unknown()),
  created_at: z.string().datetime(),
});

export interface TypedAetherEdge<R extends EdgeRelationType = EdgeRelationType> {
  id: string;
  user_id: string;
  source_id: string;
  target_id: string;
  relation_type: R;
  metadata: EdgeMetadataByRelation[R];
  created_at: string;
}

export const TimeBlockSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string(),
  task_id: z.string().uuid().nullable().optional(),
  title: z.string(),
  start_at: z.string().datetime(),
  end_at: z.string().datetime(),
  created_at: z.string().datetime(),
  updated_at: z.string().datetime(),
  external_provider_id: z.string().nullable().optional(),
  external_etag: z.string().nullable().optional(),
  external_calendar_id: z.string().nullable().optional(),
  sync_origin: z.string().nullable().optional(),
  last_synced_at: z.string().datetime().nullable().optional(),
});
export type TimeBlock = z.infer<typeof TimeBlockSchema>;

// --- Wave 1 Notion Parity Schemas ---

export const DatabaseLayoutSchema = z.enum([
  'table',
  'board',
  'list',
  'calendar',
  'gallery',
  'chart',
  'form',
]);
export type DatabaseLayout = z.infer<typeof DatabaseLayoutSchema>;

export const DatabaseFilterOperatorSchema = z.enum([
  'equals',
  'not_equals',
  'contains',
  'is_empty',
  'is_not_empty',
]);
export type DatabaseFilterOperator = z.infer<typeof DatabaseFilterOperatorSchema>;

export const DatabaseFilterRuleSchema = z.object({
  id: z.string(),
  columnId: z.string(),
  operator: DatabaseFilterOperatorSchema.default('equals'),
  value: z.string().default(''),
});
export type DatabaseFilterRule = z.infer<typeof DatabaseFilterRuleSchema>;

export const DatabaseFilterGroupSchema = z.object({
  conjunction: z.enum(['and', 'or']).default('and'),
  rules: z.array(DatabaseFilterRuleSchema).default([]),
});
export type DatabaseFilterGroup = z.infer<typeof DatabaseFilterGroupSchema>;

export const DatabaseSortRuleSchema = z.object({
  columnId: z.string(),
  direction: z.enum(['asc', 'desc']).default('asc'),
});
export type DatabaseSortRule = z.infer<typeof DatabaseSortRuleSchema>;

export const DatabaseConditionalColorSchema = z.object({
  id: z.string(),
  columnId: z.string(),
  value: z.string(),
  color: z.enum([
    'gray',
    'brown',
    'orange',
    'yellow',
    'green',
    'blue',
    'purple',
    'pink',
    'red',
  ]),
});
export type DatabaseConditionalColor = z.infer<typeof DatabaseConditionalColorSchema>;

export const DatabaseViewSchema = z.object({
  id: z.string().uuid(),
  database_id: z.string(),
  name: z.string(),
  layout: DatabaseLayoutSchema.default('table'),
  property_visibility: z.record(z.string(), z.boolean()).default({}),
  filters: DatabaseFilterGroupSchema.default({ conjunction: 'and', rules: [] }),
  sorts: z.array(DatabaseSortRuleSchema).default([]),
  group_by: z.string().nullable().default(null),
  conditional_colors: z.array(DatabaseConditionalColorSchema).default([]),
  position: z.number().int().default(0),
  updated_at: z.string(),
});
export type DatabaseView = z.infer<typeof DatabaseViewSchema>;

export const DatabaseTemplateSchema = z.object({
  id: z.string().uuid(),
  database_id: z.string(),
  title: z.string(),
  icon: z.string().optional(),
  default_properties: z.record(z.string(), z.unknown()).default({}),
  body_markdown: z.string().default(''),
  created_at: z.string(),
});
export type DatabaseTemplate = z.infer<typeof DatabaseTemplateSchema>;

export const PageVersionSchema = z.object({
  id: z.string().uuid(),
  object_id: z.string().uuid(),
  title: z.string(),
  yjs_snapshot_base64: z.string(),
  created_at: z.string(),
});
export type PageVersion = z.infer<typeof PageVersionSchema>;

export const InboxNotificationKindSchema = z.enum([
  'mention',
  'reminder',
  'comment',
  'automation',
]);
export type InboxNotificationKind = z.infer<typeof InboxNotificationKindSchema>;

export const InboxNotificationSchema = z.object({
  id: z.string().uuid(),
  kind: InboxNotificationKindSchema,
  object_id: z.string().nullable().optional(),
  title: z.string(),
  body: z.string(),
  is_read: z.boolean().default(false),
  created_at: z.string(),
});
export type InboxNotification = z.infer<typeof InboxNotificationSchema>;

// --- Wave 3 Relational Database & Automations Schemas ---

export const CustomPropertyTypeSchema = z.enum([
  'text',
  'number',
  'select',
  'status',
  'multi_select',
  'date',
  'checkbox',
  'url',
  'person',
  'relation',
  'rollup',
  'formula',
  'button',
  'id',
]);
export type CustomPropertyType = z.infer<typeof CustomPropertyTypeSchema>;

export const RollupAggregationSchema = z.enum([
  'count_all',
  'count_values',
  'count_unique',
  'count_empty',
  'percent_empty',
  'percent_not_empty',
  'sum',
  'average',
  'min',
  'max',
  'show_original',
]);
export type RollupAggregation = z.infer<typeof RollupAggregationSchema>;

export const RelationPropertyConfigSchema = z.object({
  targetDatabaseId: z.string(),
  twoWay: z.boolean().default(true),
  reversePropertyName: z.string().optional(),
});
export type RelationPropertyConfig = z.infer<typeof RelationPropertyConfigSchema>;

export const RollupPropertyConfigSchema = z.object({
  relationPropertyId: z.string(),
  targetPropertyKey: z.string(),
  aggregation: RollupAggregationSchema.default('count_all'),
});
export type RollupPropertyConfig = z.infer<typeof RollupPropertyConfigSchema>;

export const FormulaPropertyConfigSchema = z.object({
  expression: z.string(),
  outputFormat: z
    .enum(['text', 'number', 'percent', 'date', 'boolean'])
    .default('text'),
});
export type FormulaPropertyConfig = z.infer<typeof FormulaPropertyConfigSchema>;

export const ButtonPropertyConfigSchema = z.object({
  label: z.string().default('Run'),
  automationId: z.string().uuid().optional(),
});
export type ButtonPropertyConfig = z.infer<typeof ButtonPropertyConfigSchema>;

export const NumberPropertyConfigSchema = z.object({
  displayAs: z.enum(['number', 'percent', 'bar', 'ring']).default('number'),
  barColor: z
    .enum(['blue', 'green', 'yellow', 'purple', 'pink'])
    .default('blue'),
});
export type NumberPropertyConfig = z.infer<typeof NumberPropertyConfigSchema>;

export const SelectOptionConfigSchema = z.object({
  value: z.string(),
  label: z.string(),
  color: z.enum([
    'gray',
    'brown',
    'orange',
    'yellow',
    'green',
    'blue',
    'purple',
    'pink',
    'red',
  ]),
});

export const DatabasePropertySchema = z.object({
  id: z.string().uuid(),
  database_id: z.string(),
  name: z.string(),
  type: CustomPropertyTypeSchema,
  config: z.record(z.string(), z.unknown()).default({}),
  position: z.number().int().default(0),
  created_at: z.string(),
  updated_at: z.string(),
});
export type DatabaseProperty = z.infer<typeof DatabasePropertySchema>;

export const AutomationTriggerTypeSchema = z.enum([
  'page_added',
  'property_edited',
  'button_clicked',
]);
export type AutomationTriggerType = z.infer<typeof AutomationTriggerTypeSchema>;

export const AutomationActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('set_property'),
    propertyKey: z.string(),
    value: z.union([z.string(), z.number(), z.boolean(), z.null()]),
  }),
  z.object({
    type: z.literal('create_task'),
    titleTemplate: z.string().default('Follow up'),
    priority: z.enum(['low', 'medium', 'high']).default('medium'),
  }),
  z.object({
    type: z.literal('create_notification'),
    title: z.string().default('Automation triggered'),
    body: z.string().default(''),
  }),
]);
export type AutomationAction = z.infer<typeof AutomationActionSchema>;

export const DatabaseAutomationSchema = z.object({
  id: z.string().uuid(),
  database_id: z.string(),
  name: z.string(),
  is_enabled: z.boolean().default(true),
  trigger_type: AutomationTriggerTypeSchema,
  trigger_config: z.record(z.string(), z.unknown()).default({}),
  actions: z.array(AutomationActionSchema).default([]),
  run_count: z.number().int().default(0),
  last_run_at: z.string().nullable().optional(),
  created_at: z.string(),
  updated_at: z.string(),
});
export type DatabaseAutomation = z.infer<typeof DatabaseAutomationSchema>;

// --- Notion++ Composable Supertags Schemas ---

export const SupertagPropertyFieldSchema = z.object({
  key: z.string(),
  label: z.string(),
  type: z.enum(['text', 'number', 'select', 'date', 'checkbox']).default('text'),
  options: z.array(z.string()).optional(),
});
export type SupertagPropertyField = z.infer<typeof SupertagPropertyFieldSchema>;

export const SupertagSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  icon: z.string().default('#'),
  color: z
    .enum(['gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red'])
    .default('blue'),
  schema_properties: z.array(SupertagPropertyFieldSchema).default([]),
  created_at: z.string(),
});
export type Supertag = z.infer<typeof SupertagSchema>;
