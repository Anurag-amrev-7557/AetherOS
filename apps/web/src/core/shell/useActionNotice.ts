import { useCallback, useEffect, useState } from 'react';

export interface ActionNotice {
  message: string;
  ctaLabel?: string;
  onCta?: () => void;
}

export function useActionNotice() {
  const [notice, setNotice] = useState<ActionNotice | null>(null);
  const notify = useCallback(
    (message: string, ctaLabel?: string, onCta?: () => void) => {
      setNotice({ message, ctaLabel, onCta });
    },
    [],
  );

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(
      () => setNotice(null),
      notice.ctaLabel ? 5000 : 2600,
    );
    return () => window.clearTimeout(timeout);
  }, [notice]);

  return { notice, setNotice, notify };
}
