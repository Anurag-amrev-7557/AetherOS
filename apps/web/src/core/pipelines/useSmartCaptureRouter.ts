import { useCallback } from 'react';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { getYjsDatabaseName } from '@/core/crdt';
import { useDatabase, useObjectMutations, useObjects } from '@/core/db';
import { archiveUrlToVault } from '@/core/ingestion/vaultArchiver';
import { useSupertags } from '@/core/supertags';
import { classifyQuickCapture, type CapturedIntentKind } from './pipelineEngine';

export interface SmartCaptureResult {
  kind: CapturedIntentKind;
  objectId: string;
  objectType: 'bookmark' | 'task' | 'person' | 'daily_note';
  message: string;
}

function getTodayDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatDayTitle(date = new Date()): string {
  return date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'short',
    day: 'numeric',
  });
}

async function appendBlocksToYjsNote(
  noteId: string,
  userId: string,
  paragraphs: string[],
): Promise<void> {
  const ydoc = new Y.Doc();
  const idb = new IndexeddbPersistence(getYjsDatabaseName(noteId, userId), ydoc);
  await new Promise<void>((resolve) => {
    if (idb.synced) {
      resolve();
      return;
    }
    idb.once('synced', () => resolve());
  });

  const fragment = ydoc.getXmlFragment('default');
  ydoc.transact(() => {
    for (const line of paragraphs) {
      const p = new Y.XmlElement('paragraph');
      const t = new Y.XmlText();
      t.insert(0, line);
      p.insert(0, [t]);
      fragment.insert(fragment.length, [p]);
    }
  }, 'smart-capture-append');

  // Broadcast to any open editor tab/view for the same noteId
  if (typeof BroadcastChannel !== 'undefined') {
    const ch = new BroadcastChannel(`aether-yjs-sync:${userId}:${noteId}`);
    ch.postMessage(Y.encodeStateAsUpdate(ydoc));
    ch.close();
  }

  await idb.destroy();
  ydoc.destroy();
}

export function useSmartCaptureRouter() {
  const { db, session, userId } = useDatabase();
  const { data: dailyNotes } = useObjects('daily_note');
  const { data: people } = useObjects('person');
  const { createObject, updateObject, createEdge } = useObjectMutations();
  const { supertags, createSupertag, attachSupertagToObject } = useSupertags();

  const ensureTodayDailyNote = useCallback(async () => {
    const dateKey = getTodayDateKey();
    const existing = dailyNotes.find((n) => n.properties.dateKey === dateKey);
    if (existing) return existing;
    return createObject({
      type: 'daily_note',
      title: formatDayTitle(),
      content: '',
      properties: { dateKey },
    });
  }, [dailyNotes, createObject]);

  const attachParsedSupertags = useCallback(
    async (objectId: string, tagNames: string[]) => {
      for (const rawTag of tagNames) {
        if (!rawTag) continue;
        const found = supertags.find(
          (t) => t.name.toLowerCase() === rawTag.toLowerCase(),
        );
        const tag = found ?? (await createSupertag({ name: rawTag }));
        await attachSupertagToObject(objectId, tag.id, {});
      }
    },
    [supertags, createSupertag, attachSupertagToObject],
  );

  const routeSmartCapture = useCallback(
    async (rawInput: string): Promise<SmartCaptureResult | null> => {
      const trimmed = rawInput.trim();
      if (!trimmed) return null;

      const parsed = classifyQuickCapture(trimmed);

      if (parsed.kind === 'bookmark' && parsed.url) {
        const bookmark = await archiveUrlToVault({
          db,
          userId,
          url: parsed.url,
          accessToken: session?.access_token,
          createObject,
          updateObject,
        });
        await attachParsedSupertags(bookmark.id, parsed.supertags);
        return {
          kind: 'bookmark',
          objectId: bookmark.id,
          objectType: 'bookmark',
          message: `Routed to Vault (${parsed.cleanTitle})`,
        };
      }

      if (parsed.kind === 'task') {
        const created = await createObject({
          type: 'task',
          title: parsed.cleanTitle,
          properties: {
            status: 'inbox',
            priority: parsed.priority ?? 'medium',
            estimatedMinutes: parsed.estimatedMinutes ?? 30,
            dueDate: parsed.dueDate,
          },
        });
        await attachParsedSupertags(created.id, parsed.supertags);
        return {
          kind: 'task',
          objectId: created.id,
          objectType: 'task',
          message: `Added to Cockpit (${parsed.cleanTitle})`,
        };
      }

      if (parsed.kind === 'person_log' && parsed.personName) {
        const normalized = parsed.personName.toLowerCase();
        const existingPerson = people.find(
          (p) => p.title.toLowerCase() === normalized,
        );
        const nowIso = new Date().toISOString();
        const person = existingPerson
          ? existingPerson
          : await createObject({
              type: 'person',
              title: parsed.personName,
              properties: {
                cadenceDays: 30,
                lastContactedAt: nowIso,
                tags: [],
              },
            });

        if (existingPerson) {
          await updateObject({
            id: existingPerson.id,
            type: 'person',
            properties: {
              ...existingPerson.properties,
              lastContactedAt: nowIso,
            },
          });
        }

        const todayNote = await ensureTodayDailyNote();
        const entryLine = `@${person.title}: ${parsed.cleanTitle}`;
        const nextContent = todayNote.content
          ? `${todayNote.content}\n${entryLine}`
          : entryLine;
        await updateObject({
          id: todayNote.id,
          type: 'daily_note',
          content: nextContent.slice(0, 280),
        });
        await appendBlocksToYjsNote(todayNote.id, userId, [entryLine]);
        await createEdge({
          sourceId: todayNote.id,
          targetId: person.id,
          relationType: 'mentions',
          metadata: { contextSnippet: parsed.cleanTitle, mentionedAt: nowIso },
        });
        await attachParsedSupertags(todayNote.id, parsed.supertags);

        return {
          kind: 'person_log',
          objectId: person.id,
          objectType: 'person',
          message: `Logged to @${person.title}`,
        };
      }

      // Default: append directly to Today's Daily Note
      const todayNote = await ensureTodayDailyNote();
      const bulletLine = `- ${parsed.cleanTitle}`;
      const nextContent = todayNote.content
        ? `${todayNote.content}\n${bulletLine}`
        : bulletLine;
      await updateObject({
        id: todayNote.id,
        type: 'daily_note',
        content: nextContent.slice(0, 280),
      });
      await appendBlocksToYjsNote(todayNote.id, userId, [bulletLine]);
      await attachParsedSupertags(todayNote.id, parsed.supertags);

      return {
        kind: 'daily_entry',
        objectId: todayNote.id,
        objectType: 'daily_note',
        message: 'Logged to Today',
      };
    },
    [
      db,
      userId,
      session?.access_token,
      createObject,
      updateObject,
      createEdge,
      people,
      ensureTodayDailyNote,
      attachParsedSupertags,
    ],
  );

  const appendQuoteToToday = useCallback(
    async (params: {
      quote: string;
      articleTitle: string;
      bookmarkId: string;
    }): Promise<void> => {
      const todayNote = await ensureTodayDailyNote();
      const formatted = `> "${params.quote.trim()}" — ${params.articleTitle}`;
      const nextContent = todayNote.content
        ? `${todayNote.content}\n${formatted}`
        : formatted;
      await updateObject({
        id: todayNote.id,
        type: 'daily_note',
        content: nextContent.slice(0, 280),
      });
      await appendBlocksToYjsNote(todayNote.id, userId, [formatted]);
      await createEdge({
        sourceId: todayNote.id,
        targetId: params.bookmarkId,
        relationType: 'references',
        metadata: {
          contextSnippet: params.quote.slice(0, 140),
          linkedAt: new Date().toISOString(),
        },
      });
    },
    [ensureTodayDailyNote, updateObject, userId, createEdge],
  );

  return {
    routeSmartCapture,
    appendQuoteToToday,
  };
}
