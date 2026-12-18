import type { HighlightColor } from '@aether/shared';

export interface SelectionAnchor {
  quote: string;
  prefix: string;
  suffix: string;
  rect: DOMRect;
}

export interface AnchorableHighlight {
  id: string;
  quote: string;
  prefix?: string;
  suffix?: string;
  color: HighlightColor;
}

function getTextOffsetInContainer(
  container: HTMLElement,
  targetNode: Node,
  targetOffset: number,
): number | null {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  let total = 0;
  let current = walker.nextNode();
  while (current) {
    if (current === targetNode) {
      return total + targetOffset;
    }
    total += current.textContent?.length ?? 0;
    current = walker.nextNode();
  }
  return null;
}

export function extractSelectionAnchor(
  container: HTMLElement,
): SelectionAnchor | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
    return null;
  }

  const range = selection.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) {
    return null;
  }

  const rawQuote = range.toString();
  const quote = rawQuote.trim();
  if (!quote) {
    return null;
  }

  const startOffset = getTextOffsetInContainer(
    container,
    range.startContainer,
    range.startOffset,
  );
  const fullText = container.textContent ?? '';

  let prefix = '';
  let suffix = '';
  if (startOffset !== null) {
    const leadingTrim = rawQuote.length - rawQuote.trimStart().length;
    const adjustedStart = startOffset + leadingTrim;
    prefix = fullText.slice(Math.max(0, adjustedStart - 32), adjustedStart);
    suffix = fullText.slice(
      adjustedStart + quote.length,
      adjustedStart + quote.length + 32,
    );
  }

  const rect = range.getBoundingClientRect();
  return { quote, prefix, suffix, rect };
}

function unwrapExistingMarks(container: HTMLElement): void {
  const marks = container.querySelectorAll('mark[data-aether-highlight-id]');
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) {
      parent.insertBefore(mark.firstChild, mark);
    }
    parent.removeChild(mark);
  });
  container.normalize();
}

function findQuoteIndex(
  fullText: string,
  quote: string,
  prefix?: string,
  suffix?: string,
): number {
  if (prefix || suffix) {
    const composite = `${prefix ?? ''}${quote}${suffix ?? ''}`;
    const compositeIdx = fullText.indexOf(composite);
    if (compositeIdx !== -1) {
      return compositeIdx + (prefix?.length ?? 0);
    }
  }
  return fullText.indexOf(quote);
}

function wrapRangeWithMark(
  container: HTMLElement,
  startChar: number,
  endChar: number,
  highlight: AnchorableHighlight,
): void {
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  const textNodes: { node: Text; start: number; end: number }[] = [];
  let cursor = 0;
  let current = walker.nextNode();
  while (current) {
    const textNode = current as Text;
    const len = textNode.textContent?.length ?? 0;
    if (len > 0) {
      textNodes.push({ node: textNode, start: cursor, end: cursor + len });
      cursor += len;
    }
    current = walker.nextNode();
  }

  for (const entry of textNodes) {
    if (entry.end <= startChar || entry.start >= endChar) {
      continue;
    }

    const localStart = Math.max(0, startChar - entry.start);
    const localEnd = Math.min(entry.node.length, endChar - entry.start);
    if (localStart >= localEnd) continue;

    let targetNode = entry.node;
    if (localEnd < targetNode.length) {
      targetNode.splitText(localEnd);
    }
    if (localStart > 0) {
      targetNode = targetNode.splitText(localStart);
    }

    const mark = document.createElement('mark');
    mark.dataset.aetherHighlightId = highlight.id;
    mark.className = `aether-mark aether-mark-${highlight.color}`;
    targetNode.parentNode?.insertBefore(mark, targetNode);
    mark.appendChild(targetNode);
  }
}

export function applyHighlightsToContainer(
  container: HTMLElement,
  highlights: readonly AnchorableHighlight[],
): void {
  unwrapExistingMarks(container);
  if (highlights.length === 0) return;

  for (const highlight of highlights) {
    const fullText = container.textContent ?? '';
    const startIdx = findQuoteIndex(
      fullText,
      highlight.quote,
      highlight.prefix,
      highlight.suffix,
    );
    if (startIdx === -1) continue;
    wrapRangeWithMark(
      container,
      startIdx,
      startIdx + highlight.quote.length,
      highlight,
    );
  }
}
