import { useEffect, useRef, useState } from 'react';
import {
  Download,
  FileCode2,
  FileText,
  Film,
  Loader2,
  Sparkles,
  StopCircle,
  Subtitles,
  X,
} from 'lucide-react';
import { ASPECT_RATIO_OPTIONS } from '../constants/presets';
import { logExportEvent } from '../lib/repository';
import { exportToSrt, exportToVtt } from '../lib/subtitles';
import { formatDurationBadge, getTotalDurationMs } from '../lib/timeline';
import {
  exportProjectToWebM,
  isVideoExportSupported,
  sanitizeFilename,
  triggerDownload,
} from '../lib/videoExporter';
import type { ExportFormat, ReelProject } from '../types/reel';

interface ExportModalProps {
  open: boolean;
  project: ReelProject;
  userId: string | null;
  onClose: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function ExportModal({ open, project, userId, onClose, onNotify }: ExportModalProps) {
  const [selectedFormat, setSelectedFormat] = useState<ExportFormat>('webm-1080p');
  const [includeAudio, setIncludeAudio] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusLabel, setStatusLabel] = useState('');
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const totalDurationMs = getTotalDurationMs(project.scenes);
  const ratioSpec = ASPECT_RATIO_OPTIONS[project.aspectRatio];
  const videoSupported = isVideoExportSupported();

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
  }, [resultUrl]);

  if (!open) return null;

  const baseName = sanitizeFilename(project.title);

  const handleClose = () => {
    if (rendering) {
      abortRef.current?.abort();
      setRendering(false);
    }
    onClose();
  };

  const handleQuickExport = async (format: 'srt' | 'vtt' | 'json') => {
    try {
      if (format === 'srt') {
        const content = exportToSrt(project.scenes);
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        triggerDownload(blob, `${baseName}.srt`);
        void logExportEvent(userId, project.id, 'srt', totalDurationMs, blob.size);
        onNotify('success', 'Subtítulos .SRT descargados.');
      } else if (format === 'vtt') {
        const content = exportToVtt(project.scenes);
        const blob = new Blob([content], { type: 'text/vtt;charset=utf-8' });
        triggerDownload(blob, `${baseName}.vtt`);
        void logExportEvent(userId, project.id, 'vtt', totalDurationMs, blob.size);
        onNotify('success', 'Subtítulos .VTT descargados.');
      } else {
        const content = JSON.stringify(project, null, 2);
        const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
        triggerDownload(blob, `${baseName}.reelforge.json`);
        void logExportEvent(userId, project.id, 'json', totalDurationMs, blob.size);
        onNotify('success', 'Proyecto JSON exportado.');
      }
    } catch (err) {
      onNotify('error', err instanceof Error ? err.message : 'No se pudo exportar.');
    }
  };

  const handleRenderVideo = async (quality: '720p' | '1080p') => {
    setErrorMsg(null);
    if (resultUrl) {
      URL.revokeObjectURL(resultUrl);
      setResultUrl(null);
      setResultBlob(null);
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setRendering(true);
    setProgress(0.02);
    setStatusLabel('Preparando motor de render…');

    try {
      const result = await exportProjectToWebM({
        project,
        quality,
        includeAudio,
        signal: controller.signal,
        onProgress: (ratio, label) => {
          setProgress(ratio);
          setStatusLabel(label);
        },
      });
      const url = URL.createObjectURL(result.blob);
      setResultUrl(url);
      setResultBlob(result.blob);
      setProgress(1);
      setStatusLabel(`Listo (${(result.blob.size / (1024 * 1024)).toFixed(2)} MB)`);
      void logExportEvent(
        userId,
        project.id,
        quality === '1080p' ? 'webm-1080p' : 'webm-720p',
        result.durationMs,
        result.blob.size,
      );
      onNotify('success', 'Video renderizado correctamente. ¡Listo para descargar!');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        onNotify('info', 'Renderizado cancelado.');
        setStatusLabel('Cancelado');
      } else {
        const msg = err instanceof Error ? err.message : 'Error al renderizar el video.';
        setErrorMsg(msg);
        onNotify('error', msg);
      }
    } finally {
      setRendering(false);
    }
  };

  const handleDownloadResult = () => {
    if (!resultBlob) return;
    const suffix = selectedFormat === 'webm-720p' ? '720p' : '1080p';
    triggerDownload(resultBlob, `${baseName}-${suffix}.webm`);
    onNotify('success', 'Descarga iniciada.');
  };

  const isVideoChoice = selectedFormat === 'webm-1080p' || selectedFormat === 'webm-720p';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/15 text-violet-400">
              <Download className="h-4.5 w-4.5" />
            </div>
            <div>
              <h2 id="export-modal-title" className="text-base font-bold text-white">
                Exportar reel
              </h2>
              <p className="text-xs text-zinc-400">
                {project.title} · {ratioSpec.label} · {formatDurationBadge(totalDurationMs)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar modal de exportación"
            className="rounded-lg p-2 text-zinc-400 transition hover:bg-zinc-900 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-6 p-6 md:grid-cols-2">
          <div className="space-y-3">
            <p className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">
              Video (WebM en el navegador)
            </p>
            <button
              type="button"
              onClick={() => setSelectedFormat('webm-1080p')}
              className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                selectedFormat === 'webm-1080p'
                  ? 'border-violet-500 bg-violet-500/10'
                  : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
              }`}
            >
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-400" />
              <div>
                <div className="text-sm font-semibold text-white">WebM HD 1080p</div>
                <div className="text-xs text-zinc-400">
                  {ratioSpec.hd.width}×{ratioSpec.hd.height} · {project.settings.fps} FPS · Máxima nitidez
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedFormat('webm-720p')}
              className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                selectedFormat === 'webm-720p'
                  ? 'border-violet-500 bg-violet-500/10'
                  : 'border-zinc-800 bg-zinc-900/50 hover:border-zinc-700'
              }`}
            >
              <Film className="mt-0.5 h-4 w-4 shrink-0 text-fuchsia-400" />
              <div>
                <div className="text-sm font-semibold text-white">WebM Rápido 720p</div>
                <div className="text-xs text-zinc-400">
                  {ratioSpec.fast.width}×{ratioSpec.fast.height} · Ideal para pruebas y envíos rápidos
                </div>
              </div>
            </button>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/40 px-3.5 py-2.5 text-xs text-zinc-300">
              <span>Incluir pista de audio / música</span>
              <input
                type="checkbox"
                checked={includeAudio}
                onChange={(e) => setIncludeAudio(e.target.checked)}
                className="h-4 w-4 rounded accent-violet-500"
              />
            </label>

            <p className="pt-2 text-xs font-semibold tracking-wider text-zinc-400 uppercase">
              Subtítulos y respaldo
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => void handleQuickExport('srt')}
                className="flex flex-col items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/60 px-2 py-3 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-900"
              >
                <Subtitles className="h-4 w-4 text-emerald-400" />
                <span>.SRT</span>
              </button>
              <button
                type="button"
                onClick={() => void handleQuickExport('vtt')}
                className="flex flex-col items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/60 px-2 py-3 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-900"
              >
                <FileText className="h-4 w-4 text-sky-400" />
                <span>.VTT</span>
              </button>
              <button
                type="button"
                onClick={() => void handleQuickExport('json')}
                className="flex flex-col items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/60 px-2 py-3 text-xs font-medium text-zinc-200 transition hover:border-zinc-600 hover:bg-zinc-900"
              >
                <FileCode2 className="h-4 w-4 text-amber-400" />
                <span>.JSON</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col justify-between rounded-xl border border-zinc-800 bg-zinc-900/40 p-4">
            <div className="space-y-3">
              <p className="text-xs font-semibold tracking-wider text-zinc-400 uppercase">
                Estado del renderizado
              </p>

              {!videoSupported && (
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                  Este navegador no expone `MediaRecorder` / `captureStream`. Puedes exportar subtítulos `.SRT`/`.VTT` o el proyecto `.JSON` normalmente.
                </div>
              )}

              {errorMsg && (
                <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                  {errorMsg}
                </div>
              )}

              {resultUrl ? (
                <div className="space-y-3">
                  <video
                    src={resultUrl}
                    controls
                    className="mx-auto max-h-56 w-auto rounded-lg border border-zinc-700 bg-black"
                  />
                  <p className="text-center text-xs text-emerald-400">{statusLabel}</p>
                </div>
              ) : (
                <div className="flex h-44 flex-col items-center justify-center rounded-lg border border-dashed border-zinc-800 bg-zinc-950/60 px-4 text-center">
                  {rendering ? (
                    <>
                      <Loader2 className="h-7 w-7 animate-spin text-violet-400" />
                      <p className="mt-3 text-xs font-medium text-zinc-200">{statusLabel}</p>
                      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-rose-500 transition-all duration-150"
                          style={{ width: `${Math.round(progress * 100)}%` }}
                        />
                      </div>
                      <p className="mt-1.5 text-[11px] tabular-nums text-zinc-500">
                        {Math.round(progress * 100)}% · Grabación en tiempo real
                      </p>
                    </>
                  ) : (
                    <>
                      <Film className="h-7 w-7 text-zinc-600" />
                      <p className="mt-2 text-xs text-zinc-400">
                        El video se procesa 100% en tu navegador sin subir archivos a servidores externos.
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>

            <div className="mt-4 flex flex-col gap-2">
              {rendering ? (
                <button
                  type="button"
                  onClick={() => abortRef.current?.abort()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 py-2.5 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/20"
                >
                  <StopCircle className="h-4 w-4" />
                  Cancelar renderizado
                </button>
              ) : resultBlob ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadResult}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110"
                  >
                    <Download className="h-4 w-4" />
                    Descargar WebM
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleRenderVideo(selectedFormat === 'webm-720p' ? '720p' : '1080p')}
                    className="rounded-xl border border-zinc-700 px-3 py-2.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800"
                  >
                    Rehacer
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!videoSupported || !isVideoChoice}
                  onClick={() => void handleRenderVideo(selectedFormat === 'webm-720p' ? '720p' : '1080p')}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-rose-500 py-2.5 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Film className="h-4 w-4" />
                  Renderizar {selectedFormat === 'webm-720p' ? '720p' : '1080p'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
