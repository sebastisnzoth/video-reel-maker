export interface FreeModelEntry {
  id: string;
  name: string;
  category: 'audio' | 'motion' | 'export' | 'subtitles' | 'video-ai';
  runtime: 'browser' | 'desktop-local';
  costUsd: 0;
  requiresApiKey: false;
  watermark: false;
  summary: string;
}

export const FREE_MODELS_CATALOG: FreeModelEntry[] = [
  {
    id: 'webaudio-beat-analyzer',
    name: 'Web Audio Beat & BPM Analyzer',
    category: 'audio',
    runtime: 'browser',
    costUsd: 0,
    requiresApiKey: false,
    watermark: false,
    summary: 'Analiza forma de onda, golpes y BPM en el navegador dejando el audio original intacto.',
  },
  {
    id: 'canvas-ken-burns-4x',
    name: 'Ken Burns Cinematográfico (4 movimientos)',
    category: 'motion',
    runtime: 'browser',
    costUsd: 0,
    requiresApiKey: false,
    watermark: false,
    summary: 'Zoom-in, zoom-out y paneos laterales sobre tus fotos reales sin deformar ni alterar rostros.',
  },
  {
    id: 'mediarecorder-local',
    name: 'Exportador Local HD (WebM / MP4 nativo)',
    category: 'export',
    runtime: 'browser',
    costUsd: 0,
    requiresApiKey: false,
    watermark: false,
    summary: 'Renderiza versión limpia, versión subtitulada, SRT/VTT y portada PNG 1080×1920 gratis.',
  },
  {
    id: 'ffmpeg-local',
    name: 'FFmpeg (código abierto local)',
    category: 'export',
    runtime: 'desktop-local',
    costUsd: 0,
    requiresApiKey: false,
    watermark: false,
    summary: 'Convierte WebM a MP4 H.264 (+faststart, yuv420p, AAC 256k) conservando el -ss exacto.',
  },
  {
    id: 'whisper-local',
    name: 'Whisper.cpp / faster-whisper',
    category: 'subtitles',
    runtime: 'desktop-local',
    costUsd: 0,
    requiresApiKey: false,
    watermark: false,
    summary: 'Opcional en tu PC: transcribe letras en español localmente para generar subtítulos sin APIs.',
  },
  {
    id: 'opensource-video-local',
    name: 'Wan / LTX-Video / SVD (ComfyUI local)',
    category: 'video-ai',
    runtime: 'desktop-local',
    costUsd: 0,
    requiresApiKey: false,
    watermark: false,
    summary: 'Opcional si tenés GPU propia: anima fotos reales usando modelos open-source sin créditos.',
  },
];

export const BUILTIN_FREE_ENGINES = FREE_MODELS_CATALOG.filter((m) => m.runtime === 'browser');
export const OPTIONAL_LOCAL_TOOLS = FREE_MODELS_CATALOG.filter((m) => m.runtime === 'desktop-local');
