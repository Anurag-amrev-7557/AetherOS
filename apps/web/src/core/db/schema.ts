import { column, Schema, Table } from '@powersync/web';

const objects = new Table(
  {
    user_id: column.text,
    type: column.text,
    title: column.text,
    content: column.text,
    properties: column.text,
    pinned: column.integer,
    archived: column.integer,
    created_at: column.text,
    updated_at: column.text,
    deleted_at: column.text,
  },
  {
    indexes: {
      objects_type: ['type'],
      objects_updated_at: ['updated_at'],
    },
  },
);

const edges = new Table(
  {
    user_id: column.text,
    source_id: column.text,
    target_id: column.text,
    relation_type: column.text,
    metadata: column.text,
    created_at: column.text,
  },
  {
    indexes: {
      edges_source_id: ['source_id'],
      edges_target_id: ['target_id'],
    },
  },
);

const time_blocks = new Table(
  {
    user_id: column.text,
    task_id: column.text,
    title: column.text,
    start_at: column.text,
    end_at: column.text,
    created_at: column.text,
    updated_at: column.text,
    external_provider_id: column.text,
    external_etag: column.text,
    external_calendar_id: column.text,
    sync_origin: column.text,
    last_synced_at: column.text,
  },
  {
    indexes: {
      time_blocks_updated_at: ['updated_at'],
    },
  },
);

const database_views = new Table(
  {
    database_id: column.text,
    name: column.text,
    layout: column.text,
    property_visibility: column.text,
    filters: column.text,
    sorts: column.text,
    group_by: column.text,
    conditional_colors: column.text,
    position: column.integer,
    updated_at: column.text,
  },
  {
    localOnly: true,
    indexes: {
      database_views_db_id: ['database_id'],
    },
  },
);

const database_templates = new Table(
  {
    database_id: column.text,
    title: column.text,
    icon: column.text,
    default_properties: column.text,
    body_markdown: column.text,
    created_at: column.text,
  },
  {
    localOnly: true,
    indexes: {
      database_templates_db_id: ['database_id'],
    },
  },
);

const page_versions = new Table(
  {
    object_id: column.text,
    title: column.text,
    yjs_snapshot_base64: column.text,
    created_at: column.text,
  },
  {
    localOnly: true,
    indexes: {
      page_versions_object_id: ['object_id'],
    },
  },
);

const inbox_notifications = new Table(
  {
    kind: column.text,
    object_id: column.text,
    title: column.text,
    body: column.text,
    is_read: column.integer,
    created_at: column.text,
  },
  {
    localOnly: true,
    indexes: {
      inbox_notifications_created_at: ['created_at'],
    },
  },
);

const database_properties = new Table(
  {
    database_id: column.text,
    name: column.text,
    type: column.text,
    config: column.text,
    position: column.integer,
    created_at: column.text,
    updated_at: column.text,
  },
  {
    localOnly: true,
    indexes: {
      database_properties_db_id: ['database_id'],
    },
  },
);

const database_automations = new Table(
  {
    database_id: column.text,
    name: column.text,
    is_enabled: column.integer,
    trigger_type: column.text,
    trigger_config: column.text,
    actions: column.text,
    run_count: column.integer,
    last_run_at: column.text,
    created_at: column.text,
    updated_at: column.text,
  },
  {
    localOnly: true,
    indexes: {
      database_automations_db_id: ['database_id'],
    },
  },
);

const supertags = new Table(
  {
    name: column.text,
    icon: column.text,
    color: column.text,
    schema_properties: column.text,
    created_at: column.text,
  },
  {
    localOnly: true,
    indexes: {
      supertags_name: ['name'],
    },
  },
);

export const AppSchema = new Schema({
  objects,
  edges,
  time_blocks,
  database_views,
  database_templates,
  page_versions,
  inbox_notifications,
  database_properties,
  database_automations,
  supertags,
});

export interface ObjectRow {
  id: string;
  user_id: string;
  type: string;
  title: string;
  content: string;
  properties: string;
  pinned: number;
  archived: number;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface EdgeRow {
  id: string;
  user_id: string;
  source_id: string;
  target_id: string;
  relation_type: string;
  metadata: string;
  created_at: string;
}

export interface TimeBlockRow {
  id: string;
  user_id: string;
  task_id: string | null;
  title: string;
  start_at: string;
  end_at: string;
  created_at: string;
  updated_at: string;
  external_provider_id: string | null;
  external_etag: string | null;
  external_calendar_id: string | null;
  sync_origin: string | null;
  last_synced_at: string | null;
}
