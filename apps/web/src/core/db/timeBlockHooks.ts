import { useCallback, useEffect, useState } from 'react';
import { TimeBlockSchema, parseObjectProperties, type TimeBlock } from '@aether/shared';
import { useDatabase } from './context';
import type { TimeBlockRow } from './schema';
import { dispatchMutationError } from './mutationEvents';

export interface CreateTimeBlockInput {
  taskId?: string | null;
  title: string;
  startAt: string;
  endAt: string;
}

export interface UpdateTimeBlockInput {
  id: string;
  title?: string;
  startAt?: string;
  endAt?: string;
  taskId?: string | null;
}

export function useTimeBlocks(startIso:string,endIso:string):{data:TimeBlock[];loading:boolean} {
  const { db,isReady,userId } = useDatabase();
  const [data,setData] = useState<TimeBlock[]>([]);
  const [loading,setLoading] = useState(true);
  useEffect(() => {
    if (!isReady) return;
    const controller = new AbortController();
    void (async () => {
      try {
        for await (const result of db.watch(
          'SELECT * FROM time_blocks WHERE user_id = ? AND start_at < ? AND end_at > ? ORDER BY start_at ASC',
          [userId,endIso,startIso],
          {signal:controller.signal},
        )) {
          if (controller.signal.aborted) break;
          const rows=(result.rows?._array??[]) as TimeBlockRow[];
          const parsed:TimeBlock[]=[];
          for (const row of rows) {
            const value=TimeBlockSchema.safeParse(row);
            if (value.success) parsed.push(value.data);
          }
          setData(parsed); setLoading(false);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error('[Aether DB] useTimeBlocks watch error',error);
          setLoading(false);
        }
      }
    })();
    return () => controller.abort();
  }, [db,isReady,userId,startIso,endIso]);
  return {data,loading};
}

export function useTimeBlockMutations() {
  const { db,userId } = useDatabase();
  const createTimeBlock=useCallback(async(input:CreateTimeBlockInput):Promise<TimeBlock>=>{
    try {
    if (Date.parse(input.startAt)>=Date.parse(input.endAt)) throw new Error('Time block start must be before end.');
    if (input.taskId) {
      const task = await db.getOptional<{ id: string }>(
        'SELECT id FROM objects WHERE id = ? AND user_id = ? AND type = ?',
        [input.taskId, userId, 'task'],
      );
      if (!task) throw new Error('Scheduled task does not belong to this workspace.');
    }
    const id=crypto.randomUUID();
    const now=new Date().toISOString();
    const block=TimeBlockSchema.parse({id,user_id:userId,task_id:input.taskId??null,title:input.title,start_at:input.startAt,end_at:input.endAt,created_at:now,updated_at:now});
    await db.execute('INSERT INTO time_blocks (id,user_id,task_id,title,start_at,end_at,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?)',[block.id,block.user_id,block.task_id??null,block.title,block.start_at,block.end_at,block.created_at,block.updated_at]);
    return block;
    } catch (error) {
      dispatchMutationError(error);
      throw error;
    }
  },[db,userId]);

  const updateTimeBlock=useCallback(async(input:UpdateTimeBlockInput):Promise<void>=>{
    try {
    const existing = await db.getOptional<{ start_at: string; end_at: string }>(
      'SELECT start_at, end_at FROM time_blocks WHERE id = ? AND user_id = ?',
      [input.id, userId],
    );
    if (!existing) throw new Error('Time block not found.');
    if (input.taskId) {
      const task = await db.getOptional<{ id: string }>(
        'SELECT id FROM objects WHERE id = ? AND user_id = ? AND type = ?',
        [input.taskId, userId, 'task'],
      );
      if (!task) throw new Error('Scheduled task does not belong to this workspace.');
    }
    if (input.startAt!==undefined||input.endAt!==undefined) {
      const start=input.startAt??existing.start_at;
      const end=input.endAt??existing.end_at;
      if (Date.parse(start)>=Date.parse(end)) throw new Error('Time block start must be before end.');
    }
    const sets=['updated_at = ?'];
    const params:(string|null)[]=[new Date().toISOString()];
    if(input.title!==undefined){sets.push('title = ?');params.push(input.title)}
    if(input.startAt!==undefined){sets.push('start_at = ?');params.push(input.startAt)}
    if(input.endAt!==undefined){sets.push('end_at = ?');params.push(input.endAt)}
    if(input.taskId!==undefined){sets.push('task_id = ?');params.push(input.taskId)}
    params.push(input.id,userId);
    await db.execute(`UPDATE time_blocks SET ${sets.join(', ')} WHERE id = ? AND user_id = ?`,params);
    } catch (error) {
      dispatchMutationError(error);
      throw error;
    }
  },[db,userId]);

  const deleteTimeBlock=useCallback(async(id:string):Promise<void>=>{
    try {
      await db.execute('DELETE FROM time_blocks WHERE id = ? AND user_id = ?',[id,userId]);
    } catch (error) {
      dispatchMutationError(error);
      throw error;
    }
  },[db,userId]);

  const completeTimeBlock=useCallback(async(block:TimeBlock):Promise<void>=>{
    try {
    const storedBlock = await db.getOptional<{ id: string; task_id: string | null }>(
      'SELECT id, task_id FROM time_blocks WHERE id = ? AND user_id = ?',
      [block.id, userId],
    );
    if (!storedBlock) throw new Error('Time block not found.');

    let taskProperties: string | null = null;
    let taskId: string | null = null;
    if(storedBlock.task_id){
      const task = await db.getOptional<{ properties: string }>(
        'SELECT properties FROM objects WHERE id = ? AND user_id = ? AND type = ? LIMIT 1',
        [storedBlock.task_id, userId, 'task'],
      );
      if (task) {
        const raw: unknown = task.properties ? JSON.parse(task.properties) : {};
        if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
          throw new Error('Task properties are invalid.');
        }
        taskProperties = JSON.stringify(
          parseObjectProperties('task', { ...raw, status: 'done' }),
        );
        taskId = storedBlock.task_id;
      }
    }
    const now = new Date().toISOString();
    await db.writeTransaction(async (tx) => {
      if (taskId && taskProperties) {
        await tx.execute(
          'UPDATE objects SET properties = ?,updated_at = ? WHERE id = ? AND user_id = ?',
          [taskProperties, now, taskId, userId],
        );
      }
      await tx.execute(
        'DELETE FROM time_blocks WHERE id = ? AND user_id = ?',
        [block.id, userId],
      );
    });
    } catch (error) {
      dispatchMutationError(error);
      throw error;
    }
  },[db,userId]);

  return {createTimeBlock,updateTimeBlock,deleteTimeBlock,completeTimeBlock};
}
