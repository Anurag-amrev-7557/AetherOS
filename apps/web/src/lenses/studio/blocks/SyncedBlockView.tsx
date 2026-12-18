import { useEffect, useMemo, useRef, useState } from 'react';
import type { TypedAetherObject } from '@aether/shared';
import Collaboration from '@tiptap/extension-collaboration';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import { AnimatedTaskItem } from './AnimatedTaskItem';
import { EditorContent, NodeViewWrapper, useEditor, type NodeViewProps } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';
import { useObjectById, useObjectMutations } from '@/core/db';

const SYNCED_BROADCAST_ORIGIN = 'synced-block-broadcast';

export function SyncedBlockView({ node, extension }: NodeViewProps) {
  const syncedId = (node.attrs.syncedId as string) || '';
  const noteId = (extension.options as { noteId?: string }).noteId || '';
  const { data: syncedObj } = useObjectById(syncedId || null);
  const { updateObject } = useObjectMutations();
  const [copied, setCopied] = useState(false);
  const [focused, setFocused] = useState(false);
  const registeredRef = useRef(false);

  const syncedTyped =
    syncedObj?.type === 'synced_block'
      ? (syncedObj as TypedAetherObject<'synced_block'>)
      : null;

  const linkedNoteIds = useMemo(() => {
    return syncedTyped?.properties.linkedNoteIds ?? [];
  }, [syncedTyped]);

  // Register this noteId on the synced_block object if missing
  useEffect(() => {
    if (!syncedTyped || !noteId || registeredRef.current) {
      return;
    }
    const existing = syncedTyped.properties.linkedNoteIds ?? [];
    if (!existing.includes(noteId)) {
      registeredRef.current = true;
      void updateObject({
        id: syncedTyped.id,
        type: 'synced_block',
        properties: {
          ...syncedTyped.properties,
          linkedNoteIds: [...existing, noteId],
        },
      });
    } else {
      registeredRef.current = true;
    }
  }, [syncedTyped, noteId, updateObject]);

  const ydoc = useMemo(() => {
    void syncedId;
    return new Y.Doc();
  }, [syncedId]);

  useEffect(() => {
    if (!syncedId) return;
    const persistence = new IndexeddbPersistence(`aether-yjs-synced-${syncedId}`, ydoc);
    let channel: BroadcastChannel | null = null;

    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(`aether-yjs-synced-${syncedId}`);
      channel.onmessage = (event: MessageEvent<Uint8Array>) => {
        if (event.data instanceof Uint8Array) {
          Y.applyUpdate(ydoc, event.data, SYNCED_BROADCAST_ORIGIN);
        }
      };
    }

    const handleUpdate = (update: Uint8Array, origin: unknown) => {
      if (origin === SYNCED_BROADCAST_ORIGIN || !channel) return;
      channel.postMessage(update);
    };

    ydoc.on('update', handleUpdate);

    return () => {
      ydoc.off('update', handleUpdate);
      channel?.close();
      void persistence.destroy();
      ydoc.destroy();
    };
  }, [ydoc, syncedId]);

  const nestedEditor = useEditor(
    {
      extensions: [
        StarterKit.configure({
          undoRedo: false,
        }),
        Placeholder.configure({
          placeholder: 'Write synced content shared across pages…',
        }),
        TaskList,
        AnimatedTaskItem.configure({ nested: true }),
        Collaboration.configure({
          document: ydoc,
          field: 'synced',
        }),
      ],
      onFocus: () => setFocused(true),
      onBlur: () => setFocused(false),
      editorProps: {
        attributes: {
          class:
            'prose-aether max-w-none text-[16px] leading-[1.5] text-[var(--text-primary)] focus:outline-none',
        },
      },
    },
    [ydoc],
  );

  const handleCopySyncLink = async () => {
    if (!syncedId) return;
    try {
      await navigator.clipboard.writeText(`aether://synced/${syncedId}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const pageCount = Math.max(1, linkedNoteIds.length);

  return (
    <NodeViewWrapper className="my-2.5" contentEditable={false}>
      <div
        style={{
          borderColor: focused ? '#E255A1' : 'var(--border-hairline)',
        }}
        className="group relative rounded-[12px] border bg-[var(--bg-canvas)] px-3.5 py-2.5 transition-colors duration-150 hover:border-[var(--text-danger)]"
      >
        <div
          className={`mb-1.5 flex items-center justify-between text-[12px] text-[var(--text-secondary)] transition-opacity duration-150 ${
            focused ? 'opacity-100' : 'opacity-70 group-hover:opacity-100'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-danger)]">
            <RefreshCw className="h-3 w-3" />
            Synced across {pageCount} {pageCount === 1 ? 'page' : 'pages'}
          </span>

          <button
            type="button"
            onClick={() => void handleCopySyncLink()}
            className="inline-flex h-6 items-center gap-1 rounded-[10px] px-2 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-[#4DAB9A]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" />
                <span>Copy and sync</span>
              </>
            )}
          </button>
        </div>

        <EditorContent editor={nestedEditor} />
      </div>
    </NodeViewWrapper>
  );
}
