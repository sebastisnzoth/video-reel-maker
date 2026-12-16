import type { ReelScene } from '../types/reel';
import { getSceneTimings } from './timeline';

function formatSrtTimestamp(ms: number): string {
  const safe = Math.max(0, Math.round(ms));
  const hours = Math.floor(safe / 3_600_000);
  const minutes = Math.floor((safe % 3_600_000) / 60_000);
  const seconds = Math.floor((safe % 60_000) / 1_000);
  const millis = safe % 1_000;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(
    seconds,
  ).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

function formatVttTimestamp(ms: number): string {
  return formatSrtTimestamp(ms).replace(',', '.');
}

function buildCueText(scene: ReelScene): string {
  const parts = [scene.headline.trim(), scene.caption.trim()].filter(Boolean);
  if (scene.cta.trim()) {
    parts.push(scene.cta.trim());
  }
  return parts.join('\n').trim();
}

export function exportToSrt(scenes: ReelScene[]): string {
  const timings = getSceneTimings(scenes);
  const blocks: string[] = [];

  timings.forEach((timing) => {
    const text = buildCueText(timing.scene);
    if (!text) return;
    blocks.push(
      `${blocks.length + 1}\n${formatSrtTimestamp(timing.startMs)} --> ${formatSrtTimestamp(
        timing.endMs,
      )}\n${text}`,
    );
  });

  return blocks.join('\n\n') + (blocks.length > 0 ? '\n' : '');
}

export function exportToVtt(scenes: ReelScene[]): string {
  const timings = getSceneTimings(scenes);
  const blocks: string[] = ['WEBVTT'];

  timings.forEach((timing) => {
    const text = buildCueText(timing.scene);
    if (!text) return;
    blocks.push(
      `${blocks.length}\n${formatVttTimestamp(timing.startMs)} --> ${formatVttTimestamp(
        timing.endMs,
      )}\n${text}`,
    );
  });

  return blocks.join('\n\n') + '\n';
}

export function getActiveWordIndex(text: string, progress: number): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return -1;
  const clamped = Math.max(0, Math.min(0.9999, progress));
  return Math.floor(clamped * words.length);
}
