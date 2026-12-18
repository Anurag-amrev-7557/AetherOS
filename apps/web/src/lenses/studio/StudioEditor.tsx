import { blockText } from './blockEditing';
import { StudioEditing } from './StudioEditing';
import { pasteGrid } from './tablePaste';
import './editing.css';
import { StudioLinks } from './StudioLinks';
import { ReferenceNode } from './blocks/ReferenceNode';
import { FlowchartNode } from './blocks/FlowchartNode';
import type { Editor } from '@tiptap/core';
import type { Transaction } from '@tiptap/pm/state';
import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { Supertag, TypedAetherObject } from '@aether/shared';
import CodeBlockLowlight from '@tiptap/extension-code-block-lowlight';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import Placeholder from '@tiptap/extension-placeholder';
import { Table } from '@tiptap/extension-table';
import { TableCell } from '@tiptap/extension-table-cell';
import { TableHeader } from '@tiptap/extension-table-header';
import { TableRow } from '@tiptap/extension-table-row';
import TaskList from '@tiptap/extension-task-list';
import { AnimatedTaskItem } from './blocks/AnimatedTaskItem';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { common, createLowlight } from 'lowlight';
import type { CrdtSyncState } from '@/core/crdt';
import { useDatabase, useEdges, useObjectMutations } from '@/core/db';
import { indexSearchableObject } from '@/core/search';
import { saveBlob } from '@/core/storage';
import { Badge } from '@/design/primitives';
import type { StudioAiAction } from '@/core/ai';
import { useDocumentPipelines } from '@/core/pipelines';
import { useSupertags } from '@/core/supertags';
import { BlockGutterOverlay } from './BlockGutterOverlay';
import { BlankPageStarterBar } from './BlankPageStarterBar';
import { InlineAiBar, SelectionAiToolbar } from './InlineAiBar';
import { MentionNode } from './MentionExtension';
import { MentionPopover } from './MentionPopover';
import {
  computeImageDropPreview,
  countDraggedFiles,
  insertFilesWithPreview,
  type ImageDropPreview,
} from './imageDropUtils';
import { OpfsImageNode } from './OpfsImageExtension';
import { PageOutlinePill } from './PageOutlinePill';
import { CURATED_COVERS, PageChromeHeader, PageCover } from './PageChrome';
import { SlashCommandMenu } from './SlashCommandMenu';
import { SupertagNode } from './SupertagExtension';
import { SupertagPopover } from './SupertagPopover';
import { SupertagPropertyStrip } from './SupertagPropertyStrip';
import {
  ActionButtonNode,
  CalloutNode,
  ColumnListNode,
  ColumnNode,
  InlineMathNode,
  MathBlockNode,
  NotetakerNode,
  SubpageCardNode,
  SyncedBlockNode,
  TableBubbleToolbar,
  TableOfContentsNode,
  TextColorMark,
  ToggleNode,
} from './blocks';
import { useYjsDocument } from './useYjsDocument';
import { useStudioMetadata } from './useStudioMetadata';
import { WikiLinkNode } from './WikiLinkExtension';
import { WikiLinkPopover } from './WikiLinkPopover';

export interface StudioEditorHandle {
  insertQuote: (quote: string, sourceTitle: string) => void;
  insertWikiLink: (targetId: string, targetTitle: string) => void;
}

export interface StudioEditorProps {
  note: TypedAetherObject<'note'>;
  isActive?: boolean;
  editorHandleRef?: RefObject<StudioEditorHandle | null>;
  initialContentSeed?: string | null;
  onConsumeSeed?: () => void;
  hideHeaderTitle?: boolean;
}

const CRDT_BADGE_MAP: Record<
  CrdtSyncState,
  { label: string; tone: 'neutral' | 'accent' | 'success' | 'warning' }
> = {
  local: { label: 'Local', tone: 'neutral' },
  connecting: { label: 'Connecting', tone: 'accent' },
  live: { label: 'Live', tone: 'success' },
  offline: { label: 'Offline', tone: 'warning' },
};

export function StudioEditor({
  note,
  isActive = true,
  editorHandleRef,
  initialContentSeed,
  onConsumeSeed,
  hideHeaderTitle = false,
}: StudioEditorProps) {
  const { db, session, userId } = useDatabase();
  const { createSupertag, attachSupertagToObject } = useSupertags();
  const { data: outgoingEdges } = useEdges(note.id, 'outgoing');
  const { createObject, updateObject, createEdge, updateEdgeMetadata } =
    useObjectMutations();
  const { ydoc, awareness, cursorUser, idbSynced, syncState, activePeerCount } =
    useYjsDocument(note.id);
  useDocumentPipelines({ objectId: note.id, ydoc, enabled: idbSynced });
  const [dropPreview, setDropPreview] = useState<ImageDropPreview | null>(null);
  const dropPreviewRef = useRef<ImageDropPreview | null>(null);
  const dropRafRef = useRef<number | null>(null);
  const lowlight = useMemo(() => createLowlight(common), []);
  const opfsImageNode = useMemo(
    () => OpfsImageNode.configure({ userId }),
    [userId],
  );

  const editorContainerRef = useRef<HTMLDivElement | null>(null);
  const {
    title,
    setTitle,
    subtitle,
    setSubtitle,
    showSubtitleInput,
    setShowSubtitleInput,
    wordCount,
    setWordCount,
    titleTimerRef,
    isTitleFocusedRef,
    isSubtitleFocusedRef,
  } = useStudioMetadata(note);
  const [slashState, setSlashState] = useState<{
    open: boolean;
    query: string;
    position: { top: number; left: number };
    range: { from: number; to: number } | null;
  }>({
    open: false,
    query: '',
    position: { top: 0, left: 0 },
    range: null,
  });
  const [mentionState, setMentionState] = useState<{
    open: boolean;
    query: string;
    position: { top: number; left: number };
    range: { from: number; to: number } | null;
  }>({
    open: false,
    query: '',
    position: { top: 0, left: 0 },
    range: null,
  });
  const [wikiState, setWikiState] = useState<{
    open: boolean;
    query: string;
    position: { top: number; left: number };
    range: { from: number; to: number } | null;
  }>({
    open: false,
    query: '',
    position: { top: 0, left: 0 },
    range: null,
  });
  const [aiState, setAiState] = useState<{
    open: boolean;
    position: { top: number; left: number };
    selectionText?: string;
    selectionRange?: { from: number; to: number } | null;
  }>({
    open: false,
    position: { top: 180, left: 160 },
    selectionText: undefined,
    selectionRange: null,
  });
  const [hasSpecialBlock, setHasSpecialBlock] = useState(false);
  const [supertagState, setSupertagState] = useState<{
    open: boolean;
    query: string;
    position: { top: number; left: number };
    range: { from: number; to: number } | null;
  }>({
    open: false,
    query: '',
    position: { top: 0, left: 0 },
    range: null,
  });

  const syncedBlockNode = useMemo(
    () => SyncedBlockNode.configure({ noteId: note.id }),
    [note.id],
  );
  const notetakerBlockNode = useMemo(
    () => NotetakerNode.configure({ noteId: note.id }),
    [note.id],
  );

  // A delayed body save must merge with the most recent page settings.
  const latestMetadata = useRef({ properties: note.properties, title });
  useLayoutEffect(() => {
    latestMetadata.current = { properties: note.properties, title };
  }, [note.properties, title]);

  const contentTimerRef = useRef<number | null>(null);
  const pendingContentSaveRef = useRef<(() => void) | null>(null);
  const pendingTitleSaveRef = useRef<(() => void) | null>(null);

  const [fileError, setFileError] = useState('');
  const referenceNode = useMemo(() => ReferenceNode.configure({ userId }), [userId]);

  async function attach(files: File[], preview: ImageDropPreview | null = null) {
    if (!editor?.isEditable || !files.length) return;
    const current = editor;
    let position = preview?.insertPos ?? current.state.selection.from;
    // Track edits while the user keeps writing during asynchronous storage.
    const track = ({ transaction }: { transaction: Transaction }) => {
      position = transaction.mapping.map(position, -1);
    };
    current.on('transaction', track);
    setFileError('');
    try {
      const results = await Promise.allSettled(files.map(async file => ({
        storageKey: await saveBlob(file, userId), file,
      })));
      if (current.isDestroyed || !current.isEditable) return;
      const failed = files.filter((_, i) => results[i]?.status === 'rejected');
      if (failed.length) setFileError('Could not save ' + failed.map(file => file.name).join(', '));
      const saved = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
      insertFilesWithPreview(current.view, saved, preview && {
        ...preview, insertPos: position,
        targetBlockPos: preview.targetBlockPos === undefined ? undefined : position,
      }, position);
    } catch {
      setFileError('Could not insert files. Please try again.');
    } finally {
      current.off('transaction', track);
    }
  }

  const editor: Editor | null = useEditor(
    {
      extensions: [
        StudioEditing,
        StarterKit.configure({
          undoRedo: false,
          link: { openOnClick: false, defaultProtocol: 'https', HTMLAttributes: { class: 'underline underline-offset-2 cursor-pointer break-all text-[var(--accent-text)]' } },
          codeBlock: false,
        }),
        Placeholder.configure({
          placeholder: 'Press Space for AI, or / for commands…',
        }),
        TaskList,
        AnimatedTaskItem.configure({
          nested: true,
        }),
        CodeBlockLowlight.configure({
          lowlight,
        }),
        Collaboration.configure({
          document: ydoc,
        }),
        CollaborationCaret.configure({
          provider: { awareness },
          user: cursorUser,
        }),
        MentionNode,
        WikiLinkNode,
        SupertagNode,
        opfsImageNode,
        referenceNode,
        FlowchartNode,
        Table.configure({ resizable: true, cellMinWidth: 88 }),
        TableRow,
        TableHeader,
        TableCell,
        CalloutNode,
        ToggleNode,
        TextColorMark,
        ColumnListNode,
        ColumnNode,
        syncedBlockNode,
        InlineMathNode,
        MathBlockNode,
        TableOfContentsNode,
        ActionButtonNode,
        notetakerBlockNode,
        SubpageCardNode,
      ],
      editorProps: {
        attributes: {
          class: `studio-writing aether-prosemirror min-h-[55vh] focus:outline-none ${
            note.properties.smallText ? 'aether-small-text' : ''
          }`,
        },
        clipboardTextSerializer: slice => {
          const parts: string[] = [];
          slice.content.forEach(node => parts.push(blockText(node)));
          return parts.join(slice.content.firstChild?.isInline ? '' : '\n');
        },
        handleKeyDown: (view, event) => {
          if (event.isComposing || view.composing) return false;
          // Formatting shortcuts must not bubble into the shell's lens navigation.
          if ((event.metaKey || event.ctrlKey) && (event.altKey || event.shiftKey) && /^Digit[0-9]$/.test(event.code)) {
            event.stopPropagation();
          }
          if (
            event.key === ' ' &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey &&
            !event.shiftKey
          ) {
            const { selection } = view.state;
            if (
              selection.empty &&
              selection.$from.depth === 1 &&
              selection.$from.parent.type.name === 'paragraph' &&
              selection.$from.parent.content.size === 0
            ) {
              event.preventDefault();
              const coords = view.coordsAtPos(selection.from);
              setAiState({
                open: true,
                position: {
                  top: Math.min(coords.bottom + 8, window.innerHeight - 280),
                  left: Math.min(Math.max(16, coords.left), window.innerWidth - 580),
                },
                selectionText: undefined,
                selectionRange: null,
              });
              return true;
            }
          }
          return false;
        },
        handlePaste: (view, event) => {
          if (pasteGrid(view, event)) return true;
          const files = Array.from(event.clipboardData?.files ?? []);
          if (files.length) {
            event.preventDefault();
            void attach(files);
            return true;
          }

          const text = event.clipboardData?.getData('text/plain')?.trim();
          if (!text) return false;
          const match = /^aether:\/\/synced\/([0-9a-f-]{36})$/i.exec(text);
          if (!match) return false;
          const syncedId = match[1];
          const syncedType = view.state.schema.nodes.syncedBlock;
          if (!syncedType) return false;
          const node = syncedType.create({ syncedId });
          view.dispatch(view.state.tr.replaceSelectionWith(node));
          return true;
        },
        handleDrop: (view, event) => {
          if (dropRafRef.current !== null) {
            window.cancelAnimationFrame(dropRafRef.current);
            dropRafRef.current = null;
          }
          const files = Array.from(event.dataTransfer?.files ?? []);
          if (files.length === 0) {
            dropPreviewRef.current = null;
            setDropPreview(null);
            return false;
          }
          event.preventDefault();
          event.stopPropagation();
          const finalPreview =
            dropPreviewRef.current ??
            computeImageDropPreview(view, event.clientX, event.clientY, files.length);
          dropPreviewRef.current = null;
          setDropPreview(null);
          void attach(files, finalPreview);
          return true;
        },
        handleDOMEvents: {
          dragover: (view, event) => {
            const hasFiles = event.dataTransfer?.types?.includes('Files');
            if (!hasFiles) return false;
            event.preventDefault();
            const clientX = event.clientX;
            const clientY = event.clientY;
            const fileCount = countDraggedFiles(event.dataTransfer);
            if (dropRafRef.current === null) {
              dropRafRef.current = window.requestAnimationFrame(() => {
                dropRafRef.current = null;
                const next = computeImageDropPreview(view, clientX, clientY, fileCount);
                dropPreviewRef.current = next;
                setDropPreview(next);
              });
            }
            return false;
          },
          dragleave: (view, event) => {
            const related = event.relatedTarget;
            if (related instanceof Node && view.dom.contains(related)) {
              return false;
            }
            if (dropRafRef.current !== null) {
              window.cancelAnimationFrame(dropRafRef.current);
              dropRafRef.current = null;
            }
            dropPreviewRef.current = null;
            setDropPreview(null);
            return false;
          },
          drop: () => {
            if (dropRafRef.current !== null) {
              window.cancelAnimationFrame(dropRafRef.current);
              dropRafRef.current = null;
            }
            dropPreviewRef.current = null;
            setDropPreview(null);
            return false;
          },
        },
      },
      onSelectionUpdate: ({ editor: activeEditor, transaction }) => {
        if (transaction.docChanged) return;
        const selection = activeEditor.state.selection;
        setSlashState(prev => prev.open && (!selection.empty || selection.from !== prev.range?.to)
          ? { ...prev, open: false, range: null } : prev);
        const dismiss = <T extends { open: boolean; range: { to: number } | null }>(prev: T) =>
          prev.open && (!selection.empty || selection.from !== prev.range?.to)
            ? { ...prev, open: false, range: null } : prev;
        setWikiState(dismiss);
        setMentionState(dismiss);
        setSupertagState(dismiss);
      },
      onUpdate: ({ editor: activeEditor }) => {
        // 1. Detect "/" slash command trigger at start of line or after space
        const { from } = activeEditor.state.selection;
        const { $from, empty } = activeEditor.state.selection;
        const textBefore = !activeEditor.isEditable || !activeEditor.isFocused || !empty || $from.parent.type.spec.code || activeEditor.isActive('code') ? '' : $from.parent.textBetween(
          Math.max(0, $from.parentOffset - 40),
          $from.parentOffset,
          '\n',
        );
        const match = /(?:^|[\s\n])\/([a-zA-Z0-9-]*)$/.exec(textBefore);

        if (match) {
          const query = match[1] ?? '';
          const slashStart = from - query.length - 1;
          const coords = activeEditor.view.coordsAtPos(from);
          setSlashState({
            open: true,
            query,
            position: {
              top: coords.bottom + 6,
              left: coords.left,
            },
            range: { from: slashStart, to: from },
          });
        } else {
          setSlashState((prev) => (prev.open ? { ...prev, open: false } : prev));
        }

        // 1b. Detect "@" mention trigger at start of line or after space
        const mentionMatch = /(?:^|[\s\n])@([a-zA-Z0-9_ ]{0,24})$/.exec(
          textBefore,
        );
        if (mentionMatch) {
          const query = mentionMatch[1] ?? '';
          const atStart = from - query.length - 1;
          const coords = activeEditor.view.coordsAtPos(from);
          setMentionState({
            open: true,
            query,
            position: {
              top: Math.min(coords.bottom + 8, window.innerHeight - 280),
              left: Math.min(coords.left, window.innerWidth - 280),
            },
            range: { from: atStart, to: from },
          });
        } else {
          setMentionState((prev) => (prev.open ? { ...prev, open: false } : prev));
        }

        // 1c. Detect "[[" wiki-link trigger
        const wikiMatch = /\[\[([^[\]\n]{0,32})$/.exec(textBefore);
        if (wikiMatch) {
          const query = wikiMatch[1] ?? '';
          const bracketStart = from - query.length - 2;
          const coords = activeEditor.view.coordsAtPos(from);
          setWikiState({
            open: true,
            query,
            position: {
              top: Math.min(coords.bottom + 8, window.innerHeight - 280),
              left: Math.min(coords.left, window.innerWidth - 300),
            },
            range: { from: bracketStart, to: from },
          });
        } else {
          setWikiState((prev) => (prev.open ? { ...prev, open: false } : prev));
        }

        // 1d. Detect "#" supertag trigger
        const supertagMatch = /(?:^|[\s\n])#([a-zA-Z0-9_-]{0,24})$/.exec(
          textBefore,
        );
        if (supertagMatch) {
          const query = supertagMatch[1] ?? '';
          const hashStart = from - query.length - 1;
          const coords = activeEditor.view.coordsAtPos(from);
          setSupertagState({
            open: true,
            query,
            position: {
              top: Math.min(coords.bottom + 8, window.innerHeight - 280),
              left: Math.min(coords.left, window.innerWidth - 280),
            },
            range: { from: hashStart, to: from },
          });
        } else {
          setSupertagState((prev) => (prev.open ? { ...prev, open: false } : prev));
        }

        // 2. Debounced 500ms plain-text extraction -> SQLite objects.content + wordCount
        const plainText = activeEditor.getText({ blockSeparator: '\n' }).trim();
        const words = plainText ? plainText.split(/\s+/).filter(Boolean).length : 0;
        setWordCount(words);
        setHasSpecialBlock(activeEditor.state.doc.childCount > 1 || (activeEditor.state.doc.firstChild?.isAtom ?? false));

        if (contentTimerRef.current !== null) {
          window.clearTimeout(contentTimerRef.current);
        }
        pendingContentSaveRef.current = () => {
          void updateObject({
            id: note.id,
            type: 'note',
            content: plainText.slice(0, 280),
            properties: {
              ...latestMetadata.current.properties,
              wordCount: words,
            },
          });
          void indexSearchableObject({
            db,
            objectId: note.id,
            objectType: 'note',
            title: latestMetadata.current.title.trim() || note.title,
            plainBody: plainText,
            accessToken: session?.access_token,
          });
        };
        contentTimerRef.current = window.setTimeout(() => {
          contentTimerRef.current = null;
          const save = pendingContentSaveRef.current;
          pendingContentSaveRef.current = null;
          save?.();
        }, 500);
      },
    },
    [
      note.id,
      ydoc,
      awareness,
      cursorUser,
      lowlight,
      opfsImageNode,
      referenceNode,
      syncedBlockNode,
      notetakerBlockNode,
    ],
  );

  const locked = !!note.properties.locked;
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(!locked, false);
    if (locked) {
      setSlashState(prev => ({ ...prev, open: false }));
      setMentionState(prev => ({ ...prev, open: false }));
      setWikiState(prev => ({ ...prev, open: false }));
      setSupertagState(prev => ({ ...prev, open: false }));
      setAiState(prev => ({ ...prev, open: false }));
    }
  }, [editor, locked]);

  // Seed initial content when promoted from The Shelf if Y.Doc is empty
  useEffect(() => {
    if (!editor || !idbSynced) return;
    setHasSpecialBlock(
      editor.state.doc.childCount > 1 ||
        (editor.state.doc.firstChild?.isAtom ?? false),
    );
    if (!initialContentSeed) return;
    const isEmpty = editor.isEmpty;
    if (isEmpty) {
      editor.chain().setMeta('studioSeed', true).setMeta('addToHistory', false).setContent(initialContentSeed).run();
    }
    onConsumeSeed?.();
  }, [editor, idbSynced, initialContentSeed, onConsumeSeed]);

  useEffect(() => {
    const handleInsertNotetakerEvent = () => {
      if (!editor?.isEditable) return;
      editor
        .chain()
        .focus()
        .insertNotetakerBlock({
          meetingTitle: title.trim() || 'Meeting Notes',
          autoStart: true,
        })
        .run();
    };
    const handleInsertAiTextEvent = (event: Event) => {
      if (!editor?.isEditable) return;
      const detail = (event as CustomEvent<{ text?: string }>).detail;
      if (!detail?.text) return;
      const paragraphs = detail.text
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => ({
          type: 'paragraph',
          content: [{ type: 'text', text: line }],
        }));
      if (paragraphs.length > 0) {
        editor.chain().focus().insertContent(paragraphs).run();
      }
    };

    window.addEventListener(
      'aether-insert-notetaker',
      handleInsertNotetakerEvent,
    );
    window.addEventListener('aether-insert-ai-text', handleInsertAiTextEvent);
    return () => {
      window.removeEventListener(
        'aether-insert-notetaker',
        handleInsertNotetakerEvent,
      );
      window.removeEventListener(
        'aether-insert-ai-text',
        handleInsertAiTextEvent,
      );
    };
  }, [editor, title]);

  useEffect(
    () => () => {
      if (contentTimerRef.current !== null) {
        window.clearTimeout(contentTimerRef.current);
        contentTimerRef.current = null;
      }
      const saveContent = pendingContentSaveRef.current;
      pendingContentSaveRef.current = null;
      saveContent?.();

      if (titleTimerRef.current !== null) {
        window.clearTimeout(titleTimerRef.current);
        titleTimerRef.current = null;
      }
      const saveTitle = pendingTitleSaveRef.current;
      pendingTitleSaveRef.current = null;
      saveTitle?.();
    },
    [note.id, titleTimerRef],
  );

  const insertPersonMention = async (person: TypedAetherObject<'person'>) => {
    if (!editor || !mentionState.range) return;
    const { from, to } = mentionState.range;

    editor
      .chain()
      .focus()
      .deleteRange({ from, to })
      .insertContent([
        {
          type: 'mention',
          attrs: { id: person.id, label: person.title },
        },
        { type: 'text', text: ' ' },
      ])
      .run();

    setMentionState((prev) => ({ ...prev, open: false, range: null }));

    const mentionedAt = new Date().toISOString();
    const snippet = editor.getText({ blockSeparator: ' ' }).trim().slice(0, 140);
    const existingMention = outgoingEdges.find(
      (edge) =>
        edge.relation_type === 'mentions' && edge.target_id === person.id,
    );

    if (existingMention) {
      await updateEdgeMetadata(existingMention.id, 'mentions', {
        contextSnippet: snippet || undefined,
        mentionedAt,
      });
    } else {
      await createEdge({
        sourceId: note.id,
        targetId: person.id,
        relationType: 'mentions',
        metadata: {
          contextSnippet: snippet || undefined,
          mentionedAt,
        },
      });
    }

    const prevLast = person.properties.lastContactedAt;
    if (!prevLast || Date.parse(mentionedAt) > Date.parse(prevLast)) {
      await updateObject({
        id: person.id,
        type: 'person',
        properties: {
          ...person.properties,
          lastContactedAt: mentionedAt,
        },
      });
    }
  };

  const handleCreateAndMentionPerson = async (name: string) => {
    const created = await createObject({
      type: 'person',
      title: name,
      content: '',
      properties: {
        cadenceDays: 30,
        tags: [],
        lastContactedAt: new Date().toISOString(),
      },
    });
    await insertPersonMention(created);
  };

  const upsertReferenceEdge = useCallback(
    async (targetId: string, snippet: string) => {
      const linkedAt = new Date().toISOString();
      const existingRef = outgoingEdges.find(
        (edge) =>
          edge.relation_type === 'references' && edge.target_id === targetId,
      );

      if (existingRef) {
        await updateEdgeMetadata(existingRef.id, 'references', {
          contextSnippet: snippet || undefined,
          linkedAt,
        });
      } else {
        await createEdge({
          sourceId: note.id,
          targetId,
          relationType: 'references',
          metadata: {
            contextSnippet: snippet || undefined,
            linkedAt,
          },
        });
      }
    },
    [outgoingEdges, note.id, updateEdgeMetadata, createEdge],
  );

  const insertWikiLinkObject = async (target: TypedAetherObject) => {
    if (!editor || !wikiState.range) return;
    const { from, to } = wikiState.range;
    const label = target.title || 'Untitled';

    editor
      .chain()
      .focus()
      .deleteRange({ from, to })
      .insertContent([
        {
          type: 'wikilink',
          attrs: { id: target.id, label },
        },
        { type: 'text', text: ' ' },
      ])
      .run();

    setWikiState((prev) => ({ ...prev, open: false, range: null }));

    const snippet = editor.getText({ blockSeparator: ' ' }).trim().slice(0, 140);
    await upsertReferenceEdge(target.id, snippet);
  };

  useImperativeHandle(
    editorHandleRef,
    () => ({
      insertQuote: (quote: string, sourceTitle: string) => {
        if (!editor?.isEditable) return;
        editor
          .chain()
          .focus()
          .insertContent({
            type: 'blockquote',
            content: [
              {
                type: 'paragraph',
                content: [
                  {
                    type: 'text',
                    text: `“${quote}” — ${sourceTitle}`,
                  },
                ],
              },
            ],
          })
          .run();
      },
      insertWikiLink: (targetId: string, targetTitle: string) => {
        if (!editor?.isEditable) return;
        editor
          .chain()
          .focus()
          .insertContent([
            {
              type: 'wikilink',
              attrs: { id: targetId, label: targetTitle || 'Untitled' },
            },
            { type: 'text', text: ' ' },
          ])
          .run();
        const snippet = editor
          .getText({ blockSeparator: ' ' })
          .trim()
          .slice(0, 140);
        void upsertReferenceEdge(targetId, snippet);
      },
    }),
    [editor, upsertReferenceEdge],
  );

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    if (titleTimerRef.current !== null) {
      window.clearTimeout(titleTimerRef.current);
    }
    pendingTitleSaveRef.current = () => {
      const resolvedTitle = nextTitle.trim();
      void updateObject({
        id: note.id,
        type: 'note',
        title: resolvedTitle,
      });
      const plainText = editor?.getText({ blockSeparator: '\n' }).trim() ?? '';
      void indexSearchableObject({
        db,
        objectId: note.id,
        objectType: 'note',
        title: resolvedTitle || 'Untitled',
        plainBody: plainText,
        accessToken: session?.access_token,
      });
    };
    titleTimerRef.current = window.setTimeout(() => {
      titleTimerRef.current = null;
      const save = pendingTitleSaveRef.current;
      pendingTitleSaveRef.current = null;
      save?.();
    }, 250);
  };

  const handleCreateSubpage = useCallback(async () => {
    if (!editor) return;
    const child = await createObject({
      type: 'note',
      title: 'Untitled Subpage',
      properties: {
        parentId: note.id,
      },
    });
    editor.chain().focus().insertSubpageCard(child.id).run();
  }, [createObject, editor, note.id]);

  const insertSupertagPill = useCallback(
    async (tag: Supertag) => {
      if (!editor || !supertagState.range) return;
      const { from, to } = supertagState.range;
      editor
        .chain()
        .focus()
        .deleteRange({ from, to })
        .insertContent([
          {
            type: 'supertag',
            attrs: {
              id: tag.id,
              name: tag.name,
              icon: tag.icon,
              color: tag.color,
            },
          },
          { type: 'text', text: ' ' },
        ])
        .run();
      setSupertagState((prev) => ({ ...prev, open: false, range: null }));
      await attachSupertagToObject(note.id, tag.id);
    },
    [attachSupertagToObject, editor, note.id, supertagState.range],
  );

  const handleCreateAndAttachSupertag = useCallback(
    async (name: string) => {
      const created = await createSupertag({ name });
      await insertSupertagPill(created);
    },
    [createSupertag, insertSupertagPill],
  );

  const handleCreateSyncedBlock = useCallback(async () => {
    if (!editor) return;
    const syncedObj = await createObject({
      type: 'synced_block',
      title: `Synced Block (${title.trim() || 'Untitled'})`,
      properties: {
        originNoteId: note.id,
        linkedNoteIds: [note.id],
      },
    });
    editor.chain().focus().insertSyncedBlock(syncedObj.id).run();
  }, [createObject, editor, note.id, title]);

  const handleOpenAiAtCursor = useCallback(() => {
    if (!editor) return;
    const { from } = editor.state.selection;
    const coords = editor.view.coordsAtPos(from);
    setAiState({
      open: true,
      position: {
        top: Math.min(coords.bottom + 8, window.innerHeight - 280),
        left: Math.min(Math.max(16, coords.left), window.innerWidth - 580),
      },
      selectionText: undefined,
      selectionRange: null,
    });
  }, [editor]);

  const handleInsertNotetaker = useCallback(
    (autoStart = false) => {
      if (!editor) return;
      editor
        .chain()
        .focus()
        .insertNotetakerBlock({
          meetingTitle: title.trim() || 'Meeting Notes',
          autoStart,
        })
        .run();
    },
    [editor, title],
  );

  const handleOpenSelectionAi = useCallback(
    (
      _action: StudioAiAction,
      _prompt: string,
      selection: string,
      range: { from: number; to: number },
      position: { top: number; left: number },
    ) => {
      setAiState({
        open: true,
        position,
        selectionText: selection,
        selectionRange: range,
      });
    },
    [],
  );

  const noteFontFamily =
    note.properties.font === 'serif'
      ? 'var(--notion-font-serif)'
      : note.properties.font === 'mono'
        ? 'var(--notion-font-mono)'
        : 'var(--notion-font-sans)';

  const handleUpdateProperties = (
    patch: Partial<TypedAetherObject<'note'>['properties']>,
  ) => {
    void updateObject({
      id: note.id,
      type: 'note',
      properties: {
        ...note.properties,
        ...patch,
      },
    });
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chooseFiles = (allFiles = false) => {
    const input = fileInputRef.current;
    if (!input) return;
    input.accept = allFiles ? '' : 'image/*';
    input.click();
  };

  return (
    <div
      ref={editorContainerRef}
      style={{ fontFamily: noteFontFamily }}
      className="relative flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-[var(--aether-bg-canvas)] [scrollbar-gutter:stable]"
    >
      {locked && <div className="sticky top-0 z-20 bg-[var(--bg-elevated)] px-4 py-2 text-center text-xs text-[var(--text-secondary)]">Page locked · Unlock in Customize to edit</div>}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = '';
          void attach(files);
        }}
      />
      {fileError && <div role="alert" className="sticky top-0 z-20 bg-[var(--bg-elevated)] p-3 text-sm">
        {fileError} <button onClick={() => setFileError('')}>Dismiss</button>
      </div>}
      <PageCover
        coverId={note.properties.cover}
        onChangeCover={(coverId) => handleUpdateProperties({ cover: coverId })}
        onRemoveCover={() => handleUpdateProperties({ cover: undefined })}
      />

      {(() => {
        const widthTier =
          note.properties.pageWidth ??
          (note.properties.fullWidth ? 'full' : 'standard');
        const resolvedWidth =
          widthTier === 'full'
            ? '100%'
            : widthTier === 'wide'
              ? 'min(100%, 1040px)'
              : 'min(100%, 740px)';
        return (
      <div
        style={{ width: resolvedWidth }}
        className={`relative mx-auto flex flex-1 flex-col py-8 transition-[width,padding] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          widthTier === 'full'
            ? 'px-6 sm:px-12 lg:px-16'
            : 'px-6 sm:px-12'
        }`}
      >
        {((idbSynced && syncState !== 'local') || activePeerCount > 1) && (
          <div className="mb-3 flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
            <div className="flex items-center gap-2.5">
              {idbSynced && syncState !== 'local' && (
                <Badge tone={CRDT_BADGE_MAP[syncState].tone}>
                  {CRDT_BADGE_MAP[syncState].label}
                </Badge>
              )}
              {activePeerCount > 1 && (
                <Badge tone="accent">{activePeerCount} devices</Badge>
              )}
            </div>
          </div>
        )}

        {!hideHeaderTitle && (
          <div className="group/pageheader">
            <PageChromeHeader
              icon={note.properties.icon}
              cover={note.properties.cover}
              subtitle={note.properties.subtitle}
              showSubtitleInput={showSubtitleInput}
              onSelectIcon={(icon) => handleUpdateProperties({ icon })}
              onAddDefaultCover={() =>
                handleUpdateProperties({
                  cover: CURATED_COVERS[0]?.id ?? 'warm-ember',
                })
              }
              onToggleSubtitle={() => setShowSubtitleInput(true)}
            />

            <input
              type="text"
              readOnly={locked}
              autoFocus={!locked && !title && wordCount === 0}
              value={title}
              onFocus={() => {
                isTitleFocusedRef.current = true;
              }}
              onBlur={() => {
                isTitleFocusedRef.current = false;
              }}
              onChange={(e) => handleTitleChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === 'ArrowDown') {
                  e.preventDefault();
                  editor?.commands.focus('start');
                }
              }}
              placeholder="Untitled"
              aria-label="Note title"
              className="notion-doc-title mb-2 w-full bg-transparent placeholder:text-[var(--text-placeholder)] focus:outline-none"
            />

            {(showSubtitleInput || subtitle) && (
              <input
                type="text"
                readOnly={locked}
                value={subtitle}
                onFocus={() => {
                  isSubtitleFocusedRef.current = true;
                }}
                onBlur={() => {
                  isSubtitleFocusedRef.current = false;
                }}
                onChange={(e) => {
                  const next = e.target.value;
                  setSubtitle(next);
                  handleUpdateProperties({ subtitle: next || undefined });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    editor?.commands.focus('start');
                  }
                }}
                placeholder="Add a description…"
                aria-label="Page description"
                className="mb-3 w-full bg-transparent text-[15px] text-[var(--text-secondary)] placeholder:text-[var(--text-placeholder)] focus:outline-none"
              />
            )}
          </div>
        )}

        <SupertagPropertyStrip objectId={note.id} />

        <div className="relative mt-2 flex min-w-0 flex-1 flex-col">
          {editor && (
            <>
              {!locked && isActive && <>
              <BlockGutterOverlay
                editor={editor}
                containerRef={editorContainerRef}
              />
              <TableBubbleToolbar editor={editor} />
              </>}
              <EditorContent editor={editor} className="min-w-0" />
              {dropPreview &&
                createPortal(
                  dropPreview.placement === 'append' ? (
                    <div
                      aria-hidden="true"
                      style={{
                        top: dropPreview.rect.top,
                        left: dropPreview.rect.left,
                        width: dropPreview.rect.width,
                        height: dropPreview.rect.height,
                      }}
                      className="pointer-events-none fixed z-[85] flex items-center justify-center rounded-[12px] border-[1.5px] border-dashed border-[#2383E2] bg-[#2383E2]/[0.06]"
                    >
                      <span className="rounded-full bg-[#2383E2] px-2.5 py-1 text-[11px] font-medium text-white shadow-sm">
                        {dropPreview.fileCount >= 2 && dropPreview.fileCount <= 4
                          ? `Drop ${dropPreview.fileCount} files here`
                          : 'Drop files here'}
                      </span>
                    </div>
                  ) : dropPreview.placement === 'left' ||
                    dropPreview.placement === 'right' ? (
                    <div
                      aria-hidden="true"
                      style={{
                        top: dropPreview.rect.top,
                        left: dropPreview.rect.left,
                        width: dropPreview.rect.width,
                        height: dropPreview.rect.height,
                      }}
                      className="pointer-events-none fixed z-[85] rounded-full bg-[#2383E2]"
                    >
                      <span
                        className={`absolute top-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-[#2383E2] px-2 py-0.5 text-[10px] font-medium text-white shadow-sm ${
                          dropPreview.placement === 'left' ? 'right-2' : 'left-2'
                        }`}
                      >
                        Place beside
                      </span>
                    </div>
                  ) : (
                    <div
                      aria-hidden="true"
                      style={{
                        top: dropPreview.rect.top,
                        left: dropPreview.rect.left,
                        width: dropPreview.rect.width,
                      }}
                      className="pointer-events-none fixed z-[85] h-[2px] rounded-full bg-[#2383E2]"
                    >
                      <span className="absolute -top-[3px] -left-1 h-2 w-2 rounded-full bg-[#2383E2]" />
                      <span className="absolute -top-3 right-0 rounded-full bg-[#2383E2] px-2 py-0.5 text-[10px] font-medium text-white shadow-sm">
                        {dropPreview.fileCount >= 2 && dropPreview.fileCount <= 4
                          ? `${dropPreview.fileCount} files`
                          : 'Drop here'}
                      </span>
                    </div>
                  ),
                  document.body,
                )}
            <SlashCommandMenu
              editor={editor}
              open={slashState.open}
              query={slashState.query}
              position={slashState.position}
              range={slashState.range}
              onCreateSyncedBlock={handleCreateSyncedBlock}
              onCreateSubpage={handleCreateSubpage}
              onOpenAi={handleOpenAiAtCursor}
              onInsertNotetaker={() => handleInsertNotetaker(false)}
              onInsertImage={chooseFiles}
              onUpdateNoteStyle={(patch) => handleUpdateProperties(patch)}
              onToggleFullWidth={() => {
                const nextFull = !note.properties.fullWidth;
                handleUpdateProperties({
                  fullWidth: nextFull,
                  pageWidth: nextFull ? 'full' : 'standard',
                });
              }}
              onToggleSmallText={() =>
                handleUpdateProperties({ smallText: !note.properties.smallText })
              }
              onAddCover={() =>
                handleUpdateProperties({
                  cover: CURATED_COVERS[0]?.id ?? 'warm-ember',
                })
              }
              onClose={() =>
                setSlashState((prev) => ({ ...prev, open: false, range: null }))
              }
            />
            <SupertagPopover
              open={supertagState.open}
              query={supertagState.query}
              position={supertagState.position}
              onSelectSupertag={(tag) => {
                void insertSupertagPill(tag);
              }}
              onCreateSupertag={handleCreateAndAttachSupertag}
              onClose={() =>
                setSupertagState((prev) => ({ ...prev, open: false, range: null }))
              }
            />
            {isActive && <StudioLinks editor={editor} locked={locked} />}
            {isActive && !locked && (
              <>
                <SelectionAiToolbar
                  editor={editor}
                  pageTitle={title.trim() || note.title}
                  onOpenAiWithResult={handleOpenSelectionAi}
                />
                <InlineAiBar
                  open={aiState.open}
                  editor={editor}
                  pageTitle={title.trim() || note.title}
                  position={aiState.position}
                  selectionText={aiState.selectionText}
                  selectionRange={aiState.selectionRange}
                  onClose={() => setAiState((prev) => ({ ...prev, open: false }))}
                />
                <BlankPageStarterBar
                  visible={wordCount === 0 && !hasSpecialBlock && !aiState.open}
                  editor={editor}
                  onStartTranscribing={() => handleInsertNotetaker(true)}
                  onAskAi={handleOpenAiAtCursor}
                  onAttach={() => chooseFiles(true)}
                />
                <PageOutlinePill editor={editor} wordCount={wordCount} />
              </>
            )}
            <MentionPopover
              open={mentionState.open}
              query={mentionState.query}
              position={mentionState.position}
              onSelectPerson={(person) => {
                void insertPersonMention(person);
              }}
              onCreatePerson={(name) => {
                void handleCreateAndMentionPerson(name);
              }}
              onClose={() =>
                setMentionState((prev) => ({ ...prev, open: false, range: null }))
              }
            />
            <WikiLinkPopover
              open={wikiState.open}
              activeNoteId={note.id}
              query={wikiState.query}
              position={wikiState.position}
              onSelectObject={(target) => {
                void insertWikiLinkObject(target);
              }}
              onClose={() =>
                setWikiState((prev) => ({ ...prev, open: false, range: null }))
              }
            />
            </>
          )}
        </div>
      </div>
      );
      })()}
    </div>
  );
}
