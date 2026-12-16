import { ASPECT_RATIO_OPTIONS } from '../constants/presets';
import type { ReelProject } from '../types/reel';
import { renderSynthBuffer } from './audioEngine';
import { createMediaCache, loadImageAsync, renderReelFrame } from './canvasRenderer';
import { getTotalDurationMs } from './timeline';

export interface ExportVideoOptions {
  project: ReelProject;
  quality: '720p' | '1080p';
  includeAudio: boolean;
  onProgress?: (ratio: number, label: string) => void;
  signal?: AbortSignal;
}

export interface ExportVideoResult {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  width: number;
  height: number;
}

function pickSupportedMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return '';
}

export function isVideoExportSupported(): boolean {
  return (
    typeof document !== 'undefined' &&
    typeof MediaRecorder !== 'undefined' &&
    typeof HTMLCanvasElement !== 'undefined' &&
    'captureStream' in HTMLCanvasElement.prototype
  );
}

export async function exportProjectToWebM(options: ExportVideoOptions): Promise<ExportVideoResult> {
  const { project, quality, includeAudio, onProgress, signal } = options;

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
          onProgress?.(0.07, 'Preparando pista de audio personalizada…');
          audioCtx = new AudioCtx();
          const resp = await fetch(project.audio.customUrl);
          const arr = await resp.arrayBuffer();
          const decoded = await audioCtx.decodeAudioData(arr);
          const dest = audioCtx.createMediaStreamDestination();
          const gain = audioCtx.createGain();
          gain.gain.value = project.audio.volume;
          audioSource = audioCtx.createBufferSource();
          audioSource.buffer = decoded;
          audioSource.loop = true;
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

  const mimeType = pickSupportedMimeType() || 'video/webm';
  const bitsPerSecond = quality === '1080p' ? 5_500_000 : 2_800_000;
  const recorder = new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: bitsPerSecond });
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  // Paint initial frame
  renderReelFrame(ctx, project, 0, dimensions, cache, { isExport: true, showSafeZones: false });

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
      const blob = new Blob(chunks, { type: mimeType });
      onProgress?.(1, '¡Video listo para descargar!');
      resolve({
        blob,
        mimeType,
        durationMs: totalDurationMs,
        width: dimensions.width,
        height: dimensions.height,
      });
    };

    recorder.start(150);
    if (audioSource && audioCtx) {
      try {
        audioSource.start(audioCtx.currentTime);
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
      });

      const pct = Math.max(0.1, Math.min(0.98, 0.1 + (currentMs / totalDurationMs) * 0.88));
      onProgress?.(pct, `Renderizando ${(currentMs / 1000).toFixed(1)}s / ${(totalDurationMs / 1000).toFixed(1)}s`);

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
