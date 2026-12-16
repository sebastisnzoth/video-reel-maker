import { useCallback, useEffect, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { Dashboard } from './components/Dashboard';
import { EditorStudio } from './components/EditorStudio';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastStack, type ToastMessage, type ToastTone } from './components/Toast';
import { AuthProvider, useAuth } from './context/AuthContext';
import { createBlankProject, createId } from './constants/templates';
import { loadAgnesConfig, type AgnesConfig } from './lib/agnesConfig';
import type { AgnesAspectRatio } from './lib/agnesVideo';
import {
  deleteProjectForUser,
  duplicateProject,
  listProjectsForUser,
  loadLocalProjects,
  migrateLocalProjectsToCloud,
  saveProjectForUser,
  validateImportedProjectJson,
} from './lib/repository';
import type { AspectRatio, ReelProject, ReelTemplate } from './types/reel';

function ReelForgeApp() {
  const { user } = useAuth();
  const userId = user?.id ?? null;

  const [projects, setProjects] = useState<ReelProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeProject, setActiveProject] = useState<ReelProject | null>(null);
  const [openExportOnMount, setOpenExportOnMount] = useState(false);
  const [agnesConfig, setAgnesConfig] = useState<AgnesConfig | null>(() => loadAgnesConfig());
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [authOpen, setAuthOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((tone: ToastTone, text: string) => {
    const id = createId('toast');
    setToasts((prev) => [...prev.slice(-3), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4200);
  }, []);

  const refreshProjects = useCallback(async () => {
    setLoading(true);
    try {
      const list = await listProjectsForUser(userId);
      setProjects(list);
    } catch (err) {
      notify(
        'error',
        err instanceof Error ? err.message : 'No se pudieron cargar los proyectos.',
      );
      setProjects(loadLocalProjects());
    } finally {
      setLoading(false);
    }
  }, [userId, notify]);

  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects]);

  const handleSaveProject = useCallback(
    async (project: ReelProject) => {
      setSaveStatus('saving');
      try {
        const saved = await saveProjectForUser(project, userId);
        setProjects((prev) => {
          const exists = prev.some((p) => p.id === saved.id);
          return exists
            ? prev.map((p) => (p.id === saved.id ? saved : p))
            : [saved, ...prev];
        });
        setSaveStatus('saved');
      } catch (err) {
        setSaveStatus('error');
        notify('error', err instanceof Error ? err.message : 'Error al guardar el proyecto.');
      }
    },
    [userId, notify],
  );

  const handleCreateProject = useCallback(
    async (project: ReelProject, openExport = false) => {
      try {
        const saved = await saveProjectForUser(project, userId);
        setProjects((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
        setOpenExportOnMount(openExport);
        setActiveProject(saved);
        notify('success', `Proyecto "${saved.title}" creado.`);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'No se pudo crear el proyecto.');
      }
    },
    [userId, notify],
  );

  const handleCreateBlank = () => {
    void handleCreateProject(createBlankProject('Nuevo Reel'));
  };

  const handleCreateFromTemplate = (template: ReelTemplate) => {
    void handleCreateProject(template.createProject());
  };

  const handleCreateFromVideo = (
    videoUrl: string,
    meta: { prompt: string; aspectRatio: AgnesAspectRatio; seconds: number },
  ) => {
    const project = createBlankProject('Reel desde Foto (Agnes AI)');
    const supportedRatio: AspectRatio =
      meta.aspectRatio === '9:16' || meta.aspectRatio === '1:1' || meta.aspectRatio === '16:9'
        ? meta.aspectRatio
        : '9:16';
    project.aspectRatio = supportedRatio;
    project.scenes[0] = {
      ...project.scenes[0],
      badge: 'AGNES AI',
      headline: 'Tu foto cobró vida',
      caption: meta.prompt.slice(0, 120),
      durationMs: Math.max(4000, Math.min(12000, meta.seconds * 1000)),
      background: {
        ...project.scenes[0].background,
        kind: 'video',
        mediaUrl: videoUrl,
        mediaName: 'Video Agnes AI',
        overlayOpacity: 0.2,
        kenBurns: false,
      },
    };
    void handleCreateProject(project);
  };

  const handleCreateFromPhoto = (photoUrl: string, photoName: string) => {
    const project = createBlankProject(`Reel · ${photoName}`);
    project.scenes[0] = {
      ...project.scenes[0],
      badge: 'FOTO ANIMADA',
      headline: 'Edita tu título aquí',
      caption: 'Movimiento suave Ken Burns aplicado localmente.',
      durationMs: 4500,
      background: {
        ...project.scenes[0].background,
        kind: 'image',
        mediaUrl: photoUrl,
        mediaName: photoName,
        overlayOpacity: 0.25,
        kenBurns: true,
      },
    };
    void handleCreateProject(project);
  };

  const handleDuplicate = (project: ReelProject) => {
    const copy = duplicateProject(project);
    void handleCreateProject(copy);
  };

  const handleDelete = async (projectId: string) => {
    try {
      await deleteProjectForUser(projectId, userId);
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      notify('info', 'Proyecto eliminado.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'No se pudo eliminar el proyecto.');
    }
  };

  const handleImportJson = (raw: string) => {
    try {
      const imported = validateImportedProjectJson(raw);
      void handleCreateProject(imported);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Archivo JSON inválido.');
    }
  };

  const handleSyncLocalToCloud = async () => {
    if (!userId) return;
    try {
      const migrated = await migrateLocalProjectsToCloud(userId);
      await refreshProjects();
      notify('success', `${migrated} reel${migrated === 1 ? '' : 's'} migrado${migrated === 1 ? '' : 's'} a Neon Postgres.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Error durante la migración.');
    }
  };

  const localCount = userId ? loadLocalProjects().length : 0;

  return (
    <>
      {activeProject ? (
        <EditorStudio
          key={activeProject.id}
          initialProject={activeProject}
          initialOpenExport={openExportOnMount}
          userId={userId}
          userEmail={user?.email ?? null}
          agnesConfig={agnesConfig}
          saveStatus={saveStatus}
          onSaveProject={handleSaveProject}
          onBackToDashboard={() => {
            setActiveProject(null);
            setOpenExportOnMount(false);
            void refreshProjects();
          }}
          onOpenAuth={() => setAuthOpen(true)}
          onNotify={notify}
        />
      ) : (
        <Dashboard
          projects={projects}
          loading={loading}
          isCloudUser={Boolean(userId)}
          userId={userId}
          userEmail={user?.email ?? null}
          agnesConfig={agnesConfig}
          onAgnesConfigChange={setAgnesConfig}
          onOpenProject={(proj) => {
            setOpenExportOnMount(false);
            setActiveProject(proj);
          }}
          onCreateBlank={handleCreateBlank}
          onCreateFromTemplate={handleCreateFromTemplate}
          onCreateCustomProject={(proj, openExport) => {
            void handleCreateProject(proj, Boolean(openExport));
          }}
          onCreateFromVideo={handleCreateFromVideo}
          onCreateFromPhoto={handleCreateFromPhoto}
          onDuplicateProject={handleDuplicate}
          onDeleteProject={(id) => void handleDelete(id)}
          onImportJson={handleImportJson}
          onOpenAuth={() => setAuthOpen(true)}
          onNotify={notify}
        />
      )}

      <AuthModal
        open={authOpen}
        localCount={localCount}
        onClose={() => setAuthOpen(false)}
        onSyncLocalToCloud={handleSyncLocalToCloud}
        onNotify={notify}
      />

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((item) => item.id !== id))}
      />
    </>
  );
}

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ReelForgeApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
