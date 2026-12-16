import type { ActiveSceneSnapshot, ReelScene } from '../types/reel';

export interface SceneTiming {
  scene: ReelScene;
  index: number;
  startMs: number;
  endMs: number;
}

export function getSceneTimings(scenes: ReelScene[]): SceneTiming[] {
  let cursor = 0;
  return scenes.map((scene, index) => {
    const startMs = cursor;
    const duration = Math.max(1000, Math.round(scene.durationMs));
    const endMs = startMs + duration;
    cursor = endMs;
    return { scene, index, startMs, endMs };
  });
}

export function getTotalDurationMs(scenes: ReelScene[]): number {
  return scenes.reduce((sum, scene) => sum + Math.max(1000, Math.round(scene.durationMs)), 0);
}

export function clampTimeMs(timeMs: number, totalDurationMs: number): number {
  if (!Number.isFinite(timeMs) || totalDurationMs <= 0) return 0;
  return Math.max(0, Math.min(totalDurationMs, timeMs));
}

export function getActiveSceneAt(scenes: ReelScene[], timeMs: number): ActiveSceneSnapshot | null {
  if (scenes.length === 0) return null;
  const timings = getSceneTimings(scenes);
  const total = timings[timings.length - 1].endMs;
  const clamped = clampTimeMs(timeMs, total);

  let found = timings[timings.length - 1];
  for (const timing of timings) {
    if (clamped < timing.endMs) {
      found = timing;
      break;
    }
  }

  const duration = Math.max(1, found.endMs - found.startMs);
  const localTimeMs = Math.max(0, Math.min(duration, clamped - found.startMs));
  const progress = Math.max(0, Math.min(1, localTimeMs / duration));

  return {
    scene: found.scene,
    index: found.index,
    sceneStartMs: found.startMs,
    sceneEndMs: found.endMs,
    localTimeMs,
    progress,
    previousScene: found.index > 0 ? scenes[found.index - 1] : null,
  };
}

export function getSceneStartMs(scenes: ReelScene[], sceneId: string): number {
  const timings = getSceneTimings(scenes);
  return timings.find((t) => t.scene.id === sceneId)?.startMs ?? 0;
}

export function formatTimecode(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const totalSeconds = Math.floor(safe / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const tenths = Math.floor((safe % 1000) / 100);
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}.${tenths}`;
}

export function formatDurationBadge(ms: number): string {
  const seconds = Math.max(0, ms) / 1000;
  if (seconds >= 60) {
    const mins = Math.floor(seconds / 60);
    const rem = Math.round(seconds % 60);
    return `${mins}m ${String(rem).padStart(2, '0')}s`;
  }
  return `${seconds.toFixed(1).replace(/\.0$/, '')}s`;
}

export function reorderScenes(scenes: ReelScene[], fromIndex: number, toIndex: number): ReelScene[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= scenes.length ||
    toIndex >= scenes.length
  ) {
    return scenes;
  }
  const next = [...scenes];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}
