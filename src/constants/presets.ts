import type {
  AspectRatio,
  AudioPresetId,
  CaptionStylePreset,
  Dimensions,
  TextAnimation,
  TransitionType,
} from '../types/reel';

export interface AspectRatioOption {
  id: AspectRatio;
  label: string;
  hint: string;
  hd: Dimensions;
  fast: Dimensions;
  cssClass: string;
}

export const ASPECT_RATIO_OPTIONS: Record<AspectRatio, AspectRatioOption> = {
  '9:16': {
    id: '9:16',
    label: '9:16 Vertical',
    hint: 'Reels · TikTok · Shorts',
    hd: { width: 1080, height: 1920 },
    fast: { width: 720, height: 1280 },
    cssClass: 'aspect-[9/16]',
  },
  '1:1': {
    id: '1:1',
    label: '1:1 Cuadrado',
    hint: 'Feed · Carrusel',
    hd: { width: 1080, height: 1080 },
    fast: { width: 720, height: 720 },
    cssClass: 'aspect-square',
  },
  '16:9': {
    id: '16:9',
    label: '16:9 Horizontal',
    hint: 'YouTube · Web',
    hd: { width: 1920, height: 1080 },
    fast: { width: 1280, height: 720 },
    cssClass: 'aspect-video',
  },
};

export interface GradientPreset {
  id: string;
  name: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  angle: number;
}

export const GRADIENT_PRESETS: GradientPreset[] = [
  {
    id: 'cosmic-violet',
    name: 'Violeta Cósmico',
    primaryColor: '#1e1b4b',
    secondaryColor: '#9333ea',
    accentColor: '#f472b6',
    angle: 135,
  },
  {
    id: 'sunset-pulse',
    name: 'Atardecer Urbano',
    primaryColor: '#4c0519',
    secondaryColor: '#e11d48',
    accentColor: '#fbbf24',
    angle: 145,
  },
  {
    id: 'ocean-neon',
    name: 'Océano Neón',
    primaryColor: '#082f49',
    secondaryColor: '#0284c7',
    accentColor: '#2dd4bf',
    angle: 150,
  },
  {
    id: 'emerald-noir',
    name: 'Esmeralda Noir',
    primaryColor: '#052e16',
    secondaryColor: '#059669',
    accentColor: '#a3e635',
    angle: 130,
  },
  {
    id: 'amber-cinema',
    name: 'Ámbar Cine',
    primaryColor: '#18181b',
    secondaryColor: '#b45309',
    accentColor: '#fde047',
    angle: 160,
  },
  {
    id: 'electric-indigo',
    name: 'Índigo Eléctrico',
    primaryColor: '#0f172a',
    secondaryColor: '#4f46e5',
    accentColor: '#38bdf8',
    angle: 125,
  },
  {
    id: 'rose-velvet',
    name: 'Terciopelo Rosa',
    primaryColor: '#2e1065',
    secondaryColor: '#db2777',
    accentColor: '#fb923c',
    angle: 140,
  },
  {
    id: 'carbon-minimal',
    name: 'Carbón Minimal',
    primaryColor: '#09090b',
    secondaryColor: '#27272a',
    accentColor: '#a855f7',
    angle: 180,
  },
];

export const TRANSITION_OPTIONS: { id: TransitionType; label: string }[] = [
  { id: 'fade', label: 'Fundido suave' },
  { id: 'slide-left', label: 'Deslizar izquierda' },
  { id: 'slide-up', label: 'Deslizar arriba' },
  { id: 'zoom', label: 'Zoom dinámico' },
  { id: 'none', label: 'Corte directo' },
];

export const CAPTION_STYLE_OPTIONS: { id: CaptionStylePreset; label: string; desc: string }[] = [
  { id: 'karaoke', label: 'Karaoke Bold', desc: 'Resalta palabra activa' },
  { id: 'pill', label: 'Cápsula Glass', desc: 'Fondo translúcido limpio' },
  { id: 'editorial', label: 'Editorial', desc: 'Alto contraste elegante' },
  { id: 'neon', label: 'Neón Creator', desc: 'Brillo vibrante moderno' },
  { id: 'classic', label: 'Clásico Cine', desc: 'Subtítulo con sombra' },
];

export const TEXT_ANIMATION_OPTIONS: { id: TextAnimation; label: string }[] = [
  { id: 'pop', label: 'Pop' },
  { id: 'fade', label: 'Fundido' },
  { id: 'slide', label: 'Deslizar' },
  { id: 'typewriter', label: 'Máquina' },
];

export interface AudioPresetOption {
  id: AudioPresetId;
  name: string;
  mood: string;
  bpm: number;
}

export const AUDIO_PRESETS: AudioPresetOption[] = [
  { id: 'none', name: 'Sin música', mood: 'Solo visual / voz', bpm: 0 },
  { id: 'energetic', name: 'Pulse Drive', mood: 'Energético · Tech', bpm: 120 },
  { id: 'lofi', name: 'Sunset Lo-Fi', mood: 'Suave · Storytelling', bpm: 86 },
  { id: 'pop', name: 'Bright Creator', mood: 'Optimista · Tips', bpm: 112 },
  { id: 'ambient', name: 'Glass Horizon', mood: 'Minimal · Editorial', bpm: 72 },
  { id: 'cinematic', name: 'Launch Riser', mood: 'Épico · Lanzamiento', bpm: 96 },
];

export const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB client safety cap for browser smoothness
