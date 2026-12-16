import type { IncomingMessage, ServerResponse } from 'node:http';
import {
  HttpError,
  clearSessionCookie,
  ensureSchema,
  getNeonHost,
  getSessionFromRequest,
  hashPassword,
  isNeonConfigured,
  readJsonBody,
  sendJson,
  setSessionCookie,
  signSessionToken,
  verifyPassword,
} from './_lib/neon';

interface AuthBody {
  email?: string;
  password?: string;
  displayName?: string;
}

function normalizeEmail(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 254;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const parsedUrl = new URL(req.url || '/api/auth', 'http://localhost');

  try {
    if (req.method === 'GET') {
      if (!isNeonConfigured()) {
        sendJson(res, 200, { configured: false, host: null, user: null });
        return;
      }

      const session = getSessionFromRequest(req);
      if (!session) {
        sendJson(res, 200, { configured: true, host: getNeonHost(), user: null });
        return;
      }

      sendJson(res, 200, {
        configured: true,
        host: getNeonHost(),
        user: {
          id: session.sub,
          email: session.email,
          displayName: session.name,
        },
      });
      return;
    }

    if (req.method === 'POST') {
      const action = parsedUrl.searchParams.get('action') || 'login';

      if (action === 'logout') {
        clearSessionCookie(req, res);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (!isNeonConfigured()) {
        sendJson(res, 503, {
          error: {
            message: 'Neon Postgres no está configurado. Conecta Neon o define DATABASE_URL en Vercel.',
          },
        });
        return;
      }

      const sql = await ensureSchema();
      const body = await readJsonBody<AuthBody>(req);
      const email = normalizeEmail(body.email);
      const password = typeof body.password === 'string' ? body.password : '';

      if (!isValidEmail(email)) {
        sendJson(res, 400, { error: { message: 'Introduce un correo electrónico válido.' } });
        return;
      }

      if (action === 'signup') {
        if (password.length < 6 || password.length > 128) {
          sendJson(res, 400, {
            error: { message: 'La contraseña debe tener entre 6 y 128 caracteres.' },
          });
          return;
        }
        const displayName = (
          typeof body.displayName === 'string' && body.displayName.trim()
            ? body.displayName.trim()
            : email.split('@')[0]
        ).slice(0, 100);

        const existing = (await sql`
          select id from public.users where email = ${email} limit 1
        `) as Array<{ id: string }>;
        if (existing.length > 0) {
          sendJson(res, 409, {
            error: { message: 'Ya existe una cuenta registrada con este correo.' },
          });
          return;
        }

        const passwordHash = await hashPassword(password);
        const inserted = (await sql`
          insert into public.users (email, password_hash, display_name)
          values (${email}, ${passwordHash}, ${displayName})
          returning id, email, display_name
        `) as Array<{ id: string; email: string; display_name: string }>;

        const user = inserted[0];
        const token = signSessionToken({
          sub: user.id,
          email: user.email,
          name: user.display_name,
        });
        setSessionCookie(req, res, token);
        sendJson(res, 201, {
          user: {
            id: user.id,
            email: user.email,
            displayName: user.display_name,
          },
        });
        return;
      }

      if (action === 'login') {
        if (!password) {
          sendJson(res, 400, { error: { message: 'Introduce tu contraseña.' } });
          return;
        }

        const rows = (await sql`
          select id, email, password_hash, display_name
          from public.users
          where email = ${email}
          limit 1
        `) as Array<{ id: string; email: string; password_hash: string; display_name: string }>;

        const row = rows[0];
        const valid = row ? await verifyPassword(password, row.password_hash) : false;
        if (!row || !valid) {
          sendJson(res, 401, { error: { message: 'Correo o contraseña incorrectos.' } });
          return;
        }

        const token = signSessionToken({
          sub: row.id,
          email: row.email,
          name: row.display_name,
        });
        setSessionCookie(req, res, token);
        sendJson(res, 200, {
          user: {
            id: row.id,
            email: row.email,
            displayName: row.display_name,
          },
        });
        return;
      }

      sendJson(res, 400, { error: { message: 'Acción de autenticación no válida.' } });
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
        message: err instanceof Error ? err.message : 'Error interno de autenticación.',
      },
    });
  }
}
