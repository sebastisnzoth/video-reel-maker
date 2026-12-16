-- ReelForge Studio — Migración inicial de Supabase
-- Crea perfiles, proyectos de reels, historial de exportaciones y bucket privado de medios con RLS estricto.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. Perfiles de usuario
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) <= 100),
  brand_handle text check (char_length(brand_handle) <= 50),
  avatar_url text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.profiles enable row level security;

create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Helper para updated_at
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

-- Crear perfil automáticamente al registrarse
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- 2. Proyectos de reels
-- ---------------------------------------------------------------------------
create table if not exists public.reel_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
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

alter table public.reel_projects enable row level security;

create policy "reel_projects_select_own"
  on public.reel_projects for select
  using (auth.uid() = user_id);

create policy "reel_projects_insert_own"
  on public.reel_projects for insert
  with check (auth.uid() = user_id);

create policy "reel_projects_update_own"
  on public.reel_projects for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "reel_projects_delete_own"
  on public.reel_projects for delete
  using (auth.uid() = user_id);

drop trigger if exists set_reel_projects_updated_at on public.reel_projects;
create trigger set_reel_projects_updated_at
  before update on public.reel_projects
  for each row execute function public.handle_updated_at();

-- ---------------------------------------------------------------------------
-- 3. Registro de exportaciones
-- ---------------------------------------------------------------------------
create table if not exists public.reel_exports (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.reel_projects (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  format text not null check (format in ('webm-720p', 'webm-1080p', 'srt', 'vtt', 'json')),
  duration_ms integer not null check (duration_ms > 0),
  file_size_bytes bigint check (file_size_bytes >= 0),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_reel_exports_user_created
  on public.reel_exports (user_id, created_at desc);

alter table public.reel_exports enable row level security;

create policy "reel_exports_select_own"
  on public.reel_exports for select
  using (auth.uid() = user_id);

create policy "reel_exports_insert_own"
  on public.reel_exports for insert
  with check (auth.uid() = user_id);

create policy "reel_exports_delete_own"
  on public.reel_exports for delete
  using (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 4. Storage bucket privado para medios subidos por cada usuario
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'reel-media',
  'reel-media',
  false,
  52428800,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/webm',
    'audio/mpeg',
    'audio/wav',
    'audio/ogg',
    'audio/mp4'
  ]
)
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

create policy "reel_media_select_own"
  on storage.objects for select
  using (
    bucket_id = 'reel-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "reel_media_insert_own"
  on storage.objects for insert
  with check (
    bucket_id = 'reel-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "reel_media_update_own"
  on storage.objects for update
  using (
    bucket_id = 'reel-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'reel-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "reel_media_delete_own"
  on storage.objects for delete
  using (
    bucket_id = 'reel-media'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
