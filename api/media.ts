import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  HttpError,
  ensureSchema,
  getPublicOrigin,
  getSessionFromRequest,
  isNeonConfigured,
  isUuid,
  readJsonBody,
  sendJson,
} from './_lib/neon';

const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'audio/mpeg',
  'audio/wav',
  'audio/ogg',
  'audio/mp4',
  'video/mp4',
  'video/webm',
]);

const MAX_DECODED_BYTES = 3 * 1024 * 1024; // 3 MB decoded -> stays comfortably under Vercel 4.5 MB cap

interface MediaUploadBody {
  name?: string;
  mimeType?: string;
  dataUrl?: string;
  isPublic?: boolean;
}

function parseDataUrl(raw: string): { mimeType: string; base64: string } | null {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(raw.trim());
  if (!match) return null;
  return { mimeType: match[1].toLowerCase(), base64: match[2].replace(/\s+/g, '') };
}

function sanitizeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 120) || 'asset';
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!isNeonConfigured()) {
    sendJson(res, 503, { error: { message: 'Neon Postgres no está configurado.' } });
    return;
  }

  const parsedUrl = new URL(req.url || '/api/media', 'http://localhost');

  try {
    const sql = await ensureSchema();

    if (req.method === 'GET') {
      const id = parsedUrl.searchParams.get('id')?.trim() ?? '';
      if (!id || !isUuid(id)) {
        sendJson(res, 400, { error: { message: 'ID de medio inválido.' } });
        return;
      }

      const rows = (await sql`
        select id, user_id, file_name, mime_type, byte_size, is_public, expires_at,
               encode(data, 'base64') as data_base64
        from public.media_assets
        where id = ${id}
        limit 1
      `) as Array<{
        id: string;
        user_id: string;
        file_name: string;
        mime_type: string;
        byte_size: number;
        is_public: boolean;
        expires_at: string | null;
        data_base64: string;
      }>;

      const row = rows[0];
      if (!row) {
        sendJson(res, 404, { error: { message: 'Archivo no encontrado.' } });
        return;
      }

      if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
        sendJson(res, 410, { error: { message: 'El enlace de esta imagen ha expirado.' } });
        return;
      }

      if (!row.is_public) {
        const session = getSessionFromRequest(req);
        if (!session || session.sub !== row.user_id) {
          sendJson(res, 401, { error: { message: 'No autorizado para ver este archivo.' } });
          return;
        }
      }

      const safeMime = ALLOWED_MIME_TYPES.has(row.mime_type)
        ? row.mime_type
        : 'application/octet-stream';
      const bytes = Buffer.from(row.data_base64, 'base64');

      res.statusCode = 200;
      res.setHeader('Content-Type', safeMime);
      res.setHeader('Content-Length', String(bytes.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Cache-Control',
        row.is_public ? 'public, max-age=604800, immutable' : 'private, max-age=3600',
      );
      res.end(bytes);
      return;
    }

    if (req.method === 'POST') {
      const session = getSessionFromRequest(req);
      if (!session) {
        sendJson(res, 401, { error: { message: 'Inicia sesión para guardar medios en Neon Postgres.' } });
        return;
      }

      const body = await readJsonBody<MediaUploadBody>(req);
      const parsed = typeof body.dataUrl === 'string' ? parseDataUrl(body.dataUrl) : null;
      if (!parsed) {
        sendJson(res, 400, { error: { message: 'Se requiere un archivo válido en formato Data URI Base64.' } });
        return;
      }

      const mimeType = ALLOWED_MIME_TYPES.has(parsed.mimeType)
        ? parsed.mimeType
        : typeof body.mimeType === 'string' && ALLOWED_MIME_TYPES.has(body.mimeType.toLowerCase())
          ? body.mimeType.toLowerCase()
          : '';

      if (!mimeType) {
        sendJson(res, 400, { error: { message: 'Tipo de archivo no permitido.' } });
        return;
      }

      const bytes = Buffer.from(parsed.base64, 'base64');
      if (bytes.length === 0 || bytes.length > MAX_DECODED_BYTES) {
        sendJson(res, 413, {
          error: { message: 'El archivo comprimido supera el límite de 3 MB para Neon Postgres.' },
        });
        return;
      }

      const fileName = sanitizeName(typeof body.name === 'string' ? body.name : 'media');
      const isPublic = Boolean(body.isPublic);
      const expiresAt = isPublic ? new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString() : null;

      const inserted = (await sql`
        insert into public.media_assets (user_id, file_name, mime_type, byte_size, data, is_public, expires_at)
        values (
          ${session.sub},
          ${fileName},
          ${mimeType},
          ${bytes.length},
          decode(${parsed.base64}, 'base64'),
          ${isPublic},
          ${expiresAt}
        )
        returning id
      `) as Array<{ id: string }>;

      const id = inserted[0].id;
      const origin = getPublicOrigin(req);
      const url = origin ? `${origin}/api/media?id=${id}` : `/api/media?id=${id}`;

      sendJson(res, 201, {
        id,
        name: fileName,
        url,
        storagePath: `neon://media_assets/${id}`,
        byteSize: bytes.length,
        isPublicUrl: /^https?:\/\//i.test(url) && isPublic,
      });
      return;
    }

    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { error: { message: 'Método no permitido.' } });
  } catch (err) {
    if (err instanceof HttpError) {
      sendJson(res, err.statusCode, { error: { message: err.message } });
      return;
    }
    sendJson(res, 500, {
      error: {
        message: err instanceof Error ? err.message : 'Error al procesar el archivo en Neon Postgres.',
      },
    });
  }
}
