import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  AudioLines,
  Camera,
  Check,
  Copy,
  Disc3,
  Film,
  Loader2,
  Music2,
  Play,
  Sparkles,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  buildDillingherReelProject,
  DILLINGHER_DURATIONS,
  DILLINGHER_PALETTES,
  generateDillingherSocialPack,
  MEMBER_ROLES,
  planDillingherScenes,
  type BandReferencePhoto,
  type DillingherDurationSec,
  type DillingherPaletteId,
  type MemberRole,
} from '../constants/dillingher';
import { BUILTIN_FREE_ENGINES, OPTIONAL_LOCAL_TOOLS } from '../constants/freeModels';
import { MAX_UPLOAD_BYTES } from '../constants/presets';
import { createId } from '../constants/templates';
import {
  buildBeatSyncedCuts,
  decodeAndAnalyzeAudioFile,
  downsampleWaveform,
  findBestSegment,
  type AudioAnalysisResult,
} from '../lib/audioAnalyzer';
import { uploadMediaFile } from '../lib/mediaStorage';
import type { ReelProject } from '../types/reel';

interface DillingherStudioProps {
  userId: string | null;
  onCreateProject: (project: ReelProject, openExport?: boolean) => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

function formatClock(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function DillingherStudio({ userId, onCreateProject, onNotify }: DillingherStudioProps) {
  const [expanded, setExpanded] = useState(true);
  const [songTitle, setSongTitle] = useState('Noche en el Barrio');
  const [durationSec, setDurationSec] = useState<DillingherDurationSec>(30);
  const [paletteId, setPaletteId] = useState<DillingherPaletteId>('nocturno');
  const [lyrics, setLyrics] = useState('');

  // Original audio (strictly untouched)
  const [audioName, setAudioName] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | undefined>(undefined);
  const [audioStoragePath, setAudioStoragePath] = useState<string | undefined>(undefined);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<AudioAnalysisResult | null>(null);
  const [trimStartMs, setTrimStartMs] = useState(0);

  // Band-member mandatory visual references
  const [photos, setPhotos] = useState<BandReferencePhoto[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [isDraggingPhotos, setIsDraggingPhotos] = useState(false);
  const [copiedCopy, setCopiedCopy] = useState(false);

  const audioInputRef = useRef<HTMLInputElement>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const targetMs = durationSec * 1000;
  const maxTrimStartMs = useMemo(() => {
    if (!analysis) return 0;
    return Math.max(0, analysis.durationMs - targetMs);
  }, [analysis, targetMs]);

  const clampedTrimStartMs = Math.min(trimStartMs, maxTrimStartMs);

  const handleAudioFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('audio/')) {
        onNotify('error', 'Subí un archivo de audio válido (MP3, WAV, M4A u OGG).');
        return;
      }
      if (file.size > MAX_UPLOAD_BYTES) {
        onNotify('error', 'El archivo de audio supera el límite de 25 MB para navegador.');
        return;
      }

      setAnalyzing(true);
      try {
        const result = await decodeAndAnalyzeAudioFile(file);
        const uploaded = await uploadMediaFile(file, userId);
        const inferredTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
        if (inferredTitle) setSongTitle(inferredTitle);

        setAudioName(file.name);
        setAudioUrl(uploaded.url);
        setAudioStoragePath(uploaded.storagePath);
        setAnalysis(result);

        const best = findBestSegment(result, durationSec * 1000);
        setTrimStartMs(best.startMs);

        onNotify(
          'success',
          `Audio analizado localmente (${result.bpm ? `${result.bpm} BPM · ` : ''}${result.beatTimesMs.length} golpes detectados). Canción original intacta.`,
        );
      } catch (err) {
        onNotify(
          'error',
          err instanceof Error ? err.message : 'No se pudo analizar el archivo de audio.',
        );
      } finally {
        setAnalyzing(false);
      }
    },
    [durationSec, onNotify, userId],
  );

  const handleAudioInput = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void handleAudioFile(file);
    event.target.value = '';
  };

  const handleDurationChange = (next: DillingherDurationSec) => {
    setDurationSec(next);
    if (analysis) {
      const best = findBestSegment(analysis, next * 1000);
      setTrimStartMs(best.startMs);
    }
  };

  const handlePickBestSegment = () => {
    if (!analysis) return;
    const best = findBestSegment(analysis, durationSec * 1000);
    setTrimStartMs(best.startMs);
    onNotify(
      'info',
      `Tramo más intenso seleccionado: ${formatClock(best.startMs)} – ${formatClock(best.endMs)}.`,
    );
  };

  const addBandPhotos = useCallback(
    async (files: FileList | File[]) => {
      const valid = Array.from(files).filter((f) => f.type.startsWith('image/'));
      if (valid.length === 0) {
        onNotify('error', 'Seleccioná imágenes (JPG, PNG o WebP) de los integrantes o la banda.');
        return;
      }
      setUploadingPhotos(true);
      try {
        const added: BandReferencePhoto[] = [];
        for (const file of valid.slice(0, 10)) {
          if (file.size > MAX_UPLOAD_BYTES) continue;
          const uploaded = await uploadMediaFile(file, userId);
          const guessRole: MemberRole = /voz|cant/i.test(file.name)
            ? 'Voz'
            : /guit/i.test(file.name)
              ? 'Guitarra'
              : /baj/i.test(file.name)
                ? 'Bajo'
                : /bat/i.test(file.name)
                  ? 'Batería'
                  : /escen|vivo|show/i.test(file.name)
                    ? 'Escenario'
                    : 'Banda';
          added.push({
            id: createId('photo'),
            url: uploaded.url,
            name: file.name,
            role: guessRole,
            storagePath: uploaded.storagePath,
          });
        }
        if (added.length > 0) {
          setPhotos((prev) => [...prev, ...added]);
          onNotify(
            'success',
            `${added.length} foto${added.length === 1 ? '' : 's'} agregada${added.length === 1 ? '' : 's'} como referencia obligatoria de identidad.`,
          );
        }
      } catch (err) {
        onNotify(
          'error',
          err instanceof Error ? err.message : 'No se pudieron cargar las imágenes.',
        );
      } finally {
        setUploadingPhotos(false);
      }
    },
    [onNotify, userId],
  );

  const handlePhotoDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDraggingPhotos(false);
    if (event.dataTransfer.files?.length) {
      void addBandPhotos(event.dataTransfer.files);
    }
  };

  const waveformBars = useMemo(
    () => (analysis ? downsampleWaveform(analysis.waveform, 84) : []),
    [analysis],
  );

  const previewCuts = useMemo(() => {
    if (!analysis) {
      const count = Math.max(4, Math.round(durationSec / 2.5));
      let acc = 0;
      return Array.from({ length: count }, (_, idx) => {
        const dur = idx === count - 1 ? targetMs - acc : Math.round(targetMs / count);
        const item = {
          startOffsetMs: acc,
          durationMs: Math.max(1000, dur),
          energy: 0.55,
          onBeat: false,
        };
        acc += item.durationMs;
        return item;
      });
    }
    return buildBeatSyncedCuts(analysis, clampedTrimStartMs, targetMs, {
      minShotMs: durationSec <= 15 ? 1200 : 1600,
      maxShotMs: durationSec <= 15 ? 2900 : 3800,
    });
  }, [analysis, clampedTrimStartMs, durationSec, targetMs]);

  const scenePlan = useMemo(
    () => planDillingherScenes(previewCuts, photos, lyrics),
    [previewCuts, photos, lyrics],
  );

  const socialPack = useMemo(
    () => generateDillingherSocialPack(songTitle, durationSec, lyrics),
    [songTitle, durationSec, lyrics],
  );

  const handleBuildReel = (openExport: boolean) => {
    const project = buildDillingherReelProject({
      songTitle,
      audioUrl,
      audioName: audioName ?? undefined,
      audioStoragePath,
      trimStartMs: clampedTrimStartMs,
      durationSec,
      analysis,
      photos,
      lyrics,
      paletteId,
    });
    onCreateProject(project, openExport);
  };

  const handleCopySocial = async () => {
    try {
      await navigator.clipboard.writeText(socialPack.fullText);
      setCopiedCopy(true);
      onNotify('success', 'Descripción y hashtags copiados al portapapeles.');
      setTimeout(() => setCopiedCopy(false), 2000);
    } catch {
      onNotify('error', 'No se pudo copiar automáticamente.');
    }
  };

  const winStartPct =
    analysis && analysis.durationMs > 0 ? (clampedTrimStartMs / analysis.durationMs) * 100 : 0;
  const winWidthPct =
    analysis && analysis.durationMs > 0
      ? Math.min(100 - winStartPct, (targetMs / analysis.durationMs) * 100)
      : 100;

  return (
    <section
      aria-label="DILLINGHER Video Reel Maker"
      className="overflow-hidden rounded-3xl border border-red-900/40 bg-gradient-to-br from-zinc-950 via-[#150c0d] to-zinc-950 shadow-2xl shadow-black/50"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 px-6 py-5 sm:px-8">
        <div className="flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-red-500/35 bg-gradient-to-br from-red-700 to-zinc-900 text-red-100 shadow-lg shadow-red-950/50">
            <Disc3 className="h-5 w-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-lg font-bold tracking-wide text-white sm:text-xl">
                DILLINGHER — Video Reel Maker
              </h2>
              <span className="rounded-full border border-red-500/30 bg-red-500/15 px-2.5 py-0.5 text-[10px] font-semibold tracking-wider text-red-200 uppercase">
                Rock Argentino · 9:16
              </span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400 sm:text-sm">
              Producción local gratuita: analiza golpes de ritmo, respeta el audio original intacto
              y prioriza las fotos reales de la banda.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="cursor-pointer rounded-xl border border-white/10 bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-200 transition hover:bg-white/10"
        >
          {expanded ? 'Contraer' : 'Abrir estudio DILLINGHER'}
        </button>
      </div>

      {expanded && (
        <div className="grid gap-6 p-6 sm:p-8 lg:grid-cols-12">
          <div className="space-y-5 lg:col-span-7">
            {/* Step 1: Original Audio Upload + Beat Analysis */}
            <div className="rounded-2xl border border-white/10 bg-black/35 p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-zinc-200 uppercase">
                  <Music2 className="h-4 w-4 text-red-400" />
                  1. Canción original (intocable)
                </div>
                <span className="text-[11px] text-emerald-300/90">
                  Sin alterar voz, velocidad ni tono
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <input
                  ref={audioInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac"
                  onChange={handleAudioInput}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => audioInputRef.current?.click()}
                  disabled={analyzing}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-red-600 px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-red-500 disabled:opacity-60"
                >
                  {analyzing ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Upload className="h-4 w-4" />
                  )}
                  {audioName ? 'Cambiar canción' : 'Subir MP3 / WAV / M4A'}
                </button>
                {audioName && (
                  <span className="truncate text-xs font-medium text-zinc-300">
                    {audioName}
                    {analysis && (
                      <span className="ml-2 text-zinc-500">
                        ({formatClock(analysis.durationMs)}
                        {analysis.bpm ? ` · ~${analysis.bpm} BPM` : ''} ·{' '}
                        {analysis.beatTimesMs.length} golpes)
                      </span>
                    )}
                  </span>
                )}
              </div>

              {analysis && waveformBars.length > 0 && (
                <div className="mt-4 space-y-2.5">
                  <div className="relative h-16 overflow-hidden rounded-xl border border-white/10 bg-zinc-950 px-2 py-2">
                    <div
                      className="pointer-events-none absolute inset-y-0 border-x-2 border-red-400/90 bg-red-500/15"
                      style={{ left: `${winStartPct}%`, width: `${winWidthPct}%` }}
                    />
                    <div className="flex h-full items-center gap-[2px]">
                      {waveformBars.map((amp, i) => {
                        const pct = (i / waveformBars.length) * 100;
                        const active = pct >= winStartPct && pct <= winStartPct + winWidthPct;
                        return (
                          <div
                            key={i}
                            className={`flex-1 rounded-full transition-colors ${
                              active ? 'bg-red-400' : 'bg-zinc-700'
                            }`}
                            style={{ height: `${Math.max(10, Math.round(amp * 100))}%` }}
                          />
                        );
                      })}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
                    <div className="flex items-center gap-2">
                      <AudioLines className="h-3.5 w-3.5 text-red-400" />
                      <span>
                        Tramo:{' '}
                        <strong className="text-zinc-200">
                          {formatClock(clampedTrimStartMs)} –{' '}
                          {formatClock(clampedTrimStartMs + targetMs)}
                        </strong>
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handlePickBestSegment}
                      className="cursor-pointer rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-[11px] font-semibold text-red-200 transition hover:bg-red-500/20"
                    >
                      <Sparkles className="mr-1 inline h-3 w-3" />
                      Tramo más intenso
                    </button>
                  </div>
                  {maxTrimStartMs > 0 ? (
                    <input
                      type="range"
                      aria-label="Inicio del tramo musical"
                      min={0}
                      max={maxTrimStartMs}
                      step={500}
                      value={clampedTrimStartMs}
                      onChange={(e) => setTrimStartMs(Number(e.target.value))}
                      className="h-1.5 w-full cursor-pointer accent-red-500"
                    />
                  ) : analysis.durationMs < targetMs ? (
                    <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                      La canción ({formatClock(analysis.durationMs)}) es más corta que {durationSec}s: se
                      repetirá desde el inicio elegido si exportás {durationSec}s.
                    </p>
                  ) : null}
                </div>
              )}
            </div>

            {/* Step 2: Duration + Title + Palette */}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-black/35 p-4">
                <label className="mb-2 block text-xs font-bold tracking-wider text-zinc-200 uppercase">
                  2. Duración (9:16 vertical)
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {DILLINGHER_DURATIONS.map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => handleDurationChange(sec)}
                      className={`cursor-pointer rounded-xl border py-2 text-xs font-bold transition ${
                        durationSec === sec
                          ? 'border-red-400 bg-red-600/25 text-white'
                          : 'border-white/10 bg-zinc-900 text-zinc-400 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
                <div className="mt-3">
                  <label
                    htmlFor="dillingher-song-title"
                    className="mb-1 block text-[11px] font-semibold text-zinc-400"
                  >
                    Título del tema
                  </label>
                  <input
                    id="dillingher-song-title"
                    type="text"
                    value={songTitle}
                    onChange={(e) => setSongTitle(e.target.value)}
                    placeholder="Ej: Último Tren a Avellaneda"
                    className="w-full rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-sm text-white outline-none focus:border-red-400/60"
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/35 p-4">
                <span className="mb-2 block text-xs font-bold tracking-wider text-zinc-200 uppercase">
                  Estética cinematográfica
                </span>
                <div className="grid grid-cols-2 gap-2">
                  {DILLINGHER_PALETTES.map((pal) => (
                    <button
                      key={pal.id}
                      type="button"
                      onClick={() => setPaletteId(pal.id)}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border p-2 text-left transition ${
                        paletteId === pal.id
                          ? 'border-red-400 bg-white/10'
                          : 'border-white/10 bg-zinc-900/70 hover:border-white/25'
                      }`}
                    >
                      <span
                        className="h-6 w-6 shrink-0 rounded-lg border border-white/20"
                        style={{
                          background: `linear-gradient(${pal.angle}deg, ${pal.primaryColor}, ${pal.secondaryColor}, ${pal.accentColor})`,
                        }}
                      />
                      <span className="min-w-0 truncate text-[11px] font-semibold text-zinc-200">
                        {pal.name}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Step 3: Mandatory Band Member Photos */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDraggingPhotos(true);
              }}
              onDragLeave={() => setIsDraggingPhotos(false)}
              onDrop={handlePhotoDrop}
              className={`rounded-2xl border p-4 transition ${
                isDraggingPhotos ? 'border-red-400 bg-red-500/10' : 'border-white/10 bg-black/35'
              }`}
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-zinc-200 uppercase">
                  <Users className="h-4 w-4 text-red-400" />
                  3. Fotos reales de integrantes (referencia obligatoria)
                </div>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    if (e.target.files?.length) void addBandPhotos(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  disabled={uploadingPhotos}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-white/10 disabled:opacity-60"
                >
                  {uploadingPhotos ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Camera className="h-3.5 w-3.5" />
                  )}
                  Agregar fotos
                </button>
              </div>
              <p className="mb-3 text-[11px] text-zinc-400">
                Subí fotos reales de voz, guitarra, bajo, batería o locación. Se usan tal cual con
                movimiento Ken Burns para conservar identidades y rostros sin inventar integrantes.
              </p>

              {photos.length === 0 ? (
                <div className="rounded-xl border border-dashed border-white/15 bg-zinc-950/60 px-4 py-4 text-center text-xs text-zinc-500">
                  Arrastrá fotos acá o tocá «Agregar fotos» (también podés crear el reel primero y
                  reemplazar escenas en el Estudio).
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                  {photos.map((photo) => (
                    <div
                      key={photo.id}
                      className="overflow-hidden rounded-xl border border-white/10 bg-zinc-950"
                    >
                      <div className="relative h-20 w-full overflow-hidden">
                        <img
                          src={photo.url}
                          alt={`${photo.role} - ${photo.name}`}
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setPhotos((prev) => prev.filter((p) => p.id !== photo.id))}
                          aria-label={`Quitar foto ${photo.name}`}
                          className="absolute top-1 right-1 cursor-pointer rounded-md bg-black/75 p-1 text-zinc-200 hover:bg-red-600 hover:text-white"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                      <select
                        value={photo.role}
                        aria-label={`Rol para ${photo.name}`}
                        onChange={(e) =>
                          setPhotos((prev) =>
                            prev.map((p) =>
                              p.id === photo.id
                                ? { ...p, role: e.target.value as MemberRole }
                                : p,
                            ),
                          )
                        }
                        className="w-full border-t border-white/10 bg-zinc-900 px-2 py-1 text-[11px] font-medium text-zinc-200 outline-none"
                      >
                        {MEMBER_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {role}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Step 4: Optional Lyrics */}
            <div className="rounded-2xl border border-white/10 bg-black/35 p-4">
              <label
                htmlFor="dillingher-lyrics"
                className="mb-1.5 block text-xs font-bold tracking-wider text-zinc-200 uppercase"
              >
                4. Letra opcional (una frase por línea)
              </label>
              <textarea
                id="dillingher-lyrics"
                rows={3}
                value={lyrics}
                onChange={(e) => setLyrics(e.target.value)}
                placeholder={'Las luces del barrio no duermen\nGuitarras al viento en la esquina\nSeguimos firmes hasta el amanecer'}
                className="w-full resize-none rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white outline-none focus:border-red-400/60"
              />
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 lg:col-span-5">
            <div className="space-y-4">
              <div className="rounded-2xl border border-white/10 bg-black/40 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
                    Secuencia propuesta ({scenePlan.length} planos)
                  </span>
                  <span className="text-[11px] font-semibold text-red-300">
                    {durationSec}s exactos · 9:16
                  </span>
                </div>
                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {scenePlan.map((item) => (
                    <div
                      key={item.index}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-zinc-950/75 px-3 py-2 text-[11px]"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-red-600/25 font-bold text-red-200">
                          {item.index + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate font-semibold text-zinc-200">
                            {item.shotLabel}
                            {item.photo ? ` · ${item.photo.role}` : ''}
                          </div>
                          {item.lyricLine && (
                            <div className="truncate text-zinc-400">“{item.lyricLine}”</div>
                          )}
                        </div>
                      </div>
                      <div className="shrink-0 text-right font-mono text-[10px] text-zinc-400">
                        <div>{(item.durationMs / 1000).toFixed(1)}s</div>
                        <div className={item.onBeat ? 'text-red-300' : 'text-zinc-500'}>
                          {item.onBeat ? '● beat' : item.transitionIn}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-2xl border border-white/10 bg-black/40 p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-bold tracking-wider text-zinc-200 uppercase">
                    Copy & Hashtags para redes
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopySocial()}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 transition hover:bg-white/10"
                  >
                    {copiedCopy ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-400" /> Copiado
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" /> Copiar
                      </>
                    )}
                  </button>
                </div>
                <pre className="max-h-28 overflow-y-auto rounded-xl bg-zinc-950/80 p-3 font-sans text-[11px] leading-relaxed whitespace-pre-wrap text-zinc-300">
                  {socialPack.fullText}
                </pre>
              </div>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => handleBuildReel(false)}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-red-600 via-rose-600 to-amber-600 px-5 py-3.5 text-sm font-bold text-white shadow-lg shadow-red-900/40 transition hover:brightness-110"
              >
                <Film className="h-4.5 w-4.5" />
                Crear Reel DILLINGHER y abrir Estudio
              </button>
              <button
                type="button"
                onClick={() => handleBuildReel(true)}
                className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-red-400/35 bg-red-500/10 px-5 py-3 text-xs font-semibold text-red-100 transition hover:bg-red-500/20"
              >
                <Play className="h-4 w-4" />
                Armar y abrir Exportador (video con/sin subtítulos + portada)
              </button>
              <p className="text-center text-[11px] leading-snug text-zinc-500">
                100% gratis (USD 0) · Sin API keys ni marcas de agua · Ken Burns de 4 movimientos
                integrado sobre tus fotos reales.
              </p>

              <div className="rounded-2xl border border-emerald-500/20 bg-emerald-950/20 p-3 text-[11px]">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="font-semibold text-emerald-300">
                    Motores gratis activos (USD 0)
                  </span>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-200">
                    Sin créditos
                  </span>
                </div>
                <ul className="space-y-1 text-zinc-300">
                  {BUILTIN_FREE_ENGINES.map((engine) => (
                    <li key={engine.id} className="flex items-start gap-1.5">
                      <Check className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                      <span>
                        <strong className="text-zinc-100">{engine.name}</strong> — {engine.summary}
                      </span>
                    </li>
                  ))}
                </ul>
                <details className="mt-2 border-t border-white/10 pt-2 text-zinc-400">
                  <summary className="cursor-pointer font-medium text-zinc-300 hover:text-white">
                    Ver herramientas gratis opcionales para PC ({OPTIONAL_LOCAL_TOOLS.length})
                  </summary>
                  <ul className="mt-1.5 space-y-1">
                    {OPTIONAL_LOCAL_TOOLS.map((tool) => (
                      <li key={tool.id}>
                        <strong className="text-zinc-200">{tool.name}:</strong> {tool.summary}
                      </li>
                    ))}
                  </ul>
                </details>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
