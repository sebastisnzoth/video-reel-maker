import crypto from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { neon, type NeonQueryFunction } from '@neondatabase/serverless';

export const SESSION_COOKIE_NAME = 'reelforge_session';
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 días
const MAX_JSON_BODY_BYTES = 4.2 * 1024 * 1024;

export interface SessionPayload {
  sub: string;
  email: string;
  name: string;
  exp: number;
}

export class HttpError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function getDatabaseUrl(): string {
  return (
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.NEON_DATABASE_URL?.trim() ||
    ''
  );
}

export function isNeonConfigured(): boolean {
  const url = getDatabaseUrl();
  return Boolean(url && /^postgres(ql)?:\/\//i.test(url));
}

export function getNeonHost(): string | null {
  const raw = getDatabaseUrl();
  if (!raw) return null;
  try {
    return new URL(raw).host;
  } catch {
    return null;
  }
}

let cachedSql: NeonQueryFunction<false, false> | null = null;
let cachedUrl = '';
let schemaPromise: Promise<void> | null = null;

export function getSql(): NeonQueryFunction<false, false> {
  const url = getDatabaseUrl();
  if (!url || !/^postgres(ql)?:\/\//i.test(url)) {
    throw new HttpError(
      503,
      'Neon Postgres no está configurado. Define DATABASE_URL en las variables de entorno de Vercel.',
    );
  }
  if (!cachedSql || cachedUrl !== url) {
    cachedSql = neon(url);
    cachedUrl = url;
    schemaPromise = null;
  }
  return cachedSql;
}

/**
 * Ensures core tables exist once per serverless cold start so connecting Neon in Vercel
 * works immediately without manual DDL steps.
 */
export async function ensureSchema(): Promise<NeonQueryFunction<false, false>> {
  const sql = getSql();
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await sql`
        create table if not exists public.users (
          id uuid primary key default gen_random_uuid(),
          email text not null unique check (position('@' in email) > 1 and char_length(email) <= 254),
          password_hash text not null,
          display_name text not null check (char_length(trim(display_name)) between 1 and 100),
          brand_handle text check (brand_handle is null or char_length(brand_handle) <= 50),
          avatar_url text,
          created_at timestamptz not null default timezone('utc', now()),
          updated_at timestamptz not null default timezone('utc', now())
        )
      `;
      await sql`
        create table if not exists public.reel_projects (
          id uuid primary key default gen_random_uuid(),
          user_id uuid not null references public.users (id) on delete cascade,
          title text not null check (char_length(trim(title)) between 1 and 140),
          aspect_ratio text not null default '9:16' check (aspect_ratio in ('9:16', '1:1', '16:9')),
          total_duration_ms integer not null default 12000 check (total_duration_ms between 500 and 600000),
          scene_count integer not null default 1 check (scene_count between 1 and 60),
          payload jsonb not null,
          is_archived boolean not null default false,
          created_at timestamptz not null default timezone('utc', now()),
          updated_at timestamptz not null default timezone('utc', now())
        )
      `;
      await sql`
        create index if not exists idx_reel_projects_user_updated
          on public.reel_projects (user_id, updated_at desc)
          where is_archived = false
      `;
      await sql`
        create table if not exists public.reel_exports (
          id uuid primary key default gen_random_uuid(),
          project_id uuid not null references public.reel_projects (id) on delete cascade,
          user_id uuid not null references public.users (id) on delete cascade,
          format text not null check (format in ('webm-720p', 'webm-1080p', 'srt', 'vtt', 'json')),
          duration_ms integer not null check (duration_ms > 0),
          file_size_bytes bigint check (file_size_bytes >= 0),
          created_at timestamptz not null default timezone('utc', now())
        )
      `;
      await sql`
        create index if not exists idx_reel_exports_user_created
          on public.reel_exports (user_id, created_at desc)
      `;
      await sql`
        create table if not exists public.media_assets (
          id uuid primary key default gen_random_uuid(),
          user_id uuid not null references public.users (id) on delete cascade,
          file_name text not null check (char_length(file_name) between 1 and 180),
          mime_type text not null,
          byte_size integer not null check (byte_size > 0 and byte_size <= 4194304),
          data bytea not null,
          is_public boolean not null default false,
          expires_at timestamptz,
          created_at timestamptz not null default timezone('utc', now())
        )
      `;
      await sql`
        create index if not exists idx_media_assets_user_created
          on public.media_assets (user_id, created_at desc)
      `;
    })().catch((err) => {
      schemaPromise = null;
      throw err;
    });
  }
  await schemaPromise;
  return sql;
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

export function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`scrypt$${salt}$${derived.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return Promise.resolve(false);
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) return Promise.resolve(false);
  return new Promise((resolve) => {
    crypto.scrypt(password, salt, 64, (err, derived) => {
      if (err) {
        resolve(false);
        return;
      }
      const expected = Buffer.from(expectedHex, 'hex');
      if (expected.length !== derived.length) {
        resolve(false);
        return;
      }
      resolve(crypto.timingSafeEqual(expected, derived));
    });
  });
}

function getSessionSecret(): Buffer {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit && explicit.length >= 16) {
    return crypto.createHash('sha256').update(explicit).digest();
  }
  const dbUrl = getDatabaseUrl();
  if (dbUrl) {
    // Derive exclusively from the server-only DB credential so zero-config Vercel Marketplace
    // Neon installs work out of the box without any hardcoded secret.
    return crypto.createHash('sha256').update(`reelforge-session:${dbUrl}`).digest();
  }
  throw new HttpError(503, 'Falta SESSION_SECRET o DATABASE_URL en el servidor.');
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

export function signSessionToken(payload: Omit<SessionPayload, 'exp'>, secretOverride?: Buffer): string {
  const full: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS,
  };
  const body = base64UrlEncode(JSON.stringify(full));
  const secret = secretOverride ?? getSessionSecret();
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verifySessionToken(token: string, secretOverride?: Buffer): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  try {
    const secret = secretOverride ?? getSessionSecret();
    const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed?.sub || !parsed?.email || typeof parsed.exp !== 'number') return null;
    if (parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie;
  const raw = Array.isArray(header) ? header.join('; ') : header || '';
  const out: Record<string, string> = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        out[key] = decodeURIComponent(val);
      } catch {
        out[key] = val;
      }
    }
  }
  return out;
}

export function isSecureRequest(req: IncomingMessage): boolean {
  const proto = req.headers['x-forwarded-proto'];
  const protoStr = Array.isArray(proto) ? proto[0] : proto;
  if (protoStr === 'https') return true;
  return process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
}

export function setSessionCookie(
  req: IncomingMessage,
  res: ServerResponse,
  token: string,
): void {
  const secure = isSecureRequest(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MAX_AGE_SECONDS}${secure}`,
  );
}

export function clearSessionCookie(req: IncomingMessage, res: ServerResponse): void {
  const secure = isSecureRequest(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`,
  );
}

export function getSessionFromRequest(req: IncomingMessage): SessionPayload | null {
  if (!isNeonConfigured()) return null;
  const cookies = parseCookies(req);
  const token = cookies[SESSION_COOKIE_NAME];
  if (!token) return null;
  return verifySessionToken(token);
}

export function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export function readRequestBody(req: IncomingMessage, maxBytes = MAX_JSON_BODY_BYTES): Promise<string> {
  const maybePreparsed = (req as IncomingMessage & { body?: unknown }).body;
  if (maybePreparsed !== undefined && maybePreparsed !== null) {
    const raw =
      typeof maybePreparsed === 'string'
        ? maybePreparsed
        : Buffer.isBuffer(maybePreparsed)
          ? maybePreparsed.toString('utf8')
          : JSON.stringify(maybePreparsed);
    if (Buffer.byteLength(raw, 'utf8') > maxBytes) {
      return Promise.reject(
        new HttpError(413, 'El archivo o cuerpo supera el límite permitido (máx. 4 MB).'),
      );
    }
    return Promise.resolve(raw);
  }

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new HttpError(413, 'El archivo o cuerpo supera el límite permitido (máx. 4 MB).'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

export async function readJsonBody<T>(req: IncomingMessage, maxBytes = MAX_JSON_BODY_BYTES): Promise<T> {
  const raw = await readRequestBody(req, maxBytes);
  if (!raw.trim()) return {} as T;
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new HttpError(400, 'Cuerpo JSON inválido.');
  }
}

export function getPublicOrigin(req: IncomingMessage): string {
  const fwdProto = req.headers['x-forwarded-proto'];
  const proto = (Array.isArray(fwdProto) ? fwdProto[0] : fwdProto)?.split(',')[0]?.trim() || 'https';
  const fwdHost = req.headers['x-forwarded-host'] || req.headers.host;
  const host = (Array.isArray(fwdHost) ? fwdHost[0] : fwdHost)?.split(',')[0]?.trim() || '';
  if (!host) return '';
  return `${proto}://${host}`;
}
