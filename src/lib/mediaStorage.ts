import { MAX_UPLOAD_BYTES } from '../constants/presets';
import { prepareImageForAgnes } from './imagePrepare';
import { apiRequest } from './neonClient';

export interface UploadedMediaResult {
  url: string;
  name: string;
  storagePath?: string;
  kind: 'image' | 'video' | 'audio';
}

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/webm'];
const ALLOWED_AUDIO_TYPES = ['audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/x-m4a'];

export function detectMediaKind(file: File): 'image' | 'video' | 'audio' | null {
  if (ALLOWED_IMAGE_TYPES.includes(file.type)) return 'image';
  if (ALLOWED_VIDEO_TYPES.includes(file.type)) return 'video';
  if (ALLOWED_AUDIO_TYPES.includes(file.type)) return 'audio';
  return null;
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo seleccionado.'));
    reader.readAsDataURL(file);
  });
}

/**
 * Uploads small media (<= 3 MB) to Neon Postgres (`/api/media`) when signed in,
 * or keeps local Data URL / Object URL in Guest mode (and for larger video/audio files).
 */
export async function uploadMediaFile(
  file: File,
  userId: string | null,
): Promise<UploadedMediaResult> {
  const kind = detectMediaKind(file);
  if (!kind) {
    throw new Error(
      'Formato no compatible. Usa imágenes (JPG/PNG/WebP/GIF), video (MP4/WebM) o audio (MP3/WAV/OGG/M4A).',
    );
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('El archivo supera el límite de 25 MB para edición fluida en el navegador.');
  }

  if (userId) {
    if (kind === 'image') {
      const prepared = await prepareImageForAgnes(file);
      if (prepared.approxBytes <= 2.9 * 1024 * 1024) {
        const res = await apiRequest<{
          id: string;
          url: string;
          name: string;
          storagePath: string;
        }>('/api/media', {
          method: 'POST',
          body: JSON.stringify({
            name: file.name,
            mimeType: 'image/jpeg',
            dataUrl: prepared.dataUrl,
            isPublic: false,
          }),
        });
        return {
          url: res.url,
          name: res.name,
          storagePath: res.storagePath,
          kind,
        };
      }
    } else if (file.size <= 2.8 * 1024 * 1024) {
      const dataUrl = await readAsDataUrl(file);
      const res = await apiRequest<{
        id: string;
        url: string;
        name: string;
        storagePath: string;
      }>('/api/media', {
        method: 'POST',
        body: JSON.stringify({
          name: file.name,
          mimeType: file.type,
          dataUrl,
          isPublic: false,
        }),
      });
      return {
        url: res.url,
        name: res.name,
        storagePath: res.storagePath,
        kind,
      };
    }
  }

  // Local fallback: small images as Data URL (survives reload); video/audio/large files as Object URL
  const url =
    kind === 'image' && file.size <= 2 * 1024 * 1024
      ? await readAsDataUrl(file)
      : URL.createObjectURL(file);

  return {
    url,
    name: file.name,
    kind,
  };
}

/**
 * Prepares an image for Agnes Video 2.5 API:
 * - Compresses client-side to JPEG <= 1280px via canvas.
 * - When signed in with Neon Postgres, persists it via `/api/media` (`isPublic: true`)
 *   and returns an HTTPS URL served from `/api/media?id=...` (falls back to Data URI on error).
 * - Otherwise returns the compact JPEG Data URL directly for Agnes AI.
 */
export async function uploadPhotoForAgnes(
  file: File,
  userId: string | null,
): Promise<{
  url: string;
  name: string;
  isPublicUrl: boolean;
  width: number | null;
  height: number | null;
  approxBytes: number;
}> {
  const kind = detectMediaKind(file);
  if (kind !== 'image') {
    throw new Error('Selecciona una imagen válida (JPG, PNG, WebP o GIF).');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Agnes Video 2.5 acepta imágenes de hasta 15 MB.');
  }

  const prepared = await prepareImageForAgnes(file);

  if (userId && prepared.approxBytes <= 2.9 * 1024 * 1024) {
    try {
      const res = await apiRequest<{
        id: string;
        url: string;
        name: string;
        isPublicUrl: boolean;
      }>('/api/media', {
        method: 'POST',
        body: JSON.stringify({
          name: file.name,
          mimeType: 'image/jpeg',
          dataUrl: prepared.dataUrl,
          isPublic: true,
        }),
      });
      return {
        url: res.url,
        name: res.name,
        isPublicUrl: res.isPublicUrl,
        width: prepared.width,
        height: prepared.height,
        approxBytes: prepared.approxBytes,
      };
    } catch {
      // Fall back cleanly to inline compressed Data URI so video creation never stalls
    }
  }

  return {
    url: prepared.dataUrl,
    name: file.name,
    isPublicUrl: false,
    width: prepared.width,
    height: prepared.height,
    approxBytes: prepared.approxBytes,
  };
}
