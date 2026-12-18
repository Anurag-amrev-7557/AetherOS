import type { AbstractPowerSyncDatabase } from '@powersync/web';
import { environment } from '@/core/config/environment';
import { queryLocalFts, type LocalFtsHit } from '@/core/search';

export type StudioAiAction =
  | 'continue'
  | 'summarize'
  | 'action_items'
  | 'brainstorm'
  | 'improve'
  | 'fix_grammar'
  | 'shorter'
  | 'bullet_list'
  | 'meeting_summary'
  | 'custom';

export interface StudioAiRequest {
  prompt: string;
  action: StudioAiAction;
  selection?: string;
  documentText: string;
  pageTitle?: string;
  db?: AbstractPowerSyncDatabase | null;
  userId?: string;
  accessToken?: string | null;
}

export interface StudioAiResponse {
  text: string;
  source: 'cloud' | 'local-offline';
  contextUsed: Array<{ objectId: string; title: string }>;
}

export interface MeetingSummaryResult {
  summary: string;
  decisions: string[];
  actionItems: string[];
  source: 'cloud' | 'local-offline';
}

function splitSentences(text: string): string[] {
  return text
    .replace(/\r\n/g, '\n')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function extractActionItemsLocal(sourceText: string): string[] {
  const lines = sourceText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const actionPattern =
    /^(?:[-*]\s*\[\s*\]\s*|[-*]\s+|todo:\s*|action:\s*|next:\s*)?(.+)$/i;
  const verbCue =
    /\b(need to|must|should|will|follow up|send|create|review|schedule|update|fix|ship|build|write|share|prepare|check|verify|contact|call|email|deploy|finish|complete)\b/i;

  const items: string[] = [];
  const seen = new Set<string>();

  for (const line of lines) {
    const clean = line.replace(/^[-*•]\s*(\[[ xX]\]\s*)?/, '').trim();
    if (clean.length < 4) continue;
    const isExplicitTodo =
      /^[-*]\s*\[\s*\]/.test(line) || /^(todo|action|next):/i.test(line);
    if (isExplicitTodo || verbCue.test(clean)) {
      const match = actionPattern.exec(clean);
      const itemText = (match?.[1] ?? clean).replace(/[.;]+$/, '').trim();
      const normalized = itemText.toLowerCase();
      if (!seen.has(normalized)) {
        seen.add(normalized);
        items.push(itemText.charAt(0).toUpperCase() + itemText.slice(1));
      }
    }
  }

  if (items.length === 0) {
    const sentences = splitSentences(sourceText).slice(0, 3);
    for (const s of sentences) {
      const trimmed = s.replace(/[.;]+$/, '').trim();
      if (trimmed.length >= 6) {
        items.push(`Follow up on: ${trimmed}`);
      }
    }
  }

  return items.slice(0, 8);
}

function summarizeExtractiveLocal(text: string, title?: string): string {
  const sentences = splitSentences(text);
  if (sentences.length === 0) {
    return title
      ? `**Summary of ${title}**\n- No body content yet. Add notes or start transcribing to generate a structured summary.`
      : '- No content provided yet to summarize.';
  }

  if (sentences.length <= 3) {
    return sentences.map((s) => `- ${s}`).join('\n');
  }

  const wordFreq = new Map<string, number>();
  for (const s of sentences) {
    for (const w of s.toLowerCase().split(/[^a-z0-9]+/)) {
      if (w.length > 3) {
        wordFreq.set(w, (wordFreq.get(w) ?? 0) + 1);
      }
    }
  }

  const scored = sentences.map((s, index) => {
    const words = s.toLowerCase().split(/[^a-z0-9]+/);
    const score =
      words.reduce((acc, w) => acc + (wordFreq.get(w) ?? 0), 0) /
        Math.max(1, words.length) +
      (index === 0 ? 1.5 : 0);
    return { s, index, score };
  });

  const top = scored
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.min(4, sentences.length))
    .sort((a, b) => a.index - b.index);

  return top.map((item) => `- ${item.s}`).join('\n');
}

function runLocalDeterministicAi(
  request: StudioAiRequest,
  ftsHits: LocalFtsHit[],
): string {
  const target = (request.selection ?? request.documentText).trim();
  const relatedHints = ftsHits
    .slice(0, 3)
    .map((h) => `- **${h.title || 'Untitled'}**: ${h.snippet.replace(/<\/?mark>/g, '')}`);

  switch (request.action) {
    case 'summarize': {
      const summary = summarizeExtractiveLocal(target, request.pageTitle);
      return relatedHints.length > 0
        ? `${summary}\n\n**Related Workspace Notes**\n${relatedHints.join('\n')}`
        : summary;
    }
    case 'action_items': {
      const items = extractActionItemsLocal(target || request.prompt);
      if (items.length === 0) {
        return '- [ ] Define next concrete milestone\n- [ ] Review open questions and assign owners';
      }
      return items.map((item) => `- [ ] ${item}`).join('\n');
    }
    case 'improve': {
      if (!target) return 'Provide a paragraph or selection to refine.';
      return target
        .split('\n')
        .map((line) => {
          const trimmed = line.replace(/\s+/g, ' ').trim();
          if (!trimmed) return '';
          const cap = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
          return /[.!?]$/.test(cap) ? cap : `${cap}.`;
        })
        .filter(Boolean)
        .join('\n\n');
    }
    case 'fix_grammar': {
      if (!target) return '';
      return target
        .replace(/\s+([.,!?;:])/g, '$1')
        .replace(/([.,!?;:])([^\s\d"')\]])/g, '$1 $2')
        .replace(/\bi\b/g, 'I')
        .replace(/(^\s*[a-z]|[.!?]\s+[a-z])/g, (m) => m.toUpperCase())
        .trim();
    }
    case 'shorter': {
      if (!target) return '';
      const sentences = splitSentences(target);
      if (sentences.length > 1) {
        return sentences.slice(0, Math.max(1, Math.ceil(sentences.length / 2))).join(' ');
      }
      const words = target.split(/\s+/);
      return words.length > 12 ? `${words.slice(0, Math.ceil(words.length * 0.65)).join(' ')}…` : target;
    }
    case 'bullet_list': {
      const sentences = splitSentences(target || request.prompt);
      return sentences
        .map((s) => `- ${s.replace(/^[-*•]\s*/, '')}`)
        .join('\n');
    }
    case 'brainstorm': {
      const topic = request.pageTitle?.trim() || request.prompt.trim() || 'Current Topic';
      const lines = [
        `### Ideas for ${topic}`,
        `- **Core angle:** Clarify the primary outcome and constraints for ${topic}`,
        `- **Quick win:** Prototype the smallest verifiable slice first`,
        `- **Risks & unknowns:** List dependencies and open assumptions before committing`,
      ];
      if (relatedHints.length > 0) {
        lines.push('', '**Connected Local Knowledge**', ...relatedHints);
      }
      return lines.join('\n');
    }
    case 'continue':
    case 'custom':
    default: {
      const seed = request.prompt.trim();
      const contextSection =
        relatedHints.length > 0
          ? `\n\n**From your local graph:**\n${relatedHints.join('\n')}`
          : '';
      if (target) {
        const lastSentence = splitSentences(target).slice(-1)[0] ?? target;
        return `Building on "${lastSentence.slice(0, 90)}${lastSentence.length > 90 ? '…' : ''}":\n\n- Key takeaway: ${seed || 'Synthesize the main argument into concrete next steps'}\n- Supporting detail: Align deliverables with existing notes and open tasks.${contextSection}`;
      }
      return `### ${request.pageTitle || seed || 'Draft Outline'}\n- **Context:** ${seed || 'Capture the core objective and scope.'}\n- **Key Points:** Outline decisions, tradeoffs, and references.\n- [ ] Next step: Review and refine details.${contextSection}`;
    }
  }
}

export async function generateStudioAi(
  request: StudioAiRequest,
): Promise<StudioAiResponse> {
  const searchSeed = (
    request.selection ||
    request.prompt ||
    request.pageTitle ||
    request.documentText.slice(0, 120)
  ).trim();

  let ftsHits: LocalFtsHit[] = [];
  if (request.db && request.userId && searchSeed.length >= 2) {
    try {
      ftsHits = await queryLocalFts(
        request.db,
        searchSeed,
        request.userId,
        ['note', 'bookmark', 'highlight'],
        6,
      );
    } catch {
      ftsHits = [];
    }
  }

  const contextUsed = ftsHits.map((h) => ({
    objectId: h.objectId,
    title: h.title || 'Untitled',
  }));

  const workerUrl = environment.workerUrl;
  if (workerUrl && navigator.onLine && request.accessToken) {
    try {
      const res = await fetch(`${workerUrl.replace(/\/$/, '')}/api/ai/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${request.accessToken}`,
        },
        body: JSON.stringify({
          prompt: request.prompt,
          action: request.action,
          selection: request.selection,
          documentText: request.documentText,
          contextSnippets: ftsHits.map((h) => ({
            title: h.title || 'Untitled',
            snippet: h.snippet.replace(/<\/?mark>/g, ''),
          })),
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as { text?: string };
        if (data.text && data.text.trim()) {
          return {
            text: data.text.trim(),
            source: 'cloud',
            contextUsed,
          };
        }
      }
    } catch {
      // Fall through cleanly to local offline engine
    }
  }

  return {
    text: runLocalDeterministicAi(request, ftsHits),
    source: 'local-offline',
    contextUsed,
  };
}

export async function summarizeMeetingTranscript(params: {
  transcriptLines: Array<{ timestamp: string; speaker: string; text: string }>;
  meetingTitle: string;
  db?: AbstractPowerSyncDatabase | null;
  userId?: string;
  accessToken?: string | null;
}): Promise<MeetingSummaryResult> {
  const joined = params.transcriptLines
    .map((line) => `[${line.timestamp}] ${line.speaker}: ${line.text}`)
    .join('\n');

  const rawTextOnly = params.transcriptLines.map((l) => l.text).join('\n');

  if (environment.workerUrl && navigator.onLine && params.accessToken && joined.trim()) {
    try {
      const res = await generateStudioAi({
        action: 'meeting_summary',
        prompt:
          'Summarize this meeting transcript into three sections: Summary (2-3 sentences), Key Decisions (bullet list), and Action Items (checkbox list).',
        documentText: joined,
        pageTitle: params.meetingTitle,
        db: params.db,
        userId: params.userId,
        accessToken: params.accessToken,
      });

      if (res.source === 'cloud') {
        const actionItems = extractActionItemsLocal(res.text);
        const decisions = splitSentences(res.text)
          .filter((s) => /\b(decided|agreed|approved|chosen|will use)\b/i.test(s))
          .slice(0, 4);
        return {
          summary: res.text,
          decisions,
          actionItems,
          source: 'cloud',
        };
      }
    } catch {
      // Fall through to deterministic summary
    }
  }

  const sentences = splitSentences(rawTextOnly);
  const summary =
    sentences.length > 0
      ? summarizeExtractiveLocal(rawTextOnly, params.meetingTitle)
      : 'No spoken transcript recorded yet.';

  const decisions = sentences
    .filter((s) =>
      /\b(decided|agreed|confirm|approved|aligned|ship|choose|plan to)\b/i.test(s),
    )
    .slice(0, 5);

  const actionItems = extractActionItemsLocal(rawTextOnly);

  return {
    summary,
    decisions:
      decisions.length > 0
        ? decisions
        : sentences.slice(0, 2).map((s) => `Noted: ${s}`),
    actionItems,
    source: 'local-offline',
  };
}
