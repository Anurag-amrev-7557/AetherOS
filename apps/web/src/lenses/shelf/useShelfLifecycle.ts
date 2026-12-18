import { useEffect, useState } from 'react';
import { useDatabase, useObjectMutations, useObjects } from '@/core/db';
import { classifyImagePayload, classifyTextPayload } from './classifier';

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (target.isContentEditable || target.closest('[contenteditable="true"]')) {
    return true;
  }
  return false;
}

export interface UseShelfLifecycleOptions {
  onCaptured: (message: string) => void;
  onDropImportFiles?: (files: File[]) => void;
}

export function useShelfLifecycle({
  onCaptured,
  onDropImportFiles,
}: UseShelfLifecycleOptions): {
  isDraggingOver: boolean;
} {
  const { isReady, userId } = useDatabase();
  const { data: activeShelfItems } = useObjects('shelf_item', {
    includeArchived: false,
  });
  const { createObject, updateObject } = useObjectMutations();
  const [isDraggingOver, setIsDraggingOver] = useState(false);

  // 1. 48-hour auto-expiry sweep on boot and every 60 seconds
  useEffect(() => {
    if (!isReady) return;

    const runSweep = async () => {
      const nowMs = Date.now();
      for (const item of activeShelfItems) {
        if (item.pinned || item.archived) continue;
        const expiresAt = item.properties.expiresAt;
        if (!expiresAt) continue;
        if (Date.parse(expiresAt) <= nowMs) {
          await updateObject({
            id: item.id,
            type: 'shelf_item',
            archived: true,
          });
        }
      }
    };

    void runSweep();
    const timer = window.setInterval(() => {
      void runSweep();
    }, 60_000);

    return () => window.clearInterval(timer);
  }, [isReady, activeShelfItems, updateObject]);

  // 2. Global paste listener when focus is outside inputs/contenteditable
  useEffect(() => {
    if (!isReady) return;

    const handlePaste = async (event: ClipboardEvent) => {
      if (isEditableElement(event.target) || isEditableElement(document.activeElement)) {
        return;
      }

      const clipboard = event.clipboardData;
      if (!clipboard) return;

      const items = Array.from(clipboard.items);
      const imageItem = items.find((item) => item.type.startsWith('image/'));

      if (imageItem) {
        const blob = imageItem.getAsFile();
        if (!blob) return;
        event.preventDefault();
        const classified = await classifyImagePayload(blob, undefined, userId);
        await createObject({
          type: 'shelf_item',
          title: classified.title,
          content: classified.content,
          properties: classified.properties,
        });
        onCaptured(`Captured image "${classified.title}" to Shelf`);
        return;
      }

      const text = clipboard.getData('text/plain');
      if (text && text.trim().length > 0) {
        event.preventDefault();
        const classified = classifyTextPayload(text);
        await createObject({
          type: 'shelf_item',
          title: classified.title,
          content: classified.content,
          properties: classified.properties,
        });
        onCaptured(`Captured ${classified.properties.kind} to Shelf`);
      }
    };

    const listener = (event: ClipboardEvent) => {
      void handlePaste(event);
    };

    window.addEventListener('paste', listener);
    return () => window.removeEventListener('paste', listener);
  }, [isReady, userId, createObject, onCaptured, onDropImportFiles]);

  // 3. Full-window drag-and-drop overlay & capture
  useEffect(() => {
    if (!isReady) return;

    let dragDepth = 0;

    const isInsideEditor = (target: EventTarget | null): boolean =>
      target instanceof HTMLElement &&
      Boolean(
        target.closest('.aether-prosemirror, .ProseMirror, [contenteditable="true"]'),
      );

    const hasExternalPayload = (dt: DataTransfer): boolean =>
      Array.from(dt.types).some((t) => t === 'Files' || t === 'text/uri-list');

    const handleDragEnter = (event: DragEvent) => {
      if (!event.dataTransfer || !hasExternalPayload(event.dataTransfer)) return;
      if (isInsideEditor(event.target)) {
        dragDepth = 0;
        setIsDraggingOver(false);
        return;
      }
      event.preventDefault();
      dragDepth += 1;
      setIsDraggingOver(true);
    };

    const handleDragOver = (event: DragEvent) => {
      if (!event.dataTransfer || !hasExternalPayload(event.dataTransfer)) return;
      if (isInsideEditor(event.target)) {
        if (dragDepth > 0) {
          dragDepth = 0;
          setIsDraggingOver(false);
        }
        return;
      }
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    };

    const handleDragLeave = (event: DragEvent) => {
      if (isInsideEditor(event.target)) return;
      event.preventDefault();
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) {
        setIsDraggingOver(false);
      }
    };

    const handleDrop = async (event: DragEvent) => {
      dragDepth = 0;
      setIsDraggingOver(false);
      if (event.defaultPrevented || isInsideEditor(event.target)) return;
      event.preventDefault();

      const dt = event.dataTransfer;
      if (!dt) return;

      const files = Array.from(dt.files);
      const importableFiles = files.filter((file) =>
        /\.(md|markdown|zip)$/i.test(file.name),
      );
      if (importableFiles.length > 0 && onDropImportFiles) {
        onDropImportFiles(importableFiles);
        return;
      }

      const imageFile = files.find((file) => file.type.startsWith('image/'));
      if (imageFile) {
        const classified = await classifyImagePayload(
          imageFile,
          imageFile.name,
          userId,
        );
        await createObject({
          type: 'shelf_item',
          title: classified.title,
          content: classified.content,
          properties: classified.properties,
        });
        onCaptured(`Dropped image "${classified.title}" onto Shelf`);
        return;
      }

      const uriOrText =
        dt.getData('text/uri-list') || dt.getData('text/plain');
      if (uriOrText && uriOrText.trim().length > 0) {
        const classified = classifyTextPayload(uriOrText);
        await createObject({
          type: 'shelf_item',
          title: classified.title,
          content: classified.content,
          properties: classified.properties,
        });
        onCaptured(`Dropped ${classified.properties.kind} onto Shelf`);
      }
    };

    const dropListener = (event: DragEvent) => {
      void handleDrop(event);
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('drop', dropListener);

    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('drop', dropListener);
    };
  }, [isReady, userId, createObject, onCaptured, onDropImportFiles]);

  return { isDraggingOver };
}
