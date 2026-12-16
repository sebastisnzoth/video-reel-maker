import { describe, expect, it } from 'vitest';
import { createDefaultScene } from '../constants/templates';
import {
  clampTimeMs,
  formatDurationBadge,
  formatTimecode,
  getActiveSceneAt,
  getSceneStartMs,
  getSceneTimings,
  getTotalDurationMs,
  reorderScenes,
} from '../lib/timeline';

describe('timeline utilities', () => {
  const s1 = createDefaultScene({ id: 's1', headline: 'One', durationMs: 3000 });
  const s2 = createDefaultScene({ id: 's2', headline: 'Two', durationMs: 4000 });
  const s3 = createDefaultScene({ id: 's3', headline: 'Three', durationMs: 2500 });
  const scenes = [s1, s2, s3];

  it('computes scene timings and total duration accurately', () => {
    const timings = getSceneTimings(scenes);
    expect(timings).toHaveLength(3);
    expect(timings[0]).toMatchObject({ startMs: 0, endMs: 3000, index: 0 });
    expect(timings[1]).toMatchObject({ startMs: 3000, endMs: 7000, index: 1 });
    expect(timings[2]).toMatchObject({ startMs: 7000, endMs: 9500, index: 2 });
    expect(getTotalDurationMs(scenes)).toBe(9500);
  });

  it('clamps time bounds safely', () => {
    expect(clampTimeMs(-500, 9500)).toBe(0);
    expect(clampTimeMs(5000, 9500)).toBe(5000);
    expect(clampTimeMs(12000, 9500)).toBe(9500);
    expect(clampTimeMs(Number.NaN, 9500)).toBe(0);
  });

  it('finds active scene snapshot and previous scene', () => {
    const first = getActiveSceneAt(scenes, 1500);
    expect(first?.scene.id).toBe('s1');
    expect(first?.previousScene).toBeNull();
    expect(first?.progress).toBeCloseTo(0.5);

    const mid = getActiveSceneAt(scenes, 5000);
    expect(mid?.scene.id).toBe('s2');
    expect(mid?.previousScene?.id).toBe('s1');
    expect(mid?.localTimeMs).toBe(2000);
    expect(mid?.progress).toBeCloseTo(0.5);

    const end = getActiveSceneAt(scenes, 99999);
    expect(end?.scene.id).toBe('s3');
    expect(end?.progress).toBeCloseTo(1);
    expect(getActiveSceneAt([], 0)).toBeNull();
  });

  it('returns scene start time and formats badges/timecodes', () => {
    expect(getSceneStartMs(scenes, 's2')).toBe(3000);
    expect(getSceneStartMs(scenes, 'missing')).toBe(0);
    expect(formatTimecode(0)).toBe('00:00.0');
    expect(formatTimecode(65400)).toBe('01:05.4');
    expect(formatDurationBadge(3000)).toBe('3s');
    expect(formatDurationBadge(3500)).toBe('3.5s');
    expect(formatDurationBadge(75000)).toBe('1m 15s');
  });

  it('reorders scenes immutably and ignores invalid indices', () => {
    const reordered = reorderScenes(scenes, 2, 0);
    expect(reordered.map((s) => s.id)).toEqual(['s3', 's1', 's2']);
    expect(scenes.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    expect(reorderScenes(scenes, -1, 1)).toBe(scenes);
    expect(reorderScenes(scenes, 1, 1)).toBe(scenes);
  });
});
