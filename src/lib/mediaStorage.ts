import { MAX_UPLOAD_BYTES } from '../constants/presets';
import { createId } from '../constants/templates';
import { prepareImageForAgnes } from './imagePrepare';
import { supabase } from './supabase';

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

function sanitizeFileName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').slice(-64) || 'media';
}

/**
 * Uploads media to Supabase Storage (`reel-media`) when signed in,
 * or converts to local Data URL / Object URL in Guest mode.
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

  if (supabase && userId) {
    const path = `${userId}/${kind}/${createId('asset')}-${sanitizeFileName(file.name)}`;
    const { error } = await supabase.storage.from('reel-media').upload(path, file, {
      upsert: false,
      contentType: file.type,
      cacheControl: '3600',
    });
    if (error) {
      throw new Error(`Error al subir a Supabase Storage: ${error.message}`);
    }
    const { data: signedData, error: signedError } = await supabase.storage
      .from('reel-media')
      .createSignedUrl(path, 60 * 60 * 24 * 7);
    if (signedError || !signedData?.signedUrl) {
      throw new Error('Archivo subido, pero no se pudo generar la URL temporal de acceso.');
    }
    return {
      url: signedData.signedUrl,
      name: file.name,
      storagePath: path,
      kind,
    };
  }

  // Local fallback: small images as Data URL (survives reload); video/audio/large images as Object URL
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
 * - When signed in with Supabase, uploads to `reel-media` bucket and returns a public 1-hour signed HTTPS URL.
 * - Otherwise optimizes/compresses the photo client-side as a compact JPEG Data URL (<1 MB typical).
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

  if (supabase && userId) {
    const path = `${userId}/agnes-inputs/${createId('frame')}-${sanitizeFileName(file.name)}`;
    const { error } = await supabase.storage.from('reel-media').upload(path, file, {
      upsert: false,
      contentType: file.type,
      cacheControl: '3600',
    });
    if (error) {
      throw new Error(`No se pudo subir la foto a Supabase Storage: ${error.message}`);
    }
    const { data, error: signErr } = await supabase.storage
      .from('reel-media')
      .createSignedUrl(path, 3600);
    if (signErr || !data?.signedUrl) {
      throw new Error('Foto subida, pero no se pudo crear la URL pública temporal.');
    }
    return {
      url: data.signedUrl,
      name: file.name,
      isPublicUrl: true,
      width: null,
      height: null,
      approxBytes: file.size,
    };
  }

  const prepared = await prepareImageForAgnes(file);
  return {
    url: prepared.dataUrl,
    name: file.name,
    isPublicUrl: false,
    width: prepared.width,
    height: prepared.height,
    approxBytes: prepared.approxBytes,
  };
}
