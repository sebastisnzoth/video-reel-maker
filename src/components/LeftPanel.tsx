import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Image as ImageIcon,
  Layers,
  Loader2,
  Music2,
  Play,
  Plus,
  Sparkles,
  Square,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import { AUDIO_PRESETS, CAPTION_STYLE_OPTIONS, GRADIENT_PRESETS } from '../constants/presets';
import type { AgnesConfig } from '../lib/agnesConfig';
import { previewAudioPreset, type ReelAudioPlayer } from '../lib/audioEngine';
import { uploadMediaFile } from '../lib/mediaStorage';
import {
  generateScenesFromIdea,
  splitRawScriptToScenes,
  type ScriptTone,
} from '../lib/scriptGenerator';
import { formatDurationBadge } from '../lib/timeline';
import type { AudioSettings, CaptionStylePreset, ReelScene } from '../types/reel';
import { AgnesPhotoToVideo } from './AgnesPhotoToVideo';

export type LeftTab = 'scenes' | 'script' | 'media' | 'audio';

interface LeftPanelProps {
  scenes: ReelScene[];
  activeScene: ReelScene;
  audio: AudioSettings;
  userId: string | null;
  agnesConfig: AgnesConfig | null;
  onSelectScene: (sceneId: string) => void;
  onAddScene: () => void;
  onReplaceScenes: (scenes: ReelScene[]) => void;
  onUpdateScene: (sceneId: string, updater: (prev: ReelScene) => ReelScene) => void;
  onUpdateAudio: (patch: Partial<AudioSettings>) => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function LeftPanel({
  scenes,
  activeScene,
  audio,
  userId,
  agnesConfig,
  onSelectScene,
  onAddScene,
  onReplaceScenes,
  onUpdateScene,
  onUpdateAudio,
  onNotify,
}: LeftPanelProps) {
  const [tab, setTab] = useState<LeftTab>('scenes');
  const [uploading, setUploading] = useState(false);

  // Script generator state
  const [scriptMode, setScriptMode] = useState<'idea' | 'raw'>('idea');
  const [topic, setTopic] = useState('');
  const [audience, setAudience] = useState('emprendedores y creadores');
  const [cta, setCta] = useState('GUARDA ESTE REEL');
  const [tone, setTone] = useState<ScriptTone>('energico');
  const [sceneCount, setSceneCount] = useState(4);
  const [captionPreset, setCaptionPreset] = useState<CaptionStylePreset>('karaoke');
  const [rawScript, setRawScript] = useState('');

  // Audio preview state
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const previewPlayerRef = useRef<ReelAudioPlayer | null>(null);

  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      previewPlayerRef.current?.dispose();
    };
  }, []);

  const stopAudioPreview = () => {
    previewPlayerRef.current?.stop();
    previewPlayerRef.current = null;
    setPreviewingId(null);
  };

  const handleTogglePreview = async (presetId: AudioSettings['presetId']) => {
    if (previewingId === presetId) {
      stopAudioPreview();
      return;
    }
    stopAudioPreview();
    if (presetId === 'none') return;
    setPreviewingId(presetId);
    const player = await previewAudioPreset(presetId, audio.volume || 0.4);
    previewPlayerRef.current = player;
  };

  const handleUploadVisual = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file, userId);
      if (uploaded.kind === 'audio') {
        onUpdateAudio({
          customUrl: uploaded.url,
          customName: uploaded.name,
          customStoragePath: uploaded.storagePath,
          muted: false,
        });
        onNotify('success', `Audio "${uploaded.name}" cargado en el proyecto.`);
      } else {
        const visualKind: 'image' | 'video' = uploaded.kind;
        onUpdateScene(activeScene.id, (prev) => ({
          ...prev,
          background: {
            ...prev.background,
            kind: visualKind,
            mediaUrl: uploaded.url,
            mediaName: uploaded.name,
            mediaStoragePath: uploaded.storagePath,
            overlayOpacity: Math.max(0.28, prev.background.overlayOpacity),
          },
        }));
        onNotify(
          'success',
          userId
            ? `"${uploaded.name}" guardado en la nube y aplicado a la escena.`
            : `"${uploaded.name}" aplicado a la escena (modo local).`,
        );
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'No se pudo cargar el archivo.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleUploadAudio = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file, userId);
      if (uploaded.kind !== 'audio') {
        throw new Error('Selecciona un archivo de audio (MP3, WAV, OGG o M4A).');
      }
      stopAudioPreview();
      onUpdateAudio({
        customUrl: uploaded.url,
        customName: uploaded.name,
        customStoragePath: uploaded.storagePath,
        muted: false,
      });
      onNotify('success', `Pista "${uploaded.name}" añadida.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'Error al subir audio.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleGenerateScript = () => {
    if (scriptMode === 'idea') {
      if (!topic.trim()) {
        onNotify('info', 'Escribe un tema para generar las escenas.');
        return;
      }
      const generated = generateScenesFromIdea({
        topic,
        audience,
        cta,
        tone,
        sceneCount,
        captionPreset,
      });
      onReplaceScenes(generated);
      onNotify('success', `Se generaron ${generated.length} escenas listas para editar.`);
    } else {
      const generated = splitRawScriptToScenes(rawScript, captionPreset);
      if (generated.length === 0) {
        onNotify('info', 'Pega al menos una frase o párrafo para dividirlo en escenas.');
        return;
      }
      onReplaceScenes(generated);
      onNotify('success', `Guion dividido en ${generated.length} escenas cronometradas.`);
    }
  };

  const tabs: { id: LeftTab; label: string; icon: typeof Layers }[] = [
    { id: 'scenes', label: 'Escenas', icon: Layers },
    { id: 'script', label: 'Guion', icon: Sparkles },
    { id: 'media', label: 'Medios', icon: ImageIcon },
    { id: 'audio', label: 'Audio', icon: Music2 },
  ];

  return (
    <aside className="flex h-full w-full flex-col border-r border-zinc-800 bg-zinc-950/90 lg:w-76 xl:w-80">
      {/* Tab navigation */}
      <div className="grid grid-cols-4 border-b border-zinc-800 p-1.5">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center gap-1 rounded-lg py-2 text-[10px] font-semibold transition ${
                active
                  ? 'bg-zinc-800/90 text-white'
                  : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-violet-400' : ''}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab body */}
      <div className="flex-1 overflow-y-auto p-3.5">
        {tab === 'scenes' && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">
                Secuencia ({scenes.length})
              </h3>
              <button
                type="button"
                onClick={onAddScene}
                className="inline-flex items-center gap-1 rounded-lg bg-violet-600/20 px-2 py-1 text-[11px] font-semibold text-violet-300 transition hover:bg-violet-600/30"
              >
                <Plus className="h-3 w-3" />
                Escena
              </button>
            </div>

            {scenes.map((scene, idx) => {
              const isSelected = scene.id === activeScene.id;
              return (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => onSelectScene(scene.id)}
                  className={`flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition ${
                    isSelected
                      ? 'border-violet-500 bg-violet-500/10'
                      : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                  }`}
                >
                  <div
                    className="flex h-12 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 text-[10px] font-bold text-white"
                    style={{
                      background: `linear-gradient(${scene.background.angle}deg, ${scene.background.primaryColor}, ${scene.background.secondaryColor})`,
                    }}
                  >
                    {idx + 1}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-bold text-white">
                      {scene.headline || 'Escena sin título'}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-[11px] text-zinc-400">
                      {scene.caption || 'Sin subtítulo'}
                    </p>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-zinc-500">
                      <span className="tabular-nums">{formatDurationBadge(scene.durationMs)}</span>
                      <span>·</span>
                      <span className="capitalize">{scene.style.captionPreset}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {tab === 'script' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 rounded-xl bg-zinc-900 p-1 text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setScriptMode('idea')}
                className={`rounded-lg py-1.5 transition ${
                  scriptMode === 'idea' ? 'bg-zinc-800 text-white' : 'text-zinc-400'
                }`}
              >
                Desde una idea
              </button>
              <button
                type="button"
                onClick={() => setScriptMode('raw')}
                className={`rounded-lg py-1.5 transition ${
                  scriptMode === 'raw' ? 'bg-zinc-800 text-white' : 'text-zinc-400'
                }`}
              >
                Pegar guion
              </button>
            </div>

            {scriptMode === 'idea' ? (
              <div className="space-y-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                    Tema principal
                  </label>
                  <input
                    type="text"
                    value={topic}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="Ej. productividad con IA, ventas B2B…"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                    Audiencia
                  </label>
                  <input
                    type="text"
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-300">Tono</label>
                    <select
                      value={tone}
                      onChange={(e) => setTone(e.target.value as ScriptTone)}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white outline-none focus:border-violet-500"
                    >
                      <option value="energico">Enérgico</option>
                      <option value="educativo">Educativo</option>
                      <option value="directo">Directo</option>
                      <option value="inspirador">Inspirador</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                      Escenas: {sceneCount}
                    </label>
                    <input
                      type="range"
                      min={3}
                      max={6}
                      value={sceneCount}
                      onChange={(e) => setSceneCount(Number(e.target.value))}
                      className="mt-2.5 w-full"
                    />
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                    Llamado a la acción (CTA)
                  </label>
                  <input
                    type="text"
                    value={cta}
                    onChange={(e) => setCta(e.target.value)}
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-white outline-none focus:border-violet-500"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                  Pega tu guion (una línea o párrafo por escena)
                </label>
                <textarea
                  rows={7}
                  value={rawScript}
                  onChange={(e) => setRawScript(e.target.value)}
                  placeholder={'Deja de editar reels manualmente.\n\nUsa subtítulos karaoke para retener audiencia.\n\nExporta en 1080p desde tu navegador.'}
                  className="w-full resize-none rounded-xl border border-zinc-800 bg-zinc-900 p-3 text-xs leading-relaxed text-white outline-none focus:border-violet-500"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-300">
                Estilo de subtítulos
              </label>
              <select
                value={captionPreset}
                onChange={(e) => setCaptionPreset(e.target.value as CaptionStylePreset)}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-xs text-white outline-none focus:border-violet-500"
              >
                {CAPTION_STYLE_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} — {opt.desc}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleGenerateScript}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 py-2.5 text-xs font-bold text-white shadow-lg shadow-violet-600/20 transition hover:brightness-110"
            >
              <Wand2 className="h-3.5 w-3.5" />
              {scriptMode === 'idea' ? 'Generar escenas' : 'Convertir a escenas'}
            </button>

            <p className="text-[11px] leading-relaxed text-zinc-500">
              Funciona al instante sin claves externas y reemplaza las escenas actuales (puedes deshacer con <kbd className="rounded bg-zinc-800 px-1">Ctrl+Z</kbd>).
            </p>
          </div>
        )}

        {tab === 'media' && (
          <div className="space-y-4">
            <input
              ref={mediaInputRef}
              type="file"
              accept="image/*,video/mp4,video/webm,audio/*"
              onChange={(e) => void handleUploadVisual(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => mediaInputRef.current?.click()}
              className="flex w-full flex-col items-center gap-2 rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/50 px-4 py-6 text-center transition hover:border-violet-500 hover:bg-violet-500/5 disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="h-6 w-6 animate-spin text-violet-400" />
              ) : (
                <Upload className="h-6 w-6 text-violet-400" />
              )}
              <span className="text-xs font-semibold text-white">
                {uploading ? 'Subiendo archivo…' : 'Subir imagen o video'}
              </span>
              <span className="text-[10px] text-zinc-400">
                JPG, PNG, WebP, MP4 o WebM (máx. 25 MB)
              </span>
            </button>

            {activeScene.background.mediaName && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs">
                <span className="truncate text-zinc-200">{activeScene.background.mediaName}</span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateScene(activeScene.id, (prev) => ({
                      ...prev,
                      background: {
                        ...prev.background,
                        kind: 'gradient',
                        mediaUrl: undefined,
                        mediaName: undefined,
                        mediaStoragePath: undefined,
                      },
                    }))
                  }
                  aria-label="Quitar fondo multimedia"
                  className="rounded p-1 text-zinc-400 hover:bg-rose-500/15 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div>
              <h3 className="mb-2 text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                Fondos de estudio
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {GRADIENT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() =>
                      onUpdateScene(activeScene.id, (prev) => ({
                        ...prev,
                        background: {
                          ...prev.background,
                          kind: 'gradient',
                          primaryColor: preset.primaryColor,
                          secondaryColor: preset.secondaryColor,
                          angle: preset.angle,
                          mediaUrl: undefined,
                          mediaName: undefined,
                        },
                        style: {
                          ...prev.style,
                          accentColor: preset.accentColor,
                        },
                      }))
                    }
                    className="group relative h-16 overflow-hidden rounded-xl border border-zinc-800 transition hover:scale-[1.02] hover:border-white/40"
                    style={{
                      background: `linear-gradient(${preset.angle}deg, ${preset.primaryColor}, ${preset.secondaryColor})`,
                    }}
                  >
                    <span className="absolute bottom-1.5 left-2 text-[10px] font-semibold text-white drop-shadow">
                      {preset.name}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <AgnesPhotoToVideo
              agnesConfig={agnesConfig}
              userId={userId}
              compact
              onUseVideo={(videoUrl, meta) => {
                onUpdateScene(activeScene.id, (prev) => ({
                  ...prev,
                  durationMs: Math.max(2000, Math.min(15000, meta.seconds * 1000)),
                  background: {
                    ...prev.background,
                    kind: 'video',
                    mediaUrl: videoUrl,
                    mediaName: 'Video Agnes AI',
                    overlayOpacity: Math.max(0.2, prev.background.overlayOpacity),
                  },
                }));
                onNotify('success', 'Video generado aplicado a la escena activa.');
              }}
              onUsePhotoLocally={(photoUrl, photoName) => {
                onUpdateScene(activeScene.id, (prev) => ({
                  ...prev,
                  background: {
                    ...prev.background,
                    kind: 'image',
                    mediaUrl: photoUrl,
                    mediaName: photoName,
                    kenBurns: true,
                    overlayOpacity: Math.max(0.22, prev.background.overlayOpacity),
                  },
                }));
                onNotify('success', 'Foto aplicada con movimiento Ken Burns local.');
              }}
              onNotify={onNotify}
            />
          </div>
        )}

        {tab === 'audio' && (
          <div className="space-y-4">
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/mpeg,audio/wav,audio/ogg,audio/mp4,.mp3,.wav,.ogg,.m4a"
              onChange={(e) => void handleUploadAudio(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => audioInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-zinc-700 bg-zinc-900/60 py-3 text-xs font-semibold text-zinc-200 transition hover:border-violet-500 hover:bg-violet-500/5"
            >
              <Upload className="h-3.5 w-3.5 text-violet-400" />
              Subir música o voz (.MP3/.WAV)
            </button>

            {audio.customName && (
              <div className="space-y-1.5 rounded-xl border border-fuchsia-500/30 bg-fuchsia-500/10 px-3 py-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium text-fuchsia-200">{audio.customName}</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAudio({
                        customUrl: undefined,
                        customName: undefined,
                        customStoragePath: undefined,
                        trimStartMs: 0,
                      })
                    }
                    aria-label="Quitar pista personalizada"
                    className="text-fuchsia-300 hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                {(audio.trimStartMs ?? 0) > 0 && (
                  <div className="font-mono text-[10px] text-fuchsia-200/80">
                    Inicio del tramo: {Math.floor((audio.trimStartMs ?? 0) / 60000)}:
                    {String(Math.floor(((audio.trimStartMs ?? 0) % 60000) / 1000)).padStart(2, '0')}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/40 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-zinc-300">Volumen</span>
                <span className="tabular-nums text-zinc-400">{Math.round(audio.volume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={audio.volume}
                onChange={(e) => onUpdateAudio({ volume: Number(e.target.value), muted: false })}
                className="w-full"
              />
              <label className="flex cursor-pointer items-center justify-between pt-1 text-[11px] text-zinc-400">
                <span>Desvanecer al final (fade-out)</span>
                <input
                  type="checkbox"
                  checked={audio.fadeOut}
                  onChange={(e) => onUpdateAudio({ fadeOut: e.target.checked })}
                  className="h-3.5 w-3.5 rounded accent-violet-500"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <h3 className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                Pistas sintetizadas sin copyright
              </h3>
              {AUDIO_PRESETS.map((preset) => {
                const selected = !audio.customUrl && audio.presetId === preset.id;
                const isPreviewing = previewingId === preset.id;
                return (
                  <div
                    key={preset.id}
                    className={`flex items-center justify-between rounded-xl border p-2.5 transition ${
                      selected
                        ? 'border-violet-500 bg-violet-500/10'
                        : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAudio({
                          presetId: preset.id,
                          customUrl: undefined,
                          customName: undefined,
                          trimStartMs: 0,
                          muted: false,
                        })
                      }
                      className="flex-1 text-left"
                    >
                      <div className="text-xs font-semibold text-white">{preset.name}</div>
                      <div className="text-[10px] text-zinc-400">
                        {preset.mood} {preset.bpm > 0 ? `· ${preset.bpm} BPM` : ''}
                      </div>
                    </button>
                    {preset.id !== 'none' && (
                      <button
                        type="button"
                        onClick={() => void handleTogglePreview(preset.id)}
                        title={isPreviewing ? 'Detener prueba' : 'Escuchar muestra'}
                        aria-label={isPreviewing ? `Detener ${preset.name}` : `Escuchar ${preset.name}`}
                        className="ml-2 flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-800 text-zinc-200 transition hover:bg-violet-600 hover:text-white"
                      >
                        {isPreviewing ? (
                          <Square className="h-3 w-3 fill-current" />
                        ) : (
                          <Play className="ml-0.5 h-3 w-3 fill-current" />
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
