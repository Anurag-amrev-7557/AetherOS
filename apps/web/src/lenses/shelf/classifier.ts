import type { ShelfItemProperties } from '@aether/shared';
import { saveBlob } from '@/core/storage';

export type DetectedCodeLanguage =
  | 'typescript'
  | 'python'
  | 'sql'
  | 'json'
  | 'bash'
  | 'plaintext';

export interface ClassifiedShelfPayload {
  title: string;
  content: string;
  properties: ShelfItemProperties;
}

const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;

export function createFortyEightHourExpiry(): string {
  return new Date(Date.now() + FORTY_EIGHT_HOURS_MS).toISOString();
}

export function detectCodeLanguage(text: string): DetectedCodeLanguage {
  const trimmed = text.trim();

  if (
    (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
    (trimmed.startsWith('[') && trimmed.endsWith(']'))
  ) {
    try {
      JSON.parse(trimmed);
      return 'json';
    } catch {
      // Not valid JSON, continue heuristics
    }
  }

  if (/^\s*(SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE)\b/im.test(trimmed)) {
    return 'sql';
  }

  if (/^\s*(def\s+\w+|class\s+\w+.*:|from\s+\w+\s+import|import\s+\w+|if\s+__name__\s*==)/m.test(trimmed)) {
    return 'python';
  }

  if (/^#!\/bin\/(bash|sh|zsh)|^\s*(npm|pnpm|yarn|curl|git|docker|cd|ls|export)\s+/m.test(trimmed)) {
    return 'bash';
  }

  if (
    /\b(const|let|interface|type|export|import|function|async|await|return)\b/.test(trimmed) ||
    /=>/.test(trimmed)
  ) {
    return 'typescript';
  }

  return 'plaintext';
}

function isLikelyCode(text: string): boolean {
  const lines = text.split(/\r?\n/);
  if (lines.length < 2) {
    return false;
  }

  let signals = 0;
  if (/[{};]/.test(text)) signals += 1;
  if (/=>|\b(const|let|function|import|export|def|class|SELECT|CREATE TABLE)\b|^#!\//m.test(text)) {
    signals += 2;
  }
  if (lines.some((line) => /^\s{2,}\S/.test(line))) {
    signals += 1;
  }
  if (/^\s*(\/\/|#|\/\*|--)\s*/m.test(text)) {
    signals += 1;
  }

  return signals >= 2;
}

function parseSingleLineHttpUrl(text: string): URL | null {
  const trimmed = text.trim();
  if (trimmed.includes('\n') || trimmed.includes('\r') || /\s/.test(trimmed)) {
    return null;
  }
  if (!/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  try {
    return new URL(trimmed);
  } catch {
    return null;
  }
}

export function classifyTextPayload(rawText: string): ClassifiedShelfPayload {
  const trimmed = rawText.trim();
  const expiresAt = createFortyEightHourExpiry();

  const parsedUrl = parseSingleLineHttpUrl(trimmed);
  if (parsedUrl) {
    const cleanHostname = parsedUrl.hostname.replace(/^www\./, '');
    return {
      title: cleanHostname,
      content: parsedUrl.toString(),
      properties: {
        kind: 'link',
        expiresAt,
      },
    };
  }

  if (isLikelyCode(rawText)) {
    const language = detectCodeLanguage(rawText);
    const firstNonEmptyLine =
      rawText
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.length > 0) ?? 'Code Snippet';

    return {
      title: firstNonEmptyLine.slice(0, 64),
      content: rawText,
      properties: {
        kind: 'code',
        language,
        expiresAt,
      },
    };
  }

  const firstLine =
    trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => l.length > 0) ?? 'Quick Note';

  return {
    title: firstLine.slice(0, 72),
    content: trimmed,
    properties: {
      kind: 'text',
      expiresAt,
    },
  };
}

export async function classifyImagePayload(
  blob: Blob,
  fileName?: string,
  userId?: string,
): Promise<ClassifiedShelfPayload> {
  const storageKey = await saveBlob(blob, userId);
  const title =
    fileName && fileName.trim().length > 0
      ? fileName.trim()
      : `Image ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

  return {
    title,
    content: '',
    properties: {
      kind: 'image',
      storageKey,
      expiresAt: createFortyEightHourExpiry(),
    },
  };
}
