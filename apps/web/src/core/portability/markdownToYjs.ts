import * as Y from 'yjs';

export interface ResolvedLinkTarget {
  targetId: string;
  title: string;
}

export interface OutgoingReference {
  targetId: string;
  contextSnippet: string;
}

export interface MarkdownCompileContext {
  /** Lookup normalized lowercase title or relative filename -> pre-allocated object UUID */
  resolvePageTarget: (rawTarget: string) => ResolvedLinkTarget | null;
  /** Lookup relative image path or basename -> opfs://<storageKey> */
  resolveAssetSrc: (rawPath: string) => string | null;
}

export interface CompiledMarkdownResult {
  references: OutgoingReference[];
  plainText: string;
  wordCount: number;
}

const NOTION_HEX_SUFFIX_RE = /\s+[0-9a-f]{32}$/i;

export function stripNotionIdSuffix(rawName: string): string {
  return rawName.replace(/\.md$/i, '').replace(NOTION_HEX_SUFFIX_RE, '').trim();
}

interface InlineToken {
  kind: 'text' | 'wikilink';
  text: string;
  marks?: Record<string, unknown>;
  targetId?: string;
}

function tokenizeInline(
  rawText: string,
  context: MarkdownCompileContext,
  paragraphContext: string,
  collectedRefs: OutgoingReference[],
): InlineToken[] {
  const tokens: InlineToken[] = [];

  const pattern =
    /(\[\[([^\]]+)\]\])|(\[([^\]]+)\]\(([^)]+)\))|(`([^`]+)`)|(\*\*([^*]+)\*\*)|(~~([^~]+)~~)|(\*([^*]+)\*)/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = pattern.exec(rawText)) !== null) {
    if (match.index > lastIndex) {
      tokens.push({
        kind: 'text',
        text: rawText.slice(lastIndex, match.index),
      });
    }

    if (match[1]) {
      const inner = match[2] ?? '';
      const [rawTargetPart = '', aliasPart] = inner.split('|');
      const [pageOnly = ''] = rawTargetPart.split('#');
      const resolved = context.resolvePageTarget(pageOnly.trim());
      const displayLabel = (aliasPart || pageOnly).trim();

      if (resolved) {
        collectedRefs.push({
          targetId: resolved.targetId,
          contextSnippet: paragraphContext.slice(0, 180),
        });
        tokens.push({
          kind: 'wikilink',
          text: displayLabel,
          targetId: resolved.targetId,
        });
      } else {
        tokens.push({
          kind: 'text',
          text: `[[${displayLabel}]]`,
        });
      }
    } else if (match[3]) {
      const label = match[4] ?? '';
      const href = (match[5] ?? '').trim();
      const decodedHref = decodeURIComponent(href.split('#')[0] ?? '');

      if (/\.md$/i.test(decodedHref) && !/^https?:\/\//i.test(decodedHref)) {
        const fileName = decodedHref.split('/').pop() ?? decodedHref;
        const resolved = context.resolvePageTarget(fileName);
        if (resolved) {
          collectedRefs.push({
            targetId: resolved.targetId,
            contextSnippet: paragraphContext.slice(0, 180),
          });
          tokens.push({
            kind: 'wikilink',
            text: label || resolved.title,
            targetId: resolved.targetId,
          });
        } else {
          tokens.push({ kind: 'text', text: label });
        }
      } else {
        tokens.push({
          kind: 'text',
          text: label,
          marks: { link: { href } },
        });
      }
    } else if (match[6]) {
      tokens.push({ kind: 'text', text: match[7] ?? '', marks: { code: true } });
    } else if (match[8]) {
      tokens.push({ kind: 'text', text: match[9] ?? '', marks: { bold: true } });
    } else if (match[10]) {
      tokens.push({
        kind: 'text',
        text: match[11] ?? '',
        marks: { strike: true },
      });
    } else if (match[12]) {
      tokens.push({
        kind: 'text',
        text: match[13] ?? '',
        marks: { italic: true },
      });
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < rawText.length) {
    tokens.push({ kind: 'text', text: rawText.slice(lastIndex) });
  }

  return tokens;
}

function appendInlineContent(
  parent: Y.XmlElement,
  rawText: string,
  context: MarkdownCompileContext,
  collectedRefs: OutgoingReference[],
): void {
  const tokens = tokenizeInline(rawText, context, rawText, collectedRefs);
  if (tokens.length === 0) return;

  let pendingText: Y.XmlText | null = null;

  for (const token of tokens) {
    if (token.kind === 'wikilink' && token.targetId) {
      pendingText = null;
      const linkEl = new Y.XmlElement('wikilink');
      linkEl.setAttribute('id', token.targetId);
      linkEl.setAttribute('label', token.text);
      parent.insert(parent.length, [linkEl]);
    } else {
      if (!pendingText) {
        pendingText = new Y.XmlText();
        parent.insert(parent.length, [pendingText]);
      }
      pendingText.insert(pendingText.length, token.text, token.marks);
    }
  }
}

export function compileMarkdownIntoYjs(
  ydoc: Y.Doc,
  markdown: string,
  context: MarkdownCompileContext,
): CompiledMarkdownResult {
  const fragment = ydoc.getXmlFragment('default');
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const references: OutgoingReference[] = [];
  const plainChunks: string[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // 1. Fenced Code Block (```lang)
    const fenceMatch = trimmed.match(/^```([a-zA-Z0-9_-]*)/);
    if (fenceMatch) {
      const lang = fenceMatch[1] || 'plaintext';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i++;
      }
      i++;

      const codeBody = codeLines.join('\n');
      const codeEl = new Y.XmlElement('codeBlock');
      codeEl.setAttribute('language', lang);
      const xmlText = new Y.XmlText();
      xmlText.insert(0, codeBody);
      codeEl.insert(0, [xmlText]);
      fragment.insert(fragment.length, [codeEl]);
      plainChunks.push(codeBody);
      continue;
    }

    // 1b. Display Math Block ($$ ... $$)
    if (trimmed.startsWith('$$')) {
      const singleLineMatch = trimmed.match(/^\$\$(.+)\$\$$/);
      let latex = '';
      if (singleLineMatch) {
        latex = (singleLineMatch[1] ?? '').trim();
        i++;
      } else {
        const mathLines: string[] = [];
        i++;
        while (i < lines.length && !(lines[i] ?? '').trim().startsWith('$$')) {
          mathLines.push(lines[i] ?? '');
          i++;
        }
        i++;
        latex = mathLines.join('\n').trim();
      }
      const mathEl = new Y.XmlElement('mathBlock');
      mathEl.setAttribute('latex', latex || 'E = mc^2');
      fragment.insert(fragment.length, [mathEl]);
      plainChunks.push(latex);
      continue;
    }

    // 1c. Synced Block Link ([Synced Block](aether://synced/<uuid>))
    const syncedMatch = trimmed.match(
      /^\[Synced Block\]\(aether:\/\/synced\/([0-9a-f-]{36})\)$/i,
    );
    if (syncedMatch) {
      const syncedEl = new Y.XmlElement('syncedBlock');
      syncedEl.setAttribute('syncedId', syncedMatch[1] ?? '');
      fragment.insert(fragment.length, [syncedEl]);
      i++;
      continue;
    }

    // 1d. Toggle Details (<details ...><summary>...</summary> ... </details>)
    if (/^<details(?:\s+open)?>$/i.test(trimmed)) {
      const isOpen = /open/i.test(trimmed);
      let summary = 'Toggle';
      const innerLines: string[] = [];
      i++;
      while (i < lines.length && !/^<\/details>$/i.test((lines[i] ?? '').trim())) {
        const sub = (lines[i] ?? '').trim();
        const sumMatch = sub.match(/^<summary>(.*)<\/summary>$/i);
        if (sumMatch) {
          summary = (sumMatch[1] ?? 'Toggle').trim();
        } else if (sub) {
          innerLines.push(sub);
        }
        i++;
      }
      i++;
      const toggleEl = new Y.XmlElement('toggleList');
      toggleEl.setAttribute('summary', summary);
      toggleEl.setAttribute('open', String(isOpen));
      toggleEl.setAttribute('headingLevel', '0');
      const pEl = new Y.XmlElement('paragraph');
      appendInlineContent(pEl, innerLines.join(' '), context, references);
      toggleEl.insert(0, [pEl]);
      fragment.insert(fragment.length, [toggleEl]);
      plainChunks.push(summary, ...innerLines);
      continue;
    }

    // 2. Horizontal Rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      const hr = new Y.XmlElement('horizontalRule');
      fragment.insert(fragment.length, [hr]);
      i++;
      continue;
    }

    // 3. ATX Heading (# to ######)
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      const level = Math.min(3, (headingMatch[1] ?? '#').length);
      const headingText = (headingMatch[2] ?? '').trim();
      const headingEl = new Y.XmlElement('heading');
      headingEl.setAttribute('level', String(level));
      appendInlineContent(headingEl, headingText, context, references);
      fragment.insert(fragment.length, [headingEl]);
      plainChunks.push(headingText);
      i++;
      continue;
    }

    // 4. Standalone Image Embed: ![[image.png]] or ![alt](path)
    const obsidianImg = trimmed.match(/^!\[\[([^|\]]+)(?:\|[^\]]+)?\]\]$/);
    const mdImg = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (obsidianImg || mdImg) {
      const rawPath = obsidianImg
        ? (obsidianImg[1] ?? '').trim()
        : decodeURIComponent((mdImg?.[2] ?? '').trim());
      const altText = mdImg ? (mdImg[1] ?? rawPath) : rawPath;
      const resolvedSrc = context.resolveAssetSrc(rawPath);

      if (resolvedSrc) {
        const imgEl = new Y.XmlElement('image');
        imgEl.setAttribute('src', resolvedSrc);
        imgEl.setAttribute('alt', altText);
        fragment.insert(fragment.length, [imgEl]);
      } else {
        const fallbackP = new Y.XmlElement('paragraph');
        appendInlineContent(
          fallbackP,
          `[Image: ${altText}]`,
          context,
          references,
        );
        fragment.insert(fragment.length, [fallbackP]);
      }
      i++;
      continue;
    }

    // 5. Blockquote & Obsidian/Notion Callouts (> [!note] ...)
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      let isCallout = false;
      let calloutIcon = '💡';
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('>')) {
        const stripped = (lines[i] ?? '').trim().replace(/^>\s?/, '');
        const calloutHeader = stripped.match(/^\[!([a-zA-Z]+)\]\s*(.*)$/);
        if (calloutHeader) {
          isCallout = true;
          const label = (calloutHeader[2] ?? '').trim();
          if (label && [...label].length <= 2) {
            calloutIcon = label;
          } else if (label) {
            quoteLines.push(`**${label}**`);
          }
        } else if (stripped) {
          quoteLines.push(stripped);
        }
        i++;
      }

      const joined = quoteLines.join(' ');
      if (isCallout) {
        const calloutEl = new Y.XmlElement('callout');
        calloutEl.setAttribute('icon', calloutIcon);
        calloutEl.setAttribute('color', 'default');
        const pEl = new Y.XmlElement('paragraph');
        appendInlineContent(pEl, joined, context, references);
        calloutEl.insert(0, [pEl]);
        fragment.insert(fragment.length, [calloutEl]);
      } else {
        const blockquoteEl = new Y.XmlElement('blockquote');
        const pEl = new Y.XmlElement('paragraph');
        appendInlineContent(pEl, joined, context, references);
        blockquoteEl.insert(0, [pEl]);
        fragment.insert(fragment.length, [blockquoteEl]);
      }
      plainChunks.push(joined);
      continue;
    }

    // 6. Task Checklist (- [ ] or - [x])
    if (/^[-*+]\s+\[[ xX]\]\s+/.test(trimmed)) {
      const taskListEl = new Y.XmlElement('taskList');
      while (
        i < lines.length &&
        /^[-*+]\s+\[[ xX]\]\s+/.test((lines[i] ?? '').trim())
      ) {
        const itemMatch = (lines[i] ?? '')
          .trim()
          .match(/^[-*+]\s+\[([ xX])\]\s+(.*)$/);
        if (itemMatch) {
          const checked = (itemMatch[1] ?? '').toLowerCase() === 'x';
          const itemText = itemMatch[2] ?? '';
          const taskItemEl = new Y.XmlElement('taskItem');
          taskItemEl.setAttribute('checked', String(checked));
          const pEl = new Y.XmlElement('paragraph');
          appendInlineContent(pEl, itemText, context, references);
          taskItemEl.insert(0, [pEl]);
          taskListEl.insert(taskListEl.length, [taskItemEl]);
          plainChunks.push(itemText);
        }
        i++;
      }
      fragment.insert(fragment.length, [taskListEl]);
      continue;
    }

    // 7. Unordered Bullet List (-, *, +)
    if (/^[-*+]\s+/.test(trimmed)) {
      const bulletListEl = new Y.XmlElement('bulletList');
      while (
        i < lines.length &&
        /^[-*+]\s+/.test((lines[i] ?? '').trim()) &&
        !/^[-*+]\s+\[[ xX]\]\s+/.test((lines[i] ?? '').trim())
      ) {
        const itemText = (lines[i] ?? '').trim().replace(/^[-*+]\s+/, '');
        const listItemEl = new Y.XmlElement('listItem');
        const pEl = new Y.XmlElement('paragraph');
        appendInlineContent(pEl, itemText, context, references);
        listItemEl.insert(0, [pEl]);
        bulletListEl.insert(bulletListEl.length, [listItemEl]);
        plainChunks.push(itemText);
        i++;
      }
      fragment.insert(fragment.length, [bulletListEl]);
      continue;
    }

    // 8. Ordered Numbered List (1. )
    if (/^\d+\.\s+/.test(trimmed)) {
      const orderedListEl = new Y.XmlElement('orderedList');
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        const itemText = (lines[i] ?? '').trim().replace(/^\d+\.\s+/, '');
        const listItemEl = new Y.XmlElement('listItem');
        const pEl = new Y.XmlElement('paragraph');
        appendInlineContent(pEl, itemText, context, references);
        listItemEl.insert(0, [pEl]);
        orderedListEl.insert(orderedListEl.length, [listItemEl]);
        plainChunks.push(itemText);
        i++;
      }
      fragment.insert(fragment.length, [orderedListEl]);
      continue;
    }

    // 9. Standard Paragraph
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !/^(#{1,6}\s+|```|>\s?|[-*+]\s+|\d+\.\s+|(-{3,}|\*{3,}|_{3,})$)/.test(
        (lines[i] ?? '').trim(),
      )
    ) {
      paraLines.push((lines[i] ?? '').trim());
      i++;
    }

    const paraText = paraLines.join(' ');
    const pEl = new Y.XmlElement('paragraph');
    appendInlineContent(pEl, paraText, context, references);
    fragment.insert(fragment.length, [pEl]);
    plainChunks.push(paraText);
  }

  const plainText = plainChunks.join(' ').replace(/\s+/g, ' ').trim();
  const wordCount = plainText ? plainText.split(/\s+/).length : 0;

  return { references, plainText, wordCount };
}
