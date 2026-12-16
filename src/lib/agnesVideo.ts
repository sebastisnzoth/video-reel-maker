import { z } from 'zod';
import { normalizeBaseUrl, type AgnesConfig } from './agnesConfig';

export type AgnesVideoModel = 'agnes-video-2.5' | 'agnes-video-2.5-flash';
export type AgnesVideoMode = 'keyframe' | 'reference';
export type AgnesVideoSize = '720P' | '1080P' | '1K' | '2K';
export type AgnesAspectRatio = '9:16' | '1:1' | '16:9' | '3:4' | '4:3' | '21:9';

export interface PhotoToVideoInput {
  model: AgnesVideoModel;
  mode: AgnesVideoMode;
  prompt: string;
  firstFrameUrl: string;
  lastFrameUrl?: string;
  seconds: number;
  size: AgnesVideoSize;
  aspectRatio: AgnesAspectRatio;
  seed?: number;
}

export interface AgnesTaskResponse {
  id?: string;
  task_id?: string;
  video_id?: string;
  model?: string;
  status: 'queued' | 'in_progress' | 'completed' | 'failed' | string;
  progress?: number;
  seconds?: string;
  size?: string;
  url?: string | null;
  error?: { message?: string } | string | null;
}

export const agnesTaskResponseSchema = z.object({
  id: z.string().optional(),
  task_id: z.string().optional(),
  video_id: z.string().optional(),
  model: z.string().optional(),
  status: z.string().default('queued'),
  progress: z.number().optional(),
  seconds: z.string().optional(),
  size: z.string().optional(),
  url: z.string().nullable().optional(),
  error: z
    .union([
      z.object({ message: z.string().optional() }).passthrough(),
      z.string(),
      z.null(),
    ])
    .optional(),
});

export interface GeneratedVideoResult {
  videoId: string;
  videoUrl: string;
  model: string;
  seconds: string;
  size: string;
  status: string;
}

export const AGNES_MOTION_PRESETS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Zoom cinematográfico',
    prompt:
      'Slow cinematic push-in camera movement toward the main subject, subtle natural motion, realistic lighting and depth of field, preserve original composition and colors.',
  },
  {
    label: 'Retrato vivo',
    prompt:
      'The subject makes a subtle natural head turn and soft breathing motion with gentle hair and clothing movement, shallow depth of field, warm natural light, keep face and identity consistent.',
  },
  {
    label: 'Producto hero',
    prompt:
      'Smooth orbital camera pan around the product with gentle specular light sweep, crisp reflections, subtle floating atmosphere, keep product shape and branding completely consistent.',
  },
  {
    label: 'Paisaje dinámico',
    prompt:
      'Smooth aerial forward tracking shot, gentle wind movement in foliage and clouds drifting slowly, cinematic golden hour atmosphere, natural ambient depth.',
  },
];

export const AGNES_VIDEO_SIZES: Array<{ id: AgnesVideoSize; label: string; priceHint: string }> = [
  { id: '720P', label: '720P', priceHint: '$0.025/s' },
  { id: '1080P', label: '1080P HD', priceHint: '$0.040/s' },
  { id: '1K', label: '1K Cuadrado', priceHint: '$0.040/s' },
  { id: '2K', label: '2K Pro', priceHint: '$0.055/s' },
];

export const AGNES_ALLOWLISTED_HOST = 'apihub.agnes-ai.com';

export function isAllowlistedAgnesUrl(baseUrl: string): boolean {
  try {
    return new URL(normalizeBaseUrl(baseUrl)).host === AGNES_ALLOWLISTED_HOST;
  } catch {
    return false;
  }
}

export function isPublicHttpUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isDataImageUrl(rawUrl: string): boolean {
  return /^data:image\/[a-z0-9.+-]+;base64,/i.test(rawUrl.trim());
}

export function isUrlRequiredRejection(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('url') ||
    lower.includes('first_frame') ||
    lower.includes('last_frame') ||
    lower.includes('invalid reference media') ||
    lower.includes('download') ||
    lower.includes('unreachable') ||
    lower.includes('base64') ||
    lower.includes('data:')
  );
}

/**
 * Optional fallback: sends a compressed Data URI image through Agnes Image 2.1 Flash
 * (free tier per Agnes docs) to obtain a publicly reachable HTTPS URL on Google Storage
 * when Agnes Video 2.5 rejects inline data URIs.
 */
export async function hostPhotoViaAgnesImage(
  config: AgnesConfig,
  dataUrl: string,
  options: { signal?: AbortSignal; useProxy?: boolean } = {},
): Promise<string> {
  if (!isDataImageUrl(dataUrl)) {
    throw new Error('Se requiere una foto local válida en formato Data URI.');
  }

  const useProxy = options.useProxy ?? isAllowlistedAgnesUrl(config.baseUrl);
  const response = await fetch(
    useProxy
      ? '/api/agnes/videos?action=host-image'
      : `${normalizeBaseUrl(config.baseUrl)}/images/generations`,
    {
      method: 'POST',
      headers: useProxy
        ? {
            'Content-Type': 'application/json',
            'x-agnes-api-key': config.apiKey,
          }
        : {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.apiKey}`,
          },
      body: JSON.stringify(
        useProxy
          ? { dataUrl }
          : {
              model: 'agnes-image-2.1-flash',
              prompt:
                'Reproduce the exact input image unchanged. Preserve every face, object, text, color, lighting, framing and background identically.',
              size: '1K',
              extra_body: {
                image: [dataUrl],
                response_format: 'url',
              },
            },
      ),
      signal: options.signal,
    },
  );

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new Error(
      extractErrorMessage(
        data,
        `No se pudo alojar la foto en Agnes Image (HTTP ${response.status}).`,
      ),
    );
  }

  const url = (data as { data?: Array<{ url?: string | null }> } | null)?.data?.[0]?.url;
  if (!url || !isPublicHttpUrl(url)) {
    throw new Error('Agnes Image no devolvió una URL HTTPS pública válida.');
  }
  return url;
}

export function getAgnesOrigin(baseUrl: string): string {
  const parsed = new URL(normalizeBaseUrl(baseUrl));
  return parsed.origin;
}

export function getAgnesPollUrl(baseUrl: string, videoId: string, model: string): string {
  const origin = getAgnesOrigin(baseUrl);
  const params = new URLSearchParams({
    video_id: videoId,
    model_name: model,
  });
  return `${origin}/agnesapi?${params.toString()}`;
}

export function extractErrorMessage(payload: unknown, fallback: string): string {
  if (!payload || typeof payload !== 'object') return fallback;
  const obj = payload as Record<string, unknown>;
  if (typeof obj.error === 'string' && obj.error.trim()) return obj.error;
  if (obj.error && typeof obj.error === 'object') {
    const msg = (obj.error as Record<string, unknown>).message;
    if (typeof msg === 'string' && msg.trim()) return msg;
  }
  if (typeof obj.message === 'string' && obj.message.trim()) return obj.message;
  return fallback;
}

/**
 * Builds an exact Agnes Video 2.5 / 2.5 Flash request payload following the official API spec:
 * - mode="keyframe" accepts first_frame/last_frame (and rejects images/audios/videos)
 * - mode="reference" accepts images[] (and rejects first_frame/last_frame)
 * - agnes-video-2.5-flash requires size="720P"
 * - seconds is string "4"–"12", n is 1
 */
export function buildAgnesVideoPayload(input: PhotoToVideoInput): Record<string, unknown> {
  const firstFrame = input.firstFrameUrl.trim();
  const lastFrame = input.lastFrameUrl?.trim() ?? '';
  const prompt = input.prompt.trim();

  if (!firstFrame) {
    throw new Error('Debes seleccionar o pegar la URL pública de una foto inicial.');
  }
  if (!prompt) {
    throw new Error('Escribe una breve descripción de cómo debe moverse la foto.');
  }
  if (lastFrame && !isPublicHttpUrl(lastFrame) && !lastFrame.startsWith('data:image/')) {
    throw new Error('La URL de la foto final no es válida.');
  }

  const secondsInt = Math.max(4, Math.min(12, Math.round(input.seconds)));
  const effectiveSize: AgnesVideoSize =
    input.model === 'agnes-video-2.5-flash' ? '720P' : input.size;

  const basePayload: Record<string, unknown> = {
    model: input.model,
    prompt,
    mode: input.mode,
    seconds: String(secondsInt),
    size: effectiveSize,
    n: 1,
  };

  if (typeof input.seed === 'number' && Number.isFinite(input.seed)) {
    basePayload.seed = Math.round(input.seed);
  }

  if (input.mode === 'keyframe') {
    // Agnes Video 2.5 rejects aspect_ratio in keyframe mode; output follows first_frame ratio.
    basePayload.first_frame = firstFrame;
    if (lastFrame) {
      basePayload.last_frame = lastFrame;
    }
  } else {
    basePayload.aspect_ratio = input.aspectRatio;
    const images = [firstFrame, ...(lastFrame ? [lastFrame] : [])];
    basePayload.images = images;
    if (!prompt.includes('<Picture 1>')) {
      basePayload.prompt = `Use <Picture 1> as the visual subject and keep appearance consistent. ${prompt}`;
    }
  }

  return basePayload;
}

export async function createAgnesVideoTask(
  config: AgnesConfig,
  input: PhotoToVideoInput,
  options: { signal?: AbortSignal; useProxy?: boolean } = {},
): Promise<{ videoId: string; model: string; status: string; progress: number }> {
  const payload = buildAgnesVideoPayload(input);
  const useProxy = options.useProxy ?? isAllowlistedAgnesUrl(config.baseUrl);

  const response = await fetch(
    useProxy ? '/api/agnes/videos' : `${normalizeBaseUrl(config.baseUrl)}/videos`,
    {
      method: 'POST',
      headers: useProxy
        ? {
            'Content-Type': 'application/json',
            'x-agnes-api-key': config.apiKey,
          }
        : {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.apiKey}`,
          },
      body: JSON.stringify(payload),
      signal: options.signal,
    },
  );

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new Error(
      extractErrorMessage(
        data,
        `Error al crear la tarea de video (HTTP ${response.status}).`,
      ),
    );
  }

  const parsed = agnesTaskResponseSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error('Respuesta inesperada de la API de Agnes al crear la tarea.');
  }

  const videoId = parsed.data.video_id || parsed.data.id || parsed.data.task_id;
  if (!videoId) {
    throw new Error('Agnes AI no devolvió un video_id válido.');
  }

  return {
    videoId,
    model: parsed.data.model || input.model,
    status: parsed.data.status,
    progress: parsed.data.progress ?? 0,
  };
}

export async function getAgnesVideoTaskStatus(
  config: AgnesConfig,
  videoId: string,
  model: string,
  options: { signal?: AbortSignal; useProxy?: boolean } = {},
): Promise<AgnesTaskResponse> {
  const useProxy = options.useProxy ?? isAllowlistedAgnesUrl(config.baseUrl);
  const params = new URLSearchParams({
    video_id: videoId,
    model_name: model,
  });

  const url = useProxy
    ? `/api/agnes/videos?${params.toString()}`
    : getAgnesPollUrl(config.baseUrl, videoId, model);

  const response = await fetch(url, {
    method: 'GET',
    headers: useProxy
      ? { 'x-agnes-api-key': config.apiKey }
      : { Authorization: `Bearer ${config.apiKey}` },
    signal: options.signal,
  });

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const err = new Error(
      extractErrorMessage(data, `Error consultando progreso (HTTP ${response.status}).`),
    ) as Error & { status?: number };
    err.status = response.status;
    throw err;
  }

  const parsed = agnesTaskResponseSchema.safeParse(data);
  if (!parsed.success) {
    throw new Error('Respuesta inválida al consultar el estado del video en Agnes AI.');
  }
  return parsed.data;
}

function waitMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Cancelado.', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Cancelado.', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export interface GenerateFromPhotoOptions {
  signal?: AbortSignal;
  pollIntervalMs?: number;
  maxAttempts?: number;
  useProxy?: boolean;
  onStatus?: (state: { status: string; progress: number; message: string; videoId?: string }) => void;
}

export async function generateVideoFromPhoto(
  config: AgnesConfig,
  input: PhotoToVideoInput,
  options: GenerateFromPhotoOptions = {},
): Promise<GeneratedVideoResult> {
  const {
    signal,
    pollIntervalMs = 2000,
    maxAttempts = 120,
    useProxy,
    onStatus,
  } = options;

  onStatus?.({
    status: 'creating',
    progress: 5,
    message: 'Enviando foto y prompt a Agnes Video 2.5…',
  });

  const created = await createAgnesVideoTask(config, input, { signal, useProxy });
  onStatus?.({
    status: created.status,
    progress: Math.max(10, created.progress),
    message: `Tarea en cola (${created.videoId.slice(0, 14)}…)`,
    videoId: created.videoId,
  });

  let currentDelay = pollIntervalMs;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    await waitMs(currentDelay, signal);

    let task: AgnesTaskResponse;
    try {
      task = await getAgnesVideoTaskStatus(config, created.videoId, created.model, {
        signal,
        useProxy,
      });
      currentDelay = pollIntervalMs;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      const status = (err as Error & { status?: number }).status;
      if (status === 429) {
        currentDelay = Math.min(10000, currentDelay * 1.5);
        onStatus?.({
          status: 'in_progress',
          progress: 20,
          message: 'Límite de ritmo alcanzado (429), reintentando…',
          videoId: created.videoId,
        });
        continue;
      }
      throw err;
    }

    const pct = Math.max(12, Math.min(99, task.progress ?? Math.round((attempt / maxAttempts) * 90)));

    if (task.status === 'failed') {
      throw new Error(extractErrorMessage(task, 'Agnes AI reportó un fallo al generar el video.'));
    }

    if (task.status === 'completed') {
      if (!task.url) {
        throw new Error('La tarea terminó pero Agnes AI no devolvió la URL del video.');
      }
      onStatus?.({
        status: 'completed',
        progress: 100,
        message: '¡Video generado con éxito!',
        videoId: created.videoId,
      });
      return {
        videoId: created.videoId,
        videoUrl: task.url,
        model: task.model || created.model,
        seconds: task.seconds || String(input.seconds),
        size: task.size || input.size,
        status: 'completed',
      };
    }

    onStatus?.({
      status: task.status,
      progress: pct,
      message:
        task.status === 'queued'
          ? `En espera de GPU… (${pct}%)`
          : `Generando video desde tu foto… (${pct}%)`,
      videoId: created.videoId,
    });
  }

  throw new Error(
    'La generación tardó más de lo esperado (tiempo límite agotado). Vuelve a intentarlo en unos minutos.',
  );
}
