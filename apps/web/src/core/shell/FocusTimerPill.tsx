import { useEffect, useRef, useState } from 'react';
import { Pause, Play, RotateCcw, Timer } from 'lucide-react';

type TimerPreset = 'focus' | 'deep' | 'break';

const PRESETS: Record<TimerPreset, { label: string; seconds: number }> = {
  focus: { label: 'Focus 25m', seconds: 25 * 60 },
  deep: { label: 'Deep 50m', seconds: 50 * 60 },
  break: { label: 'Break 5m', seconds: 5 * 60 },
};

function formatSeconds(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function FocusTimerPill() {
  const [preset, setPreset] = useState<TimerPreset>('focus');
  const [remaining, setRemaining] = useState(PRESETS.focus.seconds);
  const [running, setRunning] = useState(false);
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [running]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const selectPreset = (next: TimerPreset) => {
    setPreset(next);
    setRunning(false);
    setRemaining(PRESETS[next].seconds);
  };

  const isFinished = remaining === 0;

  return (
    <div ref={containerRef} className="relative hidden md:block">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        title="Focus Timer"
        className={`inline-flex h-[32px] items-center gap-1.5 rounded-full px-2.5 tabular-nums text-[12.5px] font-medium transition-colors ${
          running
            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] ring-1 ring-[var(--accent-primary)]/40'
            : isFinished
              ? 'bg-[var(--pill-green-bg)] text-[var(--pill-green-fg)]'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
        }`}
      >
        <Timer className="h-3.5 w-3.5 shrink-0" />
        <span>{isFinished ? 'Done' : formatSeconds(remaining)}</span>
      </button>

      {open && (
        <div
          style={{ boxShadow: 'var(--shadow-popover)' }}
          className="absolute top-10 right-0 z-50 w-[232px] rounded-[16px] border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-2.5 text-[13px]"
        >
          <div className="mb-2 flex items-center justify-between px-1">
            <span className="text-[11.5px] font-semibold uppercase tracking-[0.05em] text-[var(--text-muted)]">
              Focus Timer
            </span>
            <span className="tabular-nums text-[13px] font-semibold text-[var(--text-primary)]">
              {formatSeconds(remaining)}
            </span>
          </div>

          <div className="mb-2 grid grid-cols-3 gap-1">
            {(Object.keys(PRESETS) as TimerPreset[]).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => selectPreset(key)}
                className={`h-7 rounded-[12px] text-[11.5px] font-medium transition-colors ${
                  preset === key
                    ? 'bg-[var(--bg-active)] text-[var(--text-primary)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                }`}
              >
                {PRESETS[key].label.split(' ')[1]}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                if (remaining === 0) {
                  setRemaining(PRESETS[preset].seconds);
                }
                setRunning((prev) => !prev);
              }}
              className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[10px] bg-[var(--accent-primary)] text-[12.5px] font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              {running ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  <span>Pause</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  <span>{remaining === 0 ? 'Restart' : 'Start'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              aria-label="Reset timer"
              onClick={() => {
                setRunning(false);
                setRemaining(PRESETS[preset].seconds);
              }}
              className="flex h-8 w-8 items-center justify-center rounded-[10px] border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
