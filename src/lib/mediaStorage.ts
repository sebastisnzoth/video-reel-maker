import { MAX_UPLOAD_BYTES } from '../constants/presets';
import { prepareImageForAgnes } from './imagePrepare';
import { apiRequest } from './neonClient';

export interface UploadedMediaResult {
  url: string;
  name: string;
  storagePath?: string;
  kind: 'image' | 'video' | 'audio';
}

interface PresignResponse {
  provider: 's3';
  key: string;
  bucket: string;
  name: string;
  uploadUrl: string;
  viewUrl: string;
  storagePath: string;
  expiresIn: number;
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

async function tryPresignedS3Upload(
  file: File,
): Promise<{ url: string; name: string; storagePath: string } | null> {
  try {
    const presign = await apiRequest<PresignResponse>('/api/media?action=presign', {
      method: 'POST',
      body: JSON.stringify({
        name: file.name,
        mimeType: file.type,
        size: file.size,
      }),
    });

    const putRes = await fetch(presign.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': file.type,
      },
      body: file,
    });
    if (!putRes.ok) {
      return null;
    }

    return {
      url: presign.viewUrl,
      name: presign.name,
      storagePath: presign.storagePath,
    };
  } catch {
    // S3 not configured or bucket CORS blocks direct PUT -> caller falls back cleanly
    return null;
  }
}

/**
 * Uploads media using:
 * 1. Direct browser -> S3 presigned PUT (supports up to 25 MB, returns 1h presigned GET URL).
 * 2. Server-side POST /api/media (S3 PutObjectCommand if configured, else Neon media_assets) for <= 3 MB.
 * 3. Local Data URL / Object URL fallback in Guest mode or large offline files.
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
    const directS3 = await tryPresignedS3Upload(file);
    if (directS3) {
      return {
        ...directS3,
        kind,
      };
    }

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
 * - When signed in and S3 is configured, uploads original file via presigned PUT and returns
 *   a 1-hour presigned HTTPS GET URL that Agnes fetches directly (zero Vercel SSO / 4.5 MB cap).
 * - Otherwise compresses client-side to JPEG <= 1280px; tries server POST /api/media when signed in
 *   (S3 PutObjectCommand or Neon media_assets), falling back seamlessly to compact Data URI.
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

  if (userId) {
    const directS3 = await tryPresignedS3Upload(file);
    if (directS3) {
      return {
        url: directS3.url,
        name: directS3.name,
        isPublicUrl: true,
        width: null,
        height: null,
        approxBytes: file.size,
      };
    }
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
