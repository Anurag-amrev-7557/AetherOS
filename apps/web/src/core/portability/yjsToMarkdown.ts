import * as Y from 'yjs';
import { IndexeddbPersistence } from 'y-indexeddb';
import { getYjsDatabaseName } from '@/core/crdt';
import { LOCAL_USER_ID } from '@/core/config/identity';

function serializeXmlText(xmlText: Y.XmlText): string {
  const deltas = xmlText.toDelta() as Array<{
    insert: string | Record<string, unknown>;
    attributes?: Record<string, unknown>;
  }>;

  return deltas
    .map((op) => {
      if (typeof op.insert !== 'string') return '';
      let chunk = op.insert;
      const attrs = op.attributes ?? {};

      if (attrs.code) chunk = `\`${chunk}\``;
      if (attrs.bold) chunk = `**${chunk}**`;
      if (attrs.italic) chunk = `*${chunk}*`;
      if (attrs.strike) chunk = `~~${chunk}~~`;
      if (
        attrs.link &&
        typeof (attrs.link as { href?: string }).href === 'string'
      ) {
        chunk = `[${chunk}](${(attrs.link as { href: string }).href})`;
      }
      return chunk;
    })
    .join('');
}

function serializeXmlElement(el: Y.XmlElement, listDepth = 0): string {
  const tag = el.nodeName;
  const children = el.toArray();

  const renderInlineChildren = (): string =>
    children
      .map((child) => {
        if (child instanceof Y.XmlText) return serializeXmlText(child);
        if (child instanceof Y.XmlElement) {
          if (child.nodeName === 'mention') {
            const label =
              child.getAttribute('label') ||
              child.getAttribute('id') ||
              'person';
            return `@${label}`;
          }
          if (child.nodeName === 'wikilink' || child.nodeName === 'reference') {
            const label =
              child.getAttribute('label') ||
              child.getAttribute('title') ||
              'Link';
            return `[[${label}]]`;
          }
          if (child.nodeName === 'inlineMath') {
            const latex = String(child.getAttribute('latex') ?? '');
            return `$${latex}$`;
          }
          if (child.nodeName === 'hardBreak') return '  \n';
          return serializeXmlElement(child, listDepth);
        }
        return '';
      })
      .join('');

  switch (tag) {
    case 'heading': {
      const level = Math.min(
        6,
        Math.max(1, Number(el.getAttribute('level') ?? 1)),
      );
      return `${'#'.repeat(level)} ${renderInlineChildren()}\n\n`;
    }
    case 'paragraph': {
      const text = renderInlineChildren();
      return text ? `${text}\n\n` : '\n';
    }
    case 'blockquote': {
      const inner = children
        .map((c) =>
          c instanceof Y.XmlElement ? serializeXmlElement(c, listDepth) : '',
        )
        .join('')
        .trim();
      return (
        inner
          .split('\n')
          .map((line) => `> ${line}`)
          .join('\n') + '\n\n'
      );
    }
    case 'codeBlock': {
      const lang = String(el.getAttribute('language') ?? '');
      const code = renderInlineChildren();
      return `\`\`\`${lang}\n${code}\n\`\`\`\n\n`;
    }
    case 'callout': {
      const icon = String(el.getAttribute('icon') ?? '💡');
      const inner = children
        .map((c) =>
          c instanceof Y.XmlElement ? serializeXmlElement(c, listDepth) : '',
        )
        .join('')
        .trim();
      const bodyLines = inner
        ? inner
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n')
        : '>';
      return `> [!NOTE] ${icon}\n${bodyLines}\n\n`;
    }
    case 'toggleList': {
      const summary = String(el.getAttribute('summary') ?? 'Toggle');
      const open = String(el.getAttribute('open') ?? 'true') !== 'false';
      const inner = children
        .map((c) =>
          c instanceof Y.XmlElement ? serializeXmlElement(c, listDepth) : '',
        )
        .join('')
        .trim();
      return `<details${open ? ' open' : ''}>\n<summary>${summary}</summary>\n\n${inner}\n\n</details>\n\n`;
    }
    case 'columnList': {
      return (
        children
          .map((c) =>
            c instanceof Y.XmlElement ? serializeXmlElement(c, listDepth) : '',
          )
          .filter(Boolean)
          .join('\n') + '\n'
      );
    }
    case 'column': {
      return children
        .map((c) =>
          c instanceof Y.XmlElement ? serializeXmlElement(c, listDepth) : '',
        )
        .join('');
    }
    case 'syncedBlock': {
      const syncedId = String(el.getAttribute('syncedId') ?? '');
      return syncedId
        ? `[Synced Block](aether://synced/${syncedId})\n\n`
        : '';
    }
    case 'mathBlock': {
      const latex = String(el.getAttribute('latex') ?? '');
      return `$$\n${latex}\n$$\n\n`;
    }
    case 'inlineMath': {
      const latex = String(el.getAttribute('latex') ?? '');
      return `$${latex}$`;
    }
    case 'tableOfContents':
      return '[TOC]\n\n';
    case 'notetakerBlock': {
      const title = String(el.getAttribute('meetingTitle') ?? 'Meeting Notes');
      return `### ${title}\n\n`;
    }
    case 'horizontalRule':
      return '---\n\n';
    case 'bulletList':
    case 'orderedList':
    case 'taskList': {
      return (
        children
          .map((item, idx) => {
            if (!(item instanceof Y.XmlElement)) return '';
            const indent = '  '.repeat(listDepth);
            const checkedAttr = item.getAttribute('checked');
            const isChecked = String(checkedAttr) === 'true';
            const prefix =
              tag === 'orderedList'
                ? `${idx + 1}. `
                : tag === 'taskList'
                  ? isChecked
                    ? '- [x] '
                    : '- [ ] '
                  : '- ';

            const itemParts = item.toArray().map((sub, subIdx) => {
              if (sub instanceof Y.XmlElement) {
                if (sub.nodeName === 'paragraph' && subIdx === 0) {
                  return serializeXmlElement(sub, listDepth).trim();
                }
                return serializeXmlElement(sub, listDepth + 1).trimEnd();
              }
              if (sub instanceof Y.XmlText) return serializeXmlText(sub);
              return '';
            });

            return `${indent}${prefix}${itemParts.join('\n')}`;
          })
          .filter(Boolean)
          .join('\n') + '\n\n'
      );
    }
    default:
      return renderInlineChildren();
  }
}

export async function exportNoteYjsStateAndMarkdown(
  noteId: string,
  userId = LOCAL_USER_ID,
): Promise<{
  binaryState: Uint8Array;
  markdownBody: string;
}> {
  const ydoc = new Y.Doc();
  const idb = new IndexeddbPersistence(
    getYjsDatabaseName(noteId, userId),
    ydoc,
  );

  await new Promise<void>((resolve) => {
    if (idb.synced) {
      resolve();
      return;
    }
    idb.once('synced', () => resolve());
  });

  const binaryState = Y.encodeStateAsUpdate(ydoc);
  const fragment = ydoc.getXmlFragment('default');
  const markdownBody = fragment
    .toArray()
    .map((node) => {
      if (node instanceof Y.XmlElement) return serializeXmlElement(node, 0);
      if (node instanceof Y.XmlText) return serializeXmlText(node);
      return '';
    })
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  await idb.destroy();
  ydoc.destroy();

  return { binaryState, markdownBody };
}
