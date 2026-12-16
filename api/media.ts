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
import {
  buildObjectKey,
  createPresignedGetUrl,
  createPresignedPutUrl,
  getS3ConfigSummary,
  isS3Configured,
  putObjectToS3,
} from './_lib/s3';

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

const MAX_DECODED_BYTES = 3 * 1024 * 1024; // 3 MB server-proxied body (Vercel Hobby 4.5 MB cap)
const MAX_PRESIGN_BYTES = 25 * 1024 * 1024; // 25 MB direct browser -> S3 PUT

interface MediaUploadBody {
  name?: string;
  mimeType?: string;
  dataUrl?: string;
  isPublic?: boolean;
}

interface PresignBody {
  name?: string;
  mimeType?: string;
  size?: number;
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
  const parsedUrl = new URL(req.url || '/api/media', 'http://localhost');
  const action = parsedUrl.searchParams.get('action') || '';

  try {
    if (req.method === 'GET') {
      if (action === 'status') {
        const s3 = getS3ConfigSummary();
        sendJson(res, 200, {
          s3Configured: s3.configured,
          bucket: s3.bucket,
          s3Host: s3.host,
          neonConfigured: isNeonConfigured(),
        });
        return;
      }

      if (action === 'sign') {
        if (!isS3Configured()) {
          sendJson(res, 503, { error: { message: 'Almacenamiento S3 no configurado.' } });
          return;
        }
        const session = getSessionFromRequest(req);
        if (!session) {
          sendJson(res, 401, { error: { message: 'Inicia sesión para firmar enlaces de tus archivos.' } });
          return;
        }
        const key = parsedUrl.searchParams.get('key')?.trim() ?? '';
        const expectedPrefix = `uploads/${session.sub}/`;
        if (!key.startsWith(expectedPrefix) || key.includes('..')) {
          sendJson(res, 403, { error: { message: 'No tienes acceso a este objeto.' } });
          return;
        }
        const url = await createPresignedGetUrl(key, 3600);
        sendJson(res, 200, { key, url, expiresIn: 3600 });
        return;
      }

      // Legacy / fallback Neon Postgres binary fetch (?id=<uuid>)
      if (!isNeonConfigured()) {
        sendJson(res, 503, { error: { message: 'Neon Postgres no está configurado.' } });
        return;
      }
      const id = parsedUrl.searchParams.get('id')?.trim() ?? '';
      if (!id || !isUuid(id)) {
        sendJson(res, 400, { error: { message: 'ID de medio inválido.' } });
        return;
      }

      const sql = await ensureSchema();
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
      if (!isS3Configured() && !isNeonConfigured()) {
        sendJson(res, 503, { error: { message: 'Ni S3 ni Neon Postgres están configurados.' } });
        return;
      }

      const session = getSessionFromRequest(req);
      if (!session) {
        sendJson(res, 401, { error: { message: 'Inicia sesión para guardar medios en la nube.' } });
        return;
      }

      // Direct browser -> S3 presigned upload URL (supports files up to 25 MB)
      if (action === 'presign') {
        if (!isS3Configured()) {
          sendJson(res, 503, { error: { message: 'Almacenamiento S3 no configurado.' } });
          return;
        }

        const body = await readJsonBody<PresignBody>(req);
        const mimeType = typeof body.mimeType === 'string' ? body.mimeType.toLowerCase().trim() : '';
        if (!ALLOWED_MIME_TYPES.has(mimeType)) {
          sendJson(res, 400, { error: { message: 'Tipo de archivo no permitido.' } });
          return;
        }
        const size = Number(body.size) || 0;
        if (size <= 0 || size > MAX_PRESIGN_BYTES) {
          sendJson(res, 413, {
            error: { message: 'El archivo debe pesar entre 1 byte y 25 MB.' },
          });
          return;
        }

        const fileName = sanitizeName(typeof body.name === 'string' ? body.name : 'media');
        const key = buildObjectKey(session.sub, fileName);
        const uploadUrl = await createPresignedPutUrl(key, mimeType, 300);
        const viewUrl = await createPresignedGetUrl(key, 3600);
        const s3Summary = getS3ConfigSummary();

        sendJson(res, 200, {
          provider: 's3',
          key,
          bucket: s3Summary.bucket,
          name: fileName,
          uploadUrl,
          viewUrl,
          storagePath: `s3://${s3Summary.bucket}/${key}`,
          expiresIn: 3600,
        });
        return;
      }

      // Server-side upload: prefers S3 PutObjectCommand when configured, else Neon media_assets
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
          error: { message: 'El archivo comprimido supera el límite de 3 MB para subida vía proxy.' },
        });
        return;
      }

      const fileName = sanitizeName(typeof body.name === 'string' ? body.name : 'media');

      if (isS3Configured()) {
        const key = buildObjectKey(session.sub, fileName);
        const stored = await putObjectToS3(key, bytes, mimeType);
        const url = await createPresignedGetUrl(stored.key, 3600);
        sendJson(res, 201, {
          id: stored.key,
          key: stored.key,
          bucket: stored.bucket,
          name: fileName,
          url,
          storagePath: `s3://${stored.bucket}/${stored.key}`,
          byteSize: bytes.length,
          isPublicUrl: /^https?:\/\//i.test(url),
          provider: 's3',
        });
        return;
      }

      const sql = await ensureSchema();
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
        provider: 'neon',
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
        message: err instanceof Error ? err.message : 'Error al procesar el archivo.',
      },
    });
  }
}
