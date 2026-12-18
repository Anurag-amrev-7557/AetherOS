import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function extractDarkHexTokens(): Record<string, string> {
  const css = readFileSync(resolve(__dirname, 'tokens.css'), 'utf8');
  const darkMatch = /\[data-theme='dark'\]\s*\{([\s\S]*?)\n\}/.exec(css);
  if (!darkMatch?.[1]) {
    throw new Error('Could not locate [data-theme="dark"] block in tokens.css');
  }
  const tokens: Record<string, string> = {};
  const tokenRe = /(--[a-z0-9-]+)\s*:\s*(#[0-9a-fA-F]{6})\b/g;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(darkMatch[1])) !== null) {
    if (match[1] && match[2]) {
      tokens[match[1]] = match[2];
    }
  }
  return tokens;
}

describe('dark mode WCAG 2.1 contrast ratios', () => {
  const t = extractDarkHexTokens();

  const surfaceKeys = [
    '--bg-canvas',
    '--bg-sidebar',
    '--bg-surface',
    '--bg-elevated',
    '--bg-active',
  ] as const;

  it('meets WCAG AAA (>= 7.0) for primary and secondary text across all surfaces', () => {
    for (const bgKey of surfaceKeys) {
      const bg = t[bgKey] ?? '';
      expect(contrastRatio(t['--text-primary'] ?? '', bg)).toBeGreaterThanOrEqual(7);
      expect(contrastRatio(t['--text-secondary'] ?? '', bg)).toBeGreaterThanOrEqual(7);
    }
  });

  it('meets WCAG AA (>= 4.5) for muted, placeholder, accent, danger, and AI text', () => {
    for (const bgKey of surfaceKeys) {
      const bg = t[bgKey] ?? '';
      expect(contrastRatio(t['--text-muted'] ?? '', bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t['--accent-text'] ?? '', bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(
      contrastRatio(t['--text-placeholder'] ?? '', t['--bg-input'] ?? ''),
    ).toBeGreaterThanOrEqual(4.5);
    for (const bgKey of ['--bg-canvas', '--bg-sidebar', '--bg-elevated'] as const) {
      const bg = t[bgKey] ?? '';
      expect(contrastRatio(t['--text-danger'] ?? '', bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(t['--text-ai'] ?? '', bg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('meets WCAG AA (>= 4.5) for primary blue buttons and editorial CTAs', () => {
    expect(contrastRatio('#ffffff', t['--accent-primary'] ?? '')).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio('#ffffff', t['--accent-action-bg'] ?? '')).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(t['--editorial-cta-fg'] ?? '', t['--editorial-cta-bg'] ?? ''),
    ).toBeGreaterThanOrEqual(7);
  });

  it('meets WCAG AA (>= 4.5) for every semantic property pill', () => {
    const colors = [
      'gray',
      'brown',
      'orange',
      'yellow',
      'green',
      'blue',
      'purple',
      'pink',
      'red',
    ] as const;
    for (const c of colors) {
      expect(
        contrastRatio(t[`--pill-${c}-fg`] ?? '', t[`--pill-${c}-bg`] ?? ''),
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});
