import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import {
  Check,
  CheckSquare,
  Mic,
  Pause,
  Play,
  Send,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  summarizeMeetingTranscript,
  type MeetingSummaryResult,
} from '@/core/ai';
import { useDatabase, useObjectMutations, useObjects } from '@/core/db';
import {
  formatElapsedTimestamp,
  LocalTranscriptionEngine,
  type TranscriptSegment,
  type TranscriptionStatus,
} from '@/core/notetaker';

function parseSegments(raw: unknown): TranscriptSegment[] {
  if (typeof raw !== 'string' || !raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TranscriptSegment[]) : [];
  } catch {
    return [];
  }
}

function parseSummary(raw: unknown): MeetingSummaryResult | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    return JSON.parse(raw) as MeetingSummaryResult;
  } catch {
    return null;
  }
}

export function NotetakerNodeView({
  node,
  updateAttributes,
  extension,
}: NodeViewProps) {
  const { db, session, userId } = useDatabase();
  const { data: people } = useObjects('person');
  const { createObject, createEdge } = useObjectMutations();
  const noteId = (extension.options as { noteId?: string }).noteId || '';

  const meetingTitle = (node.attrs.meetingTitle as string) || 'Untitled Meeting';
  const autoStart = node.attrs.autoStart === true;
  const segments = useMemo(
    () => parseSegments(node.attrs.segmentsJson),
    [node.attrs.segmentsJson],
  );
  const summary = useMemo(
    () => parseSummary(node.attrs.summaryJson),
    [node.attrs.summaryJson],
  );

  const [status, setStatus] = useState<TranscriptionStatus>('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [speaker, setSpeaker] = useState('Me');
  const [interimText, setInterimText] = useState('');
  const [audioLevels, setAudioLevels] = useState<number[]>([
    0.18, 0.25, 0.18, 0.25, 0.18,
  ]);
  const [manualLine, setManualLine] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [sentToCockpit, setSentToCockpit] = useState(false);

  const speakerRef = useRef(speaker);
  speakerRef.current = speaker;
  const elapsedRef = useRef(elapsedSec);
  elapsedRef.current = elapsedSec;
  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;

  const appendSegment = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const next: TranscriptSegment = {
        id: crypto.randomUUID(),
        timestamp: formatElapsedTimestamp(elapsedRef.current),
        speaker: speakerRef.current,
        text: clean,
      };
      const updated = [...segmentsRef.current, next];
      segmentsRef.current = updated;
      updateAttributes({ segmentsJson: JSON.stringify(updated) });
    },
    [updateAttributes],
  );

  const engineRef = useRef<LocalTranscriptionEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new LocalTranscriptionEngine({
      onFinalSegment: appendSegment,
      onInterimText: setInterimText,
      onAudioLevel: setAudioLevels,
      onStatusChange: setStatus,
      onNotice: setNotice,
    });
  }

  useEffect(() => {
    if (status !== 'listening') return;
    const timer = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [status]);

  useEffect(() => {
    if (autoStart) {
      updateAttributes({ autoStart: false });
      void engineRef.current?.start();
    }
    return () => {
      engineRef.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStopAndSummarize = async () => {
    engineRef.current?.stop();
    setIsSummarizing(true);
    try {
      const result = await summarizeMeetingTranscript({
        transcriptLines: segmentsRef.current,
        meetingTitle,
        db,
        userId,
        accessToken: session?.access_token ?? null,
      });
      updateAttributes({ summaryJson: JSON.stringify(result) });
      setSentToCockpit(false);
    } finally {
      setIsSummarizing(false);
    }
  };

  const handleSendActionItemsToCockpit = async () => {
    if (!summary || summary.actionItems.length === 0) return;
    for (const itemTitle of summary.actionItems) {
      const task = await createObject({
        type: 'task',
        title: itemTitle,
        properties: {
          status: 'inbox',
          priority: 'medium',
          estimatedMinutes: 30,
        },
      });
      if (noteId) {
        await createEdge({
          sourceId: task.id,
          targetId: noteId,
          relationType: 'derived_from',
          metadata: {
            contextSnippet: `Meeting: ${meetingTitle}`,
            derivedAt: new Date().toISOString(),
          },
        });
      }
    }
    setSentToCockpit(true);
  };

  const speakerOptions = useMemo(() => {
    const names = ['Me', 'Guest'];
    for (const p of people) {
      if (p.title.trim()) {
        names.push(`@${p.title.trim()}`);
      }
    }
    return names;
  }, [people]);

  return (
    <NodeViewWrapper className="my-3" contentEditable={false}>
      <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-[var(--text-primary)]">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-3">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[var(--accent-soft)] text-[var(--accent-primary)]">
              <Mic className="h-4 w-4" />
            </div>
            <input
              type="text"
              value={meetingTitle}
              onChange={(e) => updateAttributes({ meetingTitle: e.target.value })}
              className="min-w-0 flex-1 bg-transparent text-[16px] font-semibold text-[var(--text-primary)] focus:outline-none"
              placeholder="Meeting title"
            />
          </div>

          <div className="flex items-center gap-2">
            {/* Audio Level Bars (transform-only GPU animation) */}
            <div className="flex h-6 items-center gap-[3px] px-1.5" aria-hidden="true">
              {audioLevels.map((lvl, idx) => (
                <span
                  key={idx}
                  style={{
                    transform: `scaleY(${status === 'listening' ? lvl : 0.2})`,
                  }}
                  className={`h-4 w-[2.5px] origin-center rounded-full transition-transform duration-100 ${
                    status === 'listening'
                      ? 'bg-[var(--accent-primary)]'
                      : 'bg-[var(--text-muted)]'
                  }`}
                />
              ))}
            </div>

            <span className="tabular-nums text-[13px] tabular-nums text-[var(--text-secondary)]">
              {formatElapsedTimestamp(elapsedSec)}
            </span>

            <select
              aria-label="Active speaker"
              value={speaker}
              onChange={(e) => setSpeaker(e.target.value)}
              className="h-8 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-2 text-[13px] text-[var(--text-primary)] focus:border-[var(--accent-primary)] focus:outline-none"
            >
              {speakerOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>

            {status === 'listening' ? (
              <button
                type="button"
                onClick={() => engineRef.current?.pause()}
                className="notion-btn-secondary !h-8 !px-2.5 !text-[13px]"
              >
                <Pause className="h-3.5 w-3.5" />
                <span>Pause</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void engineRef.current?.start()}
                className="notion-btn-secondary !h-8 !px-2.5 !text-[13px]"
              >
                <Play className="h-3.5 w-3.5" />
                <span>{status === 'paused' ? 'Resume' : 'Start'}</span>
              </button>
            )}

            <button
              type="button"
              disabled={isSummarizing}
              onClick={() => void handleStopAndSummarize()}
              className="notion-btn-blue !h-8 !px-3 !text-[13px]"
            >
              <Square className="h-3 w-3" />
              <span>{isSummarizing ? 'Summarizing…' : 'Stop & Summarize'}</span>
            </button>
          </div>
        </div>

        {notice && (
          <p className="mt-2.5 text-[12.5px] text-[var(--text-secondary)]">
            {notice}
          </p>
        )}

        {/* Transcript Body */}
        <div className="mt-3 max-h-60 space-y-1.5 overflow-y-auto pr-1">
          {segments.length === 0 && !interimText ? (
            <p className="text-[14px] text-[var(--text-secondary)]">
              Start recording or add a transcript line below to capture speaker-segmented notes.
            </p>
          ) : (
            segments.map((seg) => (
              <div
                key={seg.id}
                className="flex items-baseline gap-2.5 text-[14.5px] leading-[1.5]"
              >
                <span className="shrink-0 tabular-nums text-[12px] text-[var(--text-muted)]">
                  [{seg.timestamp}]
                </span>
                <span className="shrink-0 font-semibold text-[var(--accent-text)]">
                  {seg.speaker}:
                </span>
                <span className="text-[var(--text-primary)]">{seg.text}</span>
              </div>
            ))
          )}

          {interimText && (
            <div className="flex items-baseline gap-2.5 text-[14.5px] leading-[1.5] text-[var(--text-secondary)] italic">
              <span className="shrink-0 tabular-nums text-[12px]">
                [{formatElapsedTimestamp(elapsedSec)}]
              </span>
              <span className="shrink-0 font-semibold">{speaker}:</span>
              <span>{interimText}</span>
            </div>
          )}
        </div>

        {/* Manual / Simulated Transcript Fallback Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualLine.trim()) return;
            appendSegment(manualLine);
            setManualLine('');
          }}
          className="mt-3 flex items-center gap-2"
        >
          <input
            type="text"
            value={manualLine}
            onChange={(e) => setManualLine(e.target.value)}
            placeholder={`Add transcript line as ${speaker} (press Enter)…`}
            className="h-9 flex-1 rounded-[10px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-placeholder)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
          <button
            type="submit"
            className="notion-btn-secondary !h-9 !px-3 !text-[13px]"
          >
            <Send className="h-3.5 w-3.5" />
            <span>Add line</span>
          </button>
        </form>

        {/* Post-Meeting Summary */}
        {summary && (
          <div className="mt-4 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3.5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--accent-text)]">
                <Sparkles className="h-3.5 w-3.5" />
                <span>Meeting Summary</span>
              </div>

              {summary.actionItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleSendActionItemsToCockpit()}
                  className="notion-btn-blue !h-7 !px-2.5 !text-[12.5px]"
                >
                  {sentToCockpit ? (
                    <>
                      <Check className="h-3.5 w-3.5" />
                      <span>Sent {summary.actionItems.length} to Cockpit</span>
                    </>
                  ) : (
                    <>
                      <CheckSquare className="h-3.5 w-3.5" />
                      <span>Send Action Items to Cockpit</span>
                    </>
                  )}
                </button>
              )}
            </div>

            <div className="space-y-3 text-[14px] leading-[1.5]">
              <div>
                <div className="mb-1 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                  Summary
                </div>
                <p className="whitespace-pre-line text-[var(--text-primary)]">
                  {summary.summary}
                </p>
              </div>

              {summary.decisions.length > 0 && (
                <div>
                  <div className="mb-1 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                    Key Decisions
                  </div>
                  <ul className="list-disc space-y-0.5 pl-4 text-[var(--text-primary)]">
                    {summary.decisions.map((d, idx) => (
                      <li key={idx}>{d}</li>
                    ))}
                  </ul>
                </div>
              )}

              {summary.actionItems.length > 0 && (
                <div>
                  <div className="mb-1 text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
                    Action Items
                  </div>
                  <ul className="space-y-1 text-[var(--text-primary)]">
                    {summary.actionItems.map((item, idx) => (
                      <li key={idx} className="flex items-center gap-2">
                        <CheckSquare className="h-3.5 w-3.5 shrink-0 text-[var(--accent-primary)]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </NodeViewWrapper>
  );
}
