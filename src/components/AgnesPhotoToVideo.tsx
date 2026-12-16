import { useEffect, useRef, useState, type ChangeEvent, type DragEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  Clapperboard,
  Download,
  ExternalLink,
  ImagePlus,
  Loader2,
  Sparkles,
  StopCircle,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { AgnesConfig } from '../lib/agnesConfig';
import {
  AGNES_MOTION_PRESETS,
  AGNES_VIDEO_SIZES,
  generateVideoFromPhoto,
  isPublicHttpUrl,
  type AgnesAspectRatio,
  type AgnesVideoMode,
  type AgnesVideoModel,
  type AgnesVideoSize,
  type GeneratedVideoResult,
} from '../lib/agnesVideo';
import { uploadPhotoForAgnes } from '../lib/mediaStorage';

interface AgnesPhotoToVideoProps {
  agnesConfig: AgnesConfig | null;
  userId: string | null;
  compact?: boolean;
  defaultAspectRatio?: AgnesAspectRatio;
  onUseVideo: (videoUrl: string, meta: { prompt: string; aspectRatio: AgnesAspectRatio; seconds: number }) => void;
  onUsePhotoLocally?: (photoUrl: string, photoName: string) => void;
  onRequestApiKey?: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function AgnesPhotoToVideo({
  agnesConfig,
  userId,
  compact = false,
  defaultAspectRatio = '9:16',
  onUseVideo,
  onUsePhotoLocally,
  onRequestApiKey,
  onNotify,
}: AgnesPhotoToVideoProps) {
  const [firstFrameUrl, setFirstFrameUrl] = useState('');
  const [firstFrameName, setFirstFrameName] = useState('');
  const [firstFrameIsLocal, setFirstFrameIsLocal] = useState(false);
  const [lastFrameUrl, setLastFrameUrl] = useState('');
  const [lastFrameName, setLastFrameName] = useState('');
  const [showLastFrame, setShowLastFrame] = useState(false);

  const [prompt, setPrompt] = useState(AGNES_MOTION_PRESETS[0].prompt);
  const [model, setModel] = useState<AgnesVideoModel>(
    agnesConfig?.videoModel === 'agnes-video-2.5-flash'
      ? 'agnes-video-2.5-flash'
      : 'agnes-video-2.5',
  );
  const [mode, setMode] = useState<AgnesVideoMode>('keyframe');
  const [seconds, setSeconds] = useState(5);
  const [size, setSize] = useState<AgnesVideoSize>('720P');
  const [aspectRatio, setAspectRatio] = useState<AgnesAspectRatio>(defaultAspectRatio);

  const [uploadingSlot, setUploadingSlot] = useState<'first' | 'last' | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<GeneratedVideoResult | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const firstFileRef = useRef<HTMLInputElement | null>(null);
  const lastFileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  // Sync preferred model when user saves Agnes config
  useEffect(() => {
    if (agnesConfig?.videoModel === 'agnes-video-2.5-flash') {
      setModel('agnes-video-2.5-flash');
      setSize('720P');
    } else if (agnesConfig?.videoModel === 'agnes-video-2.5') {
      setModel('agnes-video-2.5');
    }
  }, [agnesConfig?.videoModel]);

  const effectiveSize: AgnesVideoSize = model === 'agnes-video-2.5-flash' ? '720P' : size;

  const processPhotoFile = async (file: File, slot: 'first' | 'last') => {
    setErrorMsg(null);
    setUploadingSlot(slot);
    try {
      const uploaded = await uploadPhotoForAgnes(file, userId);
      if (slot === 'first') {
        setFirstFrameUrl(uploaded.url);
        setFirstFrameName(uploaded.name);
        setFirstFrameIsLocal(!uploaded.isPublicUrl);
      } else {
        setLastFrameUrl(uploaded.url);
        setLastFrameName(uploaded.name);
      }
      if (!uploaded.isPublicUrl) {
        onNotify(
          'info',
          'Foto cargada localmente. Agnes AI requiere URL pública HTTPS: inicia sesión en Supabase para subirla o pega una URL pública.',
        );
      } else {
        onNotify('success', `Foto "${uploaded.name}" lista con URL pública temporal.`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo cargar la foto.';
      setErrorMsg(msg);
      onNotify('error', msg);
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>, slot: 'first' | 'last') => {
    const file = e.target.files?.[0];
    if (file) {
      void processPhotoFile(file, slot);
    }
    e.target.value = '';
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processPhotoFile(file, 'first');
    }
  };

  const handleGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!agnesConfig?.apiKey) {
      setErrorMsg('Primero configura y guarda tu API key de Agnes AI arriba.');
      onRequestApiKey?.();
      return;
    }

    if (!firstFrameUrl.trim()) {
      setErrorMsg('Sube una foto o pega la URL pública HTTPS de la imagen inicial.');
      return;
    }

    if (firstFrameIsLocal && !isPublicHttpUrl(firstFrameUrl)) {
      setErrorMsg(
        'Agnes Video 2.5 exige una URL pública accesible (HTTPS) para la foto. Pega una URL pública https://… o inicia sesión en Supabase para subir fotos desde tu equipo.',
      );
      return;
    }

    if (!prompt.trim()) {
      setErrorMsg('Describe brevemente el movimiento que quieres generar desde la foto.');
      return;
    }

    setResult(null);
    const controller = new AbortController();
    abortRef.current = controller;
    setGenerating(true);
    setProgress(5);
    setStatusMessage('Iniciando tarea en Agnes Video 2.5…');

    try {
      const generated = await generateVideoFromPhoto(
        agnesConfig,
        {
          model,
          mode,
          prompt,
          firstFrameUrl: firstFrameUrl.trim(),
          lastFrameUrl: showLastFrame && lastFrameUrl.trim() ? lastFrameUrl.trim() : undefined,
          seconds,
          size: effectiveSize,
          aspectRatio,
        },
        {
          signal: controller.signal,
          onStatus: (state) => {
            setProgress(state.progress);
            setStatusMessage(state.message);
          },
        },
      );
      setResult(generated);
      onNotify('success', '¡Video generado desde tu foto con Agnes AI!');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusMessage('Generación cancelada.');
        onNotify('info', 'Generación de video cancelada.');
      } else {
        const msg =
          err instanceof Error
            ? err.message
            : 'No se pudo generar el video desde la foto.';
        setErrorMsg(msg);
        onNotify('error', msg);
      }
    } finally {
      setGenerating(false);
    }
  };

  return (
    <section
      id={compact ? undefined : 'photo-to-video-section'}
      aria-labelledby={compact ? 'p2v-compact-title' : 'p2v-home-title'}
      className={
        compact
          ? 'space-y-3 rounded-xl border border-fuchsia-500/25 bg-zinc-900/60 p-3'
          : 'rounded-2xl border border-zinc-800 bg-gradient-to-br from-zinc-900/80 via-zinc-950/90 to-fuchsia-950/20 p-5 sm:p-6'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div
            className={`flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 text-white shadow-lg shadow-fuchsia-600/20 ${
              compact ? 'h-8 w-8' : 'h-10 w-10'
            }`}
          >
            <Clapperboard className={compact ? 'h-4 w-4' : 'h-5 w-5'} />
          </div>
          <div>
            <h2
              id={compact ? 'p2v-compact-title' : 'p2v-home-title'}
              className={`font-display font-bold text-white ${compact ? 'text-xs' : 'text-base sm:text-lg'}`}
            >
              Foto a Video con Agnes AI
            </h2>
            {!compact && (
              <p className="text-xs text-zinc-400">
                Sube una foto o pega su URL HTTPS pública y conviértela en un clip animado (4s–12s) con Agnes Video 2.5.
              </p>
            )}
          </div>
        </div>
        {!compact && (
          <span className="inline-flex items-center gap-1 rounded-full border border-fuchsia-500/30 bg-fuchsia-500/10 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-fuchsia-200 uppercase">
            <Sparkles className="h-3 w-3" />
            Image-to-Video
          </span>
        )}
      </div>

      <form onSubmit={handleGenerate} className={compact ? 'space-y-3' : 'mt-5 grid gap-5 lg:grid-cols-[1.15fr_0.85fr]'}>
        {/* Inputs column */}
        <div className="space-y-3.5">
          {/* First Frame upload + URL */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label
                htmlFor={compact ? 'p2v-compact-url' : 'p2v-first-frame-url'}
                className="text-[11px] font-semibold text-zinc-200"
              >
                Foto inicial (primer fotograma)
              </label>
              {firstFrameUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setFirstFrameUrl('');
                    setFirstFrameName('');
                    setFirstFrameIsLocal(false);
                  }}
                  className="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-400 hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                  Quitar
                </button>
              )}
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              className={`relative flex items-center gap-3 rounded-xl border border-dashed p-3 transition ${
                dragOver
                  ? 'border-fuchsia-400 bg-fuchsia-500/10'
                  : 'border-zinc-700 bg-zinc-950/60 hover:border-zinc-600'
              }`}
            >
              <input
                ref={firstFileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={(e) => handleFileChange(e, 'first')}
                className="hidden"
              />
              {firstFrameUrl ? (
                <img
                  src={firstFrameUrl}
                  alt={firstFrameName || 'Foto inicial seleccionada'}
                  className="h-16 w-16 shrink-0 rounded-lg border border-zinc-700 object-cover"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-zinc-500">
                  {uploadingSlot === 'first' ? (
                    <Loader2 className="h-5 w-5 animate-spin text-fuchsia-400" />
                  ) : (
                    <ImagePlus className="h-5 w-5" />
                  )}
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-1.5">
                <button
                  type="button"
                  disabled={uploadingSlot !== null}
                  onClick={() => firstFileRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-800 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-zinc-700 disabled:opacity-50"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-fuchsia-300" />
                  {firstFrameUrl ? 'Cambiar foto' : 'Subir foto'}
                </button>
                <p className="truncate text-[10px] text-zinc-500">
                  {firstFrameName
                    ? `${firstFrameName}${firstFrameIsLocal ? ' (local)' : ' (URL pública)'}`
                    : 'Arrastra JPG, PNG o WebP (máx. 15 MB) o pega la URL abajo.'}
                </p>
              </div>
            </div>

            <input
              id={compact ? 'p2v-compact-url' : 'p2v-first-frame-url'}
              type="url"
              value={firstFrameIsLocal ? '' : firstFrameUrl}
              onChange={(e) => {
                setFirstFrameUrl(e.target.value);
                setFirstFrameName('');
                setFirstFrameIsLocal(false);
                setErrorMsg(null);
              }}
              placeholder="O pega URL pública HTTPS: https://ejemplo.com/mi-foto.jpg"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none focus:border-fuchsia-500"
            />

            {firstFrameIsLocal && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-[11px] leading-snug text-amber-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div>
                  Agnes AI necesita una URL pública (HTTPS) para descargar la foto.{' '}
                  {userId
                    ? 'Ocurrió un error al subirla a Supabase.'
                    : 'Inicia sesión en Supabase para subirla automáticamente o pega un enlace HTTPS público.'}
                  {onUsePhotoLocally && (
                    <button
                      type="button"
                      onClick={() => onUsePhotoLocally(firstFrameUrl, firstFrameName || 'Foto')}
                      className="ml-1 font-semibold underline hover:text-white"
                    >
                      Usar foto con zoom local (sin IA)
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Optional Last Frame toggle */}
          {!compact && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setShowLastFrame((prev) => !prev)}
                className="text-[11px] font-semibold text-fuchsia-300 transition hover:text-fuchsia-200"
              >
                {showLastFrame
                  ? '− Quitar foto final (último fotograma)'
                  : '+ Añadir foto final opcional (transición Inicio → Fin)'}
              </button>

              {showLastFrame && (
                <div className="flex flex-col gap-2 rounded-xl border border-zinc-800 bg-zinc-950/50 p-3 sm:flex-row sm:items-center">
                  <input
                    ref={lastFileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={(e) => handleFileChange(e, 'last')}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => lastFileRef.current?.click()}
                    className="shrink-0 rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-[11px] font-semibold text-zinc-200 hover:bg-zinc-800"
                  >
                    {lastFrameName ? `Cambiar: ${lastFrameName.slice(0, 16)}` : 'Subir foto final'}
                  </button>
                  <input
                    type="url"
                    value={lastFrameUrl.startsWith('data:') ? '' : lastFrameUrl}
                    onChange={(e) => {
                      setLastFrameUrl(e.target.value);
                      setLastFrameName('');
                    }}
                    placeholder="https://ejemplo.com/foto-final.jpg"
                    className="flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-white outline-none focus:border-fuchsia-500"
                  />
                </div>
              )}
            </div>
          )}

          {/* Motion prompt */}
          <div className="space-y-1.5">
            <label
              htmlFor={compact ? 'p2v-compact-prompt' : 'p2v-motion-prompt'}
              className="text-[11px] font-semibold text-zinc-200"
            >
              Prompt de movimiento y cámara
            </label>
            <textarea
              id={compact ? 'p2v-compact-prompt' : 'p2v-motion-prompt'}
              rows={compact ? 2 : 3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ej. La cámara se acerca suavemente mientras el sujeto sonríe y la luz cálida recorre el fondo…"
              className="w-full resize-none rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs leading-relaxed text-white outline-none focus:border-fuchsia-500"
            />
            <div className="flex flex-wrap gap-1.5">
              {AGNES_MOTION_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => setPrompt(preset.prompt)}
                  className="rounded-lg border border-zinc-800 bg-zinc-900/80 px-2.5 py-1 text-[10px] font-medium text-zinc-300 transition hover:border-fuchsia-500/40 hover:text-white"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Model & Output Settings */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="col-span-2 sm:col-span-2">
              <label className="mb-1 block text-[10px] font-semibold text-zinc-400 uppercase">
                Modelo
              </label>
              <select
                aria-label="Modelo de Agnes Video"
                value={model}
                onChange={(e) => {
                  const next = e.target.value as AgnesVideoModel;
                  setModel(next);
                  if (next === 'agnes-video-2.5-flash') setSize('720P');
                }}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-white outline-none focus:border-fuchsia-500"
              >
                <option value="agnes-video-2.5">Agnes Video 2.5</option>
                <option value="agnes-video-2.5-flash">Agnes Video 2.5 Flash (720P)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold text-zinc-400 uppercase">
                Duración
              </label>
              <select
                aria-label="Duración en segundos"
                value={seconds}
                onChange={(e) => setSeconds(Number(e.target.value))}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-white outline-none focus:border-fuchsia-500"
              >
                {[4, 5, 6, 8, 10, 12].map((s) => (
                  <option key={s} value={s}>
                    {s}s
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold text-zinc-400 uppercase">
                Formato
              </label>
              <select
                aria-label="Relación de aspecto"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value as AgnesAspectRatio)}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-white outline-none focus:border-fuchsia-500"
              >
                <option value="9:16">9:16 Vertical</option>
                <option value="1:1">1:1 Cuadrado</option>
                <option value="16:9">16:9 Horizontal</option>
                <option value="3:4">3:4 Retrato</option>
                <option value="4:3">4:3 Clásico</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[10px] font-semibold text-zinc-400 uppercase">
                Modo
              </label>
              <select
                aria-label="Modo de generación"
                value={mode}
                onChange={(e) => setMode(e.target.value as AgnesVideoMode)}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-white outline-none focus:border-fuchsia-500"
              >
                <option value="keyframe">Keyframe (Foto exacta)</option>
                <option value="reference">Referencia visual</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[10px] font-semibold text-zinc-400 uppercase">
                Resolución
              </label>
              <select
                aria-label="Resolución del video"
                value={effectiveSize}
                disabled={model === 'agnes-video-2.5-flash'}
                onChange={(e) => setSize(e.target.value as AgnesVideoSize)}
                className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-white outline-none focus:border-fuchsia-500 disabled:opacity-60"
              >
                {AGNES_VIDEO_SIZES.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} ({opt.priceHint})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {errorMsg && (
            <p
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs leading-snug text-rose-200"
            >
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {generating ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 py-2.5 text-xs font-bold text-rose-200 transition hover:bg-rose-500/25"
              >
                <StopCircle className="h-4 w-4" />
                Cancelar generación
              </button>
            ) : (
              <button
                type="submit"
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-rose-500 py-2.5 text-xs font-bold text-white shadow-lg shadow-fuchsia-600/25 transition hover:brightness-110"
              >
                <Wand2 className="h-4 w-4" />
                Generar video desde foto
              </button>
            )}
          </div>
        </div>

        {/* Preview & result column */}
        <div className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-950/75 p-4">
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-zinc-400 uppercase">
                Resultado
              </span>
              {result && (
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                  {result.size} · {result.seconds}s
                </span>
              )}
            </div>

            {result ? (
              <div className="space-y-3">
                <video
                  src={result.videoUrl}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className="mx-auto max-h-64 w-full rounded-lg border border-zinc-800 bg-black object-contain"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onUseVideo(result.videoUrl, { prompt, aspectRatio, seconds })
                    }
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-white py-2 text-xs font-bold text-zinc-950 transition hover:bg-zinc-200"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {compact ? 'Aplicar a escena' : 'Abrir como Reel'}
                  </button>
                  <a
                    href={result.videoUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    download
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-zinc-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>
            ) : generating ? (
              <div className="flex h-52 flex-col items-center justify-center rounded-xl border border-dashed border-fuchsia-500/35 bg-fuchsia-950/15 px-4 text-center">
                <Loader2 className="h-7 w-7 animate-spin text-fuchsia-400" />
                <p className="mt-3 text-xs font-semibold text-white">{statusMessage}</p>
                <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-rose-500 transition-all duration-300"
                    style={{ width: `${Math.round(progress)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[10px] tabular-nums text-zinc-400">{Math.round(progress)}%</p>
              </div>
            ) : (
              <div className="flex h-52 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-900/40 px-4 text-center">
                <Clapperboard className="h-8 w-8 text-zinc-700" />
                <p className="mt-2.5 text-xs font-medium text-zinc-300">
                  Tu video generado aparecerá aquí
                </p>
                <p className="mt-1 text-[11px] text-zinc-500">
                  {agnesConfig
                    ? `Listo para enviar a ${model} vía /api/agnes/videos.`
                    : 'Configura tu API key de Agnes arriba para generar video con IA.'}
                </p>
              </div>
            )}
          </div>

          {!compact && (
            <p className="mt-3 text-[10px] leading-relaxed text-zinc-500">
              Las peticiones pasan por <code className="text-zinc-400">/api/agnes/videos</code> (proxy serverless para evitar CORS). En despliegues públicos puedes definir <code className="text-zinc-400">AGNES_API_KEY</code> en las variables de entorno de Vercel.
            </p>
          )}
        </div>
      </form>
    </section>
  );
}
