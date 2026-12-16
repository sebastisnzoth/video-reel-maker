import { useState } from 'react';
import { AlignCenter, AlignLeft, AlignRight, Palette, Settings2, Type } from 'lucide-react';
import {
  ASPECT_RATIO_OPTIONS,
  CAPTION_STYLE_OPTIONS,
  TEXT_ANIMATION_OPTIONS,
  TRANSITION_OPTIONS,
} from '../constants/presets';
import type {
  AspectRatio,
  CaptionStylePreset,
  ReelProject,
  ReelScene,
  TextAlign,
  TextAnimation,
  TransitionType,
} from '../types/reel';

type InspectorTab = 'scene' | 'style' | 'reel';

interface RightInspectorProps {
  project: ReelProject;
  activeScene: ReelScene;
  onUpdateScene: (sceneId: string, updater: (prev: ReelScene) => ReelScene) => void;
  onUpdateProject: (updater: (prev: ReelProject) => ReelProject) => void;
}

export function RightInspector({
  project,
  activeScene,
  onUpdateScene,
  onUpdateProject,
}: RightInspectorProps) {
  const [tab, setTab] = useState<InspectorTab>('scene');

  const tabs: { id: InspectorTab; label: string; icon: typeof Type }[] = [
    { id: 'scene', label: 'Escena', icon: Type },
    { id: 'style', label: 'Estilo', icon: Palette },
    { id: 'reel', label: 'Reel', icon: Settings2 },
  ];

  const updateCurrent = (updater: (prev: ReelScene) => ReelScene) => {
    onUpdateScene(activeScene.id, updater);
  };

  return (
    <aside className="flex h-full w-full flex-col border-l border-zinc-800 bg-zinc-950/90 lg:w-76 xl:w-80">
      <div className="grid grid-cols-3 border-b border-zinc-800 p-1.5">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-[11px] font-semibold transition ${
                active
                  ? 'bg-zinc-800/90 text-white'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 ${active ? 'text-violet-400' : ''}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {tab === 'scene' && (
          <>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                Etiqueta superior (Badge)
              </label>
              <input
                type="text"
                maxLength={40}
                value={activeScene.badge}
                onChange={(e) => updateCurrent((p) => ({ ...p, badge: e.target.value }))}
                placeholder="Ej. TIP 01, NOVEDAD…"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                Titular / Gancho
              </label>
              <textarea
                rows={2}
                maxLength={140}
                value={activeScene.headline}
                onChange={(e) => updateCurrent((p) => ({ ...p, headline: e.target.value }))}
                className="w-full resize-none rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs leading-relaxed text-white outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                Subtítulo / Guion en pantalla
              </label>
              <textarea
                rows={3}
                maxLength={320}
                value={activeScene.caption}
                onChange={(e) => updateCurrent((p) => ({ ...p, caption: e.target.value }))}
                className="w-full resize-none rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs leading-relaxed text-white outline-none focus:border-violet-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                Botón CTA (opcional)
              </label>
              <input
                type="text"
                maxLength={60}
                value={activeScene.cta}
                onChange={(e) => updateCurrent((p) => ({ ...p, cta: e.target.value }))}
                placeholder="Ej. SÍGUEME PARA MÁS →"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
              />
            </div>

            <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 p-3 space-y-3">
              <div>
                <div className="mb-1 flex items-center justify-between text-[11px]">
                  <span className="font-medium text-zinc-300">Duración de escena</span>
                  <span className="tabular-nums text-violet-300">
                    {(activeScene.durationMs / 1000).toFixed(1)}s
                  </span>
                </div>
                <input
                  type="range"
                  min={1500}
                  max={15000}
                  step={100}
                  value={activeScene.durationMs}
                  onChange={(e) =>
                    updateCurrent((p) => ({ ...p, durationMs: Number(e.target.value) }))
                  }
                  className="w-full"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                  Transición de entrada
                </label>
                <select
                  value={activeScene.transitionIn}
                  onChange={(e) =>
                    updateCurrent((p) => ({
                      ...p,
                      transitionIn: e.target.value as TransitionType,
                    }))
                  }
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white outline-none focus:border-violet-500"
                >
                  {TRANSITION_OPTIONS.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </>
        )}

        {tab === 'style' && (
          <>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-zinc-300">
                Estilo de subtítulos
              </label>
              <div className="space-y-1.5">
                {CAPTION_STYLE_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      updateCurrent((p) => ({
                        ...p,
                        style: { ...p.style, captionPreset: opt.id as CaptionStylePreset },
                      }))
                    }
                    className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-left text-xs transition ${
                      activeScene.style.captionPreset === opt.id
                        ? 'border-violet-500 bg-violet-500/15 text-white'
                        : 'border-zinc-800 bg-zinc-900/50 text-zinc-300 hover:border-zinc-700'
                    }`}
                  >
                    <span className="font-semibold">{opt.label}</span>
                    <span className="text-[10px] text-zinc-400">{opt.desc}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-300">Animación</label>
                <select
                  value={activeScene.style.animation}
                  onChange={(e) =>
                    updateCurrent((p) => ({
                      ...p,
                      style: { ...p.style, animation: e.target.value as TextAnimation },
                    }))
                  }
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white outline-none focus:border-violet-500"
                >
                  {TEXT_ANIMATION_OPTIONS.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-300">Alineación</label>
                <div className="grid grid-cols-3 rounded-xl border border-zinc-800 bg-zinc-900 p-0.5">
                  {(
                    [
                      ['left', AlignLeft],
                      ['center', AlignCenter],
                      ['right', AlignRight],
                    ] as Array<[TextAlign, typeof AlignLeft]>
                  ).map(([align, Icon]) => (
                    <button
                      key={align}
                      type="button"
                      onClick={() =>
                        updateCurrent((p) => ({
                          ...p,
                          style: { ...p.style, align },
                        }))
                      }
                      aria-label={`Alinear ${align}`}
                      className={`flex items-center justify-center rounded-lg py-1.5 transition ${
                        activeScene.style.align === align
                          ? 'bg-zinc-700 text-white'
                          : 'text-zinc-400 hover:text-white'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3">
              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-zinc-300">Tamaño de texto</span>
                  <span className="tabular-nums text-zinc-400">
                    {Math.round(activeScene.style.fontSizeScale * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.75}
                  max={1.35}
                  step={0.05}
                  value={activeScene.style.fontSizeScale}
                  onChange={(e) =>
                    updateCurrent((p) => ({
                      ...p,
                      style: { ...p.style, fontSizeScale: Number(e.target.value) },
                    }))
                  }
                  className="w-full"
                />
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-zinc-300">Posición vertical</span>
                  <span className="tabular-nums text-zinc-400">
                    {Math.round(activeScene.style.verticalPosition * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.22}
                  max={0.8}
                  step={0.01}
                  value={activeScene.style.verticalPosition}
                  onChange={(e) =>
                    updateCurrent((p) => ({
                      ...p,
                      style: { ...p.style, verticalPosition: Number(e.target.value) },
                    }))
                  }
                  className="w-full"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-300">
                  <span>Texto</span>
                  <input
                    type="color"
                    value={activeScene.style.textColor}
                    onChange={(e) =>
                      updateCurrent((p) => ({
                        ...p,
                        style: { ...p.style, textColor: e.target.value },
                      }))
                    }
                    className="h-5 w-6 cursor-pointer rounded bg-transparent"
                  />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-300">
                  <span>Acento</span>
                  <input
                    type="color"
                    value={activeScene.style.accentColor}
                    onChange={(e) =>
                      updateCurrent((p) => ({
                        ...p,
                        style: { ...p.style, accentColor: e.target.value },
                      }))
                    }
                    className="h-5 w-6 cursor-pointer rounded bg-transparent"
                  />
                </label>
              </div>
            </div>

            <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3">
              <p className="text-[11px] font-semibold text-zinc-300">Fondo y contraste</p>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-300">
                  <span>Color 1</span>
                  <input
                    type="color"
                    value={activeScene.background.primaryColor}
                    onChange={(e) =>
                      updateCurrent((p) => ({
                        ...p,
                        background: { ...p.background, primaryColor: e.target.value },
                      }))
                    }
                    className="h-5 w-6 cursor-pointer rounded bg-transparent"
                  />
                </label>
                <label className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-[11px] text-zinc-300">
                  <span>Color 2</span>
                  <input
                    type="color"
                    value={activeScene.background.secondaryColor}
                    onChange={(e) =>
                      updateCurrent((p) => ({
                        ...p,
                        background: { ...p.background, secondaryColor: e.target.value },
                      }))
                    }
                    className="h-5 w-6 cursor-pointer rounded bg-transparent"
                  />
                </label>
              </div>

              <div>
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="text-zinc-400">Oscurecer fondo</span>
                  <span className="tabular-nums text-zinc-400">
                    {Math.round(activeScene.background.overlayOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.05}
                  value={activeScene.background.overlayOpacity}
                  onChange={(e) =>
                    updateCurrent((p) => ({
                      ...p,
                      background: { ...p.background, overlayOpacity: Number(e.target.value) },
                    }))
                  }
                  className="w-full"
                />
              </div>

              <label className="flex cursor-pointer items-center justify-between text-[11px] text-zinc-300">
                <span>Efecto Ken Burns (zoom suave)</span>
                <input
                  type="checkbox"
                  checked={activeScene.background.kenBurns}
                  onChange={(e) =>
                    updateCurrent((p) => ({
                      ...p,
                      background: { ...p.background, kenBurns: e.target.checked },
                    }))
                  }
                  className="h-3.5 w-3.5 rounded accent-violet-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between text-[11px] text-zinc-300">
                <span>Trama y brillos de estudio</span>
                <input
                  type="checkbox"
                  checked={activeScene.background.showPattern}
                  onChange={(e) =>
                    updateCurrent((p) => ({
                      ...p,
                      background: { ...p.background, showPattern: e.target.checked },
                    }))
                  }
                  className="h-3.5 w-3.5 rounded accent-violet-500"
                />
              </label>
            </div>
          </>
        )}

        {tab === 'reel' && (
          <>
            <div>
              <label className="mb-1.5 block text-[11px] font-medium text-zinc-300">
                Formato / Relación de aspecto
              </label>
              <div className="space-y-1.5">
                {(Object.keys(ASPECT_RATIO_OPTIONS) as AspectRatio[]).map((ratio) => {
                  const opt = ASPECT_RATIO_OPTIONS[ratio];
                  return (
                    <button
                      key={ratio}
                      type="button"
                      onClick={() => onUpdateProject((p) => ({ ...p, aspectRatio: ratio }))}
                      className={`flex w-full items-center justify-between rounded-xl border px-3 py-2.5 text-left text-xs transition ${
                        project.aspectRatio === ratio
                          ? 'border-violet-500 bg-violet-500/15 text-white'
                          : 'border-zinc-800 bg-zinc-900/50 text-zinc-300 hover:border-zinc-700'
                      }`}
                    >
                      <span className="font-semibold">{opt.label}</span>
                      <span className="text-[10px] text-zinc-400">{opt.hint}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                Marca de agua / Usuario
              </label>
              <input
                type="text"
                maxLength={48}
                value={project.settings.brandHandle}
                onChange={(e) =>
                  onUpdateProject((p) => ({
                    ...p,
                    settings: { ...p.settings, brandHandle: e.target.value },
                  }))
                }
                placeholder="@tu_marca"
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
              />
            </div>

            <div className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3">
              <label className="flex cursor-pointer items-center justify-between text-xs text-zinc-300">
                <span>Mostrar marca de agua</span>
                <input
                  type="checkbox"
                  checked={project.settings.showWatermark}
                  onChange={(e) =>
                    onUpdateProject((p) => ({
                      ...p,
                      settings: { ...p.settings, showWatermark: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 rounded accent-violet-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between text-xs text-zinc-300">
                <span>Barra de progreso superior</span>
                <input
                  type="checkbox"
                  checked={project.settings.showProgressBar}
                  onChange={(e) =>
                    onUpdateProject((p) => ({
                      ...p,
                      settings: { ...p.settings, showProgressBar: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 rounded accent-violet-500"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between text-xs text-zinc-300">
                <span>Guía de zonas seguras</span>
                <input
                  type="checkbox"
                  checked={project.settings.showSafeZones}
                  onChange={(e) =>
                    onUpdateProject((p) => ({
                      ...p,
                      settings: { ...p.settings, showSafeZones: e.target.checked },
                    }))
                  }
                  className="h-4 w-4 rounded accent-violet-500"
                />
              </label>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                Velocidad de fotogramas (exportación)
              </label>
              <div className="grid grid-cols-2 gap-2">
                {([24, 30] as const).map((fps) => (
                  <button
                    key={fps}
                    type="button"
                    onClick={() =>
                      onUpdateProject((p) => ({
                        ...p,
                        settings: { ...p.settings, fps },
                      }))
                    }
                    className={`rounded-xl border py-2 text-xs font-semibold transition ${
                      project.settings.fps === fps
                        ? 'border-violet-500 bg-violet-500/15 text-white'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white'
                    }`}
                  >
                    {fps} FPS
                  </button>
                ))}
              </div>
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
