import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  HttpError,
  ensureSchema,
  getSessionFromRequest,
  isNeonConfigured,
  isUuid,
  readJsonBody,
  sendJson,
} from './_lib/neon';

interface ProjectRecordInput {
  id?: string;
  title?: string;
  aspect_ratio?: string;
  total_duration_ms?: number;
  scene_count?: number;
  payload?: unknown;
}

interface ExportLogInput {
  project_id?: string;
  format?: string;
  duration_ms?: number;
  file_size_bytes?: number | null;
}

const VALID_RATIOS = new Set(['9:16', '1:1', '16:9']);
const VALID_FORMATS = new Set(['webm-720p', 'webm-1080p', 'srt', 'vtt', 'json']);

function normalizeProjectInput(input: ProjectRecordInput) {
  const id = input.id && isUuid(input.id) ? input.id : crypto.randomUUID();
  const title = (typeof input.title === 'string' && input.title.trim() ? input.title.trim() : 'Reel sin título').slice(0, 140);
  const aspectRatio =
    typeof input.aspect_ratio === 'string' && VALID_RATIOS.has(input.aspect_ratio)
      ? input.aspect_ratio
      : '9:16';
  const totalDurationMs = Math.max(
    500,
    Math.min(600000, Math.round(Number(input.total_duration_ms) || 12000)),
  );
  const sceneCount = Math.max(1, Math.min(60, Math.round(Number(input.scene_count) || 1)));
  if (!input.payload || typeof input.payload !== 'object') {
    throw new HttpError(400, 'El campo payload del proyecto es obligatorio.');
  }
  return {
    id,
    title,
    aspectRatio,
    totalDurationMs,
    sceneCount,
    payloadJson: JSON.stringify(input.payload),
  };
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (!isNeonConfigured()) {
    sendJson(res, 503, { error: { message: 'Neon Postgres no está configurado.' } });
    return;
  }

  const session = getSessionFromRequest(req);
  if (!session) {
    sendJson(res, 401, { error: { message: 'Inicia sesión para sincronizar con Neon Postgres.' } });
    return;
  }

  const parsedUrl = new URL(req.url || '/api/projects', 'http://localhost');

  try {
    const sql = await ensureSchema();

    if (req.method === 'GET') {
      const rows = await sql`
        select id, user_id, title, aspect_ratio, total_duration_ms, scene_count, payload, is_archived, created_at, updated_at
        from public.reel_projects
        where user_id = ${session.sub} and is_archived = false
        order by updated_at desc
      `;
      sendJson(res, 200, { projects: rows });
      return;
    }

    if (req.method === 'POST') {
      const action = parsedUrl.searchParams.get('action');

      if (action === 'log-export') {
        const body = await readJsonBody<ExportLogInput>(req);
        if (!body.project_id || !isUuid(body.project_id)) {
          sendJson(res, 400, { error: { message: 'project_id inválido.' } });
          return;
        }
        const format = typeof body.format === 'string' && VALID_FORMATS.has(body.format) ? body.format : '';
        if (!format) {
          sendJson(res, 400, { error: { message: 'Formato de exportación inválido.' } });
          return;
        }
        const durationMs = Math.max(1, Math.round(Number(body.duration_ms) || 1));
        const sizeBytes =
          typeof body.file_size_bytes === 'number' && Number.isFinite(body.file_size_bytes)
            ? Math.max(0, Math.round(body.file_size_bytes))
            : null;

        // Verify ownership before recording export log
        const owned = (await sql`
          select id from public.reel_projects
          where id = ${body.project_id} and user_id = ${session.sub}
          limit 1
        `) as Array<{ id: string }>;
        if (owned.length === 0) {
          sendJson(res, 404, { error: { message: 'Proyecto no encontrado.' } });
          return;
        }

        await sql`
          insert into public.reel_exports (project_id, user_id, format, duration_ms, file_size_bytes)
          values (${body.project_id}, ${session.sub}, ${format}, ${durationMs}, ${sizeBytes})
        `;
        sendJson(res, 201, { ok: true });
        return;
      }

      if (action === 'migrate') {
        const body = await readJsonBody<{ projects?: ProjectRecordInput[] }>(req);
        const items = Array.isArray(body.projects) ? body.projects.slice(0, 100) : [];
        let migrated = 0;

        for (const item of items) {
          try {
            const norm = normalizeProjectInput(item);
            const rows = await sql`
              insert into public.reel_projects (
                id, user_id, title, aspect_ratio, total_duration_ms, scene_count, payload, is_archived, updated_at
              )
              values (
                ${norm.id}, ${session.sub}, ${norm.title}, ${norm.aspectRatio},
                ${norm.totalDurationMs}, ${norm.sceneCount}, ${norm.payloadJson}::jsonb, false, timezone('utc', now())
              )
              on conflict (id) do update set
                title = excluded.title,
                aspect_ratio = excluded.aspect_ratio,
                total_duration_ms = excluded.total_duration_ms,
                scene_count = excluded.scene_count,
                payload = excluded.payload,
                is_archived = false,
                updated_at = timezone('utc', now())
              where public.reel_projects.user_id = ${session.sub}
              returning id
            `;
            if (rows.length > 0) migrated += 1;
          } catch {
            // Skip malformed single record without aborting batch migration
          }
        }

        sendJson(res, 200, { migrated });
        return;
      }

      // Single upsert
      const body = await readJsonBody<ProjectRecordInput>(req);
      const norm = normalizeProjectInput(body);

      const rows = await sql`
        insert into public.reel_projects (
          id, user_id, title, aspect_ratio, total_duration_ms, scene_count, payload, is_archived, updated_at
        )
        values (
          ${norm.id}, ${session.sub}, ${norm.title}, ${norm.aspectRatio},
          ${norm.totalDurationMs}, ${norm.sceneCount}, ${norm.payloadJson}::jsonb, false, timezone('utc', now())
        )
        on conflict (id) do update set
          title = excluded.title,
          aspect_ratio = excluded.aspect_ratio,
          total_duration_ms = excluded.total_duration_ms,
          scene_count = excluded.scene_count,
          payload = excluded.payload,
          is_archived = false,
          updated_at = timezone('utc', now())
        where public.reel_projects.user_id = ${session.sub}
        returning id, user_id, title, aspect_ratio, total_duration_ms, scene_count, payload, is_archived, created_at, updated_at
      `;

      if (rows.length === 0) {
        sendJson(res, 403, { error: { message: 'No tienes permiso para modificar este proyecto.' } });
        return;
      }

      sendJson(res, 200, { project: rows[0] });
      return;
    }

    if (req.method === 'DELETE') {
      const id = parsedUrl.searchParams.get('id')?.trim() ?? '';
      if (!id || !isUuid(id)) {
        sendJson(res, 400, { error: { message: 'ID de proyecto inválido.' } });
        return;
      }
      await sql`
        delete from public.reel_projects
        where id = ${id} and user_id = ${session.sub}
      `;
      sendJson(res, 200, { ok: true });
      return;
    }

    res.setHeader('Allow', 'GET, POST, DELETE');
    sendJson(res, 405, { error: { message: 'Método no permitido.' } });
  } catch (err) {
    if (err instanceof HttpError) {
      sendJson(res, err.statusCode, { error: { message: err.message } });
      return;
    }
    sendJson(res, 500, {
      error: {
        message: err instanceof Error ? err.message : 'Error al operar en Neon Postgres.',
      },
    });
  }
}
