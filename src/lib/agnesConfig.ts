import { z } from 'zod';

export const AGNES_CONFIG_STORAGE_KEY = 'reelforge.agnes.config.v1';
export const DEFAULT_AGNES_BASE_URL = 'https://apihub.agnes-ai.com/v1';
export const DEFAULT_AGNES_VIDEO_MODEL = 'agnes-video-2.5';

export const agnesConfigSchema = z.object({
  apiKey: z.string().trim().min(1).max(512),
  baseUrl: z
    .string()
    .trim()
    .url()
    .refine((val) => /^https?:\/\//i.test(val), {
      message: 'La Base URL debe iniciar con https:// o http://',
    }),
  videoModel: z.string().trim().min(1).max(120),
  updatedAt: z.string(),
});

export type AgnesConfig = z.infer<typeof agnesConfigSchema>;

export function normalizeBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim() || DEFAULT_AGNES_BASE_URL;
  return trimmed.replace(/\/+$/, '');
}

export function loadAgnesConfig(): AgnesConfig | null {
  try {
    const raw = localStorage.getItem(AGNES_CONFIG_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const result = agnesConfigSchema.safeParse(parsed);
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function saveAgnesConfig(input: {
  apiKey: string;
  baseUrl?: string;
  videoModel?: string;
}): AgnesConfig {
  const normalized: AgnesConfig = {
    apiKey: input.apiKey.trim(),
    baseUrl: normalizeBaseUrl(input.baseUrl ?? DEFAULT_AGNES_BASE_URL),
    videoModel: (input.videoModel ?? DEFAULT_AGNES_VIDEO_MODEL).trim() || DEFAULT_AGNES_VIDEO_MODEL,
    updatedAt: new Date().toISOString(),
  };

  const validated = agnesConfigSchema.safeParse(normalized);
  if (!validated.success) {
    throw new Error(
      validated.error.issues[0]?.message ||
        'Revisa que la API key y la Base URL sean válidas.',
    );
  }

  localStorage.setItem(AGNES_CONFIG_STORAGE_KEY, JSON.stringify(validated.data));
  return validated.data;
}

export function clearAgnesConfig(): void {
  localStorage.removeItem(AGNES_CONFIG_STORAGE_KEY);
}

export function maskApiKey(apiKey: string): string {
  const clean = apiKey.trim();
  if (clean.length <= 8) return '••••••••';
  return `${clean.slice(0, 4)}••••${clean.slice(-4)}`;
}

export interface AgnesConnectionResult {
  ok: boolean;
  message: string;
}

export async function testAgnesConnection(config: {
  apiKey: string;
  baseUrl: string;
}): Promise<AgnesConnectionResult> {
  const apiKey = config.apiKey.trim();
  if (!apiKey) {
    return { ok: false, message: 'Ingresa tu API key de Agnes antes de probar.' };
  }

  let endpoint: string;
  let headers: Record<string, string>;
  let isProxied = false;
  try {
    const parsed = new URL(normalizeBaseUrl(config.baseUrl));
    if (parsed.host === 'apihub.agnes-ai.com') {
      endpoint = '/api/agnes/videos?action=models';
      headers = { 'x-agnes-api-key': apiKey };
      isProxied = true;
    } else {
      endpoint = `${normalizeBaseUrl(config.baseUrl)}/models`;
      headers = { Authorization: `Bearer ${apiKey}` };
    }
  } catch {
    return { ok: false, message: 'La Base URL no es válida.' };
  }

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers,
    });

    if (response.ok) {
      return {
        ok: true,
        message: 'Conexión exitosa con la API de Agnes AI.',
      };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false,
        message: `Clave rechazada (HTTP ${response.status}). Verifica que tu API key esté activa y tenga permisos.`,
      };
    }

    return {
      ok: false,
      message: isProxied
        ? `El servidor proxy respondió HTTP ${response.status}. Verifica tu clave, plan de Agnes y acceso a red.`
        : `La API respondió HTTP ${response.status}. Verifica la Base URL y tu plan de Agnes.`,
    };
  } catch {
    return {
      ok: false,
      message:
        'No se pudo validar desde el navegador (posible bloqueo CORS o red). La clave quedó guardada; en producción conviene llamar a Agnes vía backend o Edge Function.',
    };
  }
}
