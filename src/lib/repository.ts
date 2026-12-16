import { createStarterProjects, createId } from '../constants/templates';
import {
  reelProjectPayloadSchema,
  reelProjectSchema,
  type AspectRatio,
  type ExportFormat,
  type ReelProject,
  type ReelProjectPayload,
} from '../types/reel';
import { apiRequest } from './neonClient';
import { getTotalDurationMs } from './timeline';

export const LOCAL_STORAGE_KEY = 'reelforge.projects.v1';

export interface CloudReelRow {
  id: string;
  user_id: string;
  title: string;
  aspect_ratio: AspectRatio;
  total_duration_ms: number;
  scene_count: number;
  payload: ReelProjectPayload;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
}

export function loadLocalProjects(): ReelProject[] {
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) {
      const starters = createStarterProjects();
      saveLocalProjects(starters);
      return starters;
    }
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: ReelProject[] = [];
    for (const item of parsed) {
      const result = reelProjectSchema.safeParse(item);
      if (result.success) {
        valid.push({ ...result.data, source: 'local' });
      }
    }
    return valid;
  } catch {
    return createStarterProjects();
  }
}

export function saveLocalProjects(projects: ReelProject[]): void {
  try {
    localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(projects));
  } catch {
    // Quota exceeded — ignore gracefully so editor keeps running
  }
}

export function upsertLocalProject(project: ReelProject): ReelProject[] {
  const existing = loadLocalProjects();
  const nextProject: ReelProject = {
    ...project,
    updatedAt: new Date().toISOString(),
    source: 'local',
  };
  const idx = existing.findIndex((p) => p.id === nextProject.id);
  const next =
    idx >= 0 ? existing.map((p, i) => (i === idx ? nextProject : p)) : [nextProject, ...existing];
  saveLocalProjects(next);
  return next;
}

export function deleteLocalProject(projectId: string): ReelProject[] {
  const existing = loadLocalProjects();
  const next = existing.filter((p) => p.id !== projectId);
  saveLocalProjects(next);
  return next;
}

export function mapCloudRowToProject(row: CloudReelRow): ReelProject | null {
  const payloadResult = reelProjectPayloadSchema.safeParse(row.payload);
  if (!payloadResult.success) return null;

  return {
    id: row.id,
    title: row.title,
    aspectRatio: row.aspect_ratio,
    scenes: payloadResult.data.scenes,
    audio: payloadResult.data.audio,
    settings: payloadResult.data.settings,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    syncedAt: row.updated_at,
    source: 'cloud',
  };
}

export function projectToCloudPayload(project: ReelProject) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(project.id);
  const id = isUuid ? project.id : createId('reel');

  const payload: ReelProjectPayload = {
    scenes: project.scenes.map((scene) => ({
      ...scene,
      // Avoid pushing transient blob: object URLs to Neon Postgres
      background: scene.background.mediaUrl?.startsWith('blob:')
        ? { ...scene.background, mediaUrl: undefined, kind: 'gradient' }
        : scene.background,
    })),
    audio: project.audio.customUrl?.startsWith('blob:')
      ? { ...project.audio, customUrl: undefined, customName: undefined }
      : project.audio,
    settings: project.settings,
  };

  return {
    id,
    title: project.title.trim() || 'Reel sin título',
    aspect_ratio: project.aspectRatio,
    total_duration_ms: getTotalDurationMs(project.scenes),
    scene_count: project.scenes.length,
    payload,
    is_archived: false,
  };
}

export async function listProjectsForUser(userId: string | null): Promise<ReelProject[]> {
  if (!userId) {
    return loadLocalProjects();
  }

  const res = await apiRequest<{ projects: CloudReelRow[] }>('/api/projects', { method: 'GET' });
  return (res.projects ?? [])
    .map(mapCloudRowToProject)
    .filter((item): item is ReelProject => item !== null);
}

export async function saveProjectForUser(
  project: ReelProject,
  userId: string | null,
): Promise<ReelProject> {
  if (!userId) {
    const saved: ReelProject = {
      ...project,
      updatedAt: new Date().toISOString(),
      source: 'local',
    };
    upsertLocalProject(saved);
    return saved;
  }

  const record = projectToCloudPayload(project);
  const res = await apiRequest<{ project: CloudReelRow }>('/api/projects', {
    method: 'POST',
    body: JSON.stringify(record),
  });

  const mapped = mapCloudRowToProject(res.project);
  if (!mapped) {
    throw new Error('Respuesta inválida de Neon Postgres al guardar el proyecto.');
  }
  return mapped;
}

export async function deleteProjectForUser(
  projectId: string,
  userId: string | null,
): Promise<void> {
  if (!userId) {
    deleteLocalProject(projectId);
    return;
  }

  const qs = new URLSearchParams({ id: projectId });
  await apiRequest<{ ok: boolean }>(`/api/projects?${qs.toString()}`, { method: 'DELETE' });
}

export async function migrateLocalProjectsToCloud(userId: string): Promise<number> {
  if (!userId) return 0;
  const local = loadLocalProjects();
  if (local.length === 0) return 0;

  const payload = local.map((project) => projectToCloudPayload(project));
  const res = await apiRequest<{ migrated: number }>('/api/projects?action=migrate', {
    method: 'POST',
    body: JSON.stringify({ projects: payload }),
  });
  return res.migrated ?? 0;
}

export async function logExportEvent(
  userId: string | null,
  projectId: string,
  format: ExportFormat,
  durationMs: number,
  fileSizeBytes?: number,
): Promise<void> {
  if (!userId) return;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(projectId);
  if (!isUuid) return;

  try {
    await apiRequest<{ ok: boolean }>('/api/projects?action=log-export', {
      method: 'POST',
      body: JSON.stringify({
        project_id: projectId,
        format,
        duration_ms: Math.max(1, Math.round(durationMs)),
        file_size_bytes:
          typeof fileSizeBytes === 'number' ? Math.max(0, Math.round(fileSizeBytes)) : null,
      }),
    });
  } catch {
    // Non-blocking analytics log
  }
}

export function duplicateProject(project: ReelProject): ReelProject {
  const ts = new Date().toISOString();
  return {
    ...project,
    id: createId('reel'),
    title: `${project.title} (copia)`,
    scenes: project.scenes.map((s) => ({ ...s, id: createId('scene') })),
    createdAt: ts,
    updatedAt: ts,
    syncedAt: undefined,
  };
}

export function validateImportedProjectJson(rawJson: string): ReelProject {
  const parsed: unknown = JSON.parse(rawJson);
  const result = reelProjectSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error('El archivo JSON no coincide con el formato válido de ReelForge.');
  }
  const ts = new Date().toISOString();
  return {
    ...result.data,
    id: createId('reel'),
    createdAt: ts,
    updatedAt: ts,
    source: 'local',
    syncedAt: undefined,
  };
}
