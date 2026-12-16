import type { IncomingMessage, ServerResponse } from 'node:http';

const AGNES_ORIGIN = 'https://apihub.agnes-ai.com';

function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function readHeader(req: IncomingMessage, name: string): string {
  const val = req.headers[name.toLowerCase()];
  if (Array.isArray(val)) return val[0]?.trim() ?? '';
  return typeof val === 'string' ? val.trim() : '';
}

class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

const MAX_BODY_BYTES = 4.2 * 1024 * 1024;

function readRequestBody(req: IncomingMessage): Promise<string> {
  const maybePreparsed = (req as IncomingMessage & { body?: unknown }).body;
  if (maybePreparsed !== undefined && maybePreparsed !== null) {
    const raw =
      typeof maybePreparsed === 'string'
        ? maybePreparsed
        : Buffer.isBuffer(maybePreparsed)
          ? maybePreparsed.toString('utf8')
          : JSON.stringify(maybePreparsed);
    if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
      return Promise.reject(
        new HttpError(413, 'Imagen demasiado pesada para el proxy serverless (máx. 4 MB).'),
      );
    }
    return Promise.resolve(raw);
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(
          new HttpError(413, 'Imagen demasiado pesada para el proxy serverless (máx. 4 MB).'),
        );
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

/**
 * Vercel Serverless Function proxy for Agnes AI Video 2.5 API.
 * Strictly pinned to https://apihub.agnes-ai.com to avoid SSRF and browser CORS issues.
 * Accepts either user's `x-agnes-api-key` header (BYOK) or server `process.env.AGNES_API_KEY`.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const apiKey = readHeader(req, 'x-agnes-api-key') || process.env.AGNES_API_KEY?.trim() || '';
  if (!apiKey) {
    sendJson(res, 401, {
      error: { message: 'Falta la API key de Agnes AI. Configúrala en el Home o en AGNES_API_KEY.' },
    });
    return;
  }

  const parsedUrl = new URL(req.url || '/api/agnes/videos', 'http://localhost');

  try {
    if (req.method === 'POST') {
      const action = parsedUrl.searchParams.get('action');
      const rawBody = await readRequestBody(req);

      if (action === 'host-image') {
        let parsed: { dataUrl?: string };
        try {
          parsed = JSON.parse(rawBody) as { dataUrl?: string };
        } catch {
          sendJson(res, 400, { error: { message: 'Cuerpo JSON inválido.' } });
          return;
        }
        const dataUrl = typeof parsed?.dataUrl === 'string' ? parsed.dataUrl.trim() : '';
        if (!dataUrl.startsWith('data:image/')) {
          sendJson(res, 400, { error: { message: 'Se requiere una imagen Data URI válida.' } });
          return;
        }
        const imgPayload = JSON.stringify({
          model: 'agnes-image-2.1-flash',
          prompt:
            'Reproduce the exact input image unchanged. Preserve every face, object, text, color, lighting, framing and background identically.',
          size: '1K',
          extra_body: {
            image: [dataUrl],
            response_format: 'url',
          },
        });
        const upstream = await fetch(`${AGNES_ORIGIN}/v1/images/generations`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
          },
          body: imgPayload,
        });
        const text = await upstream.text();
        res.statusCode = upstream.status;
        res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
        res.setHeader('Cache-Control', 'no-store');
        res.end(text);
        return;
      }

      let outboundBody = rawBody;
      try {
        const parsedPayload = JSON.parse(rawBody) as Record<string, unknown>;
        if (parsedPayload?.mode === 'keyframe' && 'aspect_ratio' in parsedPayload) {
          delete parsedPayload.aspect_ratio;
          outboundBody = JSON.stringify(parsedPayload);
        }
      } catch {
        // Forward raw body unchanged so upstream returns its validation error
      }

      const upstream = await fetch(`${AGNES_ORIGIN}/v1/videos`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: outboundBody,
      });
      const text = await upstream.text();
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(text);
      return;
    }

    if (req.method === 'GET') {
      const action = parsedUrl.searchParams.get('action');
      let targetUrl: string;

      if (action === 'models') {
        targetUrl = `${AGNES_ORIGIN}/v1/models`;
      } else {
        const videoId = parsedUrl.searchParams.get('video_id')?.trim() ?? '';
        const modelName = parsedUrl.searchParams.get('model_name')?.trim() || 'agnes-video-2.5';
        if (!videoId) {
          sendJson(res, 400, { error: { message: 'Falta el parámetro video_id.' } });
          return;
        }
        const qs = new URLSearchParams({ video_id: videoId, model_name: modelName });
        targetUrl = `${AGNES_ORIGIN}/agnesapi?${qs.toString()}`;
      }

      const upstream = await fetch(targetUrl, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
      });
      const text = await upstream.text();
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/json');
      res.setHeader('Cache-Control', 'no-store');
      res.end(text);
      return;
    }

    res.setHeader('Allow', 'GET, POST');
    sendJson(res, 405, { error: { message: 'Método no permitido.' } });
  } catch (err) {
    if (err instanceof HttpError) {
      sendJson(res, err.statusCode, { error: { message: err.message } });
      return;
    }
    sendJson(res, 502, {
      error: {
        message:
          err instanceof Error
            ? `Error de conexión con Agnes AI: ${err.message}`
            : 'No se pudo conectar con Agnes AI.',
      },
    });
  }
}
