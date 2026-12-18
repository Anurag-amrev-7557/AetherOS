import { useCallback } from 'react';
import {
  parseEdgeMetadata,
  parseObjectProperties,
  type EdgeMetadataByRelation,
  type EdgeRelationType,
  type ObjectPropertiesByType,
  type ObjectType,
  type TypedAetherEdge,
  type TypedAetherObject,
} from '@aether/shared';
import { indexSearchableObject, removeFtsDocument } from '@/core/search';
import { useDatabase } from './context';
import { hydrateObjectRow } from './hydration';
import { dispatchMutationError } from './mutationEvents';
import type { ObjectRow } from './schema';

export interface CreateObjectInput<T extends ObjectType> {
  type: T;
  title: string;
  content?: string;
  properties: ObjectPropertiesByType[T];
  pinned?: boolean;
  archived?: boolean;
}

export interface UpdateObjectInput<T extends ObjectType> {
  id: string;
  type: T;
  title?: string;
  content?: string;
  properties?: ObjectPropertiesByType[T];
  pinned?: boolean;
  archived?: boolean;
}

export interface CreateEdgeInput<R extends EdgeRelationType> {
  sourceId: string;
  targetId: string;
  relationType: R;
  metadata: EdgeMetadataByRelation[R];
}

export function useObjectMutations() {
  const { db, userId } = useDatabase();

  const createObject = useCallback(async <T extends ObjectType>(
    input: CreateObjectInput<T>,
  ): Promise<TypedAetherObject<T>> => {
    try {
    const properties = parseObjectProperties(input.type, input.properties);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const content = input.content ?? '';
    const pinned = input.pinned ?? false;
    const archived = input.archived ?? false;
    await db.execute(
      `INSERT INTO objects (id,user_id,type,title,content,properties,pinned,archived,created_at,updated_at,deleted_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,NULL)`,
      [id,userId,input.type,input.title,content,JSON.stringify(properties),pinned?1:0,archived?1:0,now,now],
    );
    return { id,user_id:userId,type:input.type,title:input.title,content,properties,pinned,archived,created_at:now,updated_at:now,deleted_at:null };
    } catch (error) {
      dispatchMutationError(error);
      throw error;
    }
  }, [db,userId]);

  const updateObject = useCallback(async <T extends ObjectType>(input: UpdateObjectInput<T>): Promise<void> => {
    try {
    const sets = ['updated_at = ?'];
    const params: (string|number)[] = [new Date().toISOString()];
    if (input.title !== undefined) { sets.push('title = ?'); params.push(input.title); }
    if (input.content !== undefined) { sets.push('content = ?'); params.push(input.content); }
    if (input.properties !== undefined) {
      sets.push('properties = ?');
      params.push(JSON.stringify(parseObjectProperties(input.type,input.properties)));
    }
    if (input.pinned !== undefined) { sets.push('pinned = ?'); params.push(input.pinned?1:0); }
    const removeFromSearch = input.archived === true;
    if (input.archived !== undefined) {
      sets.push('archived = ?');
      params.push(input.archived?1:0);
    }
    params.push(input.id,userId);
    await db.execute(`UPDATE objects SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`,params);
    if (removeFromSearch) await removeFtsDocument(db, input.id);
    } catch (error) {
      dispatchMutationError(error);
      throw error;
    }
  }, [db,userId]);

  const deleteObject = useCallback(async (id:string, mode:'soft'|'hard'='soft'):Promise<void> => {
    try {
    if (mode === 'hard') {
      await db.writeTransaction(async tx => {
        await tx.execute('DELETE FROM edges WHERE (source_id = ? OR target_id = ?) AND user_id = ?',[id,id,userId]);
        await tx.execute(
          'UPDATE time_blocks SET task_id = NULL, updated_at = ? WHERE task_id = ? AND user_id = ?',
          [new Date().toISOString(), id, userId],
        );
        await tx.execute('DELETE FROM objects WHERE id = ? AND user_id = ?',[id,userId]);
      });
      await removeFtsDocument(db, id);
      return;
    }
    const now = new Date().toISOString();
    await db.execute('UPDATE objects SET deleted_at = ?,updated_at = ? WHERE id = ? AND user_id = ?',[now,now,id,userId]);
    await removeFtsDocument(db, id);
    } catch (error) {
      dispatchMutationError(error);
      throw error;
    }
  }, [db,userId]);

  const restoreObject = useCallback(async (id: string): Promise<void> => {
    try {
      const now = new Date().toISOString();
      await db.execute(
        'UPDATE objects SET deleted_at = NULL, updated_at = ? WHERE id = ? AND user_id = ?',
        [now, id, userId],
      );
      const row = await db.getOptional<ObjectRow>(
        'SELECT * FROM objects WHERE id = ? AND user_id = ?',
        [id, userId],
      );
      const hydrated = row ? hydrateObjectRow(row) : null;
      if (
        hydrated &&
        (hydrated.type === 'note' ||
          hydrated.type === 'bookmark' ||
          hydrated.type === 'highlight')
      ) {
        await indexSearchableObject({
          db,
          objectId: hydrated.id,
          objectType: hydrated.type,
          title: hydrated.title,
          plainBody: hydrated.content ?? '',
        });
      }
    } catch (error) {
      dispatchMutationError(error);
      throw error;
    }
  }, [db, userId]);

  const createEdge = useCallback(async <R extends EdgeRelationType>(input:CreateEdgeInput<R>):Promise<TypedAetherEdge<R>> => {
    try {
    const endpointIds = await db.getAll<{ id: string }>(
      'SELECT id FROM objects WHERE user_id = ? AND id IN (?, ?)',
      [userId, input.sourceId, input.targetId],
    );
    if (new Set(endpointIds.map((row) => row.id)).size !== new Set([
      input.sourceId,
      input.targetId,
    ]).size) {
      throw new Error('Graph relation endpoints must belong to this workspace.');
    }
    const existing = await db.getOptional<{id:string}>('SELECT id FROM edges WHERE user_id = ? AND source_id = ? AND target_id = ? AND relation_type = ? LIMIT 1',[userId,input.sourceId,input.targetId,input.relationType]);
    if (existing) throw new Error('This graph relation already exists.');
    const metadata = parseEdgeMetadata(input.relationType,input.metadata);
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await db.execute(
      'INSERT INTO edges (id,user_id,source_id,target_id,relation_type,metadata,created_at) VALUES (?,?,?,?,?,?,?)',
      [id,userId,input.sourceId,input.targetId,input.relationType,JSON.stringify(metadata),now],
    );
    return { id,user_id:userId,source_id:input.sourceId,target_id:input.targetId,relation_type:input.relationType,metadata,created_at:now };
    } catch (error) {
      dispatchMutationError(error);
      throw error;
    }
  }, [db,userId]);

  const deleteEdge = useCallback(async (id:string):Promise<void> => {
    try {
      await db.execute('DELETE FROM edges WHERE id = ? AND user_id = ?',[id,userId]);
    } catch (error) {
      dispatchMutationError(error);
      throw error;
    }
  }, [db,userId]);

  const updateEdgeMetadata = useCallback(async <R extends EdgeRelationType>(id:string,relationType:R,metadata:EdgeMetadataByRelation[R]):Promise<void> => {
    try {
      await db.execute('UPDATE edges SET metadata = ? WHERE id = ? AND user_id = ?',[JSON.stringify(parseEdgeMetadata(relationType,metadata)),id,userId]);
    } catch (error) {
      dispatchMutationError(error);
      throw error;
    }
  }, [db,userId]);

  return { createObject,updateObject,deleteObject,restoreObject,createEdge,updateEdgeMetadata,deleteEdge };
}
