import { useEffect, useRef, useState } from 'react';
import type { TypedAetherObject } from '@aether/shared';

export function useStudioMetadata(note: TypedAetherObject<'note'>) {
  const [title, setTitle] = useState(note.title);
  const [subtitle, setSubtitle] = useState(note.properties.subtitle ?? '');
  const [showSubtitleInput, setShowSubtitleInput] = useState(
    Boolean(note.properties.subtitle),
  );
  const [wordCount, setWordCount] = useState(note.properties.wordCount ?? 0);
  const titleTimerRef = useRef<number | null>(null);
  const isTitleFocusedRef = useRef(false);
  const isSubtitleFocusedRef = useRef(false);
  const prevNoteIdRef = useRef(note.id);

  useEffect(() => {
    const noteSwitched = prevNoteIdRef.current !== note.id;
    prevNoteIdRef.current = note.id;

    if (noteSwitched) {
      setTitle(note.title);
      setSubtitle(note.properties.subtitle ?? '');
      setShowSubtitleInput(Boolean(note.properties.subtitle));
      setWordCount(note.properties.wordCount ?? 0);
      return;
    }

    if (!isTitleFocusedRef.current && titleTimerRef.current === null) {
      setTitle(note.title);
    }
    if (!isSubtitleFocusedRef.current) {
      setSubtitle(note.properties.subtitle ?? '');
      setShowSubtitleInput(Boolean(note.properties.subtitle));
    }
    setWordCount(note.properties.wordCount ?? 0);
  }, [note.id, note.title, note.properties.subtitle, note.properties.wordCount]);

  return {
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
  };
}
