import { describe, expect, it } from 'vitest';
import {
  buildDillingherReelProject,
  generateDillingherSocialPack,
  type BandReferencePhoto,
} from '../constants/dillingher';
import {
  analyzeChannelSamples,
  buildBeatSyncedCuts,
  findBestSegment,
} from '../lib/audioAnalyzer';
import { buildFfmpegMp4Command, pickSupportedVideoFormat } from '../lib/videoExporter';
import { getTotalDurationMs } from '../lib/timeline';

function makeSyntheticTrack(durationSec: number, sampleRate = 8000): Float32Array {
  const len = durationSec * sampleRate;
  const samples = new Float32Array(len);
  const beatPeriodSamples = Math.round(sampleRate * 0.5); // 120 BPM pulses

  for (let i = 0; i < len; i += 1) {
    const sec = i / sampleRate;
    // Quiet intro (0-20s), loud chorus (20-40s), quiet outro (40-60s)
    const sectionGain = sec >= 20 && sec < 40 ? 0.95 : 0.18;
    const posInBeat = i % beatPeriodSamples;
    const pulse = posInBeat < sampleRate * 0.08 ? Math.exp(-posInBeat / (sampleRate * 0.03)) : 0.08;
    samples[i] = sectionGain * pulse * Math.sin((2 * Math.PI * 110 * i) / sampleRate);
  }
  return samples;
}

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

  it('finds the high-energy chorus window automatically', () => {
    const samples = makeSyntheticTrack(60, 8000);
    const analysis = analyzeChannelSamples(samples, 8000);
    const best = findBestSegment(analysis, 15000);

    // Chorus sits between 20s and 40s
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

describe('DILLINGHER reel project builder & deliverables', () => {
  it('keeps original audio strictly untouched and applies band member photo references', () => {
    const samples = makeSyntheticTrack(45, 8000);
    const analysis = analyzeChannelSamples(samples, 8000);
    const photos: BandReferencePhoto[] = [
      { id: 'p1', url: 'https://example.com/voz.jpg', name: 'voz.jpg', role: 'Voz' },
      { id: 'p2', url: 'https://example.com/guitarra.jpg', name: 'guitarra.jpg', role: 'Guitarra' },
    ];

    const project = buildDillingherReelProject({
      songTitle: 'Esquina Sur',
      audioUrl: 'blob:original-song',
      audioName: 'esquina-sur.mp3',
      trimStartMs: 12000,
      durationSec: 15,
      analysis,
      photos,
      lyrics: 'Luces rojas en la avenida\nTu voz rompe la madrugada\nNunca nos fuimos de acá',
      paletteId: 'nocturno',
    });

    expect(project.aspectRatio).toBe('9:16');
    expect(project.audio.presetId).toBe('none');
    expect(project.audio.trimStartMs).toBe(12000);
    expect(project.audio.volume).toBe(1);
    expect(project.audio.fadeOut).toBe(false);
    expect(project.audio.customUrl).toBe('blob:original-song');
    expect(getTotalDurationMs(project.scenes)).toBe(15000);
    expect(project.settings.brandHandle).toBe('DILLINGHER');

    // Member photos must be used across scenes as real image backgrounds
    expect(project.scenes.every((s) => s.background.kind === 'image')).toBe(true);
    expect(project.scenes[0].background.mediaUrl).toBe('https://example.com/voz.jpg');
    expect(project.scenes[1].background.mediaUrl).toBe('https://example.com/guitarra.jpg');
    expect(project.scenes.some((s) => s.caption.includes('Luces rojas'))).toBe(true);
  });

  it('builds social copy with Argentine rock hashtags and free ffmpeg MP4 command', () => {
    const pack = generateDillingherSocialPack('Esquina Sur', 30, 'Luces rojas en la avenida');
    expect(pack.description).toContain('DILLINGHER');
    expect(pack.description).toContain('Esquina Sur');
    expect(pack.hashtags).toContain('#Dillingher');
    expect(pack.hashtags).toContain('#RockArgentino');

    const cmd = buildFfmpegMp4Command('DILLINGHER · Esquina Sur (30s)', 'esquina-sur.mp3');
    expect(cmd).toContain('ffmpeg');
    expect(cmd).toContain('-c:v libx264');
    expect(cmd).toContain('-i "esquina-sur.mp3"');
    expect(cmd).toContain('-map 1:a:0');

    const fmt = pickSupportedVideoFormat(true);
    expect(['mp4', 'webm']).toContain(fmt.extension);
  });
});
