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
}

export interface SupportedVideoFormat {
  mimeType: string;
  extension: 'mp4' | 'webm';
  isNativeMp4: boolean;
  label: string;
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
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype
  );
}

/**
 * Generates an exact free/open-source ffmpeg command that converts a WebM file
 * to Instagram/TikTok-ready MP4 H.264 without altering audio pitch/speed.
 */
export function buildFfmpegMp4Command(baseName: string, audioName?: string): string {
  const safeBase = sanitizeFilename(baseName);
  if (audioName) {
    return `ffmpeg -i "${safeBase}.webm" -i "${audioName}" -map 0:v:0 -map 1:a:0 -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 256k -shortest "${safeBase}.mp4"`;
  }
  return `ffmpeg -i "${safeBase}.webm" -c:v libx264 -pix_fmt yuv420p -c:a aac -b:a 256k -movflags +faststart "${safeBase}.mp4"`;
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
  let audioOffsetSec = 0;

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
          const resp = await fetch(project.audio.customUrl);
          const arr = await resp.arrayBuffer();
          const decoded = await audioCtx.decodeAudioData(arr);
          const dest = audioCtx.createMediaStreamDestination();
          const gain = audioCtx.createGain();
          gain.gain.value = project.audio.volume;
          audioSource = audioCtx.createBufferSource();
          audioSource.buffer = decoded;
          // STRICT: keep original song pitch, speed, vocals & instruments untouched
          audioSource.playbackRate.value = 1;
          const requestedOffset = Math.max(0, (project.audio.trimStartMs ?? 0) / 1000);
          audioOffsetSec = Math.min(Math.max(0, decoded.duration - 0.1), requestedOffset);
          audioSource.loop = decoded.duration - audioOffsetSec < totalDurationMs / 1000;
          audioSource.connect(gain);
          gain.connect(dest);
          dest.stream.getAudioTracks().forEach((t) => combinedStream.addTrack(t));
        } else if (project.audio.presetId !== 'none') {
          onProgress?.(0.07, 'Sintetizando música de fondo…');
          audioCtx = new AudioCtx();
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
        }
      }
    } catch {
      // Proceed silently with video-only if audio track fails to decode
    }
  }

  const format = pickSupportedVideoFormat(preferMp4);
  const bitsPerSecond = quality === '1080p' ? 5_800_000 : 2_800_000;
  const recorder = new MediaRecorder(combinedStream, {
    mimeType: format.mimeType,
    videoBitsPerSecond: bitsPerSecond,
  });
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
      const blob = new Blob(chunks, { type: format.mimeType });
      onProgress?.(1, '¡Video listo para descargar!');
      resolve({
        blob,
        mimeType: format.mimeType,
        extension: format.extension,
        isNativeMp4: format.isNativeMp4,
        durationMs: totalDurationMs,
        width: dimensions.width,
        height: dimensions.height,
      });
    };

    recorder.start(150);
    if (audioSource && audioCtx) {
      try {
        audioSource.start(audioCtx.currentTime, audioOffsetSec);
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
