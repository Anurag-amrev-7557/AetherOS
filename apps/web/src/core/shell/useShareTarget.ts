import { useEffect, useRef } from 'react';
import type { LensId } from '@aether/shared';

export interface SharePayload {
  title: string;
  content: string;
  properties: {
    kind: 'text' | 'link' | 'code' | 'image';
    [key: string]: unknown;
  };
}

export interface ShareTargetOptions {
  isReady: boolean;
  classifyPayload: (payload: string) => SharePayload;
  createShelfItem: (payload: SharePayload) => Promise<unknown>;
  onCaptured: (message: string) => void;
  onSelectLens: (lens: LensId) => void;
}

export function useShareTarget(options: ShareTargetOptions): void {
  const latest = useRef(options);
  latest.current = options;
  useEffect(() => {
    if (!latest.current.isReady) return;
    const params = new URLSearchParams(window.location.search);
    const payload = [
      params.get('share_url'),
      params.get('share_text'),
      params.get('share_title'),
    ]
      .filter((value): value is string => Boolean(value?.trim()))
      .join('\n');
    if (!payload) return;

    const cleanUrl = new URL(window.location.href);
    cleanUrl.searchParams.delete('share_url');
    cleanUrl.searchParams.delete('share_text');
    cleanUrl.searchParams.delete('share_title');
    window.history.replaceState(
      window.history.state,
      '',
      `${cleanUrl.pathname}${cleanUrl.search}${cleanUrl.hash}`,
    );
    const classified = latest.current.classifyPayload(payload);
    void latest.current.createShelfItem({
      title: classified.title,
      content: classified.content,
      properties: classified.properties,
    }).then(() => {
      latest.current.onSelectLens('shelf');
      latest.current.onCaptured(`Captured shared ${classified.properties.kind} to Shelf`);
    });
  }, [options.isReady]);
}
