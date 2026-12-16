import { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Copy, Music2, Plus, Trash2 } from 'lucide-react';
import { AUDIO_PRESETS } from '../constants/presets';
import { formatDurationBadge, getSceneTimings } from '../lib/timeline';
import type { AudioSettings, ReelScene } from '../types/reel';

interface TimelineProps {
  scenes: ReelScene[];
  activeSceneId: string;
  currentTimeMs: number;
  totalDurationMs: number;
  audio: AudioSettings;
  onSeek: (timeMs: number) => void;
  onSelectScene: (sceneId: string) => void;
  onAddScene: () => void;
  onDuplicateScene: (sceneId: string) => void;
  onDeleteScene: (sceneId: string) => void;
  onReorderScene: (fromIdx: number, toIdx: number) => void;
}

export function Timeline({
  scenes,
  activeSceneId,
  currentTimeMs,
  totalDurationMs,
  audio,
  onSeek,
  onSelectScene,
  onAddScene,
  onDuplicateScene,
  onDeleteScene,
  onReorderScene,
}: TimelineProps) {
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const timings = getSceneTimings(scenes);
  const playheadPct = totalDurationMs > 0 ? Math.min(100, (currentTimeMs / totalDurationMs) * 100) : 0;
  const audioPresetLabel =
    audio.customName || AUDIO_PRESETS.find((p) => p.id === audio.presetId)?.name || 'Sin música';

  const handleScrub = (clientX: number) => {
    const el = trackRef.current;
    if (!el || totalDurationMs <= 0) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    onSeek(ratio * totalDurationMs);
  };

  return (
    <section
      aria-label="Línea de tiempo"
      className="border-t border-zinc-800 bg-zinc-950/95 px-4 py-3"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-[11px] font-semibold text-zinc-400">
          <span className="uppercase tracking-wider">Timeline</span>
          <span className="tabular-nums text-zinc-500">
            {scenes.length} escena{scenes.length === 1 ? '' : 's'} · {formatDurationBadge(totalDurationMs)}
          </span>
        </div>
        <button
          type="button"
          onClick={onAddScene}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition hover:border-violet-500/50 hover:text-white"
        >
          <Plus className="h-3.5 w-3.5 text-violet-400" />
          Añadir escena
        </button>
      </div>

      {/* Scrubbable ruler */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Posición de reproducción"
        aria-valuemin={0}
        aria-valuemax={totalDurationMs}
        aria-valuenow={Math.round(currentTimeMs)}
        onClick={(e) => handleScrub(e.clientX)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') onSeek(Math.min(totalDurationMs, currentTimeMs + 500));
          if (e.key === 'ArrowLeft') onSeek(Math.max(0, currentTimeMs - 500));
        }}
        className="relative mb-2 h-4 cursor-pointer rounded-md bg-zinc-900/90"
      >
        {/* Tick marks */}
        <div className="flex h-full w-full items-center justify-between px-1">
          {[0, 0.25, 0.5, 0.75, 1].map((mark) => (
            <span key={mark} className="text-[9px] tabular-nums text-zinc-500">
              {formatDurationBadge(totalDurationMs * mark)}
            </span>
          ))}
        </div>
        <div
          className="pointer-events-none absolute bottom-0 top-0 w-0.5 rounded-full bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.9)]"
          style={{ left: `${playheadPct}%` }}
        />
      </div>

      {/* Visual scene track */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {timings.map((timing) => {
          const { scene, index } = timing;
          const isActive = scene.id === activeSceneId;
          const widthWeight = Math.max(120, Math.round((scene.durationMs / 1000) * 48));

          return (
            <div
              key={scene.id}
              draggable
              onDragStart={() => setDragIdx(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIdx !== null && dragIdx !== index) {
                  onReorderScene(dragIdx, index);
                }
                setDragIdx(null);
              }}
              onClick={() => onSelectScene(scene.id)}
              style={{ minWidth: `${widthWeight}px`, flexGrow: scene.durationMs }}
              className={`group relative flex h-16 cursor-pointer flex-col justify-between overflow-hidden rounded-xl border p-2 transition ${
                isActive
                  ? 'border-violet-400 ring-1 ring-violet-500/40'
                  : 'border-zinc-800 hover:border-zinc-600'
              }`}
            >
              <div
                className="pointer-events-none absolute inset-0 opacity-65"
                style={{
                  background: `linear-gradient(${scene.background.angle}deg, ${scene.background.primaryColor}, ${scene.background.secondaryColor})`,
                }}
              />
              <div className="relative flex items-center justify-between gap-1">
                <span className="rounded bg-black/55 px-1.5 py-0.5 text-[10px] font-bold text-white">
                  #{index + 1}
                </span>
                <div className="flex items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                  {index > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReorderScene(index, index - 1);
                      }}
                      title="Mover a la izquierda"
                      aria-label={`Mover escena ${index + 1} a la izquierda`}
                      className="rounded bg-black/60 p-0.5 text-white hover:bg-black"
                    >
                      <ChevronLeft className="h-3 w-3" />
                    </button>
                  )}
                  {index < scenes.length - 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onReorderScene(index, index + 1);
                      }}
                      title="Mover a la derecha"
                      aria-label={`Mover escena ${index + 1} a la derecha`}
                      className="rounded bg-black/60 p-0.5 text-white hover:bg-black"
                    >
                      <ChevronRight className="h-3 w-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDuplicateScene(scene.id);
                    }}
                    title="Duplicar escena"
                    aria-label={`Duplicar escena ${index + 1}`}
                    className="rounded bg-black/60 p-0.5 text-white hover:bg-black"
                  >
                    <Copy className="h-3 w-3" />
                  </button>
                  {scenes.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteScene(scene.id);
                      }}
                      title="Eliminar escena"
                      aria-label={`Eliminar escena ${index + 1}`}
                      className="rounded bg-black/60 p-0.5 text-rose-300 hover:bg-rose-600 hover:text-white"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
              <div className="relative flex items-end justify-between gap-2">
                <span className="truncate text-[11px] font-semibold text-white drop-shadow">
                  {scene.headline || 'Sin título'}
                </span>
                <span className="shrink-0 rounded bg-black/55 px-1 text-[9px] font-semibold tabular-nums text-zinc-200">
                  {formatDurationBadge(scene.durationMs)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Audio lane indicator */}
      <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-zinc-800/80 bg-zinc-900/50 px-3 py-1.5 text-[11px]">
        <Music2 className={`h-3.5 w-3.5 ${audio.muted || audio.presetId === 'none' && !audio.customUrl ? 'text-zinc-600' : 'text-fuchsia-400'}`} />
        <span className="truncate font-medium text-zinc-300">
          {audio.muted ? 'Audio silenciado' : audioPresetLabel}
        </span>
        <div className="ml-2 flex flex-1 items-center gap-0.5 overflow-hidden">
          {Array.from({ length: 36 }).map((_, idx) => {
            const barH = audio.muted || (audio.presetId === 'none' && !audio.customUrl)
              ? 20
              : 25 + Math.abs(Math.sin(idx * 0.72)) * 70;
            return (
              <div
                key={idx}
                className="flex-1 rounded-full bg-gradient-to-t from-violet-500/40 to-fuchsia-400/70"
                style={{ height: `${Math.round(barH * 0.14)}px` }}
              />
            );
          })}
        </div>
        <span className="tabular-nums text-zinc-500">{Math.round(audio.volume * 100)}%</span>
      </div>
    </section>
  );
}
