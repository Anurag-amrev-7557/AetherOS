import { Mark, mergeAttributes } from '@tiptap/core';

export const NOTION_COLOR_SWATCHES = [
  { id: 'gray', label: 'Gray', textHex: '#787774' },
  { id: 'brown', label: 'Brown', textHex: '#9F6B53' },
  { id: 'orange', label: 'Orange', textHex: '#D9730D' },
  { id: 'yellow', label: 'Yellow', textHex: '#CB912F' },
  { id: 'green', label: 'Green', textHex: '#448361' },
  { id: 'blue', label: 'Blue', textHex: '#337EA9' },
  { id: 'purple', label: 'Purple', textHex: '#9065B0' },
  { id: 'pink', label: 'Pink', textHex: '#C14C8A' },
  { id: 'red', label: 'Red', textHex: '#D44C47' },
] as const;

const TEXT_COLOR_HEX_BY_ID: Record<string, string> = Object.fromEntries(
  NOTION_COLOR_SWATCHES.map((c) => [c.id, c.textHex]),
);

function resolveCssColor(raw: string): string {
  if (raw.startsWith('#') || raw.startsWith('rgb') || raw.startsWith('var(')) {
    return raw;
  }
  return TEXT_COLOR_HEX_BY_ID[raw] ?? `var(--pill-${raw}-fg)`;
}

function resolveCssBackground(raw: string): string {
  if (raw.startsWith('#') || raw.startsWith('rgb') || raw.startsWith('var(')) {
    return raw;
  }
  return `var(--pill-${raw}-bg)`;
}

export const TextColorMark = Mark.create({
  name: 'textColor',

  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-text-color') || null,
        renderHTML: (attributes) => {
          if (!attributes.color) return {};
          const colorId = attributes.color as string;
          return {
            'data-text-color': colorId,
            style: `color: ${resolveCssColor(colorId)}`,
          };
        },
      },
      background: {
        default: null,
        parseHTML: (element) => element.getAttribute('data-bg-color') || null,
        renderHTML: (attributes) => {
          if (!attributes.background) return {};
          const bgId = attributes.background as string;
          return {
            'data-bg-color': bgId,
            style: `background-color: ${resolveCssBackground(bgId)}; border-radius: 4px; padding: 1px 3px;`,
          };
        },
      },
    };
  },

  parseHTML() {
    return [
      { tag: 'span[data-text-color]' },
      { tag: 'span[data-bg-color]' },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    return ['span', mergeAttributes(HTMLAttributes), 0];
  },
});
