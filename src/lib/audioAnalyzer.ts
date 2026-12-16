export interface AudioAnalysisResult {
  durationMs: number;
  sampleRate: number;
  frameDurationMs: number;
  /** Normalized RMS energy envelope (0..1) suitable for waveform rendering. */
  waveform: number[];
  /** Detected onset/beat timestamps in milliseconds relative to track start. */
  beatTimesMs: number[];
  /** Estimated BPM from median inter-beat interval, or null if insufficient pulses. */
  bpm: number | null;
}

export interface BeatSegment {
  startMs: number;
  endMs: number;
  durationMs: number;
  energyScore: number;
  beatsInSegment: number[];
}

export interface CutSegment {
  startOffsetMs: number;
  durationMs: number;
  energy: number;
  onBeat: boolean;
}

/**
 * Pure PCM audio analysis (zero external APIs, zero modifications to original audio):
 * computes RMS waveform envelope, positive energy-flux beat onsets, and estimated BPM.
 */
export function analyzeChannelSamples(
  samples: Float32Array,
  sampleRate: number,
  frameDurationMs = 25,
): AudioAnalysisResult {
  const safeRate = Math.max(1000, sampleRate);
  const frameSize = Math.max(128, Math.round((safeRate * frameDurationMs) / 1000));
  const totalFrames = Math.max(1, Math.floor(samples.length / frameSize));
  const durationMs = Math.round((samples.length / safeRate) * 1000);

  const rawRms: number[] = new Array(totalFrames);
  let maxRms = 0;

  for (let f = 0; f < totalFrames; f += 1) {
    const start = f * frameSize;
    const end = Math.min(samples.length, start + frameSize);
    let sumSq = 0;
    for (let i = start; i < end; i += 1) {
      const s = samples[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    rawRms[f] = rms;
    if (rms > maxRms) maxRms = rms;
  }

  const waveform = rawRms.map((v) => (maxRms > 0 ? Math.min(1, v / maxRms) : 0));

  // Positive RMS energy delta approximates percussive onsets (kick/snare/chord hits)
  const flux: number[] = new Array(totalFrames).fill(0);
  for (let f = 1; f < totalFrames; f += 1) {
    const delta = waveform[f] - waveform[f - 1];
    flux[f] = delta > 0 ? delta : 0;
  }

  // Adaptive local threshold peak picking (with second pass for compressed rock masters)
  const localRadius = Math.max(4, Math.round(400 / frameDurationMs));
  const minPeakGapFrames = Math.max(1, Math.round(240 / frameDurationMs));

  const detectPeaks = (minFloor: number, minMeanMult: number): number[] => {
    const peaks: number[] = [];
    let lastPeakFrame = -minPeakGapFrames;
    for (let f = 1; f < totalFrames - 1; f += 1) {
      const val = flux[f];
      if (val < minFloor * 0.72) continue;
      if (val < flux[f - 1] || val < flux[f + 1]) continue;
      if (f - lastPeakFrame < minPeakGapFrames) continue;

      const winStart = Math.max(0, f - localRadius);
      const winEnd = Math.min(totalFrames, f + localRadius + 1);
      let mean = 0;
      for (let w = winStart; w < winEnd; w += 1) mean += flux[w];
      mean /= Math.max(1, winEnd - winStart);

      if (val > Math.max(minFloor, mean * minMeanMult)) {
        peaks.push(Math.round(f * frameDurationMs));
        lastPeakFrame = f;
      }
    }
    return peaks;
  };

  let beatTimesMs = detectPeaks(0.11, 1.65);
  const expectedMinBeats = Math.max(3, Math.floor((durationMs / 1000) * 0.55));
  if (beatTimesMs.length < expectedMinBeats) {
    // Heavily mastered rock mixes have smaller positive RMS jumps; fall back to a gentler threshold.
    const relaxed = detectPeaks(0.055, 1.48);
    if (relaxed.length > beatTimesMs.length) {
      beatTimesMs = relaxed;
    }
  }

  // Estimate BPM from median inter-beat interval (folded into 70–175 BPM rock range)
  let bpm: number | null = null;
  if (beatTimesMs.length >= 4) {
    const intervals: number[] = [];
    for (let i = 1; i < beatTimesMs.length; i += 1) {
      const diff = beatTimesMs[i] - beatTimesMs[i - 1];
      if (diff >= 240 && diff <= 2000) intervals.push(diff);
    }
    if (intervals.length >= 3) {
      intervals.sort((a, b) => a - b);
      const medianMs = intervals[Math.floor(intervals.length / 2)];
      let rawBpm = 60000 / medianMs;
      while (rawBpm < 70) rawBpm *= 2;
      while (rawBpm > 175) rawBpm /= 2;
      bpm = Math.round(rawBpm);
    }
  }

  return {
    durationMs,
    sampleRate: safeRate,
    frameDurationMs,
    waveform,
    beatTimesMs,
    bpm,
  };
}

/**
 * Downmixes an AudioBuffer to mono Float32Array and analyzes beats & waveform.
 */
export function analyzeAudioBuffer(buffer: AudioBuffer): AudioAnalysisResult {
  const length = buffer.length;
  const channels = buffer.numberOfChannels;
  const mono = new Float32Array(length);

  for (let c = 0; c < channels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i += 1) {
      mono[i] += data[i] / channels;
    }
  }

  return analyzeChannelSamples(mono, buffer.sampleRate);
}

/**
 * Finds the most intense/engaging window of targetDurationMs combining RMS energy + beat density.
 */
export function findBestSegment(
  analysis: AudioAnalysisResult,
  targetDurationMs: number,
): BeatSegment {
  const clampedTarget = Math.max(1000, Math.min(targetDurationMs, analysis.durationMs || targetDurationMs));
  const maxStart = Math.max(0, analysis.durationMs - clampedTarget);

  if (maxStart === 0 || analysis.waveform.length === 0) {
    const beatsInSegment = analysis.beatTimesMs.filter((t) => t <= clampedTarget);
    const avg =
      analysis.waveform.reduce((acc, v) => acc + v, 0) / Math.max(1, analysis.waveform.length);
    return {
      startMs: 0,
      endMs: clampedTarget,
      durationMs: clampedTarget,
      energyScore: avg,
      beatsInSegment,
    };
  }

  const windowFrames = Math.max(1, Math.round(clampedTarget / analysis.frameDurationMs));
  const stepFrames = Math.max(1, Math.round(500 / analysis.frameDurationMs));
  const maxStartFrame = Math.max(0, analysis.waveform.length - windowFrames);

  let bestScore = -1;
  let bestStartMs = 0;

  for (let f = 0; f <= maxStartFrame; f += stepFrames) {
    let sum = 0;
    for (let i = f; i < f + windowFrames; i += 1) {
      sum += analysis.waveform[i];
    }
    const meanEnergy = sum / windowFrames;
    const winStartMs = f * analysis.frameDurationMs;
    const winEndMs = winStartMs + clampedTarget;
    const beatCount = analysis.beatTimesMs.filter((t) => t >= winStartMs && t <= winEndMs).length;
    const beatDensity = Math.min(1, beatCount / Math.max(1, (clampedTarget / 1000) * 2.2));
    const score = meanEnergy * 0.68 + beatDensity * 0.32;

    if (score > bestScore) {
      bestScore = score;
      bestStartMs = Math.min(maxStart, Math.round(winStartMs));
    }
  }

  const beatsInSegment = analysis.beatTimesMs
    .filter((t) => t >= bestStartMs && t <= bestStartMs + clampedTarget)
    .map((t) => Math.round(t - bestStartMs));

  return {
    startMs: bestStartMs,
    endMs: bestStartMs + clampedTarget,
    durationMs: clampedTarget,
    energyScore: Math.max(0, Math.min(1, bestScore)),
    beatsInSegment,
  };
}

/**
 * Generates visual cut intervals snapped to detected beats/onsets inside [startMs, startMs + targetDurationMs].
 * Guarantees that the sum of returned segment durations equals targetDurationMs exactly.
 */
export function buildBeatSyncedCuts(
  analysis: AudioAnalysisResult,
  startMs: number,
  targetDurationMs: number,
  options: { minShotMs?: number; maxShotMs?: number } = {},
): CutSegment[] {
  const minShotMs = options.minShotMs ?? 1500;
  const maxShotMs = options.maxShotMs ?? 3800;
  const total = Math.max(1000, Math.round(targetDurationMs));

  const relativeBeats = analysis.beatTimesMs
    .filter((t) => t > startMs && t < startMs + total)
    .map((t) => Math.round(t - startMs))
    .sort((a, b) => a - b);

  const cutBoundaries: number[] = [0];
  let cursor = 0;

  while (cursor + maxShotMs < total) {
    const windowMin = cursor + minShotMs;
    const windowMax = Math.min(total - minShotMs, cursor + maxShotMs);
    if (windowMax <= windowMin) break;

    const candidates = relativeBeats.filter((b) => b >= windowMin && b <= windowMax);
    let nextCut: number;
    if (candidates.length > 0) {
      // Pick the beat closest to an energetic ~2.4s cinematic pacing
      const ideal = cursor + 2400;
      nextCut = candidates.reduce((best, curr) =>
        Math.abs(curr - ideal) < Math.abs(best - ideal) ? curr : best,
      );
    } else {
      nextCut = Math.min(total - minShotMs, Math.round(cursor + (minShotMs + maxShotMs) / 2));
    }
    cutBoundaries.push(nextCut);
    cursor = nextCut;
  }

  cutBoundaries.push(total);

  const segments: CutSegment[] = [];
  for (let i = 0; i < cutBoundaries.length - 1; i += 1) {
    const segStart = cutBoundaries[i];
    const segEnd = cutBoundaries[i + 1];
    const frameStart = Math.max(0, Math.floor((startMs + segStart) / analysis.frameDurationMs));
    const frameEnd = Math.min(
      analysis.waveform.length,
      Math.max(frameStart + 1, Math.ceil((startMs + segEnd) / analysis.frameDurationMs)),
    );
    let energySum = 0;
    for (let f = frameStart; f < frameEnd; f += 1) {
      energySum += analysis.waveform[f] ?? 0;
    }
    const energy = energySum / Math.max(1, frameEnd - frameStart);
    segments.push({
      startOffsetMs: segStart,
      durationMs: segEnd - segStart,
      energy,
      onBeat: relativeBeats.includes(segEnd),
    });
  }

  return segments;
}

/**
 * Decodes an uploaded song file locally in the browser using Web Audio API without altering it.
 */
export async function decodeAndAnalyzeAudioFile(file: File): Promise<AudioAnalysisResult> {
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) {
    throw new Error('Tu navegador no soporta Web Audio API para analizar canciones.');
  }
  const arrayBuffer = await file.arrayBuffer();
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer);
    return analyzeAudioBuffer(decoded);
  } finally {
    void ctx.close();
  }
}

/**
 * Reduces a high-res waveform down to N bars for crisp SVG rendering.
 */
export function downsampleWaveform(waveform: number[], bars = 72): number[] {
  if (waveform.length === 0) return new Array(bars).fill(0.1);
  const out: number[] = [];
  const step = waveform.length / bars;
  for (let i = 0; i < bars; i += 1) {
    const start = Math.floor(i * step);
    const end = Math.max(start + 1, Math.floor((i + 1) * step));
    let peak = 0;
    for (let j = start; j < Math.min(waveform.length, end); j += 1) {
      if (waveform[j] > peak) peak = waveform[j];
    }
    out.push(Math.max(0.06, Math.min(1, peak)));
  }
  return out;
}
