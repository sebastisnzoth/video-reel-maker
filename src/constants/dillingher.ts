import { createId } from './templates';
import {
  buildBeatSyncedCuts,
  type AudioAnalysisResult,
  type CutSegment,
} from '../lib/audioAnalyzer';
import type { KenBurnsMode, ReelProject, ReelScene, TransitionType } from '../types/reel';

const KEN_BURNS_CYCLE: KenBurnsMode[] = ['zoom-in', 'pan-left', 'zoom-out', 'pan-right'];

export type DillingherDurationSec = 12 | 15 | 30 | 60;

export const DILLINGHER_DURATIONS: DillingherDurationSec[] = [12, 15, 30, 60];

export type DillingherPaletteId = 'nocturno' | 'farol' | 'asfalto' | 'escenario';

export interface DillingherPalette {
  id: DillingherPaletteId;
  name: string;
  desc: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  angle: number;
}

export const DILLINGHER_PALETTES: DillingherPalette[] = [
  {
    id: 'nocturno',
    name: 'Nocturno de Barrio',
    desc: 'Carbón urbano y rojo cinematográfico',
    primaryColor: '#09090b',
    secondaryColor: '#271215',
    accentColor: '#dc2626',
    angle: 165,
  },
  {
    id: 'farol',
    name: 'Farol Ámbar',
    desc: 'Sodio callejero, noche porteña y alto contraste',
    primaryColor: '#0c0a09',
    secondaryColor: '#451a03',
    accentColor: '#f59e0b',
    angle: 155,
  },
  {
    id: 'asfalto',
    name: 'Asfalto Frío',
    desc: 'Gris lluvia, concreto y luz fría dramática',
    primaryColor: '#09090b',
    secondaryColor: '#1e293b',
    accentColor: '#e2e8f0',
    angle: 170,
  },
  {
    id: 'escenario',
    name: 'Escenario Rojo',
    desc: 'Contraluz de show en vivo y calidez analógica',
    primaryColor: '#180407',
    secondaryColor: '#7f1d1d',
    accentColor: '#fbbf24',
    angle: 145,
  },
];

export type MemberRole = 'Voz' | 'Guitarra' | 'Bajo' | 'Batería' | 'Banda' | 'Escenario';

export const MEMBER_ROLES: MemberRole[] = [
  'Banda',
  'Voz',
  'Guitarra',
  'Bajo',
  'Batería',
  'Escenario',
];

export interface BandReferencePhoto {
  id: string;
  url: string;
  name: string;
  role: MemberRole;
  storagePath?: string;
}

const SHOT_SEQUENCE = [
  'Plano general urbano',
  'Plano medio banda',
  'Primer plano emocional',
  'Detalle de instrumento',
  'Contraluz cinematográfico',
  'Plano de cierre',
];

export interface DillingherScenePlan {
  index: number;
  startOffsetMs: number;
  durationMs: number;
  shotLabel: string;
  transitionIn: TransitionType;
  energy: number;
  onBeat: boolean;
  photo: BandReferencePhoto | null;
  lyricLine: string;
}

export function splitLyricsForCuts(rawLyrics: string, cutCount: number): string[] {
  const lines = rawLyrics
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0 || cutCount <= 0) {
    return new Array(Math.max(0, cutCount)).fill('');
  }
  const out: string[] = [];
  for (let i = 0; i < cutCount; i += 1) {
    const startIdx = Math.floor((i * lines.length) / cutCount);
    const endIdx = Math.max(startIdx + 1, Math.floor(((i + 1) * lines.length) / cutCount));
    out.push(lines.slice(startIdx, endIdx).join(' / ').slice(0, 140));
  }
  return out;
}

export function planDillingherScenes(
  cuts: CutSegment[],
  photos: BandReferencePhoto[],
  rawLyrics: string,
): DillingherScenePlan[] {
  const lyricsByScene = splitLyricsForCuts(rawLyrics, cuts.length);

  return cuts.map((cut, i) => {
    const photo = photos.length > 0 ? photos[i % photos.length] : null;
    const isStrongBeat = cut.onBeat && cut.energy > 0.58;
    const transitionIn: TransitionType =
      i === 0 ? 'none' : isStrongBeat ? 'none' : i % 3 === 0 ? 'zoom' : 'fade';

    return {
      index: i,
      startOffsetMs: cut.startOffsetMs,
      durationMs: cut.durationMs,
      shotLabel: SHOT_SEQUENCE[i % SHOT_SEQUENCE.length],
      transitionIn,
      energy: cut.energy,
      onBeat: cut.onBeat,
      photo,
      lyricLine: lyricsByScene[i] ?? '',
    };
  });
}

export interface BuildDillingherReelInput {
  songTitle: string;
  audioUrl?: string;
  audioName?: string;
  audioStoragePath?: string;
  trimStartMs: number;
  durationSec: DillingherDurationSec;
  analysis: AudioAnalysisResult | null;
  photos: BandReferencePhoto[];
  lyrics: string;
  paletteId: DillingherPaletteId;
}

export function buildDillingherReelProject(input: BuildDillingherReelInput): ReelProject {
  const ts = new Date().toISOString();
  const palette =
    DILLINGHER_PALETTES.find((p) => p.id === input.paletteId) ?? DILLINGHER_PALETTES[0];
  const targetMs = input.durationSec * 1000;

  const fallbackCuts: CutSegment[] = [];
  const defaultShotCount = Math.max(4, Math.round(input.durationSec / 2.5));
  let acc = 0;
  for (let i = 0; i < defaultShotCount; i += 1) {
    const isLast = i === defaultShotCount - 1;
    const dur = isLast ? targetMs - acc : Math.round(targetMs / defaultShotCount);
    fallbackCuts.push({
      startOffsetMs: acc,
      durationMs: Math.max(1000, dur),
      energy: 0.55,
      onBeat: false,
    });
    acc += Math.max(1000, dur);
  }

  const cuts = input.analysis
    ? buildBeatSyncedCuts(input.analysis, input.trimStartMs, targetMs, {
        minShotMs: input.durationSec <= 15 ? 1200 : 1600,
        maxShotMs: input.durationSec <= 15 ? 2900 : 3800,
      })
    : fallbackCuts;

  const plan = planDillingherScenes(cuts, input.photos, input.lyrics);
  const titleClean = input.songTitle.trim() || 'Nuevo Reel';

  const scenes: ReelScene[] = plan.map((item, idx) => {
    const hasPhoto = Boolean(item.photo?.url);
    const isOpening = idx === 0;
    const isClosing = idx === plan.length - 1;

    return {
      id: createId('scene'),
      badge: isOpening ? 'DILLINGHER' : '',
      headline: isOpening ? titleClean.toUpperCase() : '',
      caption: item.lyricLine || (isClosing ? 'Escuchá el tema completo' : ''),
      cta: isClosing ? 'Seguí a DILLINGHER' : '',
      durationMs: item.durationMs,
      transitionIn: item.transitionIn,
      background: {
        kind: hasPhoto ? 'image' : 'gradient',
        primaryColor: palette.primaryColor,
        secondaryColor: palette.secondaryColor,
        angle: (palette.angle + idx * 11) % 360,
        mediaUrl: item.photo?.url,
        mediaName: item.photo ? `${item.photo.role} · ${item.photo.name}` : undefined,
        mediaStoragePath: item.photo?.storagePath,
        overlayOpacity: hasPhoto ? (item.lyricLine || isOpening || isClosing ? 0.38 : 0.16) : 0.28,
        blur: 0,
        kenBurns: true,
        kenBurnsMode: KEN_BURNS_CYCLE[idx % KEN_BURNS_CYCLE.length],
        fit: 'cover',
        showPattern: !hasPhoto,
      },
      style: {
        captionPreset: 'classic',
        animation: 'fade',
        align: 'center',
        // Keep text in the lower-third safe zone (above 0.82 UI bar) so band members' faces stay clear.
        verticalPosition: item.lyricLine && !isOpening ? 0.72 : 0.68,
        fontSizeScale: 1,
        textColor: '#f5f5f4',
        accentColor: palette.accentColor,
      },
    };
  });

  return {
    id: createId('reel'),
    title: `DILLINGHER · ${titleClean} (${input.durationSec}s)`,
    aspectRatio: '9:16',
    scenes,
    audio: {
      // STRICT: Untouched original audio only — no added synthetic background music, no fade/speed edits.
      presetId: 'none',
      customUrl: input.audioUrl,
      customName: input.audioName,
      customStoragePath: input.audioStoragePath,
      trimStartMs: Math.max(0, Math.round(input.trimStartMs)),
      volume: 1,
      fadeOut: false,
      muted: false,
    },
    settings: {
      showProgressBar: false,
      brandHandle: 'DILLINGHER',
      showWatermark: true,
      showSafeZones: false,
      fps: 30,
    },
    createdAt: ts,
    updatedAt: ts,
    source: 'local',
  };
}

export interface DillingherSocialPack {
  description: string;
  hashtags: string[];
  fullText: string;
}

export function generateDillingherSocialPack(
  songTitle: string,
  durationSec: number,
  lyricsPreview?: string,
): DillingherSocialPack {
  const cleanTitle = songTitle.trim() || 'nuestro próximo tema';
  const quote = lyricsPreview
    ?.split(/\n+/)
    .map((l) => l.trim())
    .find(Boolean);

  const lines = [
    quote ? `«${quote}»` : `Luces bajas, ruido real y rock de barrio.`,
    '',
    `DILLINGHER — ${cleanTitle} (${durationSec}s).`,
    `Disponible para escuchar y compartir. Contanos en comentarios qué parte te llegó más.`,
  ];

  const hashtags = [
    '#Dillingher',
    '#RockArgentino',
    '#RockDeBarrio',
    '#RockAlternativo',
    '#PopRock',
    '#MusicaArgentina',
    '#BandasArgentinas',
    '#IndieArgentina',
    '#ReelMusical',
    '#EnVivo',
  ];

  const description = lines.join('\n');
  return {
    description,
    hashtags,
    fullText: `${description}\n\n${hashtags.join(' ')}`,
  };
}
