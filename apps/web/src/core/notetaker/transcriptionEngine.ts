export interface TranscriptSegment {
  id: string;
  timestamp: string;
  speaker: string;
  text: string;
}

export type TranscriptionStatus = 'idle' | 'listening' | 'paused' | 'unsupported';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function formatElapsedTimestamp(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export interface TranscriptionEngineCallbacks {
  onFinalSegment: (text: string) => void;
  onInterimText: (text: string) => void;
  onAudioLevel: (levels: number[]) => void;
  onStatusChange: (status: TranscriptionStatus) => void;
  onNotice?: (message: string) => void;
}

export class LocalTranscriptionEngine {
  private readonly callbacks: TranscriptionEngineCallbacks;
  private recognition: SpeechRecognitionInstance | null = null;
  private mediaStream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private levelRafId: number | null = null;
  private status: TranscriptionStatus = 'idle';
  private shouldKeepListening = false;

  constructor(callbacks: TranscriptionEngineCallbacks) {
    this.callbacks = callbacks;
  }

  static isSpeechApiSupported(): boolean {
    return getSpeechRecognitionCtor() !== null;
  }

  async start(): Promise<void> {
    this.shouldKeepListening = true;
    await this.startAudioMeter();

    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      this.setStatus('unsupported');
      this.callbacks.onNotice?.(
        'Web Speech API unavailable in this browser. Use manual transcript input below.',
      );
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang = navigator.language || 'en-US';

      recognition.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (!result) continue;
          const transcript = result[0]?.transcript?.trim() ?? '';
          if (!transcript) continue;
          if (result.isFinal) {
            this.callbacks.onFinalSegment(transcript);
          } else {
            interim = interim ? `${interim} ${transcript}` : transcript;
          }
        }
        this.callbacks.onInterimText(interim);
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          this.shouldKeepListening = false;
          this.setStatus('unsupported');
          this.callbacks.onNotice?.(
            'Microphone permission denied. Type or paste transcript lines manually.',
          );
          return;
        }
        if (event.error !== 'no-speech' && event.error !== 'aborted') {
          this.callbacks.onNotice?.(`Speech capture notice: ${event.error}`);
        }
      };

      recognition.onend = () => {
        if (this.shouldKeepListening && this.status === 'listening') {
          try {
            recognition.start();
          } catch {
            // Ignore restart race
          }
        }
      };

      this.recognition = recognition;
      recognition.start();
      this.setStatus('listening');
    } catch {
      this.setStatus('unsupported');
      this.callbacks.onNotice?.(
        'Could not start speech recognition. Use manual transcript capture.',
      );
    }
  }

  pause(): void {
    this.shouldKeepListening = false;
    this.callbacks.onInterimText('');
    try {
      this.recognition?.stop();
    } catch {
      // Ignore
    }
    this.setStatus('paused');
    this.callbacks.onAudioLevel([0.15, 0.15, 0.15, 0.15, 0.15]);
  }

  async resume(): Promise<void> {
    await this.start();
  }

  stop(): void {
    this.shouldKeepListening = false;
    this.callbacks.onInterimText('');
    try {
      this.recognition?.stop();
    } catch {
      // Ignore
    }
    this.recognition = null;
    this.stopAudioMeter();
    this.setStatus('idle');
  }

  private setStatus(next: TranscriptionStatus): void {
    this.status = next;
    this.callbacks.onStatusChange(next);
  }

  private async startAudioMeter(): Promise<void> {
    if (this.analyser || !navigator.mediaDevices?.getUserMedia) {
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.mediaStream = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      this.audioContext = ctx;
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 32;
      source.connect(analyser);
      this.analyser = analyser;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        if (!this.analyser) return;
        this.analyser.getByteFrequencyData(data);
        const bars = [0, 1, 2, 3, 4].map((idx) => {
          const sample = data[idx * 2] ?? 0;
          return Math.max(0.15, Math.min(1, sample / 160));
        });
        this.callbacks.onAudioLevel(
          this.status === 'listening' ? bars : [0.15, 0.15, 0.15, 0.15, 0.15],
        );
        this.levelRafId = window.requestAnimationFrame(tick);
      };
      this.levelRafId = window.requestAnimationFrame(tick);
    } catch {
      this.callbacks.onAudioLevel([0.2, 0.35, 0.25, 0.4, 0.2]);
    }
  }

  private stopAudioMeter(): void {
    if (this.levelRafId !== null) {
      window.cancelAnimationFrame(this.levelRafId);
      this.levelRafId = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }
    if (this.audioContext) {
      void this.audioContext.close().catch(() => {});
      this.audioContext = null;
    }
    this.analyser = null;
    this.callbacks.onAudioLevel([0.15, 0.15, 0.15, 0.15, 0.15]);
  }
}
