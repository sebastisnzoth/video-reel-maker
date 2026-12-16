import type { AudioPresetId, AudioSettings } from '../types/reel';

interface SynthTrackSpec {
  bpm: number;
  notesHz: number[];
  bassHz: number[];
  wave: OscillatorType;
  filterFreq: number;
  pulseStrength: number;
}

const SYNTH_SPECS: Record<Exclude<AudioPresetId, 'none'>, SynthTrackSpec> = {
  energetic: {
    bpm: 120,
    notesHz: [261.63, 329.63, 392.0, 523.25, 440.0, 392.0, 329.63, 293.66],
    bassHz: [130.81, 130.81, 110.0, 110.0, 87.31, 87.31, 98.0, 98.0],
    wave: 'sawtooth',
    filterFreq: 950,
    pulseStrength: 0.9,
  },
  lofi: {
    bpm: 86,
    notesHz: [220.0, 261.63, 329.63, 392.0, 293.66, 349.23, 329.63, 246.94],
    bassHz: [110.0, 110.0, 98.0, 98.0, 87.31, 87.31, 82.41, 82.41],
    wave: 'triangle',
    filterFreq: 680,
    pulseStrength: 0.45,
  },
  pop: {
    bpm: 112,
    notesHz: [329.63, 392.0, 493.88, 523.25, 440.0, 392.0, 329.63, 392.0],
    bassHz: [164.81, 130.81, 146.83, 196.0],
    wave: 'triangle',
    filterFreq: 1300,
    pulseStrength: 0.72,
  },
  ambient: {
    bpm: 72,
    notesHz: [261.63, 329.63, 392.0, 493.88],
    bassHz: [130.81, 98.0, 110.0, 87.31],
    wave: 'sine',
    filterFreq: 520,
    pulseStrength: 0.2,
  },
  cinematic: {
    bpm: 96,
    notesHz: [196.0, 233.08, 293.66, 392.0, 311.13, 293.66, 233.08, 196.0],
    bassHz: [98.0, 98.0, 77.78, 77.78, 87.31, 87.31, 65.41, 98.0],
    wave: 'sawtooth',
    filterFreq: 640,
    pulseStrength: 0.85,
  },
};

/**
 * Generates an AudioBuffer loop using pure Web Audio synthesis (no external network requests or CORS issues).
 */
export async function renderSynthBuffer(
  presetId: Exclude<AudioPresetId, 'none'>,
  durationSeconds: number,
  sampleRate = 44100,
): Promise<AudioBuffer> {
  const safeDuration = Math.max(1, Math.min(180, durationSeconds));
  const length = Math.ceil(safeDuration * sampleRate);
  const offline = new OfflineAudioContext(2, length, sampleRate);
  const spec = SYNTH_SPECS[presetId];
  const beatDur = 60 / spec.bpm;

  const master = offline.createGain();
  master.gain.setValueAtTime(0.45, 0);
  const filter = offline.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(spec.filterFreq, 0);
  filter.connect(master);
  master.connect(offline.destination);

  let step = 0;
  for (let t = 0; t < safeDuration; t += beatDur / 2) {
    const noteHz = spec.notesHz[step % spec.notesHz.length];
    const osc = offline.createOscillator();
    const env = offline.createGain();
    osc.type = spec.wave;
    osc.frequency.setValueAtTime(noteHz, t);

    const noteLen = presetId === 'ambient' ? beatDur * 1.8 : beatDur * 0.45;
    const peak = presetId === 'ambient' ? 0.14 : 0.11;
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(peak, t + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, Math.min(safeDuration, t + noteLen));

    osc.connect(env);
    env.connect(filter);
    osc.start(t);
    osc.stop(Math.min(safeDuration, t + noteLen + 0.03));

    // Soft kick/bass on quarter notes
    if (step % 2 === 0) {
      const bassOsc = offline.createOscillator();
      const bassEnv = offline.createGain();
      bassOsc.type = 'sine';
      const baseHz = spec.bassHz[Math.floor(step / 2) % spec.bassHz.length];
      bassOsc.frequency.setValueAtTime(baseHz * (1 + spec.pulseStrength * 0.35), t);
      bassOsc.frequency.exponentialRampToValueAtTime(baseHz, t + 0.09);

      bassEnv.gain.setValueAtTime(0.0001, t);
      bassEnv.gain.exponentialRampToValueAtTime(0.16 + spec.pulseStrength * 0.08, t + 0.015);
      bassEnv.gain.exponentialRampToValueAtTime(0.0001, Math.min(safeDuration, t + beatDur * 0.85));

      bassOsc.connect(bassEnv);
      bassEnv.connect(master);
      bassOsc.start(t);
      bassOsc.stop(Math.min(safeDuration, t + beatDur * 0.9));
    }

    step += 1;
  }

  // Smooth fade-in and fade-out
  master.gain.setValueAtTime(0.0001, 0);
  master.gain.linearRampToValueAtTime(0.45, Math.min(0.4, safeDuration * 0.15));
  if (safeDuration > 1.2) {
    master.gain.setValueAtTime(0.45, safeDuration - 0.8);
    master.gain.linearRampToValueAtTime(0.0001, safeDuration);
  }

  return offline.startRendering();
}

export class ReelAudioPlayer {
  private ctx: AudioContext | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private customAudio: HTMLAudioElement | null = null;
  private cachedPreset: { id: AudioPresetId; buffer: AudioBuffer } | null = null;
  private activeToken = 0;

  async start(settings: AudioSettings, offsetMs = 0, _durationMs = 16000): Promise<void> {
    this.stop();
    if (settings.muted || settings.volume <= 0) return;

    const token = ++this.activeToken;

    if (settings.customUrl) {
      const audio = new Audio(settings.customUrl);
      // Keep original song strictly untouched: natural playbackRate = 1, preservesPitch = true.
      audio.playbackRate = 1;
      const pitchAudio = audio as HTMLAudioElement & {
        preservesPitch?: boolean;
        mozPreservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
      };
      pitchAudio.preservesPitch = true;
      pitchAudio.mozPreservesPitch = true;
      pitchAudio.webkitPreservesPitch = true;
      // Never use native loop=true because native loop resets to 0:00 instead of trimStartMs.
      audio.loop = false;
      audio.volume = Math.max(0, Math.min(1, settings.volume));
      const baseStartSec = Math.max(0, (settings.trimStartMs ?? 0) / 1000);
      const targetStartSec = baseStartSec + Math.max(0, offsetMs / 1000);

      const handleEnded = () => {
        if (token !== this.activeToken) return;
        audio.currentTime =
          Number.isFinite(audio.duration) && audio.duration > 0
            ? Math.min(Math.max(0, audio.duration - 0.1), baseStartSec)
            : baseStartSec;
        void audio.play().catch(() => {
          // ignore autoplay error
        });
      };
      audio.onended = handleEnded;
      this.customAudio = audio;

      // Wait for metadata before seeking/playing so Safari & Chrome never play from 0:00 first.
      if (audio.readyState < 1) {
        await new Promise<void>((resolve) => {
          const done = () => {
            audio.removeEventListener('loadedmetadata', done);
            audio.removeEventListener('error', done);
            resolve();
          };
          audio.addEventListener('loadedmetadata', done, { once: true });
          audio.addEventListener('error', done, { once: true });
          audio.load();
        });
      }
      if (token !== this.activeToken) {
        audio.onended = null;
        return;
      }

      if (Number.isFinite(audio.duration) && audio.duration > 0) {
        const clampedStart =
          targetStartSec >= audio.duration
            ? Math.min(Math.max(0, audio.duration - 0.1), baseStartSec)
            : targetStartSec;
        try {
          audio.currentTime = Math.max(0, clampedStart);
        } catch {
          // Ignore seek errors on unseekable streams
        }
      } else if (targetStartSec > 0) {
        try {
          audio.currentTime = targetStartSec;
        } catch {
          // Ignore
        }
      }

      await audio.play().catch(() => {
        // Autoplay restriction or unsupported format — fail silently during preview
      });
      return;
    }

    if (settings.presetId === 'none') return;

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      let buffer: AudioBuffer;
      if (this.cachedPreset && this.cachedPreset.id === settings.presetId) {
        buffer = this.cachedPreset.buffer;
      } else {
        buffer = await renderSynthBuffer(settings.presetId, 16, this.ctx.sampleRate);
        this.cachedPreset = { id: settings.presetId, buffer };
      }

      if (token !== this.activeToken) return;

      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const gain = this.ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, settings.volume));

      source.connect(gain);
      gain.connect(this.ctx.destination);
      const startOffset = (offsetMs / 1000) % buffer.duration;
      source.start(0, startOffset);

      this.source = source;
      this.gain = gain;
    } catch {
      // Ignore Web Audio errors in headless environments
    }
  }

  setVolume(volume: number, muted: boolean): void {
    const target = muted ? 0 : Math.max(0, Math.min(1, volume));
    if (this.gain) {
      this.gain.gain.value = target;
    }
    if (this.customAudio) {
      this.customAudio.volume = target;
    }
  }

  stop(): void {
    this.activeToken += 1;
    if (this.source) {
      try {
        this.source.stop();
        this.source.disconnect();
      } catch {
        // already stopped
      }
      this.source = null;
    }
    if (this.gain) {
      try {
        this.gain.disconnect();
      } catch {
        // ignore
      }
      this.gain = null;
    }
    if (this.customAudio) {
      this.customAudio.onended = null;
      this.customAudio.pause();
      this.customAudio = null;
    }
  }

  dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

export async function previewAudioPreset(presetId: AudioPresetId, volume = 0.4): Promise<ReelAudioPlayer | null> {
  if (presetId === 'none') return null;
  const player = new ReelAudioPlayer();
  await player.start(
    { presetId, volume, fadeOut: true, muted: false },
    0,
    8000,
  );
  return player;
}
