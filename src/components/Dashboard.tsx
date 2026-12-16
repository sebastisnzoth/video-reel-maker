import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  Cloud,
  Copy,
  FileUp,
  HardDrive,
  KeyRound,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { REEL_TEMPLATES } from '../constants/templates';
import { loadAgnesConfig, type AgnesConfig } from '../lib/agnesConfig';
import type { AgnesAspectRatio } from '../lib/agnesVideo';
import { formatDurationBadge, getTotalDurationMs } from '../lib/timeline';
import type { ReelProject, ReelTemplate } from '../types/reel';
import { AgnesApiCard } from './AgnesApiCard';
import { AgnesPhotoToVideo } from './AgnesPhotoToVideo';
import { BrandLogo } from './BrandLogo';
import { DillingherStudio } from './DillingherStudio';
import { ReelThumbnail } from './ReelThumbnail';

interface DashboardProps {
  projects: ReelProject[];
  loading: boolean;
  isCloudUser: boolean;
  userId: string | null;
  userEmail: string | null;
  agnesConfig: AgnesConfig | null;
  onAgnesConfigChange: (config: AgnesConfig | null) => void;
  onOpenProject: (project: ReelProject) => void;
  onCreateBlank: () => void;
  onCreateFromTemplate: (template: ReelTemplate) => void;
  onCreateCustomProject: (project: ReelProject, openExport?: boolean) => void;
  onCreateFromVideo: (
    videoUrl: string,
    meta: { prompt: string; aspectRatio: AgnesAspectRatio; seconds: number },
  ) => void;
  onCreateFromPhoto: (photoUrl: string, photoName: string) => void;
  onDuplicateProject: (project: ReelProject) => void;
  onDeleteProject: (projectId: string) => void;
  onImportJson: (raw: string) => void;
  onOpenAuth: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function Dashboard({
  projects,
  loading,
  isCloudUser,
  userId,
  userEmail,
  agnesConfig,
  onAgnesConfigChange,
  onOpenProject,
  onCreateBlank,
  onCreateFromTemplate,
  onCreateCustomProject,
  onCreateFromVideo,
  onCreateFromPhoto,
  onDuplicateProject,
  onDeleteProject,
  onImportJson,
  onOpenAuth,
  onNotify,
}: DashboardProps) {
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'duration'>('updated');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const agnesConfigured = Boolean(agnesConfig ?? loadAgnesConfig());

  const handleAgnesChange = (cfg: AgnesConfig | null) => {
    onAgnesConfigChange(cfg);
  };

  const handleJumpToAgnes = () => {
    document.getElementById('agnes-api-section')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.setTimeout(() => {
      document.getElementById('agnes-api-key-input')?.focus();
    }, 250);
  };

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? projects.filter(
          (p) =>
            p.title.toLowerCase().includes(q) ||
            p.scenes.some(
              (s) =>
                s.headline.toLowerCase().includes(q) ||
                s.caption.toLowerCase().includes(q),
            ),
        )
      : projects;

    return [...list].sort((a, b) => {
      if (sortBy === 'title') return a.title.localeCompare(b.title);
      if (sortBy === 'duration') {
        return getTotalDurationMs(b.scenes) - getTotalDurationMs(a.scenes);
      }
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });
  }, [projects, query, sortBy]);

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    onImportJson(text);
    e.target.value = '';
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <BrandLogo />
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleJumpToAgnes}
              className={`hidden items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition md:inline-flex ${
                agnesConfigured
                  ? 'border-fuchsia-500/35 bg-fuchsia-500/10 text-fuchsia-200 hover:bg-fuchsia-500/15'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-white'
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span>{agnesConfigured ? 'Agnes OK' : 'API Agnes'}</span>
            </button>

            <button
              type="button"
              onClick={onOpenAuth}
              className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                isCloudUser
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
                  : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-700 hover:text-white'
              }`}
            >
              {isCloudUser ? (
                <>
                  <Cloud className="h-3.5 w-3.5" />
                  <span className="hidden max-w-[140px] truncate sm:inline">{userEmail}</span>
                </>
              ) : (
                <>
                  <HardDrive className="h-3.5 w-3.5" />
                  <span>Conectar nube</span>
                </>
              )}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={(e) => void handleImportFile(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="hidden items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-zinc-700 hover:text-white sm:inline-flex"
            >
              <FileUp className="h-3.5 w-3.5" />
              Importar JSON
            </button>

            <button
              type="button"
              onClick={onCreateBlank}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-rose-500 px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110"
            >
              <Plus className="h-4 w-4" />
              Nuevo reel
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6 sm:py-10">
        {/* Hero strip */}
        <section className="relative overflow-hidden rounded-3xl border border-zinc-800 bg-gradient-to-br from-zinc-900 via-zinc-950 to-violet-950/35 p-6 sm:p-8">
          <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-violet-600/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-rose-500/15 blur-3xl" />
          <div className="relative flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-[11px] font-semibold text-violet-300">
                  <Sparkles className="h-3 w-3" />
                  Renderizado 100% en el navegador · Sincronización Neon Postgres
                </span>
                <span className="inline-flex items-center rounded-full border border-emerald-500/35 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-300">
                  Modo gratis activo · USD 0
                </span>
              </div>
              <h1 className="mt-4 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Crea reels verticales listos para publicar en minutos
              </h1>
              <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">
                Combina escenas, subtítulos tipo karaoke, música sintetizada sin copyright, tus propios clips e imágenes y exporta video WebM en 1080p o subtítulos `.SRT`/`.VTT`.
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap gap-3">
              <button
                type="button"
                onClick={onCreateBlank}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-zinc-950 transition hover:bg-zinc-200"
              >
                <Plus className="h-4 w-4" />
                Empezar desde cero
              </button>
              <button
                type="button"
                onClick={() => onCreateFromTemplate(REEL_TEMPLATES[0])}
                className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900/80 px-5 py-3 text-sm font-semibold text-white transition hover:bg-zinc-800"
              >
                <Sparkles className="h-4 w-4 text-violet-400" />
                Usar plantilla viral
              </button>
            </div>
          </div>
        </section>

        {/* DILLINGHER Music Reel Studio directly on Home */}
        <DillingherStudio
          userId={userId}
          onCreateProject={onCreateCustomProject}
          onNotify={onNotify}
        />

        {/* Agnes AI API configuration directly on Home */}
        <AgnesApiCard onConfigChange={handleAgnesChange} onNotify={onNotify} />

        {/* Photo-to-Video Studio directly on Home */}
        <AgnesPhotoToVideo
          agnesConfig={agnesConfig}
          userId={userId}
          onUseVideo={onCreateFromVideo}
          onUsePhotoLocally={onCreateFromPhoto}
          onRequestApiKey={handleJumpToAgnes}
          onNotify={onNotify}
        />

        {/* Templates */}
        <section className="space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-white">Plantillas listas para editar</h2>
              <p className="text-xs text-zinc-400">
                Elige una estructura probada y personalízala con tu mensaje y estilo.
              </p>
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {REEL_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => onCreateFromTemplate(tpl)}
                className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60 text-left transition hover:-translate-y-0.5 hover:border-violet-500/50 hover:bg-zinc-900"
              >
                <div className={`relative h-24 w-full bg-gradient-to-br ${tpl.accentGradient} p-4`}>
                  <span className="inline-flex rounded-full bg-black/35 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-white uppercase backdrop-blur">
                    {tpl.category}
                  </span>
                  <span className="absolute bottom-3 right-3 rounded-md bg-black/45 px-2 py-0.5 text-[10px] font-semibold text-white">
                    {tpl.aspectRatio}
                  </span>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <h3 className="text-sm font-bold text-white group-hover:text-violet-300 transition">
                    {tpl.name}
                  </h3>
                  <p className="mt-1 flex-1 text-xs leading-relaxed text-zinc-400">
                    {tpl.description}
                  </p>
                  <span className="mt-3 text-[11px] font-semibold text-violet-400">
                    Crear con esta plantilla →
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>

        {/* User projects */}
        <section className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-white">
                Mis proyectos{' '}
                <span className="ml-1 rounded-full bg-zinc-800 px-2 py-0.5 text-xs font-semibold text-zinc-300">
                  {projects.length}
                </span>
              </h2>
              <p className="text-xs text-zinc-400">
                {isCloudUser
                  ? 'Guardados en tu cuenta de Neon Postgres.'
                  : 'Guardados localmente en este navegador. Conecta Neon Postgres para sincronizarlos en la nube.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar reels…"
                  aria-label="Buscar proyectos"
                  className="w-48 rounded-xl border border-zinc-800 bg-zinc-900 py-2 pl-9 pr-3 text-xs text-white outline-none transition focus:w-60 focus:border-violet-500"
                />
              </div>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'updated' | 'title' | 'duration')}
                aria-label="Ordenar proyectos"
                className="rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-200 outline-none focus:border-violet-500"
              >
                <option value="updated">Recientes</option>
                <option value="title">Nombre</option>
                <option value="duration">Duración</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-80 animate-pulse rounded-2xl border border-zinc-800 bg-zinc-900/50"
                />
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/30 px-6 py-16 text-center">
              <p className="text-sm font-semibold text-zinc-300">
                {query ? 'No hay reels que coincidan con tu búsqueda.' : 'Aún no tienes reels guardados.'}
              </p>
              <button
                type="button"
                onClick={onCreateBlank}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500"
              >
                <Plus className="h-4 w-4" />
                Crear mi primer reel
              </button>
            </div>
          ) : (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {filtered.map((project) => {
                const durationMs = getTotalDurationMs(project.scenes);
                return (
                  <article
                    key={project.id}
                    className="group flex flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-900/60 transition hover:border-zinc-700 hover:bg-zinc-900"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProject(project)}
                      className="relative flex aspect-[4/5] w-full items-center justify-center overflow-hidden bg-zinc-950"
                    >
                      <ReelThumbnail project={project} className="transition duration-300 group-hover:scale-[1.03]" />
                      <div className="absolute left-3 top-3 flex items-center gap-1.5">
                        <span className="rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur">
                          {project.aspectRatio}
                        </span>
                        <span className="rounded-md bg-black/65 px-2 py-0.5 text-[10px] font-semibold tabular-nums text-zinc-200 backdrop-blur">
                          {formatDurationBadge(durationMs)}
                        </span>
                      </div>
                      <span
                        className={`absolute right-3 top-3 rounded-md px-1.5 py-0.5 text-[10px] font-semibold backdrop-blur ${
                          project.source === 'cloud'
                            ? 'bg-emerald-500/25 text-emerald-200'
                            : 'bg-zinc-900/80 text-zinc-300'
                        }`}
                      >
                        {project.source === 'cloud' ? 'Nube' : 'Local'}
                      </span>
                    </button>

                    <div className="flex flex-col gap-3 p-4">
                      <div>
                        <button
                          type="button"
                          onClick={() => onOpenProject(project)}
                          className="line-clamp-1 text-left text-sm font-bold text-white transition hover:text-violet-300"
                        >
                          {project.title}
                        </button>
                        <p className="mt-0.5 text-[11px] text-zinc-400">
                          {project.scenes.length} escena{project.scenes.length === 1 ? '' : 's'} ·{' '}
                          {new Date(project.updatedAt).toLocaleDateString('es-ES', {
                            day: '2-digit',
                            month: 'short',
                          })}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onOpenProject(project)}
                          className="flex-1 rounded-lg bg-zinc-800 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-600"
                        >
                          Abrir estudio
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicateProject(project)}
                          title="Duplicar proyecto"
                          aria-label={`Duplicar ${project.title}`}
                          className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProject(project.id)}
                          title="Eliminar proyecto"
                          aria-label={`Eliminar ${project.title}`}
                          className="rounded-lg border border-zinc-800 p-1.5 text-zinc-400 transition hover:border-rose-500/40 hover:bg-rose-500/15 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
