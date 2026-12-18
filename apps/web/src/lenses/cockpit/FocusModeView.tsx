import { useEffect, useState, type FormEvent } from 'react';
import type { TimeBlock } from '@aether/shared';
import { motion } from 'motion/react';
import { CheckCircle2, Pause, Play, Send, X } from 'lucide-react';
import { useObjectMutations, useTimeBlockMutations } from '@/core/db';
import { FADE_IN_FAST } from '@/design/motion';
import { Badge, IconButton, KbdShortcut, Surface } from '@/design/primitives';
import { classifyTextPayload } from '@/lenses/shelf/classifier';
import { useDialogFocus } from '@/core/ui/useDialogFocus';

export interface FocusModeViewProps {
  block: TimeBlock;
  onExit: () => void;
  onNotify: (message: string) => void;
}

function formatCountdown(seconds: number): string {
  const clamped = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

export function FocusModeView({
  block,
  onExit,
  onNotify,
}: FocusModeViewProps) {
  const dialogRef = useDialogFocus(true, onExit);
  const { createObject } = useObjectMutations();
  const { completeTimeBlock } = useTimeBlockMutations();

  const initialSeconds = Math.max(
    0,
    Math.round((Date.parse(block.end_at) - Date.now()) / 1000),
  );
  const [remainingSeconds, setRemainingSeconds] = useState(initialSeconds);
  const [paused, setPaused] = useState(false);
  const [scratchpad, setScratchpad] = useState('');

  useEffect(() => {
    if (paused) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [paused]);

  const handleSaveScratchpad = async (event: FormEvent) => {
    event.preventDefault();
    const text = scratchpad.trim();
    if (!text) return;
    const classified = classifyTextPayload(text);
    await createObject({
      type: 'shelf_item',
      title: classified.title,
      content: classified.content,
      properties: classified.properties,
    });
    setScratchpad('');
    onNotify('Captured focus thought to Shelf');
  };

  const handleComplete = async () => {
    await completeTimeBlock(block);
    onNotify(`Completed "${block.title}"`);
    onExit();
  };

  return (
    <motion.div
      ref={dialogRef}
      variants={FADE_IN_FAST}
      initial="initial"
      animate="animate"
      exit="exit"
      role="dialog"
      aria-modal="true"
      aria-label="Focus Mode"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[var(--bg-canvas)]/90 p-6"
    >
      <div className="absolute top-5 right-5 flex items-center gap-2">
        <KbdShortcut keys={['ESC']} />
        <IconButton label="Exit Focus Mode" onClick={onExit}>
          <X className="h-4 w-4" />
        </IconButton>
      </div>

      <Surface
        variant="elevated"
        className="flex w-full max-w-lg flex-col items-center rounded-2xl p-8 text-center shadow-2xl"
      >
        <Badge tone="accent" className="mb-4">
          Focus Mode
        </Badge>

        <h2 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
          {block.title}
        </h2>

        <div className="my-8 font-mono text-6xl font-semibold tracking-tight text-[var(--text-primary)]">
          {formatCountdown(remainingSeconds)}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setPaused((prev) => !prev)}
            className="inline-flex h-9 items-center gap-2 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-4 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]"
          >
            {paused ? (
              <>
                <Play className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
                <span>Resume</span>
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
                <span>Pause</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              void handleComplete();
            }}
            className="inline-flex h-9 items-center gap-2 rounded-[14px] border border-[var(--pill-green-fg)] bg-[var(--pill-green-bg)] px-4 text-xs font-medium text-[var(--pill-green-fg)] hover:bg-[var(--pill-green-bg)]"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Complete Block</span>
          </button>
        </div>

        <form
          onSubmit={(e) => {
            void handleSaveScratchpad(e);
          }}
          className="mt-8 flex w-full gap-2 border-t border-[var(--border-hairline)] pt-6"
        >
          <input
            type="text"
            value={scratchpad}
            onChange={(e) => setScratchpad(e.target.value)}
            placeholder="Distraction scratchpad — save thought to Shelf…"
            aria-label="Focus scratchpad"
            className="h-9 flex-1 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-primary)] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!scratchpad.trim()}
            aria-label="Save scratchpad note"
            className="inline-flex h-9 items-center gap-1.5 rounded-[14px] border border-[var(--border-hairline)] bg-[var(--bg-hover)] px-3 text-xs text-[var(--text-primary)] hover:border-[var(--accent-primary)] disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5 text-[var(--accent-primary)]" />
          </button>
        </form>
      </Surface>
    </motion.div>
  );
}
