import {
  EdgeRelationTypeSchema,
  ObjectTypeSchema,
  parseEdgeMetadata,
  parseObjectProperties,
  type EdgeRelationType,
  type ObjectType,
  type TypedAetherEdge,
  type TypedAetherObject,
} from '@aether/shared';
import type { EdgeRow, ObjectRow } from './schema';

export function hydrateObjectRow<T extends ObjectType>(
  row: ObjectRow,
): TypedAetherObject<T> | null {
  const parsedType = ObjectTypeSchema.safeParse(row.type);
  if (!parsedType.success) return null;

  let properties: unknown = {};
  try {
    properties = row.properties ? JSON.parse(row.properties) : {};
  } catch {
    properties = {};
  }

  let validatedProperties;
  try {
    validatedProperties = parseObjectProperties(
      parsedType.data as T,
      properties,
    );
  } catch {
    return null;
  }

  return {
    id: row.id,
    user_id: row.user_id,
    type: parsedType.data as T,
    title: row.title,
    content: row.content,
    properties: validatedProperties,
    pinned: Boolean(row.pinned),
    archived: Boolean(row.archived),
    created_at: row.created_at,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  };
}

export function hydrateEdgeRow<R extends EdgeRelationType>(
  row: EdgeRow,
): TypedAetherEdge<R> | null {
  const parsedRelation = EdgeRelationTypeSchema.safeParse(row.relation_type);
  if (!parsedRelation.success) return null;

  let metadata: unknown = {};
  try {
    metadata = row.metadata ? JSON.parse(row.metadata) : {};
  } catch {
    metadata = {};
  }

  let validatedMetadata;
  try {
    validatedMetadata = parseEdgeMetadata(
      parsedRelation.data as R,
      metadata,
    );
  } catch {
    return null;
  }

  return {
    id: row.id,
    user_id: row.user_id,
    source_id: row.source_id,
    target_id: row.target_id,
    relation_type: parsedRelation.data as R,
    metadata: validatedMetadata,
    created_at: row.created_at,
  };
}
