import { ASPECT_RATIO_OPTIONS } from '../constants/presets';
import type { ReelProject } from '../types/reel';
import { renderSynthBuffer } from './audioEngine';
import { createMediaCache, loadImageAsync, renderReelFrame } from './canvasRenderer';
import { getTotalDurationMs } from './timeline';

export interface ExportVideoOptions {
  project: ReelProject;
  quality: '720p' | '1080p';
  includeAudio: boolean;
  /** When false, exports a clean visual version without headlines/lyrics/CTAs. */
  includeSubtitles?: boolean;
  /** Prefer native MP4 H.264 when the browser MediaRecorder supports it. */
  preferMp4?: boolean;
  onProgress?: (ratio: number, label: string) => void;
  signal?: AbortSignal;
}

export interface ExportVideoResult {
  blob: Blob;
  mimeType: string;
  extension: 'mp4' | 'webm';
  isNativeMp4: boolean;
  durationMs: number;
  width: number;
  height: number;
  audioIncluded: boolean;
  audioStartSec: number;
  warnings: string[];
}

export interface SupportedVideoFormat {
  mimeType: string;
  extension: 'mp4' | 'webm';
  isNativeMp4: boolean;
  label: string;
}

export interface AudioTrimBounds {
  startSec: number;
  endSec: number;
  playDurationSec: number;
  shouldLoop: boolean;
  wasClamped: boolean;
}

export interface FfmpegCommandOptions {
  audioName?: string;
  trimStartMs?: number;
  durationMs?: number;
  quality?: '1080p' | '720p';
  includeSubtitles?: boolean;
  fps?: number;
}

const MP4_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4;codecs=avc1.4D401F,mp4a.40.2',
  'video/mp4;codecs=avc1',
  'video/mp4',
];

const WEBM_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

/**
 * Pure helper computing exact audio playback bounds for a trimmed segment.
 * Guarantees exact start offset (e.g. 45s -> 45.000s), untouched speed, and
 * explicit clamping/looping info if the remaining track is shorter than the reel.
 */
export function computeAudioTrimBounds(
  audioDurationSec: number,
  trimStartMs: number,
  reelDurationMs: number,
): AudioTrimBounds {
  const safeDuration = Number.isFinite(audioDurationSec) && audioDurationSec > 0 ? audioDurationSec : 0;
  const requestedStartSec = Math.max(0, trimStartMs / 1000);
  const reelDurationSec = Math.max(0.1, reelDurationMs / 1000);

  if (safeDuration <= 0) {
    return {
      startSec: 0,
      endSec: reelDurationSec,
      playDurationSec: reelDurationSec,
      shouldLoop: false,
      wasClamped: requestedStartSec > 0,
    };
  }

  const maxStart = Math.max(0, safeDuration - 0.1);
  const wasClamped = requestedStartSec > maxStart;
  const startSec = wasClamped ? maxStart : requestedStartSec;
  const remainingSec = Math.max(0, safeDuration - startSec);
  const shouldLoop = remainingSec + 0.02 < reelDurationSec;
  const playDurationSec = shouldLoop ? reelDurationSec : Math.min(reelDurationSec, remainingSec);

  return {
    startSec: Number(startSec.toFixed(3)),
    endSec: Number(Math.min(safeDuration, startSec + playDurationSec).toFixed(3)),
    playDurationSec: Number(playDurationSec.toFixed(3)),
    shouldLoop,
    wasClamped,
  };
}

/** Formats milliseconds into FFmpeg timestamp HH:MM:SS.mmm (e.g. 45000 -> 00:00:45.000). */
export function formatFfmpegTimestamp(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const hours = Math.floor(safe / 3_600_000);
  const minutes = Math.floor((safe % 3_600_000) / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1_000);
  const millis = safe % 1_000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds,
  ).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

export function detectExtensionFromMime(mimeType: string): 'mp4' | 'webm' {
  return mimeType.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
}

export function detectNativeMp4Support(): string | null {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return null;
  }
  for (const mime of MP4_CANDIDATES) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return null;
}

export function pickSupportedVideoFormat(preferMp4 = true): SupportedVideoFormat {
  if (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function') {
    if (preferMp4) {
      const mp4Mime = detectNativeMp4Support();
      if (mp4Mime) {
        return {
          mimeType: mp4Mime,
          extension: 'mp4',
          isNativeMp4: true,
          label: 'MP4 H.264 nativo',
        };
      }
    }
    for (const mime of WEBM_CANDIDATES) {
      if (MediaRecorder.isTypeSupported(mime)) {
        return {
          mimeType: mime,
          extension: 'webm',
          isNativeMp4: false,
          label: 'WebM HD (VP9/VP8)',
        };
      }
    }
  }
  return {
    mimeType: 'video/webm',
    extension: 'webm',
    isNativeMp4: false,
    label: 'WebM HD',
  };
}

export function isVideoExportSupported(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof MediaStream !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype
  );
}

function sanitizeShellFilename(name: string): string {
  return name.replace(/["`$\r\n]/g, '').trim() || 'cancion-original.mp3';
}

/**
 * Generates an exact free/open-source ffmpeg command that converts the downloaded WebM
 * into mobile-ready MP4 H.264 (+faststart, yuv420p, AAC 256k), strictly seeking the
 * original song to `trimStartMs` and cutting to the exact `durationMs` with zero audio effects.
 */
export function buildFfmpegMp4Command(
  baseName: string,
  optionsOrAudioName?: string | FfmpegCommandOptions,
): string {
  const opts: FfmpegCommandOptions =
    typeof optionsOrAudioName === 'string'
      ? { audioName: optionsOrAudioName }
      : optionsOrAudioName ?? {};

  const safeBase = sanitizeFilename(baseName);
  const quality = opts.quality ?? '1080p';
  const suffix =
    opts.includeSubtitles === undefined
      ? ''
      : opts.includeSubtitles
        ? `-${quality}-subtitulado`
        : `-${quality}-limpio`;
  const inputWebm = `${safeBase}${suffix}.webm`;
  const outputMp4 = `${safeBase}${suffix}.mp4`;
  const trimMs = Math.max(0, opts.trimStartMs ?? 0);
  const fpsFlag = opts.fps ? ` -r ${opts.fps}` : '';
  const durationFlag =
    opts.durationMs && opts.durationMs > 0 ? ` -t ${(opts.durationMs / 1000).toFixed(3)}` : '';

  if (opts.audioName) {
    const safeAudio = sanitizeShellFilename(opts.audioName);
    const ssFlag = trimMs > 0 ? ` -ss ${formatFfmpegTimestamp(trimMs)}` : '';
    return `ffmpeg -i "${inputWebm}"${ssFlag} -i "${safeAudio}" -map 0:v:0 -map 1:a:0 -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p${fpsFlag} -c:a aac -b:a 256k${durationFlag} -shortest -movflags +faststart "${outputMp4}"`;
  }
  return `ffmpeg -i "${inputWebm}" -c:v libx264 -preset medium -crf 18 -pix_fmt yuv420p${fpsFlag} -c:a aac -b:a 256k${durationFlag} -movflags +faststart "${outputMp4}"`;
}

export async function exportProjectToWebM(options: ExportVideoOptions): Promise<ExportVideoResult> {
  const {
    project,
    quality,
    includeAudio,
    includeSubtitles = true,
    preferMp4 = true,
    onProgress,
    signal,
  } = options;

  if (!isVideoExportSupported()) {
    throw new Error(
      'Tu navegador no soporta grabación de video (MediaRecorder / captureStream). Prueba con Chrome, Edge o Firefox actualizados.',
    );
  }

  const ratioSpec = ASPECT_RATIO_OPTIONS[project.aspectRatio];
  const dimensions = quality === '1080p' ? ratioSpec.hd : ratioSpec.fast;
  const totalDurationMs = getTotalDurationMs(project.scenes);
  const fps = project.settings.fps;
  const warnings: string[] = [];

  const canvas = document.createElement('canvas');
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo de renderizado 2D.');
  }

  const cache = createMediaCache();

  // Preload all scene images before recording
  onProgress?.(0.03, 'Cargando recursos visuales…');
  await Promise.all(
    project.scenes
      .filter((s) => s.background.kind === 'image' && s.background.mediaUrl)
      .map((s) => loadImageAsync(cache, s.background.mediaUrl!)),
  );

  if (signal?.aborted) {
    throw new DOMException('Exportación cancelada.', 'AbortError');
  }

  const videoStream = canvas.captureStream(fps);
  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  let audioIncluded = false;
  let audioStartSec = 0;
  let audioPlayDurationSec: number | undefined;

  const combinedStream = new MediaStream();
  videoStream.getVideoTracks().forEach((track) => combinedStream.addTrack(track));

  // Optional audio mixing via Web Audio MediaStreamDestination
  if (includeAudio && !project.audio.muted && project.audio.volume > 0) {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        if (project.audio.customUrl) {
          onProgress?.(0.07, 'Preparando canción original sin modificaciones…');
          audioCtx = new AudioCtx();
          if (audioCtx.state === 'suspended') {
            await audioCtx.resume();
          }
          const resp = await fetch(project.audio.customUrl);
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status} al leer la pista original`);
          }
          const arr = await resp.arrayBuffer();
          const decoded = await audioCtx.decodeAudioData(arr);
          const bounds = computeAudioTrimBounds(
            decoded.duration,
            project.audio.trimStartMs ?? 0,
            totalDurationMs,
          );
          if (bounds.wasClamped) {
            warnings.push(
              `El inicio solicitado superaba la duración de la canción (${decoded.duration.toFixed(1)}s); se ajustó a ${bounds.startSec.toFixed(1)}s.`,
            );
          }
          if (bounds.shouldLoop) {
            warnings.push(
              `El fragmento restante (${(decoded.duration - bounds.startSec).toFixed(1)}s) es más corto que el reel (${(totalDurationMs / 1000).toFixed(1)}s).`,
            );
          }

          const dest = audioCtx.createMediaStreamDestination();
          const gain = audioCtx.createGain();
          // Strictly preserve original level (no fade unless user explicitly turned fadeOut on)
          gain.gain.value = project.audio.volume;
          if (project.audio.fadeOut && totalDurationMs > 1600) {
            gain.gain.setValueAtTime(project.audio.volume, audioCtx.currentTime);
            gain.gain.setValueAtTime(
              project.audio.volume,
              audioCtx.currentTime + totalDurationMs / 1000 - 1,
            );
            gain.gain.linearRampToValueAtTime(
              0.0001,
              audioCtx.currentTime + totalDurationMs / 1000,
            );
          }

          audioSource = audioCtx.createBufferSource();
          audioSource.buffer = decoded;
          // STRICT: keep original song pitch, speed, vocals & instruments untouched
          audioSource.playbackRate.value = 1;
          audioSource.loop = bounds.shouldLoop;
          if (bounds.shouldLoop) {
            audioSource.loopStart = bounds.startSec;
            audioSource.loopEnd = decoded.duration;
          }
          audioSource.connect(gain);
          gain.connect(dest);
          dest.stream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
          audioStartSec = bounds.startSec;
          audioPlayDurationSec = bounds.shouldLoop ? undefined : bounds.playDurationSec;
          audioIncluded = true;
        } else if (project.audio.presetId !== 'none') {
          onProgress?.(0.07, 'Sintetizando música de fondo…');
          audioCtx = new AudioCtx();
          if (audioCtx.state === 'suspended') {
            await audioCtx.resume();
          }
          const synthBuffer = await renderSynthBuffer(
            project.audio.presetId,
            Math.max(2, totalDurationMs / 1000 + 0.5),
            audioCtx.sampleRate,
          );
          const dest = audioCtx.createMediaStreamDestination();
          const gain = audioCtx.createGain();
          gain.gain.setValueAtTime(project.audio.volume, audioCtx.currentTime);
          if (project.audio.fadeOut && totalDurationMs > 1600) {
            gain.gain.setValueAtTime(
              project.audio.volume,
              audioCtx.currentTime + totalDurationMs / 1000 - 1,
            );
            gain.gain.linearRampToValueAtTime(
              0.0001,
              audioCtx.currentTime + totalDurationMs / 1000,
            );
          }
          audioSource = audioCtx.createBufferSource();
          audioSource.buffer = synthBuffer;
          audioSource.connect(gain);
          gain.connect(dest);
          dest.stream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
          audioIncluded = true;
        }
      }
    } catch (err) {
      if (project.audio.customUrl) {
        warnings.push(
          `No se pudo incrustar la pista de audio original en el navegador (${err instanceof Error ? err.message : 'error de decodificación'}). Usa el comando FFmpeg de abajo para unir el audio exacto.`,
        );
      }
    }
  }

  const format = pickSupportedVideoFormat(preferMp4);
  const videoBitsPerSecond = quality === '1080p' ? 5_800_000 : 2_800_000;
  const recorderOptions: MediaRecorderOptions = {
    mimeType: format.mimeType,
    videoBitsPerSecond,
    ...(audioIncluded ? { audioBitsPerSecond: 192_000 } : {}),
  };

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(combinedStream, recorderOptions);
  } catch {
    // Safari fallback when specific codec params are rejected at instantiation time
    recorder = new MediaRecorder(combinedStream);
  }

  const actualMimeType = recorder.mimeType || format.mimeType;
  const actualExtension = detectExtensionFromMime(actualMimeType);
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  // Paint initial frame
  renderReelFrame(ctx, project, 0, dimensions, cache, {
    isExport: true,
    showSafeZones: false,
    includeSubtitles,
  });

  return new Promise<ExportVideoResult>((resolve, reject) => {
    let rafId = 0;
    let settled = false;

    const cleanup = () => {
      if (rafId) cancelAnimationFrame(rafId);
      try {
        audioSource?.stop();
      } catch {
        // ignore
      }
      if (audioCtx) {
        void audioCtx.close();
      }
      combinedStream.getTracks().forEach((t) => t.stop());
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      cleanup();
      reject(new DOMException('Exportación cancelada.', 'AbortError'));
    };

    signal?.addEventListener('abort', handleAbort, { once: true });

    recorder.onerror = () => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', handleAbort);
      cleanup();
      reject(new Error('Ocurrió un error al grabar el video.'));
    };

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', handleAbort);
      cleanup();
      const blob = new Blob(chunks, { type: actualMimeType });
      onProgress?.(1, '¡Video listo para descargar!');
      resolve({
        blob,
        mimeType: actualMimeType,
        extension: actualExtension,
        isNativeMp4: actualExtension === 'mp4',
        durationMs: totalDurationMs,
        width: dimensions.width,
        height: dimensions.height,
        audioIncluded,
        audioStartSec,
        warnings,
      });
    };

    recorder.start(150);
    if (audioSource && audioCtx) {
      try {
        if (typeof audioPlayDurationSec === 'number') {
          audioSource.start(audioCtx.currentTime, audioStartSec, audioPlayDurationSec);
        } else {
          audioSource.start(audioCtx.currentTime, audioStartSec);
        }
      } catch {
        // ignore
      }
    }

    const startTime = performance.now();

    const step = (now: number) => {
      if (settled || signal?.aborted) return;
      const elapsed = now - startTime;
      const currentMs = Math.min(totalDurationMs, elapsed);
      renderReelFrame(ctx, project, currentMs, dimensions, cache, {
        isExport: true,
        showSafeZones: false,
        includeSubtitles,
      });

      const pct = Math.max(0.1, Math.min(0.98, 0.1 + (currentMs / totalDurationMs) * 0.88));
      const modeTag = includeSubtitles ? 'con subtítulos' : 'versión limpia';
      onProgress?.(
        pct,
        `Renderizando (${modeTag}) ${(currentMs / 1000).toFixed(1)}s / ${(totalDurationMs / 1000).toFixed(1)}s`,
      );

      if (elapsed >= totalDurationMs) {
        renderReelFrame(ctx, project, totalDurationMs, dimensions, cache, {
          isExport: true,
          showSafeZones: false,
          includeSubtitles,
        });
        if (recorder.state !== 'inactive') {
          recorder.stop();
        }
        return;
      }
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
  });
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function sanitizeFilename(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'reelforge-video'
  );
}
