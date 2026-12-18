import { useEffect, useRef } from 'react';

export function useReaderScroll(onProgress: (percentage: number) => void) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  const handleScroll = () => {
    const element = containerRef.current;
    if (!element) return;
    const maxScroll = Math.max(1, element.scrollHeight - element.clientHeight);
    const percentage = Math.min(
      100,
      Math.max(0, Math.round((element.scrollTop / maxScroll) * 100)),
    );
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => onProgress(percentage), 500);
  };

  return { containerRef, handleScroll };
}
