import * as Y from 'yjs';

export type CapturedIntentKind =
  | 'bookmark'
  | 'task'
  | 'person_log'
  | 'daily_entry';

export interface ParsedCaptureIntent {
  kind: CapturedIntentKind;
  cleanTitle: string;
  url?: string;
  priority?: 'low' | 'medium' | 'high';
  estimatedMinutes?: number;
  dueDate?: string;
  personName?: string;
  supertags: string[];
}

/**
 * Pipeline 1: Zero-friction natural-language classifier.
 * Turns raw text into a structured route without asking the user where to put it.
 */
export function classifyQuickCapture(
  rawInput: string,
  now = new Date(),
): ParsedCaptureIntent {
  const trimmed = rawInput.trim();
  const supertags = Array.from(
    trimmed.matchAll(/(?:^|\s)#([a-zA-Z0-9_-]+)/g),
  ).map((m) => (m[1] ?? '').toLowerCase());

  // 1. URL Detection -> Vault Bookmark
  const urlMatch = trimmed.match(/^(https?:\/\/[^\s]+)(?:\s+(.*))?$/i);
  if (urlMatch && urlMatch[1]) {
    const url = urlMatch[1];
    let fallbackTitle = url;
    try {
      fallbackTitle = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      fallbackTitle = url;
    }
    return {
      kind: 'bookmark',
      cleanTitle: urlMatch[2]?.trim() || fallbackTitle,
      url,
      supertags,
    };
  }

  // 2. Person Interaction Log (@Name ...) -> People CRM + Daily Stream
  const personMatch = trimmed.match(/^@([a-zA-Z0-9_.-]+)\s+(.+)$/);
  if (personMatch && personMatch[1] && personMatch[2]) {
    return {
      kind: 'person_log',
      personName: personMatch[1],
      cleanTitle: personMatch[2].trim(),
      supertags,
    };
  }

  // 3. Task Detection (todo:, [], !high/med/low, ~30m/1h, today/tomorrow)
  const hasExplicitTaskPrefix = /^(todo:|task:|\[\s?\])\s*/i.test(trimmed);
  const priorityMatch = trimmed.match(/!(high|med|medium|low)\b/i);
  const durationMatch = trimmed.match(/~(\d+)\s*(m|min|mins|h|hr|hrs)\b/i);
  const dueKeywordMatch = trimmed.match(/\b(today|tomorrow)\b/i);

  if (
    hasExplicitTaskPrefix ||
    priorityMatch ||
    durationMatch ||
    dueKeywordMatch
  ) {
    let clean = trimmed
      .replace(/^(todo:|task:|\[\s?\])\s*/i, '')
      .replace(/!(high|med|medium|low)\b/gi, '')
      .replace(/~(\d+)\s*(m|min|mins|h|hr|hrs)\b/gi, '')
      .replace(/\b(today|tomorrow)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (!clean) clean = 'Untitled task';

    let estimatedMinutes = 30;
    if (durationMatch && durationMatch[1] && durationMatch[2]) {
      const amt = Number(durationMatch[1]);
      const unit = durationMatch[2].toLowerCase();
      estimatedMinutes = unit.startsWith('h') ? amt * 60 : amt;
    }

    let dueDate: string | undefined;
    if (dueKeywordMatch && dueKeywordMatch[1]) {
      const target = new Date(now);
      if (dueKeywordMatch[1].toLowerCase() === 'tomorrow') {
        target.setDate(target.getDate() + 1);
      }
      dueDate = target.toISOString().slice(0, 10);
    }

    const rawPrio = priorityMatch?.[1]?.toLowerCase();
    const priority: 'low' | 'medium' | 'high' =
      rawPrio === 'high'
        ? 'high'
        : rawPrio === 'med' || rawPrio === 'medium'
          ? 'medium'
          : 'low';

    return {
      kind: 'task',
      cleanTitle: clean,
      priority,
      estimatedMinutes,
      dueDate,
      supertags,
    };
  }

  // 4. Default -> Append directly to Today's Stream
  return {
    kind: 'daily_entry',
    cleanTitle: trimmed,
    supertags,
  };
}

export interface ExtractedDocTask {
  index: number;
  title: string;
  checked: boolean;
}

/**
 * Pipeline 2: Extract all `- [ ]` task items from a Yjs XmlFragment
 * so Studio notes and Cockpit Tasks stay synchronized bidirectionally.
 */
export function extractTasksFromYjsFragment(ydoc: Y.Doc): ExtractedDocTask[] {
  const fragment = ydoc.getXmlFragment('default');
  const results: ExtractedDocTask[] = [];
  let index = 0;

  const walk = (node: Y.XmlElement | Y.XmlFragment) => {
    for (const child of node.toArray()) {
      if (child instanceof Y.XmlElement) {
        if (child.nodeName === 'taskItem') {
          const checked =
            String(child.getAttribute('checked') ?? '') === 'true';
          const text = collectPlainText(child).trim();
          if (text) {
            results.push({ index, title: text, checked });
            index += 1;
          }
        } else {
          walk(child);
        }
      }
    }
  };

  walk(fragment);
  return results;
}

/**
 * Updates a specific `taskItem` node's `checked` attribute inside a Yjs Doc.
 */
export function setYjsTaskCheckedState(
  ydoc: Y.Doc,
  docTaskIndex: number,
  checked: boolean,
): boolean {
  const fragment = ydoc.getXmlFragment('default');
  let index = 0;
  let updated = false;

  const walk = (node: Y.XmlElement | Y.XmlFragment) => {
    if (updated) return;
    for (const child of node.toArray()) {
      if (updated) return;
      if (child instanceof Y.XmlElement) {
        if (child.nodeName === 'taskItem') {
          const text = collectPlainText(child).trim();
          if (text) {
            if (index === docTaskIndex) {
              const current =
                String(child.getAttribute('checked') ?? '') === 'true';
              if (current !== checked) {
                ydoc.transact(() => {
                  child.setAttribute('checked', String(checked));
                }, 'pipeline-task-sync');
              }
              updated = true;
              return;
            }
            index += 1;
          }
        } else {
          walk(child);
        }
      }
    }
  };

  walk(fragment);
  return updated;
}

function collectPlainText(el: Y.XmlElement): string {
  return el
    .toArray()
    .map((child) => {
      if (child instanceof Y.XmlText) return child.toString();
      if (child instanceof Y.XmlElement) return collectPlainText(child);
      return '';
    })
    .join('');
}

export interface SchedulableTask {
  id: string;
  title: string;
  priority: 'low' | 'medium' | 'high';
  estimatedMinutes: number;
  dueDate?: string;
}

export interface ExistingTimeInterval {
  startMs: number;
  endMs: number;
}

export interface ProposedTimeBlock {
  taskId: string;
  title: string;
  startIso: string;
  endIso: string;
}

const PRIORITY_WEIGHT: Record<'high' | 'medium' | 'low', number> = {
  high: 300,
  medium: 200,
  low: 100,
};

/**
 * Pipeline 4: Conflict-free daily auto-scheduler.
 * Places highest-priority & due tasks into open 15-minute-aligned gaps between workStartHour and workEndHour.
 */
export function computeAutoSchedulePlan(params: {
  tasks: SchedulableTask[];
  existingBlocks: ExistingTimeInterval[];
  dayDate: Date;
  now?: Date;
  workStartHour?: number;
  workEndHour?: number;
  bufferMinutes?: number;
}): ProposedTimeBlock[] {
  const {
    tasks,
    existingBlocks,
    dayDate,
    now = new Date(),
    workStartHour = 9,
    workEndHour = 19,
    bufferMinutes = 10,
  } = params;

  const dayStart = new Date(dayDate);
  dayStart.setHours(workStartHour, 0, 0, 0);

  const dayEnd = new Date(dayDate);
  dayEnd.setHours(workEndHour, 0, 0, 0);

  const roundedNow = new Date(now);
  const rem = roundedNow.getMinutes() % 15;
  if (rem !== 0) {
    roundedNow.setMinutes(roundedNow.getMinutes() + (15 - rem), 0, 0);
  } else {
    roundedNow.setSeconds(0, 0);
  }

  let cursorMs = Math.max(dayStart.getTime(), roundedNow.getTime());
  const endLimitMs = dayEnd.getTime();
  if (cursorMs >= endLimitMs || tasks.length === 0) return [];

  const sortedBusy = [...existingBlocks]
    .filter((b) => b.endMs > cursorMs && b.startMs < endLimitMs)
    .sort((a, b) => a.startMs - b.startMs);

  const rankedTasks = [...tasks].sort((a, b) => {
    const scoreA = PRIORITY_WEIGHT[a.priority] + (a.dueDate ? 50 : 0);
    const scoreB = PRIORITY_WEIGHT[b.priority] + (b.dueDate ? 50 : 0);
    return scoreB - scoreA;
  });

  const proposals: ProposedTimeBlock[] = [];
  const bufferMs = bufferMinutes * 60_000;

  for (const task of rankedTasks) {
    const durationMs = Math.max(15, task.estimatedMinutes || 30) * 60_000;
    let placed = false;

    while (!placed && cursorMs + durationMs <= endLimitMs) {
      const candidateEndMs = cursorMs + durationMs;
      const collision = sortedBusy.find(
        (b) =>
          cursorMs < b.endMs + bufferMs && candidateEndMs + bufferMs > b.startMs,
      );

      if (!collision) {
        proposals.push({
          taskId: task.id,
          title: task.title,
          startIso: new Date(cursorMs).toISOString(),
          endIso: new Date(candidateEndMs).toISOString(),
        });
        sortedBusy.push({ startMs: cursorMs, endMs: candidateEndMs });
        sortedBusy.sort((a, b) => a.startMs - b.startMs);
        cursorMs = candidateEndMs + bufferMs;
        placed = true;
      } else {
        const nextRaw = collision.endMs + bufferMs;
        const snapMs = 15 * 60_000;
        cursorMs = Math.ceil(nextRaw / snapMs) * snapMs;
      }
    }
  }

  return proposals;
}
