import { beforeEach, describe, expect, it } from 'vitest';
import { createBlankProject } from '../constants/templates';
import {
  LOCAL_STORAGE_KEY,
  deleteLocalProject,
  duplicateProject,
  loadLocalProjects,
  mapSupabaseRowToProject,
  projectToSupabasePayload,
  upsertLocalProject,
  validateImportedProjectJson,
} from '../lib/repository';

describe('repository & schema mapping', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('seeds starter projects on first load and persists CRUD locally', () => {
    const initial = loadLocalProjects();
    expect(initial.length).toBeGreaterThanOrEqual(2);
    expect(localStorage.getItem(LOCAL_STORAGE_KEY)).toBeTruthy();

    const custom = createBlankProject('Reel de Prueba');
    const afterAdd = upsertLocalProject(custom);
    expect(afterAdd[0].title).toBe('Reel de Prueba');

    const afterDelete = deleteLocalProject(custom.id);
    expect(afterDelete.some((p) => p.id === custom.id)).toBe(false);
  });

  it('strips transient blob URLs when preparing Supabase payload', () => {
    const project = createBlankProject('Cloud Sync');
    project.scenes[0].background.kind = 'image';
    project.scenes[0].background.mediaUrl = 'blob:http://localhost/temp-img';
    project.audio.customUrl = 'blob:http://localhost/temp-audio';
    project.audio.customName = 'track.mp3';

    const row = projectToSupabasePayload(project, 'user-123');
    expect(row.user_id).toBe('user-123');
    expect(row.scene_count).toBe(1);
    expect(row.payload.scenes[0].background.mediaUrl).toBeUndefined();
    expect(row.payload.scenes[0].background.kind).toBe('gradient');
    expect(row.payload.audio.customUrl).toBeUndefined();

    const mapped = mapSupabaseRowToProject({
      ...row,
      is_archived: false,
      created_at: project.createdAt,
      updated_at: project.updatedAt,
    });
    expect(mapped?.source).toBe('cloud');
    expect(mapped?.title).toBe('Cloud Sync');
  });

  it('duplicates project with fresh ids and validates imported JSON', () => {
    const project = createBlankProject('Original');
    const copy = duplicateProject(project);
    expect(copy.id).not.toBe(project.id);
    expect(copy.scenes[0].id).not.toBe(project.scenes[0].id);
    expect(copy.title).toContain('(copia)');

    const imported = validateImportedProjectJson(JSON.stringify(project));
    expect(imported.id).not.toBe(project.id);
    expect(imported.title).toBe('Original');
    expect(() => validateImportedProjectJson('{"bad":true}')).toThrow();
  });
});
