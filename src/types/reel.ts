import { z } from 'zod';

export type AspectRatio = '9:16' | '1:1' | '16:9';

export type TransitionType = 'none' | 'fade' | 'slide-left' | 'slide-up' | 'zoom';

export type CaptionStylePreset =
  | 'karaoke'
  | 'pill'
  | 'editorial'
  | 'neon'
  | 'classic';

export type TextAnimation = 'fade' | 'pop' | 'slide' | 'typewriter';

export type TextAlign = 'left' | 'center' | 'right';

export type BackgroundKind = 'gradient' | 'solid' | 'image' | 'video';

export type AudioPresetId = 'none' | 'lofi' | 'energetic' | 'ambient' | 'pop' | 'cinematic';

export type ExportFormat =
  | 'mp4-1080p'
  | 'webm-720p'
  | 'webm-1080p'
  | 'cover-png'
  | 'srt'
  | 'vtt'
  | 'json';

export const aspectRatioSchema = z.enum(['9:16', '1:1', '16:9']);
export const transitionTypeSchema = z.enum(['none', 'fade', 'slide-left', 'slide-up', 'zoom']);
export const captionStyleSchema = z.enum(['karaoke', 'pill', 'editorial', 'neon', 'classic']);
export const textAnimationSchema = z.enum(['fade', 'pop', 'slide', 'typewriter']);
export const textAlignSchema = z.enum(['left', 'center', 'right']);
export const backgroundKindSchema = z.enum(['gradient', 'solid', 'image', 'video']);
export const audioPresetSchema = z.enum(['none', 'lofi', 'energetic', 'ambient', 'pop', 'cinematic']);

export type KenBurnsMode = 'zoom-in' | 'zoom-out' | 'pan-left' | 'pan-right';

export const kenBurnsModeSchema = z.enum(['zoom-in', 'zoom-out', 'pan-left', 'pan-right']);

export const sceneBackgroundSchema = z.object({
  kind: backgroundKindSchema,
  primaryColor: z.string().min(4).max(32),
  secondaryColor: z.string().min(4).max(32),
  angle: z.number().min(0).max(360).default(135),
  mediaUrl: z.string().optional(),
  mediaName: z.string().max(160).optional(),
  mediaStoragePath: z.string().max(300).optional(),
  overlayOpacity: z.number().min(0).max(0.9).default(0.32),
  blur: z.number().min(0).max(20).default(0),
  kenBurns: z.boolean().default(true),
  kenBurnsMode: kenBurnsModeSchema.optional(),
  fit: z.enum(['cover', 'contain']).default('cover'),
  showPattern: z.boolean().default(true),
});

export const sceneTextStyleSchema = z.object({
  captionPreset: captionStyleSchema.default('karaoke'),
  animation: textAnimationSchema.default('pop'),
  align: textAlignSchema.default('center'),
  verticalPosition: z.number().min(0.18).max(0.84).default(0.52),
  fontSizeScale: z.number().min(0.7).max(1.5).default(1),
  textColor: z.string().min(4).max(32).default('#ffffff'),
  accentColor: z.string().min(4).max(32).default('#a855f7'),
});

export const reelSceneSchema = z.object({
  id: z.string().min(1).max(80),
  badge: z.string().max(40).default(''),
  headline: z.string().max(140).default(''),
  caption: z.string().max(320).default(''),
  cta: z.string().max(60).default(''),
  durationMs: z.number().int().min(1000).max(30000).default(3500),
  transitionIn: transitionTypeSchema.default('fade'),
  background: sceneBackgroundSchema,
  style: sceneTextStyleSchema,
});

export const audioSettingsSchema = z.object({
  presetId: audioPresetSchema.default('energetic'),
  customUrl: z.string().optional(),
  customName: z.string().max(160).optional(),
  customStoragePath: z.string().max(300).optional(),
  trimStartMs: z.number().min(0).optional(),
  volume: z.number().min(0).max(1).default(0.45),
  fadeOut: z.boolean().default(true),
  muted: z.boolean().default(false),
});

export const reelSettingsSchema = z.object({
  showProgressBar: z.boolean().default(true),
  brandHandle: z.string().max(48).default('@reelforge'),
  showWatermark: z.boolean().default(true),
  showSafeZones: z.boolean().default(false),
  fps: z.union([z.literal(24), z.literal(30)]).default(30),
});

export const reelProjectPayloadSchema = z.object({
  scenes: z.array(reelSceneSchema).min(1).max(60),
  audio: audioSettingsSchema,
  settings: reelSettingsSchema,
});

export const reelProjectSchema = z.object({
  id: z.string().min(1).max(80),
  title: z.string().trim().min(1).max(140),
  aspectRatio: aspectRatioSchema.default('9:16'),
  scenes: z.array(reelSceneSchema).min(1).max(60),
  audio: audioSettingsSchema,
  settings: reelSettingsSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
  syncedAt: z.string().optional(),
  source: z.enum(['local', 'cloud']).default('local'),
});

export type SceneBackground = z.infer<typeof sceneBackgroundSchema>;
export type SceneTextStyle = z.infer<typeof sceneTextStyleSchema>;
export type ReelScene = z.infer<typeof reelSceneSchema>;
export type AudioSettings = z.infer<typeof audioSettingsSchema>;
export type ReelSettings = z.infer<typeof reelSettingsSchema>;
export type ReelProjectPayload = z.infer<typeof reelProjectPayloadSchema>;
export type ReelProject = z.infer<typeof reelProjectSchema>;

export interface ReelTemplate {
  id: string;
  name: string;
  category: 'Promo' | 'Educativo' | 'Storytelling' | 'Lanzamiento' | 'Viral';
  description: string;
  aspectRatio: AspectRatio;
  accentGradient: string;
  createProject: () => ReelProject;
}

export interface ExportLogEntry {
  id: string;
  projectId: string;
  format: ExportFormat;
  durationMs: number;
  fileSizeBytes?: number;
  createdAt: string;
}

export interface Dimensions {
  width: number;
  height: number;
}

export interface ActiveSceneSnapshot {
  scene: ReelScene;
  index: number;
  sceneStartMs: number;
  sceneEndMs: number;
  localTimeMs: number;
  progress: number;
  previousScene: ReelScene | null;
}
