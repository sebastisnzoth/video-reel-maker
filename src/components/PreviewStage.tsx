import { useEffect, useMemo, useRef } from 'react';
import {
  Pause,
  Play,
  Repeat,
  SkipBack,
  SkipForward,
  Smartphone,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ASPECT_RATIO_OPTIONS } from '../constants/presets';
import { createMediaCache, renderReelFrame } from '../lib/canvasRenderer';
import { formatTimecode } from '../lib/timeline';
import type { ReelProject } from '../types/reel';

interface PreviewStageProps {
  project: ReelProject;
  currentTimeMs: number;
  totalDurationMs: number;
  isPlaying: boolean;
  loop: boolean;
  onTogglePlay: () => void;
  onToggleLoop: () => void;
  onToggleMute: () => void;
  onToggleSafeZones: () => void;
  onJumpPrev: () => void;
  onJumpNext: () => void;
}

export function PreviewStage({
  project,
  currentTimeMs,
  totalDurationMs,
  isPlaying,
  loop,
  onTogglePlay,
  onToggleLoop,
  onToggleMute,
  onToggleSafeZones,
  onJumpPrev,
  onJumpNext,
}: PreviewStageProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cache = useMemo(() => createMediaCache(), []);

  // Crisp internal preview dimensions matching aspect ratio
  const ratioOption = ASPECT_RATIO_OPTIONS[project.aspectRatio];
  const width =
    project.aspectRatio === '9:16' ? 540 : project.aspectRatio === '1:1' ? 640 : 800;
  const height =
    project.aspectRatio === '9:16' ? 960 : project.aspectRatio === '1:1' ? 640 : 450;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    renderReelFrame(ctx, project, currentTimeMs, { width, height }, cache, {
      isExport: false,
      showSafeZones: project.settings.showSafeZones,
    });
  }, [project, currentTimeMs, cache, width, height]);

  // Repaint briefly when an image finishes loading so thumbnails/backgrounds appear smoothly
  useEffect(() => {
    const timer = window.setInterval(() => {
      const hasPending = Array.from(cache.images.values()).some((img) => !img.complete);
      if (!hasPending) {
        window.clearInterval(timer);
        return;
      }
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (ctx) {
        renderReelFrame(ctx, project, currentTimeMs, { width, height }, cache, {
          isExport: false,
          showSafeZones: project.settings.showSafeZones,
        });
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [project, currentTimeMs, cache, width, height]);

  const sizeClass =
    project.aspectRatio === '9:16'
      ? 'h-full max-h-[540px] aspect-[9/16]'
      : project.aspectRatio === '1:1'
        ? 'h-full max-h-[460px] aspect-square'
        : 'w-full max-w-[680px] aspect-video';

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 overflow-hidden bg-[radial-gradient(circle_at_center,rgba(139,92,246,0.08),transparent_65%)] p-4">
      <div className="relative flex min-h-0 flex-1 w-full items-center justify-center">
        <div
          className={`relative overflow-hidden rounded-2xl border border-zinc-800 bg-black shadow-[0_25px_80px_-20px_rgba(0,0,0,0.9)] ring-1 ring-white/5 ${sizeClass}`}
        >
          <canvas
            ref={canvasRef}
            width={width}
            height={height}
            onClick={onTogglePlay}
            className="h-full w-full cursor-pointer object-contain"
            aria-label="Lienzo de vista previa del reel"
          />
          <span className="pointer-events-none absolute right-2.5 top-2.5 rounded-md bg-black/55 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-200 backdrop-blur">
            {ratioOption.id}
          </span>
        </div>
      </div>

      {/* Transport bar */}
      <div className="flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-zinc-800 bg-zinc-900/90 px-4 py-2 shadow-xl backdrop-blur">
        <button
          type="button"
          onClick={onJumpPrev}
          title="Escena anterior (←)"
          aria-label="Escena anterior"
          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
        >
          <SkipBack className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onTogglePlay}
          title={isPlaying ? 'Pausar (Espacio)' : 'Reproducir (Espacio)'}
          aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-zinc-950 transition hover:scale-105 hover:bg-zinc-200"
        >
          {isPlaying ? (
            <Pause className="h-4 w-4 fill-current" />
          ) : (
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          )}
        </button>

        <button
          type="button"
          onClick={onJumpNext}
          title="Siguiente escena (→)"
          aria-label="Siguiente escena"
          className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
        >
          <SkipForward className="h-4 w-4" />
        </button>

        <div className="mx-2 h-5 w-px bg-zinc-800" />

        <div className="font-mono text-xs tabular-nums text-zinc-200">
          <span>{formatTimecode(currentTimeMs)}</span>
          <span className="mx-1 text-zinc-600">/</span>
          <span className="text-zinc-400">{formatTimecode(totalDurationMs)}</span>
        </div>

        <div className="mx-2 h-5 w-px bg-zinc-800" />

        <button
          type="button"
          onClick={onToggleLoop}
          title="Repetir en bucle"
          aria-label="Alternar bucle"
          aria-pressed={loop}
          className={`rounded-lg p-1.5 transition ${
            loop
              ? 'bg-violet-500/20 text-violet-300'
              : 'text-zinc-400 hover:bg-zinc-800 hover:text-white'
          }`}
        >
          <Repeat className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          title={project.audio.muted ? 'Activar audio' : 'Silenciar audio'}
          aria-label={project.audio.muted ? 'Activar audio' : 'Silenciar audio'}
          className={`rounded-lg p-1.5 transition ${
            project.audio.muted
              ? 'bg-rose-500/20 text-rose-300'
              : 'text-zinc-400 hover:bg-zinc-800 hover:text-white'
          }`}
        >
          {project.audio.muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onToggleSafeZones}
          title="Mostrar zonas seguras de Instagram/TikTok"
          aria-label="Alternar zonas seguras"
          aria-pressed={project.settings.showSafeZones}
          className={`rounded-lg p-1.5 transition ${
            project.settings.showSafeZones
              ? 'bg-amber-500/20 text-amber-300'
              : 'text-zinc-400 hover:bg-zinc-800 hover:text-white'
          }`}
        >
          <Smartphone className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
