import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileCode2,
  FileText,
  Film,
  ImageDown,
  Loader2,
  Subtitles,
  Terminal,
  X,
} from 'lucide-react';
import { generateDillingherSocialPack } from '../constants/dillingher';
import { ASPECT_RATIO_OPTIONS } from '../constants/presets';
import { renderCoverPngBlob } from '../lib/canvasRenderer';
import { exportToSrt, exportToVtt } from '../lib/subtitles';
import { getTotalDurationMs } from '../lib/timeline';
import {
  buildFfmpegMp4Command,
  detectNativeMp4Support,
  exportProjectToWebM,
  isVideoExportSupported,
  sanitizeFilename,
  triggerDownload,
} from '../lib/videoExporter';
import type { ReelProject } from '../types/reel';

interface ExportModalProps {
  open: boolean;
  project: ReelProject;
  userId?: string | null;
  onClose: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function ExportModal({ open, project, onClose, onNotify }: ExportModalProps) {
  const [quality, setQuality] = useState<'1080p' | '720p'>('1080p');
  const [includeAudio, setIncludeAudio] = useState(true);
  const [includeSubtitles, setIncludeSubtitles] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportingCover, setExportingCover] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [copiedFfmpeg, setCopiedFfmpeg] = useState(false);
  const [copiedSocial, setCopiedSocial] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const spec = ASPECT_RATIO_OPTIONS[project.aspectRatio];
  const dims = quality === '1080p' ? spec.hd : spec.fast;
  const totalDurationMs = getTotalDurationMs(project.scenes);
  const totalSec = (totalDurationMs / 1000).toFixed(1);
  const trimStartMs = Math.max(0, project.audio.trimStartMs ?? 0);
  const formatClock = (ms: number) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  const supported = isVideoExportSupported();
  const nativeMp4Mime = useMemo(() => detectNativeMp4Support(), []);
  const ffmpegCmd = useMemo(
    () =>
      buildFfmpegMp4Command(project.title, {
        audioName: project.audio.customName,
        trimStartMs,
        durationMs: totalDurationMs,
        quality,
        includeSubtitles,
        fps: project.settings.fps,
      }),
    [
      project.title,
      project.audio.customName,
      trimStartMs,
      totalDurationMs,
      quality,
      includeSubtitles,
      project.settings.fps,
    ],
  );
  const socialPack = useMemo(
    () =>
      generateDillingherSocialPack(
        project.title.replace(/^DILLINGHER\s*·\s*/i, '').replace(/\(\d+s\)$/i, ''),
        Math.round(totalDurationMs / 1000),
        project.scenes.map((s) => s.caption).filter(Boolean).join('\n'),
      ),
    [project.title, project.scenes, totalDurationMs],
  );

  const handleVideoExport = async (withSubtitles: boolean) => {
    setErrorMsg(null);
    setWarnings([]);
    setIncludeSubtitles(withSubtitles);
    setExporting(true);
    setProgress(0.02);
    setStatusLabel('Preparando renderizado…');
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const result = await exportProjectToWebM({
        project,
        quality,
        includeAudio,
        includeSubtitles: withSubtitles,
        preferMp4: true,
        signal: controller.signal,
        onProgress: (ratio, label) => {
          setProgress(ratio);
          setStatusLabel(label);
        },
      });
      if (result.warnings.length > 0) {
        setWarnings(result.warnings);
      }
      const suffix = withSubtitles ? 'subtitulado' : 'limpio';
      const filename = `${sanitizeFilename(project.title)}-${quality}-${suffix}.${result.extension}`;
      triggerDownload(result.blob, filename);
      onNotify(
        result.warnings.length > 0 ? 'info' : 'success',
        `Video ${result.isNativeMp4 ? 'MP4 H.264' : 'WebM HD'} (${suffix}) descargado (${(result.blob.size / (1024 * 1024)).toFixed(1)} MB).`,
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onNotify('info', 'Exportación cancelada.');
      } else {
        const msg = err instanceof Error ? err.message : 'No se pudo exportar el video.';
        setErrorMsg(msg);
      }
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  };

  const handleDownloadCover = async () => {
    setExportingCover(true);
    try {
      const firstSceneDur = project.scenes[0]?.durationMs ?? 2000;
      const coverTimeMs = Math.min(900, Math.round(firstSceneDur * 0.6));
      const blob = await renderCoverPngBlob(project, spec.hd, coverTimeMs, true);
      triggerDownload(blob, `${sanitizeFilename(project.title)}-portada-${spec.hd.width}x${spec.hd.height}.png`);
      onNotify('success', `Portada ${spec.hd.width}×${spec.hd.height} PNG descargada.`);
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'No se pudo generar la portada.');
    } finally {
      setExportingCover(false);
    }
  };

  const handleCancel = () => {
    abortRef.current?.abort();
  };

  const handleCopyText = async (text: string, type: 'ffmpeg' | 'social') => {
    try {
      await navigator.clipboard.writeText(text);
      if (type === 'ffmpeg') {
        setCopiedFfmpeg(true);
        setTimeout(() => setCopiedFfmpeg(false), 2000);
      } else {
        setCopiedSocial(true);
        setTimeout(() => setCopiedSocial(false), 2000);
      }
      onNotify('success', 'Copiado al portapapeles.');
    } catch {
      onNotify('error', 'No se pudo copiar automáticamente.');
    }
  };

  const handleDownloadSrt = () => {
    const content = exportToSrt(project.scenes);
    triggerDownload(new Blob([content], { type: 'text/plain;charset=utf-8' }), `${sanitizeFilename(project.title)}.srt`);
    onNotify('success', 'Subtítulos .SRT descargados.');
  };

  const handleDownloadVtt = () => {
    const content = exportToVtt(project.scenes);
    triggerDownload(new Blob([content], { type: 'text/vtt;charset=utf-8' }), `${sanitizeFilename(project.title)}.vtt`);
    onNotify('success', 'Subtítulos .VTT descargados.');
  };

  const handleDownloadJson = () => {
    const payload = JSON.stringify(project, null, 2);
    triggerDownload(new Blob([payload], { type: 'application/json' }), `${sanitizeFilename(project.title)}.json`);
    onNotify('success', 'Proyecto .JSON exportado.');
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-white/10 bg-zinc-950 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="export-modal-title" className="font-display text-xl font-bold text-white">
              Exportar Reel y Entregables
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              {project.title} · {spec.label} · {totalSec}s
            </p>
          </div>
          <button
            type="button"
            onClick={exporting ? handleCancel : onClose}
            className="cursor-pointer rounded-xl p-1.5 text-zinc-400 transition hover:bg-white/10 hover:text-white"
            aria-label="Cerrar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Video Quality & Format Info */}
        <div className="mt-5 rounded-2xl border border-white/10 bg-zinc-900/60 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm font-semibold text-white">
            <span className="flex items-center gap-2">
              <Film className="h-4 w-4 text-violet-400" />
              Video (con subtítulos o versión limpia)
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                nativeMp4Mime
                  ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                  : 'border border-amber-500/30 bg-amber-500/15 text-amber-200'
              }`}
            >
              {nativeMp4Mime ? 'MP4 H.264 nativo' : 'Fallback WebM HD'}
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {(['1080p', '720p'] as const).map((q) => {
              const d = q === '1080p' ? spec.hd : spec.fast;
              return (
                <button
                  key={q}
                  type="button"
                  disabled={exporting}
                  onClick={() => setQuality(q)}
                  className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                    quality === q
                      ? 'border-violet-500 bg-violet-500/15 text-white'
                      : 'border-white/10 bg-zinc-950/60 text-zinc-400 hover:border-white/25'
                  }`}
                >
                  <div className="text-sm font-semibold">
                    {q === '1080p'
                      ? nativeMp4Mime
                        ? 'MP4 H.264 1080p'
                        : 'WebM HD 1080p'
                      : 'Rápido 720p'}
                  </div>
                  <div className="mt-0.5 text-[11px] opacity-80">
                    {d.width}×{d.height} · {project.settings.fps} fps
                  </div>
                </button>
              );
            })}
          </div>

          <label className="mt-3 flex cursor-pointer items-center justify-between text-xs text-zinc-300">
            <span>
              Incluir audio {project.audio.customName ? '(canción original sin alterar)' : '(música)'}
            </span>
            <input
              type="checkbox"
              checked={includeAudio}
              disabled={exporting}
              onChange={(e) => setIncludeAudio(e.target.checked)}
              className="h-4 w-4 accent-violet-500"
            />
          </label>

          {project.audio.customName && (
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/10 px-3 py-2 text-[11px] text-emerald-200">
              <span className="truncate font-medium">
                {project.audio.customName}
              </span>
              <span className="font-mono text-[10px] text-emerald-100">
                Tramo exacto: {formatClock(trimStartMs)} – {formatClock(trimStartMs + totalDurationMs)} ({totalSec}s)
              </span>
            </div>
          )}

          {warnings.length > 0 && (
            <div className="mt-3 space-y-1 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              {warnings.map((w, i) => (
                <div key={i} className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {!supported && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Este navegador no expone MediaRecorder/captureStream. Usá Chrome, Edge o Firefox
                para grabar el video directamente.
              </span>
            </div>
          )}

          {errorMsg && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {exporting ? (
            <div className="mt-4 space-y-2.5">
              <div className="flex items-center justify-between text-xs text-zinc-300">
                <span className="flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-400" />
                  {statusLabel}
                </span>
                <span className="font-mono text-violet-300">{Math.round(progress * 100)}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-rose-500 transition-all duration-150"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
              <p className="text-[11px] text-zinc-500">
                Renderizando {dims.width}×{dims.height} ({includeSubtitles ? 'con subtítulos' : 'limpio'})…
              </p>
              <button
                type="button"
                onClick={handleCancel}
                className="w-full cursor-pointer rounded-xl border border-white/15 py-2 text-xs font-semibold text-zinc-300 transition hover:bg-white/5"
              >
                Cancelar grabación
              </button>
            </div>
          ) : (
            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              <button
                type="button"
                disabled={!supported}
                onClick={() => void handleVideoExport(true)}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-rose-600 px-3 py-3 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Download className="h-4 w-4" />
                Con subtítulos ({quality})
              </button>
              <button
                type="button"
                disabled={!supported}
                onClick={() => void handleVideoExport(false)}
                className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-zinc-950 px-3 py-3 text-xs font-semibold text-zinc-200 transition hover:border-white/30 hover:bg-zinc-900 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Film className="h-4 w-4 text-emerald-400" />
                Versión limpia ({quality})
              </button>
            </div>
          )}

          {!nativeMp4Mime && (
            <div className="mt-3 rounded-xl border border-white/10 bg-black/40 p-3 text-[11px] text-zinc-400">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-zinc-200">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Terminal className="h-3.5 w-3.5 text-amber-400" />
                  Convertir WebM a MP4 H.264 gratis (ffmpeg local)
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setIncludeSubtitles(true)}
                    className={`cursor-pointer rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                      includeSubtitles ? 'bg-violet-600 text-white' : 'border border-white/10 text-zinc-400'
                    }`}
                  >
                    Subtitulado
                  </button>
                  <button
                    type="button"
                    onClick={() => setIncludeSubtitles(false)}
                    className={`cursor-pointer rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                      !includeSubtitles ? 'bg-emerald-600 text-white' : 'border border-white/10 text-zinc-400'
                    }`}
                  >
                    Limpio
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyText(ffmpegCmd, 'ffmpeg')}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/15 px-2 py-0.5 text-[10px] font-semibold hover:bg-white/10"
                  >
                    {copiedFfmpeg ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    {copiedFfmpeg ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              </div>
              <p className="mb-1 text-[10px] leading-relaxed text-zinc-500">
                Este navegador exporta WebM HD (VP9/VP8). Para convertir a MP4 H.264 (+faststart,
                yuv420p, AAC 256k) compatible con iOS/Android/Reels conservando el tramo exacto desde{' '}
                <strong className="text-zinc-300">{formatClock(trimStartMs)}</strong>:
              </p>
              <code className="block overflow-x-auto rounded-lg bg-zinc-950 px-2.5 py-1.5 font-mono text-[10px] text-zinc-300">
                {ffmpegCmd}
              </code>
            </div>
          )}
        </div>

        {/* Cover + Subtitles + Project */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <button
            type="button"
            disabled={exportingCover}
            onClick={() => void handleDownloadCover()}
            className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-white/10 bg-zinc-900/60 p-3 text-xs font-medium text-zinc-200 transition hover:border-red-400/50 hover:bg-zinc-900 disabled:opacity-50"
          >
            {exportingCover ? (
              <Loader2 className="h-4 w-4 animate-spin text-red-400" />
            ) : (
              <ImageDown className="h-4 w-4 text-red-400" />
            )}
            <span>Portada {spec.hd.width}×{spec.hd.height}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadSrt}
            className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-white/10 bg-zinc-900/60 p-3 text-xs font-medium text-zinc-200 transition hover:border-violet-400/50 hover:bg-zinc-900"
          >
            <Subtitles className="h-4 w-4 text-fuchsia-400" />
            .SRT
          </button>
          <button
            type="button"
            onClick={handleDownloadVtt}
            className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-white/10 bg-zinc-900/60 p-3 text-xs font-medium text-zinc-200 transition hover:border-violet-400/50 hover:bg-zinc-900"
          >
            <FileText className="h-4 w-4 text-sky-400" />
            .VTT
          </button>
          <button
            type="button"
            onClick={handleDownloadJson}
            className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border border-white/10 bg-zinc-900/60 p-3 text-xs font-medium text-zinc-200 transition hover:border-violet-400/50 hover:bg-zinc-900"
          >
            <FileCode2 className="h-4 w-4 text-emerald-400" />
            .JSON
          </button>
        </div>

        {/* Social Media Copy & Hashtags */}
        <div className="mt-4 rounded-2xl border border-white/10 bg-zinc-900/50 p-3.5">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-zinc-200">
              Descripción y hashtags sugeridos
            </span>
            <button
              type="button"
              onClick={() => void handleCopyText(socialPack.fullText, 'social')}
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-zinc-200 hover:bg-white/10"
            >
              {copiedSocial ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              {copiedSocial ? 'Copiado' : 'Copiar copy'}
            </button>
          </div>
          <pre className="max-h-24 overflow-y-auto rounded-xl bg-black/40 p-2.5 font-sans text-[11px] leading-relaxed whitespace-pre-wrap text-zinc-300">
            {socialPack.fullText}
          </pre>
        </div>

        <div className="mt-4 flex items-center gap-2 text-[11px] text-zinc-500">
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
          <span>Procesado 100% en tu navegador, sin marcas externas ni servidores de pago.</span>
        </div>
      </div>
    </div>
  );
}
