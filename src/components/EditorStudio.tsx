import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Cloud,
  Download,
  HardDrive,
  Keyboard,
  Loader2,
  Redo2,
  Undo2,
} from 'lucide-react';
import { createDefaultScene, createId } from '../constants/templates';
import type { AgnesConfig } from '../lib/agnesConfig';
import { ReelAudioPlayer } from '../lib/audioEngine';
import {
  canRedo,
  canUndo,
  createHistoryState,
  pushHistory,
  redoHistory,
  undoHistory,
} from '../lib/history';
import { getSceneStartMs, getTotalDurationMs, reorderScenes } from '../lib/timeline';
import type { AudioSettings, ReelProject, ReelScene } from '../types/reel';
import { BrandLogo } from './BrandLogo';
import { ExportModal } from './ExportModal';
import { LeftPanel } from './LeftPanel';
import { PreviewStage } from './PreviewStage';
import { RightInspector } from './RightInspector';
import { ShortcutsModal } from './ShortcutsModal';
import { Timeline } from './Timeline';

interface EditorStudioProps {
  initialProject: ReelProject;
  initialOpenExport?: boolean;
  userId: string | null;
  userEmail: string | null;
  agnesConfig: AgnesConfig | null;
  saveStatus: 'saved' | 'saving' | 'error';
  onSaveProject: (project: ReelProject) => Promise<void>;
  onBackToDashboard: () => void;
  onOpenAuth: () => void;
  onNotify: (tone: 'success' | 'error' | 'info', text: string) => void;
}

export function EditorStudio({
  initialProject,
  initialOpenExport = false,
  userId,
  userEmail,
  agnesConfig,
  saveStatus,
  onSaveProject,
  onBackToDashboard,
  onOpenAuth,
  onNotify,
}: EditorStudioProps) {
  const [history, setHistory] = useState(() => createHistoryState(initialProject));
  const project = history.present;

  const [activeSceneId, setActiveSceneId] = useState(project.scenes[0]?.id ?? '');
  const [currentTimeMs, setCurrentTimeMs] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [exportOpen, setExportOpen] = useState(initialOpenExport);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [mobilePanel, setMobilePanel] = useState<'canvas' | 'left' | 'right'>('canvas');

  const audioPlayerRef = useRef<ReelAudioPlayer | null>(null);
  const latestProjectRef = useRef(project);
  latestProjectRef.current = project;

  const totalDurationMs = useMemo(() => getTotalDurationMs(project.scenes), [project.scenes]);

  const activeScene = useMemo(
    () => project.scenes.find((s) => s.id === activeSceneId) ?? project.scenes[0],
    [project.scenes, activeSceneId],
  );

  // Sync audio instance lifecycle
  useEffect(() => {
    const player = new ReelAudioPlayer();
    audioPlayerRef.current = player;
    return () => {
      player.dispose();
      audioPlayerRef.current = null;
    };
  }, []);

  // Update audio volume live when changed
  useEffect(() => {
    audioPlayerRef.current?.setVolume(project.audio.volume, project.audio.muted);
  }, [project.audio.volume, project.audio.muted]);

  // Playback animation loop
  useEffect(() => {
    if (!isPlaying) {
      audioPlayerRef.current?.stop();
      return;
    }

    void audioPlayerRef.current?.start(project.audio, currentTimeMs, totalDurationMs);

    let rafId = 0;
    let lastTs = performance.now();
    let elapsedMs = currentTimeMs;

    const tick = (now: number) => {
      const delta = now - lastTs;
      lastTs = now;
      elapsedMs += delta;

      if (elapsedMs >= totalDurationMs) {
        if (loop) {
          elapsedMs = 0;
          void audioPlayerRef.current?.start(latestProjectRef.current.audio, 0, totalDurationMs);
        } else {
          setCurrentTimeMs(totalDurationMs);
          setIsPlaying(false);
          return;
        }
      }
      setCurrentTimeMs(elapsedMs);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      audioPlayerRef.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPlaying, loop, totalDurationMs]);

  // Debounced autosave
  const initialMountRef = useRef(true);
  useEffect(() => {
    if (initialMountRef.current) {
      initialMountRef.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      void onSaveProject(project);
    }, 650);
    return () => window.clearTimeout(timer);
  }, [project, onSaveProject]);

  const commitChange = useCallback((updater: (prev: ReelProject) => ReelProject) => {
    setHistory((prev) => pushHistory(prev, updater(prev.present)));
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((prev) => undoHistory(prev));
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => redoHistory(prev));
  }, []);

  const handleUpdateScene = useCallback(
    (sceneId: string, updater: (prev: ReelScene) => ReelScene) => {
      commitChange((prev) => ({
        ...prev,
        scenes: prev.scenes.map((scene) => (scene.id === sceneId ? updater(scene) : scene)),
      }));
    },
    [commitChange],
  );

  const handleUpdateAudio = useCallback(
    (patch: Partial<AudioSettings>) => {
      commitChange((prev) => ({
        ...prev,
        audio: { ...prev.audio, ...patch },
      }));
    },
    [commitChange],
  );

  const handleSelectScene = useCallback(
    (sceneId: string) => {
      setActiveSceneId(sceneId);
      setIsPlaying(false);
      setCurrentTimeMs(getSceneStartMs(project.scenes, sceneId) + 450);
    },
    [project.scenes],
  );

  const handleAddScene = useCallback(() => {
    const newScene = createDefaultScene({
      badge: `ESCENA ${String(project.scenes.length + 1).padStart(2, '0')}`,
      headline: 'Añade tu siguiente punto clave',
      caption: 'Mantén frases breves para lograr mayor retención.',
    });
    commitChange((prev) => ({
      ...prev,
      scenes: [...prev.scenes, newScene],
    }));
    setActiveSceneId(newScene.id);
    setCurrentTimeMs(totalDurationMs + 450);
  }, [commitChange, project.scenes.length, totalDurationMs]);

  const handleDuplicateScene = useCallback(
    (sceneId: string) => {
      const idx = project.scenes.findIndex((s) => s.id === sceneId);
      if (idx === -1) return;
      const copy: ReelScene = { ...project.scenes[idx], id: createId('scene') };
      commitChange((prev) => {
        const next = [...prev.scenes];
        next.splice(idx + 1, 0, copy);
        return { ...prev, scenes: next };
      });
      setActiveSceneId(copy.id);
      onNotify('info', 'Escena duplicada.');
    },
    [commitChange, project.scenes, onNotify],
  );

  const handleDeleteScene = useCallback(
    (sceneId: string) => {
      if (project.scenes.length <= 1) return;
      const nextScenes = project.scenes.filter((s) => s.id !== sceneId);
      commitChange((prev) => ({ ...prev, scenes: nextScenes }));
      if (activeSceneId === sceneId) {
        setActiveSceneId(nextScenes[0].id);
        setCurrentTimeMs(0);
      }
      onNotify('info', 'Escena eliminada.');
    },
    [commitChange, project.scenes, activeSceneId, onNotify],
  );

  const handleReorderScene = useCallback(
    (fromIdx: number, toIdx: number) => {
      commitChange((prev) => ({
        ...prev,
        scenes: reorderScenes(prev.scenes, fromIdx, toIdx),
      }));
    },
    [commitChange],
  );

  const handleReplaceScenes = useCallback(
    (nextScenes: ReelScene[]) => {
      if (nextScenes.length === 0) return;
      setIsPlaying(false);
      commitChange((prev) => ({
        ...prev,
        scenes: nextScenes,
      }));
      setActiveSceneId(nextScenes[0].id);
      setCurrentTimeMs(450);
    },
    [commitChange],
  );

  const handleJumpScene = useCallback(
    (delta: number) => {
      const idx = project.scenes.findIndex((s) => s.id === activeScene.id);
      const nextIdx = Math.max(0, Math.min(project.scenes.length - 1, idx + delta));
      const target = project.scenes[nextIdx];
      if (target) {
        setActiveSceneId(target.id);
        setCurrentTimeMs(getSceneStartMs(project.scenes, target.id) + 450);
      }
    },
    [project.scenes, activeScene.id],
  );

  // Keyboard shortcuts (ignored when typing inside inputs/textareas/selects)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName ?? '';
      const isEditingText = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void onSaveProject(latestProjectRef.current);
        onNotify('success', 'Proyecto guardado.');
        return;
      }

      if (isEditingText) return;

      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        ((e.key.toLowerCase() === 'z' && e.shiftKey) || e.key.toLowerCase() === 'y')
      ) {
        e.preventDefault();
        handleRedo();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handleJumpScene(-1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        handleJumpScene(1);
      } else if (e.key === '?') {
        setShortcutsOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleJumpScene, onSaveProject, onNotify]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Studio header */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-zinc-800 bg-zinc-950 px-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onBackToDashboard();
            }}
            title="Volver a mis proyectos"
            aria-label="Volver a mis proyectos"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-800 text-zinc-400 transition hover:bg-zinc-900 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="hidden sm:block">
            <BrandLogo compact />
          </div>
          <input
            type="text"
            aria-label="Título del reel"
            value={project.title}
            maxLength={140}
            onChange={(e) => commitChange((prev) => ({ ...prev, title: e.target.value }))}
            className="min-w-0 max-w-[240px] flex-1 truncate rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-bold text-white outline-none transition hover:border-zinc-800 focus:border-violet-500 focus:bg-zinc-900 sm:max-w-xs"
          />
          <span className="hidden items-center gap-1.5 text-[11px] text-zinc-400 md:inline-flex">
            {saveStatus === 'saving' ? (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-violet-400" />
                Guardando…
              </>
            ) : saveStatus === 'error' ? (
              <span className="text-rose-400">Error al guardar</span>
            ) : (
              <>
                <Check className="h-3 w-3 text-emerald-400" />
                {userId ? 'En la nube' : 'Guardado local'}
              </>
            )}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!canUndo(history)}
            onClick={handleUndo}
            title="Deshacer (Ctrl+Z)"
            aria-label="Deshacer"
            className="rounded-lg p-2 text-zinc-400 transition hover:bg-zinc-900 hover:text-white disabled:opacity-30"
          >
            <Undo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!canRedo(history)}
            onClick={handleRedo}
            title="Rehacer (Ctrl+Shift+Z)"
            aria-label="Rehacer"
            className="rounded-lg p-2 text-zinc-400 transition hover:bg-zinc-900 hover:text-white disabled:opacity-30"
          >
            <Redo2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            title="Atajos de teclado (?)"
            aria-label="Atajos de teclado"
            className="hidden rounded-lg p-2 text-zinc-400 transition hover:bg-zinc-900 hover:text-white sm:inline-flex"
          >
            <Keyboard className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={onOpenAuth}
            className="hidden items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-300 transition hover:border-zinc-700 hover:text-white md:inline-flex"
          >
            {userId ? (
              <>
                <Cloud className="h-3.5 w-3.5 text-emerald-400" />
                <span className="max-w-[110px] truncate">{userEmail}</span>
              </>
            ) : (
              <>
                <HardDrive className="h-3.5 w-3.5" />
                <span>Local</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              setExportOpen(true);
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 via-fuchsia-600 to-rose-500 px-3.5 py-2 text-xs font-bold text-white shadow-lg shadow-violet-600/25 transition hover:brightness-110"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Exportar</span>
          </button>
        </div>
      </header>

      {/* Mobile view switcher */}
      <div className="grid grid-cols-3 border-b border-zinc-800 bg-zinc-950 p-1 text-xs font-semibold lg:hidden">
        {(
          [
            ['left', 'Herramientas'],
            ['canvas', 'Vista previa'],
            ['right', 'Inspector'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMobilePanel(id)}
            className={`rounded-lg py-1.5 transition ${
              mobilePanel === id ? 'bg-zinc-800 text-white' : 'text-zinc-400'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Main 3-panel workspace */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        <div className={`${mobilePanel === 'left' ? 'flex w-full' : 'hidden'} min-h-0 lg:flex lg:w-auto`}>
          <LeftPanel
            scenes={project.scenes}
            activeScene={activeScene}
            audio={project.audio}
            userId={userId}
            agnesConfig={agnesConfig}
            onSelectScene={(id) => {
              handleSelectScene(id);
              setMobilePanel('canvas');
            }}
            onAddScene={handleAddScene}
            onReplaceScenes={handleReplaceScenes}
            onUpdateScene={handleUpdateScene}
            onUpdateAudio={handleUpdateAudio}
            onNotify={onNotify}
          />
        </div>

        <div className={`${mobilePanel === 'canvas' ? 'flex' : 'hidden'} min-h-0 flex-1 flex-col lg:flex`}>
          <PreviewStage
            project={project}
            currentTimeMs={currentTimeMs}
            totalDurationMs={totalDurationMs}
            isPlaying={isPlaying}
            loop={loop}
            onTogglePlay={() => setIsPlaying((p) => !p)}
            onToggleLoop={() => setLoop((l) => !l)}
            onToggleMute={() => handleUpdateAudio({ muted: !project.audio.muted })}
            onToggleSafeZones={() =>
              commitChange((prev) => ({
                ...prev,
                settings: { ...prev.settings, showSafeZones: !prev.settings.showSafeZones },
              }))
            }
            onJumpPrev={() => handleJumpScene(-1)}
            onJumpNext={() => handleJumpScene(1)}
          />
        </div>

        <div className={`${mobilePanel === 'right' ? 'flex w-full' : 'hidden'} min-h-0 lg:flex lg:w-auto`}>
          <RightInspector
            project={project}
            activeScene={activeScene}
            onUpdateScene={handleUpdateScene}
            onUpdateProject={commitChange}
          />
        </div>
      </div>

      {/* Timeline strip */}
      <Timeline
        scenes={project.scenes}
        activeSceneId={activeScene.id}
        currentTimeMs={currentTimeMs}
        totalDurationMs={totalDurationMs}
        audio={project.audio}
        onSeek={(timeMs) => {
          setIsPlaying(false);
          setCurrentTimeMs(timeMs);
        }}
        onSelectScene={handleSelectScene}
        onAddScene={handleAddScene}
        onDuplicateScene={handleDuplicateScene}
        onDeleteScene={handleDeleteScene}
        onReorderScene={handleReorderScene}
      />

      <ExportModal
        open={exportOpen}
        project={project}
        userId={userId}
        onClose={() => setExportOpen(false)}
        onNotify={onNotify}
      />
      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}
