import { useEffect, useMemo, useRef } from 'react';
import { createMediaCache, renderReelFrame } from '../lib/canvasRenderer';
import type { ReelProject } from '../types/reel';

interface ReelThumbnailProps {
  project: ReelProject;
  className?: string;
}

export function ReelThumbnail({ project, className = '' }: ReelThumbnailProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const cache = useMemo(() => createMediaCache(), []);

  const width =
    project.aspectRatio === '9:16' ? 270 : project.aspectRatio === '1:1' ? 320 : 426;
  const height =
    project.aspectRatio === '9:16' ? 480 : project.aspectRatio === '1:1' ? 320 : 240;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderReelFrame(
      ctx,
      project,
      Math.min(900, (project.scenes[0]?.durationMs ?? 1200) * 0.45),
      { width, height },
      cache,
      { isExport: true, showSafeZones: false },
    );
  }, [project, cache, width, height]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className={`h-full w-full object-cover ${className}`}
      aria-label={`Vista previa de ${project.title}`}
    />
  );
}
