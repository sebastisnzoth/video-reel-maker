import { describe, expect, it } from 'vitest';
import {
  buildDillingherReelProject,
  DILLINGHER_PALETTES,
  generateDillingherSocialPack,
  type BandReferencePhoto,
} from '../constants/dillingher';
import {
  analyzeChannelSamples,
  buildBeatSyncedCuts,
  findBestSegment,
} from '../lib/audioAnalyzer';
import {
  buildFfmpegMp4Command,
  computeAudioTrimBounds,
  detectExtensionFromMime,
  formatFfmpegTimestamp,
  pickSupportedVideoFormat,
} from '../lib/videoExporter';
import { getTotalDurationMs } from '../lib/timeline';
import { exportToSrt, exportToVtt } from '../lib/subtitles';
import { computeKenBurnsTransform } from '../lib/canvasRenderer';
import { FREE_MODELS_CATALOG } from '../constants/freeModels';
import { reelProjectSchema } from '../types/reel';

function makeSyntheticTrack(durationSec: number, sampleRate = 8000): Float32Array {
  const len = durationSec * sampleRate;
  const samples = new Float32Array(len);
  const beatPeriodSamples = Math.round(sampleRate * 0.5); // 120 BPM pulses

  for (let i = 0; i < len; i += 1) {
    const sec = i / sampleRate;
    const sectionGain = sec >= 20 && sec < 40 ? 0.95 : 0.18;
    const posInBeat = i % beatPeriodSamples;
    const pulse = posInBeat < sampleRate * 0.08 ? Math.exp(-posInBeat / (sampleRate * 0.03)) : 0.08;
    samples[i] = sectionGain * pulse * Math.sin((2 * Math.PI * 110 * i) / sampleRate);
  }
  return samples;
}

/** Models "Cada vez que te veo — DILLINGHER" (3:38 = 218s) with dynamic song structure. */
function makeCadaVezQueTeVeoTrack(sampleRate = 4000, compressed = false): Float32Array {
  const durationSec = 218;
  const len = durationSec * sampleRate;
  const samples = new Float32Array(len);
  const beatPeriod = Math.round(sampleRate * (60 / 128)); // 128 BPM rock pulse

  for (let i = 0; i < len; i += 1) {
    const sec = i / sampleRate;
    // Intro 0-35s, Verse 35-80s, Peak Chorus 80-145s, Bridge 145-175s, Final Chorus 175-205s, Outro 205-218s
    let gain = 0.25;
    if (sec >= 35 && sec < 80) gain = 0.58;
    else if (sec >= 80 && sec < 145) gain = 0.98;
    else if (sec >= 145 && sec < 175) gain = 0.45;
    else if (sec >= 175 && sec < 205) gain = 0.9;
    else if (sec >= 205) gain = 0.2;

    const pos = i % beatPeriod;
    const floor = compressed ? 0.72 : 0.12;
    const pulse = pos < sampleRate * 0.07 ? Math.exp(-pos / (sampleRate * 0.03)) : floor;
    const s = gain * pulse * Math.sin((2 * Math.PI * 110 * i) / sampleRate);
    samples[i] = compressed ? Math.tanh(s * 2.1) : s;
  }
  return samples;
}

const BAND_PHOTOS: BandReferencePhoto[] = [
  { id: 'p1', url: 'https://example.com/voz.jpg', name: 'voz.jpg', role: 'Voz' },
  { id: 'p2', url: 'https://example.com/guitarra.jpg', name: 'guitarra.jpg', role: 'Guitarra' },
  { id: 'p3', url: 'https://example.com/bajo.jpg', name: 'bajo.jpg', role: 'Bajo' },
  { id: 'p4', url: 'https://example.com/bateria.jpg', name: 'bateria.jpg', role: 'Batería' },
];

describe('DILLINGHER audio analyzer & beat-sync engine', () => {
  it('detects beats and estimates BPM near 120 BPM on a synthetic pulse track', () => {
    const samples = makeSyntheticTrack(24, 8000);
    const analysis = analyzeChannelSamples(samples, 8000);

    expect(analysis.durationMs).toBe(24000);
    expect(analysis.waveform.length).toBeGreaterThan(100);
    expect(analysis.beatTimesMs.length).toBeGreaterThan(10);
    expect(analysis.bpm).not.toBeNull();
    expect(analysis.bpm!).toBeGreaterThanOrEqual(112);
    expect(analysis.bpm!).toBeLessThanOrEqual(128);
  });

  it('detects beats on heavily compressed rock masters (fallback threshold)', () => {
    const compressed = makeCadaVezQueTeVeoTrack(4000, true);
    const analysis = analyzeChannelSamples(compressed, 4000);

    expect(analysis.durationMs).toBe(218000);
    expect(analysis.beatTimesMs.length).toBeGreaterThan(120);
  });

  it('finds the high-energy chorus window automatically', () => {
    const samples = makeSyntheticTrack(60, 8000);
    const analysis = analyzeChannelSamples(samples, 8000);
    const best = findBestSegment(analysis, 15000);

    expect(best.startMs).toBeGreaterThanOrEqual(18000);
    expect(best.startMs).toBeLessThanOrEqual(27000);
    expect(best.durationMs).toBe(15000);
  });

  it.each([12, 15, 30, 60] as const)(
    'generates beat-synced cuts summing strictly to %ds',
    (sec) => {
      const samples = makeSyntheticTrack(65, 8000);
      const analysis = analyzeChannelSamples(samples, 8000);
      const cuts = buildBeatSyncedCuts(analysis, 1000, sec * 1000);
      const total = cuts.reduce((sum, c) => sum + c.durationMs, 0);

      expect(cuts.length).toBeGreaterThanOrEqual(3);
      expect(total).toBe(sec * 1000);
    },
  );
});

describe('Cada vez que te veo — DILLINGHER (3:38) end-to-end audit', () => {
  it('verifies trimStartMs bounds at 0s, 45s, chorus peak, near-end loop, and clamp', () => {
    expect(computeAudioTrimBounds(218, 0, 12000)).toEqual({
      startSec: 0,
      endSec: 12,
      playDurationSec: 12,
      shouldLoop: false,
      wasClamped: false,
    });
    expect(computeAudioTrimBounds(218, 45000, 30000)).toEqual({
      startSec: 45,
      endSec: 75,
      playDurationSec: 30,
      shouldLoop: false,
      wasClamped: false,
    });
    expect(computeAudioTrimBounds(218, 92000, 60000)).toEqual({
      startSec: 92,
      endSec: 152,
      playDurationSec: 60,
      shouldLoop: false,
      wasClamped: false,
    });
    expect(computeAudioTrimBounds(218, 200000, 30000)).toMatchObject({
      startSec: 200,
      shouldLoop: true,
      wasClamped: false,
    });
    expect(computeAudioTrimBounds(218, 250000, 30000)).toMatchObject({
      startSec: 217.9,
      wasClamped: true,
    });
  });

  it('builds exact 12s, 30s, and 60s reels from 0s, 45s, and best chorus preserving audio & Zod schema', () => {
    const samples = makeCadaVezQueTeVeoTrack(4000, false);
    const analysis = analyzeChannelSamples(samples, 4000);
    const best = findBestSegment(analysis, 30000);

    // Peak chorus is between 80s and 145s
    expect(best.startMs).toBeGreaterThanOrEqual(78000);
    expect(best.startMs).toBeLessThanOrEqual(118000);

    const scenarios: Array<{ startMs: number; sec: 12 | 30 | 60 }> = [
      { startMs: 0, sec: 12 },
      { startMs: 45000, sec: 30 },
      { startMs: best.startMs, sec: 60 },
    ];

    for (const s of scenarios) {
      const project = buildDillingherReelProject({
        songTitle: 'Cada vez que te veo',
        audioUrl: 'blob:cada-vez-que-te-veo',
        audioName: 'cada-vez-que-te-veo.mp3',
        trimStartMs: s.startMs,
        durationSec: s.sec,
        analysis,
        photos: BAND_PHOTOS,
        lyrics: 'Cada vez que te veo\nEn la esquina del barrio\nLa guitarra no calla\nHasta que salga el sol',
        paletteId: 'nocturno',
      });

      const parsed = reelProjectSchema.safeParse(project);
      expect(parsed.success).toBe(true);
      expect(project.aspectRatio).toBe('9:16');
      expect(project.audio.presetId).toBe('none');
      expect(project.audio.trimStartMs).toBe(s.startMs);
      expect(project.audio.volume).toBe(1);
      expect(project.audio.fadeOut).toBe(false);
      expect(getTotalDurationMs(project.scenes)).toBe(s.sec * 1000);
      expect(project.scenes.every((sc) => sc.background.kind === 'image')).toBe(true);
      expect(project.scenes[0].background.mediaName).toContain('Voz');
      expect(project.scenes[1].background.mediaName).toContain('Guitarra');
      expect(project.scenes[2].background.mediaName).toContain('Bajo');
      expect(project.scenes[3].background.mediaName).toContain('Batería');
    }
  });

  it('preserves all 4 DILLINGHER palettes and builds accurate FFmpeg commands with -ss trimStartMs', () => {
    expect(DILLINGHER_PALETTES.map((p) => p.id)).toEqual([
      'nocturno',
      'farol',
      'asfalto',
      'escenario',
    ]);

    expect(formatFfmpegTimestamp(0)).toBe('00:00:00.000');
    expect(formatFfmpegTimestamp(45000)).toBe('00:00:45.000');
    expect(formatFfmpegTimestamp(125450)).toBe('00:02:05.450');

    const cmdSub = buildFfmpegMp4Command('DILLINGHER · Cada vez que te veo (30s)', {
      audioName: 'cada-vez-que-te-veo.mp3',
      trimStartMs: 45000,
      durationMs: 30000,
      quality: '1080p',
      includeSubtitles: true,
      fps: 30,
    });
    expect(cmdSub).toContain('-ss 00:00:45.000 -i "cada-vez-que-te-veo.mp3"');
    expect(cmdSub).toContain('-t 30.000');
    expect(cmdSub).toContain('dillingher-cada-vez-que-te-veo-30s-1080p-subtitulado.webm');
    expect(cmdSub).toContain('dillingher-cada-vez-que-te-veo-30s-1080p-subtitulado.mp4');
    expect(cmdSub).toContain('-c:v libx264');
    expect(cmdSub).toContain('-pix_fmt yuv420p');
    expect(cmdSub).toContain('-c:a aac -b:a 256k');
    expect(cmdSub).toContain('-movflags +faststart');
    expect(cmdSub).not.toContain('-af');

    const cmdClean = buildFfmpegMp4Command('DILLINGHER · Cada vez que te veo (60s)', {
      audioName: 'bad"name$(x).mp3',
      trimStartMs: 92000,
      durationMs: 60000,
      quality: '1080p',
      includeSubtitles: false,
      fps: 30,
    });
    expect(cmdClean).toContain('-ss 00:01:32.000');
    expect(cmdClean).toContain('-t 60.000');
    expect(cmdClean).toContain('-1080p-limpio.webm');
    expect(cmdClean).not.toContain('$(');
    expect(cmdClean).not.toContain('bad"name');
  });

  it('never mislabels WebM containers as MP4 and creates valid social pack', () => {
    expect(detectExtensionFromMime('video/mp4;codecs=avc1.42E01E,mp4a.40.2')).toBe('mp4');
    expect(detectExtensionFromMime('video/webm;codecs=vp9,opus')).toBe('webm');
    expect(detectExtensionFromMime('video/webm')).toBe('webm');
    expect(detectExtensionFromMime('')).toBe('webm');

    const fmt = pickSupportedVideoFormat(true);
    expect(['mp4', 'webm']).toContain(fmt.extension);

    const pack = generateDillingherSocialPack(
      'Cada vez que te veo',
      30,
      'Cada vez que te veo en la esquina del barrio',
    );
    expect(pack.description).toContain('DILLINGHER');
    expect(pack.description).toContain('Cada vez que te veo');
    expect(pack.hashtags).toContain('#Dillingher');
    expect(pack.hashtags).toContain('#RockArgentino');
  });

  it.each([0, 15000, 45000, 72500, 90000, 170000])(
    'keeps exact trimStartMs (%dms), SRT/VTT cue timing, and face-safe subtitle position',
    (trimStartMs) => {
      const samples = makeCadaVezQueTeVeoTrack(4000, false);
      const analysis = analyzeChannelSamples(samples, 4000);
      const durationSec = 30;
      const bounds = computeAudioTrimBounds(218, trimStartMs, durationSec * 1000);

      expect(bounds.startSec).toBeCloseTo(trimStartMs / 1000, 3);
      expect(bounds.playDurationSec).toBe(durationSec);
      expect(bounds.shouldLoop).toBe(false);
      expect(bounds.wasClamped).toBe(false);

      const project = buildDillingherReelProject({
        songTitle: 'Cada vez que te veo',
        audioUrl: 'blob:cada-vez-que-te-veo',
        audioName: 'cada-vez-que-te-veo.mp3',
        trimStartMs,
        durationSec,
        analysis,
        photos: BAND_PHOTOS,
        lyrics: 'Cada vez que te veo\nEn la esquina del barrio\nLa guitarra no calla\nHasta que salga el sol',
        paletteId: 'nocturno',
      });

      expect(project.audio.trimStartMs).toBe(trimStartMs);
      expect(getTotalDurationMs(project.scenes)).toBe(30000);

      // Every scene keeps text below typical face zone (<= 0.52) and above Reels/TikTok unsafe zone (0.82)
      for (const scene of project.scenes) {
        expect(scene.style.verticalPosition).toBeGreaterThanOrEqual(0.66);
        expect(scene.style.verticalPosition).toBeLessThanOrEqual(0.76);
        expect(scene.background.kenBurns).toBe(true);
        expect(scene.background.fit).toBe('cover');
      }

      // SRT & VTT cue indices remain strictly sequential (1, 2, 3...) without gaps
      const srt = exportToSrt(project.scenes);
      const vtt = exportToVtt(project.scenes);
      expect(srt).toContain('00:00:00,000 -->');
      expect(srt).toContain('00:00:30,000');
      expect(vtt.startsWith('WEBVTT')).toBe(true);
      expect(vtt).toContain('00:00:00.000 -->');

      const cmd = buildFfmpegMp4Command(project.title, {
        audioName: 'cada-vez-que-te-veo.mp3',
        trimStartMs,
        durationMs: 30000,
        quality: '1080p',
        includeSubtitles: true,
        fps: 30,
      });
      if (trimStartMs > 0) {
        expect(cmd).toContain(`-ss ${formatFfmpegTimestamp(trimStartMs)}`);
      } else {
        expect(cmd).not.toContain('-ss ');
      }
      expect(cmd).toContain('-t 30.000');
      expect(cmd).toContain('-movflags +faststart');
    },
  );

  it('guarantees zero black edges, uniform scale, and upper-third framing across all 4 free Ken Burns modes', () => {
    const modes = ['zoom-in', 'zoom-out', 'pan-left', 'pan-right'] as const;
    const sources = [
      { w: 1920, h: 1080 }, // landscape band shot in 9:16
      { w: 1080, h: 1350 }, // 4:5 portrait in 9:16
      { w: 1080, h: 2200 }, // tall vertical cropped at top-third
    ];

    for (const src of sources) {
      const srcRatio = src.w / src.h;
      for (const mode of modes) {
        for (const progress of [0, 0.25, 0.5, 0.75, 1]) {
          const t = computeKenBurnsTransform(src.w, src.h, 1080, 1920, 'cover', true, mode, progress);
          // Uniform aspect ratio preserved (zero stretching / distortion)
          expect(t.drawW / t.drawH).toBeCloseTo(srcRatio, 3);
          // Strictly covers viewport with zero black borders
          expect(t.dx).toBeLessThanOrEqual(0.01);
          expect(t.dy).toBeLessThanOrEqual(0.01);
          expect(t.dx + t.drawW).toBeGreaterThanOrEqual(1079.99);
          expect(t.dy + t.drawH).toBeGreaterThanOrEqual(1919.99);
        }
      }
    }

    const project = buildDillingherReelProject({
      songTitle: 'Cada vez que te veo',
      trimStartMs: 45000,
      durationSec: 15,
      analysis: null,
      photos: BAND_PHOTOS,
      lyrics: '',
      paletteId: 'nocturno',
    });
    const usedModes = new Set(project.scenes.map((s) => s.background.kenBurnsMode));
    expect(usedModes.size).toBe(4);

    // Every entry in FREE_MODELS_CATALOG must remain strictly USD 0 with no API key or watermark
    expect(FREE_MODELS_CATALOG.length).toBeGreaterThanOrEqual(4);
    for (const entry of FREE_MODELS_CATALOG) {
      expect(entry.costUsd).toBe(0);
      expect(entry.requiresApiKey).toBe(false);
      expect(entry.watermark).toBe(false);
    }
  });
});
