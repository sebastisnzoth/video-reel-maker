-- ReelForge Studio — Migración inicial para Neon Serverless Postgres
-- Compatible con Postgres 15+ (Neon). También se ejecuta de forma idempotente al arrancar /api/*.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. Usuarios (autenticación propia server-side con scrypt + cookie HttpOnly)
-- ---------------------------------------------------------------------------
create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (position('@' in email) > 1 and char_length(email) <= 254),
  password_hash text not null,
  display_name text not null check (char_length(trim(display_name)) between 1 and 100),
  brand_handle text check (brand_handle is null or char_length(brand_handle) <= 50),
  avatar_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ---------------------------------------------------------------------------
-- 2. Proyectos de reels
-- ---------------------------------------------------------------------------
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
);

create index if not exists idx_reel_projects_user_updated
  on public.reel_projects (user_id, updated_at desc)
  where is_archived = false;

-- ---------------------------------------------------------------------------
-- 3. Registro de exportaciones
-- ---------------------------------------------------------------------------
create table if not exists public.reel_exports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.reel_projects (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  format text not null check (format in ('webm-720p', 'webm-1080p', 'srt', 'vtt', 'json')),
  duration_ms integer not null check (duration_ms > 0),
  file_size_bytes bigint check (file_size_bytes >= 0),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_reel_exports_user_created
  on public.reel_exports (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 4. Almacenamiento ligero de imágenes/medios (servido en /api/media?id=...)
-- ---------------------------------------------------------------------------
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
);

create index if not exists idx_media_assets_user_created
  on public.media_assets (user_id, created_at desc);
