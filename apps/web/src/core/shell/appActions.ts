import type {
  LensId,
  ObjectType,
  ObjectPropertiesByType,
  ShelfItemProperties,
  TypedAetherObject,
} from '@aether/shared';
import type { QuickAction } from './CommandPalette';

export interface QuickActionDependencies {
  createObject: <T extends ObjectType>(input: {
    type: T;
    title: string;
    content?: string;
    properties: ObjectPropertiesByType[T];
  }) => Promise<TypedAetherObject<T>>;
  notify: (message: string) => void;
  onSelectLens: (lens: LensId) => void;
  onCreatedNote: (id: string) => void;
  classifyPayload: (payload: string) => {
    title: string;
    content: string;
    properties: ShelfItemProperties;
  };
}

export async function triggerQuickAction(
  action: QuickAction,
  customTitle: string | undefined,
  dependencies: QuickActionDependencies,
): Promise<void> {
  const timestamp = new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });

  switch (action.objectType) {
    case 'note': {
      const created = await dependencies.createObject({
        type: 'note',
        title: customTitle ?? `Note ${timestamp}`,
        properties: { icon: 'file-text', wordCount: 0 },
      });
      dependencies.onCreatedNote(created.id);
      dependencies.notify(`Saved note "${created.title}" to SQLite`);
      break;
    }
    case 'shelf_item': {
      const classified = dependencies.classifyPayload(
        customTitle ?? `Quick Clip ${timestamp}`,
      );
      const created = await dependencies.createObject({
        type: 'shelf_item',
        title: classified.title,
        content: classified.content,
        properties: classified.properties,
      });
      dependencies.notify(`Captured "${created.title}" to Shelf`);
      break;
    }
    case 'task': {
      const created = await dependencies.createObject({
        type: 'task',
        title: customTitle ?? `Task ${timestamp}`,
        properties: { status: 'inbox', priority: 'medium' },
      });
      dependencies.notify(`Created task "${created.title}" in SQLite`);
      break;
    }
    case 'person': {
      const created = await dependencies.createObject({
        type: 'person',
        title: customTitle ?? `New Contact ${timestamp}`,
        properties: { cadenceDays: 14, tags: [] },
      });
      dependencies.notify(`Added "${created.title}" to People`);
      break;
    }
  }

  dependencies.onSelectLens(action.targetLens);
}
