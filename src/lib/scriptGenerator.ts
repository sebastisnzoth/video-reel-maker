import { GRADIENT_PRESETS } from '../constants/presets';
import { createDefaultScene, createId } from '../constants/templates';
import type { CaptionStylePreset, ReelScene, TransitionType } from '../types/reel';

export type ScriptTone = 'energico' | 'educativo' | 'directo' | 'inspirador';

export interface ScriptGenerationInput {
  topic: string;
  audience: string;
  cta: string;
  tone: ScriptTone;
  sceneCount: number;
  captionPreset: CaptionStylePreset;
}

const TONE_TRANSITIONS: Record<ScriptTone, TransitionType[]> = {
  energico: ['zoom', 'slide-left', 'slide-up', 'zoom'],
  educativo: ['fade', 'slide-left', 'slide-left', 'fade'],
  directo: ['none', 'slide-left', 'zoom', 'fade'],
  inspirador: ['fade', 'fade', 'zoom', 'fade'],
};

const TONE_HOOKS: Record<ScriptTone, (topic: string, audience: string) => string> = {
  energico: (topic) => `El error #1 con ${topic} que casi nadie ve`,
  educativo: (topic, audience) => `Guía rápida de ${topic} para ${audience}`,
  directo: (topic) => `Cómo lograr resultados reales con ${topic}`,
  inspirador: (topic) => `Así cambia todo cuando dominas ${topic}`,
};

export function generateScenesFromIdea(input: ScriptGenerationInput): ReelScene[] {
  const topic = input.topic.trim() || 'tu proyecto';
  const audience = input.audience.trim() || 'creadores';
  const cta = input.cta.trim() || 'GUARDA ESTE REEL';
  const count = Math.max(3, Math.min(6, Math.round(input.sceneCount)));
  const transitions = TONE_TRANSITIONS[input.tone];

  const blueprints: Array<{ badge: string; headline: string; caption: string; cta?: string }> = [
    {
      badge: 'GANCHO',
      headline: TONE_HOOKS[input.tone](topic, audience),
      caption: `Pensado para ${audience} que buscan avanzar más rápido sin complicarse.`,
    },
    {
      badge: 'CONTEXTO',
      headline: `Por qué la mayoría se estanca en ${topic}`,
      caption: 'Demasiada improvisación, poca estructura y cero constancia en la ejecución.',
    },
    {
      badge: 'CLAVE 01',
      headline: 'Empieza por una promesa clara',
      caption: `Define en una frase qué gana tu audiencia al aplicar ${topic} hoy mismo.`,
    },
    {
      badge: 'CLAVE 02',
      headline: 'Convierte la idea en pasos simples',
      caption: 'Reduce cada acción a bloques de 15 minutos con un resultado visible.',
    },
    {
      badge: 'PRUEBA',
      headline: 'Mide, ajusta y repite cada semana',
      caption: 'Los pequeños avances consistentes siempre superan al perfeccionismo.',
    },
    {
      badge: 'SIGUIENTE PASO',
      headline: `Empieza hoy con ${topic}`,
      caption: `Comparte esto con alguien de ${audience} que lo necesite ver ahora.`,
      cta,
    },
  ];

  // Always keep hook (first) and CTA (last) when count < blueprints.length
  const selected =
    count >= blueprints.length
      ? blueprints
      : [blueprints[0], ...blueprints.slice(1, count - 1), blueprints[blueprints.length - 1]];

  return selected.map((item, idx) => {
    const preset = GRADIENT_PRESETS[idx % GRADIENT_PRESETS.length];
    return createDefaultScene({
      id: createId('scene'),
      badge: item.badge,
      headline: item.headline,
      caption: item.caption,
      cta: item.cta ?? '',
      durationMs: idx === 0 ? 3100 : idx === selected.length - 1 ? 3600 : 3400,
      transitionIn: transitions[idx % transitions.length],
      background: {
        kind: 'gradient',
        primaryColor: preset.primaryColor,
        secondaryColor: preset.secondaryColor,
        angle: preset.angle,
        overlayOpacity: 0.24,
        blur: 0,
        kenBurns: true,
        fit: 'cover',
        showPattern: true,
      },
      style: {
        captionPreset: input.captionPreset,
        animation: input.tone === 'energico' ? 'pop' : input.tone === 'inspirador' ? 'fade' : 'slide',
        align: 'center',
        verticalPosition: 0.51,
        fontSizeScale: 1,
        textColor: '#ffffff',
        accentColor: preset.accentColor,
      },
    });
  });
}

export function splitRawScriptToScenes(
  rawText: string,
  captionPreset: CaptionStylePreset = 'karaoke',
): ReelScene[] {
  const chunks = rawText
    .split(/\n{2,}|(?:\r?\n)+/)
    .map((line) => line.trim())
    .filter(Boolean);

  if (chunks.length === 0) return [];

  return chunks.slice(0, 20).map((chunk, idx) => {
    const words = chunk.split(/\s+/);
    const headline = words.length > 7 ? words.slice(0, 6).join(' ') : chunk;
    const caption = words.length > 7 ? words.slice(6).join(' ') : '';
    const estimatedMs = Math.max(2400, Math.min(8000, Math.round((words.length / 2.6) * 1000)));
    const preset = GRADIENT_PRESETS[idx % GRADIENT_PRESETS.length];

    return createDefaultScene({
      id: createId('scene'),
      badge: `PARTE ${String(idx + 1).padStart(2, '0')}`,
      headline,
      caption,
      durationMs: estimatedMs,
      transitionIn: idx === 0 ? 'zoom' : 'fade',
      background: {
        kind: 'gradient',
        primaryColor: preset.primaryColor,
        secondaryColor: preset.secondaryColor,
        angle: preset.angle,
        overlayOpacity: 0.24,
        blur: 0,
        kenBurns: true,
        fit: 'cover',
        showPattern: true,
      },
      style: {
        captionPreset,
        animation: 'pop',
        align: 'center',
        verticalPosition: 0.52,
        fontSizeScale: 1,
        textColor: '#ffffff',
        accentColor: preset.accentColor,
      },
    });
  });
}
