import type { Dimensions, KenBurnsMode, ReelProject, ReelScene } from '../types/reel';
import { getActiveWordIndex } from './subtitles';
import { getActiveSceneAt, getTotalDurationMs } from './timeline';

export interface MediaCache {
  images: Map<string, HTMLImageElement>;
  videos: Map<string, HTMLVideoElement>;
}

export function createMediaCache(): MediaCache {
  return {
    images: new Map(),
    videos: new Map(),
  };
}

export function ensureImageLoaded(cache: MediaCache, url: string): HTMLImageElement | null {
  const existing = cache.images.get(url);
  if (existing) {
    return existing.complete && existing.naturalWidth > 0 ? existing : null;
  }
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  cache.images.set(url, img);
  return null;
}

export function loadImageAsync(cache: MediaCache, url: string): Promise<HTMLImageElement | null> {
  const existing = cache.images.get(url);
  if (existing && existing.complete && existing.naturalWidth > 0) {
    return Promise.resolve(existing);
  }
  return new Promise((resolve) => {
    const img = existing ?? new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    if (!existing) {
      cache.images.set(url, img);
      img.src = url;
    }
  });
}

export function ensureVideoLoaded(cache: MediaCache, url: string): HTMLVideoElement | null {
  const existing = cache.videos.get(url);
  if (existing) {
    return existing.readyState >= 2 ? existing : null;
  }
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.muted = true;
  video.playsInline = true;
  video.loop = true;
  video.src = url;
  video.load();
  cache.videos.set(url, video);
  return null;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
}

function easeOutBack(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
    }
  }
  lines.push(current);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, radius);
  } else {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
  }
  ctx.closePath();
}

export interface KenBurnsTransform {
  dx: number;
  dy: number;
  drawW: number;
  drawH: number;
  scaleFactor: number;
}

/**
 * Pure helper computing uniform aspect-preserving Ken Burns geometry.
 * Clamps horizontal pan strictly inside bleed bounds so cover frames never reveal black borders,
 * and biases vertical crop slightly upward (0.28) to keep band members' heads framed.
 */
export function computeKenBurnsTransform(
  naturalW: number,
  naturalH: number,
  width: number,
  height: number,
  fit: 'cover' | 'contain',
  enabled: boolean,
  mode: KenBurnsMode = 'zoom-in',
  progress = 0,
): KenBurnsTransform {
  const p = Math.max(0, Math.min(1, progress));
  // Smooth ease-in-out cosine curve for organic camera feel
  const eased = 0.5 - Math.cos(p * Math.PI) / 2;

  const mediaRatio = naturalW / Math.max(1, naturalH);
  const canvasRatio = width / Math.max(1, height);
  let baseW = width;
  let baseH = height;

  if (fit === 'cover') {
    if (mediaRatio > canvasRatio) {
      baseH = height;
      baseW = height * mediaRatio;
    } else {
      baseW = width;
      baseH = width / mediaRatio;
    }
  } else {
    if (mediaRatio > canvasRatio) {
      baseW = width;
      baseH = width / mediaRatio;
    } else {
      baseH = height;
      baseW = height * mediaRatio;
    }
  }

  let scaleFactor = 1;
  let panFactorX = 0; // -1..+1 fraction of available horizontal bleed

  if (enabled) {
    if (mode === 'zoom-in') {
      scaleFactor = 1 + eased * 0.09;
    } else if (mode === 'zoom-out') {
      scaleFactor = 1.09 - eased * 0.09;
    } else if (mode === 'pan-left') {
      scaleFactor = 1.1;
      panFactorX = 1 - eased * 2;
    } else if (mode === 'pan-right') {
      scaleFactor = 1.1;
      panFactorX = -1 + eased * 2;
    }
  }

  const drawW = baseW * scaleFactor;
  const drawH = baseH * scaleFactor;
  const maxPanX = Math.max(0, (drawW - width) / 2);
  const rawPanX = fit === 'cover' ? panFactorX * maxPanX : 0;
  const dx = (width - drawW) / 2 + Math.max(-maxPanX, Math.min(maxPanX, rawPanX));
  const dy = fit === 'cover' && drawH > height ? (height - drawH) * 0.28 : (height - drawH) / 2;

  return { dx, dy, drawW, drawH, scaleFactor };
}

function drawMediaCover(
  ctx: CanvasRenderingContext2D,
  media: HTMLImageElement | HTMLVideoElement,
  naturalW: number,
  naturalH: number,
  width: number,
  height: number,
  fit: 'cover' | 'contain',
  kenBurns: boolean,
  kenBurnsMode: KenBurnsMode,
  progress: number,
): void {
  const { dx, dy, drawW, drawH } = computeKenBurnsTransform(
    naturalW,
    naturalH,
    width,
    height,
    fit,
    kenBurns,
    kenBurnsMode,
    progress,
  );
  ctx.drawImage(media, dx, dy, drawW, drawH);
}

function drawSceneBackground(
  ctx: CanvasRenderingContext2D,
  scene: ReelScene,
  width: number,
  height: number,
  progress: number,
  cache: MediaCache,
  videoSyncMs?: number,
): void {
  const { background } = scene;
  const kenBurnsMode: KenBurnsMode = background.kenBurnsMode ?? 'zoom-in';

  // Base gradient / solid layer
  if (background.kind === 'solid') {
    ctx.fillStyle = background.primaryColor;
    ctx.fillRect(0, 0, width, height);
  } else {
    const rad = ((background.angle - 90) * Math.PI) / 180;
    const x1 = width / 2 - Math.cos(rad) * width * 0.7;
    const y1 = height / 2 - Math.sin(rad) * height * 0.7;
    const x2 = width / 2 + Math.cos(rad) * width * 0.7;
    const y2 = height / 2 + Math.sin(rad) * height * 0.7;
    const grad = ctx.createLinearGradient(x1, y1, x2, y2);
    grad.addColorStop(0, background.primaryColor);
    grad.addColorStop(1, background.secondaryColor);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);
  }

  // Soft ambient glowing orbs for studio polish
  if (background.showPattern && background.kind !== 'image' && background.kind !== 'video') {
    const orbX = width * (0.28 + Math.sin(progress * Math.PI * 1.5) * 0.14);
    const orbY = height * (0.24 + Math.cos(progress * Math.PI) * 0.08);
    const radGrad = ctx.createRadialGradient(orbX, orbY, 10, orbX, orbY, width * 0.65);
    radGrad.addColorStop(0, `${scene.style.accentColor}45`);
    radGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = radGrad;
    ctx.fillRect(0, 0, width, height);

    const orb2X = width * (0.78 - Math.sin(progress * Math.PI) * 0.1);
    const orb2Y = height * 0.78;
    const radGrad2 = ctx.createRadialGradient(orb2X, orb2Y, 10, orb2X, orb2Y, width * 0.58);
    radGrad2.addColorStop(0, `${background.secondaryColor}55`);
    radGrad2.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = radGrad2;
    ctx.fillRect(0, 0, width, height);

    // Subtle dot grid
    ctx.save();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.065)';
    const gap = Math.max(28, Math.round(Math.min(width, height) / 18));
    const dotSize = Math.max(1.5, Math.min(width, height) * 0.0022);
    for (let x = gap / 2; x < width; x += gap) {
      for (let y = gap / 2; y < height; y += gap) {
        ctx.fillRect(x, y, dotSize, dotSize);
      }
    }
    ctx.restore();
  }

  // Uploaded image
  if (background.kind === 'image' && background.mediaUrl) {
    const img = ensureImageLoaded(cache, background.mediaUrl);
    if (img) {
      ctx.save();
      if (background.blur > 0) {
        ctx.filter = `blur(${background.blur}px)`;
      }
      drawMediaCover(
        ctx,
        img,
        img.naturalWidth,
        img.naturalHeight,
        width,
        height,
        background.fit,
        background.kenBurns,
        kenBurnsMode,
        progress,
      );
      ctx.restore();
    }
  }

  // Uploaded video
  if (background.kind === 'video' && background.mediaUrl) {
    const video = ensureVideoLoaded(cache, background.mediaUrl);
    if (video) {
      if (typeof videoSyncMs === 'number' && Number.isFinite(video.duration) && video.duration > 0) {
        const targetTime = (videoSyncMs / 1000) % video.duration;
        if (Math.abs(video.currentTime - targetTime) > 0.25) {
          try {
            video.currentTime = targetTime;
          } catch {
            // Seeking before metadata
          }
        }
      }
      ctx.save();
      if (background.blur > 0) {
        ctx.filter = `blur(${background.blur}px)`;
      }
      drawMediaCover(
        ctx,
        video,
        video.videoWidth || 1080,
        video.videoHeight || 1920,
        width,
        height,
        background.fit,
        background.kenBurns,
        kenBurnsMode,
        progress,
      );
      ctx.restore();
    }
  }

  // Dark scrim overlay for crisp text legibility
  if (background.overlayOpacity > 0) {
    ctx.fillStyle = `rgba(9, 9, 11, ${background.overlayOpacity})`;
    ctx.fillRect(0, 0, width, height);
  }

  // Subtle bottom vignette
  const vignette = ctx.createLinearGradient(0, height * 0.55, 0, height);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,0.48)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, width, height);
}

function drawSceneContent(
  ctx: CanvasRenderingContext2D,
  scene: ReelScene,
  width: number,
  height: number,
  localTimeMs: number,
  progress: number,
): void {
  const { style } = scene;
  const minDim = Math.min(width, height);
  const padX = Math.round(width * 0.09);
  const maxTextWidth = width - padX * 2;
  const isVertical = height > width;

  // Text entry animation (first 420ms)
  const animT = Math.max(0, Math.min(1, localTimeMs / 420));
  let alpha = 1;
  let offsetY = 0;
  let textScale = 1;

  if (style.animation === 'fade') {
    alpha = easeOutCubic(animT);
  } else if (style.animation === 'slide') {
    alpha = easeOutCubic(animT);
    offsetY = (1 - easeOutCubic(animT)) * minDim * 0.045;
  } else if (style.animation === 'pop') {
    alpha = Math.min(1, animT * 1.4);
    textScale = 0.88 + easeOutBack(animT) * 0.12;
  }

  const headlineBaseSize = Math.round(minDim * (isVertical ? 0.088 : 0.072) * style.fontSizeScale);
  const captionBaseSize = Math.round(minDim * (isVertical ? 0.045 : 0.039) * style.fontSizeScale);
  const badgeFontSize = Math.round(minDim * 0.028);
  const ctaFontSize = Math.round(minDim * 0.035);

  const visibleHeadline =
    style.animation === 'typewriter'
      ? scene.headline.slice(0, Math.max(1, Math.ceil(scene.headline.length * Math.min(1, progress * 2.2))))
      : scene.headline;

  // Measure lines
  ctx.font = `800 ${headlineBaseSize}px "Space Grotesk", "Inter", system-ui, sans-serif`;
  const headlineLines = visibleHeadline.trim() ? wrapText(ctx, visibleHeadline, maxTextWidth) : [];
  const headlineLineHeight = headlineBaseSize * 1.12;

  ctx.font = `600 ${captionBaseSize}px "Inter", system-ui, sans-serif`;
  const captionLines = scene.caption.trim() ? wrapText(ctx, scene.caption, maxTextWidth * 0.92) : [];
  const captionLineHeight = captionBaseSize * 1.38;

  const badgeHeight = scene.badge.trim() ? badgeFontSize * 2.1 : 0;
  const ctaHeight = scene.cta.trim() ? ctaFontSize * 2.5 : 0;
  const gapSmall = minDim * 0.032;
  const gapMed = minDim * 0.045;

  const totalBlockHeight =
    (badgeHeight > 0 ? badgeHeight + gapSmall : 0) +
    headlineLines.length * headlineLineHeight +
    (captionLines.length > 0 ? gapSmall + captionLines.length * captionLineHeight : 0) +
    (ctaHeight > 0 ? gapMed + ctaHeight : 0);

  const anchorX =
    style.align === 'left' ? padX : style.align === 'right' ? width - padX : width / 2;
  let cursorY = height * style.verticalPosition - totalBlockHeight / 2 + offsetY;

  ctx.save();
  ctx.globalAlpha *= alpha;
  if (textScale !== 1) {
    const centerY = height * style.verticalPosition;
    ctx.translate(width / 2, centerY);
    ctx.scale(textScale, textScale);
    ctx.translate(-width / 2, -centerY);
  }
  ctx.textAlign = style.align;
  ctx.textBaseline = 'middle';

  // Badge / eyebrow
  if (scene.badge.trim()) {
    ctx.font = `700 ${badgeFontSize}px "Inter", system-ui, sans-serif`;
    const badgeLabel = scene.badge.trim().toUpperCase();
    const bw = ctx.measureText(badgeLabel).width + badgeFontSize * 1.6;
    const bh = badgeHeight;
    const bx =
      style.align === 'left'
        ? anchorX
        : style.align === 'right'
          ? anchorX - bw
          : anchorX - bw / 2;

    ctx.fillStyle = `${style.accentColor}28`;
    drawRoundedRect(ctx, bx, cursorY, bw, bh, bh / 2);
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, minDim * 0.0025);
    ctx.strokeStyle = `${style.accentColor}bb`;
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.fillText(badgeLabel, bx + bw / 2, cursorY + bh / 2 + 1);
    ctx.textAlign = style.align;
    cursorY += bh + gapSmall;
  }

  // Headline
  if (headlineLines.length > 0) {
    ctx.font = `800 ${headlineBaseSize}px "Space Grotesk", "Inter", system-ui, sans-serif`;
    if (style.captionPreset === 'neon') {
      ctx.shadowColor = style.accentColor;
      ctx.shadowBlur = minDim * 0.04;
    } else if (style.captionPreset === 'editorial') {
      ctx.shadowColor = 'rgba(0,0,0,0.45)';
      ctx.shadowBlur = minDim * 0.025;
      ctx.shadowOffsetY = minDim * 0.006;
    } else {
      ctx.shadowColor = 'rgba(0,0,0,0.6)';
      ctx.shadowBlur = minDim * 0.02;
      ctx.shadowOffsetY = minDim * 0.008;
    }

    // Editorial accent bar
    if (style.captionPreset === 'editorial' && headlineLines.length > 0) {
      const barW = minDim * 0.14;
      const barH = Math.max(4, minDim * 0.009);
      const barX =
        style.align === 'left' ? anchorX : style.align === 'right' ? anchorX - barW : anchorX - barW / 2;
      ctx.fillStyle = style.accentColor;
      drawRoundedRect(ctx, barX, cursorY - barH * 2.1, barW, barH, barH / 2);
      ctx.fill();
    }

    ctx.fillStyle = style.textColor;
    headlineLines.forEach((line) => {
      const lineY = cursorY + headlineLineHeight / 2;
      if (style.captionPreset === 'classic') {
        ctx.lineWidth = Math.max(3, headlineBaseSize * 0.07);
        ctx.strokeStyle = 'rgba(9, 9, 11, 0.85)';
        ctx.strokeText(line, anchorX, lineY);
      }
      ctx.fillText(line, anchorX, lineY);
      cursorY += headlineLineHeight;
    });
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    cursorY += gapSmall;
  }

  // Caption with style presets
  if (captionLines.length > 0) {
    ctx.font = `600 ${captionBaseSize}px "Inter", system-ui, sans-serif`;

    if (style.captionPreset === 'pill') {
      const padH = captionBaseSize * 0.85;
      const padV = captionBaseSize * 0.52;
      const maxLineW = Math.max(...captionLines.map((l) => ctx.measureText(l).width));
      const boxW = Math.min(width - padX, maxLineW + padH * 2);
      const boxH = captionLines.length * captionLineHeight + padV * 1.4;
      const boxX =
        style.align === 'left'
          ? anchorX - padH * 0.2
          : style.align === 'right'
            ? anchorX - boxW + padH * 0.2
            : anchorX - boxW / 2;

      ctx.fillStyle = 'rgba(9, 9, 11, 0.68)';
      drawRoundedRect(ctx, boxX, cursorY - padV * 0.7, boxW, boxH, minDim * 0.032);
      ctx.fill();
      ctx.lineWidth = Math.max(1.5, minDim * 0.0022);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.stroke();
    }

    if (style.captionPreset === 'karaoke') {
      const allWords = scene.caption.trim().split(/\s+/).filter(Boolean);
      const activeWordIdx = getActiveWordIndex(scene.caption, progress);
      let globalWordCounter = 0;

      captionLines.forEach((line) => {
        const words = line.split(/\s+/).filter(Boolean);
        const spaceW = ctx.measureText(' ').width;
        const totalLineW =
          words.reduce((acc, w) => acc + ctx.measureText(w).width, 0) +
          Math.max(0, words.length - 1) * spaceW;

        let wordX =
          style.align === 'left'
            ? anchorX
            : style.align === 'right'
              ? anchorX - totalLineW
              : anchorX - totalLineW / 2;
        const lineY = cursorY + captionLineHeight / 2;

        ctx.textAlign = 'left';
        words.forEach((word) => {
          const wWidth = ctx.measureText(word).width;
          const isCurrent = globalWordCounter === activeWordIdx && allWords.length > 0;
          if (isCurrent) {
            ctx.fillStyle = style.accentColor;
            drawRoundedRect(
              ctx,
              wordX - captionBaseSize * 0.18,
              lineY - captionBaseSize * 0.68,
              wWidth + captionBaseSize * 0.36,
              captionBaseSize * 1.32,
              captionBaseSize * 0.25,
            );
            ctx.fill();
            ctx.fillStyle = '#09090b';
          } else {
            ctx.fillStyle = 'rgba(255,255,255,0.92)';
            ctx.shadowColor = 'rgba(0,0,0,0.6)';
            ctx.shadowBlur = 10;
          }
          ctx.fillText(word, wordX, lineY);
          ctx.shadowBlur = 0;
          wordX += wWidth + spaceW;
          globalWordCounter += 1;
        });
        cursorY += captionLineHeight;
      });
      ctx.textAlign = style.align;
    } else {
      ctx.fillStyle =
        style.captionPreset === 'neon' ? '#f8fafc' : 'rgba(255, 255, 255, 0.92)';
      captionLines.forEach((line) => {
        const lineY = cursorY + captionLineHeight / 2;
        if (style.captionPreset === 'classic') {
          ctx.lineWidth = Math.max(3, captionBaseSize * 0.11);
          ctx.lineJoin = 'round';
          ctx.strokeStyle = 'rgba(9, 9, 11, 0.9)';
          ctx.strokeText(line, anchorX, lineY);
        }
        ctx.shadowColor = style.captionPreset === 'neon' ? style.accentColor : 'rgba(0,0,0,0.65)';
        ctx.shadowBlur = style.captionPreset === 'neon' ? minDim * 0.025 : minDim * 0.016;
        ctx.fillText(line, anchorX, lineY);
        ctx.shadowBlur = 0;
        cursorY += captionLineHeight;
      });
    }
  }

  // CTA button
  if (scene.cta.trim()) {
    cursorY += gapMed;
    const label = scene.cta.trim();
    ctx.font = `800 ${ctaFontSize}px "Inter", system-ui, sans-serif`;
    const bw = ctx.measureText(label).width + ctaFontSize * 2.2;
    const bh = ctaHeight;
    const bx =
      style.align === 'left'
        ? anchorX
        : style.align === 'right'
          ? anchorX - bw
          : anchorX - bw / 2;

    const pulse = 1 + Math.sin(progress * Math.PI * 4) * 0.022;
    ctx.save();
    ctx.translate(bx + bw / 2, cursorY + bh / 2);
    ctx.scale(pulse, pulse);
    ctx.fillStyle = style.accentColor;
    ctx.shadowColor = `${style.accentColor}88`;
    ctx.shadowBlur = minDim * 0.04;
    drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#09090b';
    ctx.textAlign = 'center';
    ctx.fillText(label, 0, 1);
    ctx.restore();
  }

  ctx.restore();
}

function drawSafeZonesOverlay(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.55)';
  ctx.fillStyle = 'rgba(251, 191, 36, 0.08)';
  ctx.lineWidth = Math.max(1.5, width * 0.003);
  ctx.setLineDash([10, 8]);

  const top = height * 0.13;
  const bottom = height * 0.82;
  const rightMargin = width * 0.83;

  // Top & bottom unsafe zones
  ctx.fillRect(0, 0, width, top);
  ctx.fillRect(0, bottom, width, height - bottom);
  // Right icons column
  ctx.fillRect(rightMargin, top, width - rightMargin, bottom - top);

  ctx.strokeRect(width * 0.06, top, rightMargin - width * 0.06, bottom - top);
  ctx.setLineDash([]);

  ctx.fillStyle = 'rgba(251, 191, 36, 0.9)';
  ctx.font = `600 ${Math.round(Math.min(width, height) * 0.024)}px "Inter", system-ui, sans-serif`;
  ctx.textAlign = 'left';
  ctx.fillText('Zona segura Reels / TikTok', width * 0.08, top + Math.min(width, height) * 0.04);
  ctx.restore();
}

export interface RenderFrameOptions {
  showSafeZones?: boolean;
  isExport?: boolean;
  /** When false, suppresses all text/captions/badges/CTAs to render a clean visual reel. */
  includeSubtitles?: boolean;
}

export function renderReelFrame(
  ctx: CanvasRenderingContext2D,
  project: ReelProject,
  timeMs: number,
  dimensions: Dimensions,
  cache: MediaCache,
  options: RenderFrameOptions = {},
): void {
  const { width, height } = dimensions;
  const drawText = options.includeSubtitles !== false;
  ctx.clearRect(0, 0, width, height);

  const snapshot = getActiveSceneAt(project.scenes, timeMs);
  if (!snapshot) return;

  const { scene, localTimeMs, progress, previousScene } = snapshot;
  const totalMs = Math.max(1, getTotalDurationMs(project.scenes));
  const transitionMs = 360;
  const inTransition = previousScene && scene.transitionIn !== 'none' && localTimeMs < transitionMs;
  const t = inTransition ? easeOutCubic(localTimeMs / transitionMs) : 1;

  if (inTransition && previousScene) {
    // Draw outgoing scene behind
    drawSceneBackground(ctx, previousScene, width, height, 1, cache);
    if (scene.transitionIn === 'fade') {
      if (drawText) drawSceneContent(ctx, previousScene, width, height, previousScene.durationMs, 1);
      ctx.save();
      ctx.globalAlpha = t;
      drawSceneBackground(ctx, scene, width, height, progress, cache, localTimeMs);
      if (drawText) drawSceneContent(ctx, scene, width, height, localTimeMs, progress);
      ctx.restore();
    } else if (scene.transitionIn === 'slide-left') {
      ctx.save();
      ctx.translate(-width * t * 0.35, 0);
      if (drawText) drawSceneContent(ctx, previousScene, width, height, previousScene.durationMs, 1);
      ctx.restore();
      ctx.save();
      ctx.translate(width * (1 - t), 0);
      drawSceneBackground(ctx, scene, width, height, progress, cache, localTimeMs);
      if (drawText) drawSceneContent(ctx, scene, width, height, localTimeMs, progress);
      ctx.restore();
    } else if (scene.transitionIn === 'slide-up') {
      ctx.save();
      ctx.translate(0, height * (1 - t));
      drawSceneBackground(ctx, scene, width, height, progress, cache, localTimeMs);
      if (drawText) drawSceneContent(ctx, scene, width, height, localTimeMs, progress);
      ctx.restore();
    } else if (scene.transitionIn === 'zoom') {
      ctx.save();
      ctx.globalAlpha = t;
      const scale = 1.16 - t * 0.16;
      ctx.translate(width / 2, height / 2);
      ctx.scale(scale, scale);
      ctx.translate(-width / 2, -height / 2);
      drawSceneBackground(ctx, scene, width, height, progress, cache, localTimeMs);
      if (drawText) drawSceneContent(ctx, scene, width, height, localTimeMs, progress);
      ctx.restore();
    }
  } else {
    drawSceneBackground(ctx, scene, width, height, progress, cache, localTimeMs);
    if (drawText) drawSceneContent(ctx, scene, width, height, localTimeMs, progress);
  }

  // Top progress bar
  if (project.settings.showProgressBar) {
    const barH = Math.max(4, Math.round(height * 0.0055));
    const overall = Math.max(0, Math.min(1, timeMs / totalMs));
    ctx.fillStyle = 'rgba(255,255,255,0.2)';
    ctx.fillRect(0, 0, width, barH);
    const pg = ctx.createLinearGradient(0, 0, width, 0);
    pg.addColorStop(0, '#8b5cf6');
    pg.addColorStop(0.55, '#d946ef');
    pg.addColorStop(1, '#f43f5e');
    ctx.fillStyle = pg;
    ctx.fillRect(0, 0, width * overall, barH);
  }

  // Brand handle watermark
  if (project.settings.showWatermark && project.settings.brandHandle.trim()) {
    const fontSize = Math.max(16, Math.round(Math.min(width, height) * 0.026));
    ctx.save();
    ctx.font = `600 ${fontSize}px "Inter", system-ui, sans-serif`;
    ctx.fillStyle = 'rgba(255,255,255,0.68)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 8;
    ctx.fillText(project.settings.brandHandle.trim(), width / 2, height * 0.94);
    ctx.restore();
  }

  // Preview-only safe zones
  if (!options.isExport && (options.showSafeZones ?? project.settings.showSafeZones)) {
    drawSafeZonesOverlay(ctx, width, height);
  }
}

/**
 * Renders a crisp high-resolution cover PNG frame (e.g. 1080×1920 for 9:16 Reels).
 */
export async function renderCoverPngBlob(
  project: ReelProject,
  dimensions: Dimensions,
  timeMs = 450,
  includeSubtitles = true,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo generar la portada en el navegador.');
  }
  const cache = createMediaCache();
  await Promise.all(
    project.scenes
      .filter((s) => s.background.kind === 'image' && s.background.mediaUrl)
      .map((s) => loadImageAsync(cache, s.background.mediaUrl!)),
  );
  const totalMs = Math.max(100, getTotalDurationMs(project.scenes));
  const safeTimeMs = Math.max(0, Math.min(totalMs - 50, timeMs));
  renderReelFrame(ctx, project, safeTimeMs, dimensions, cache, {
    isExport: true,
    showSafeZones: false,
    includeSubtitles,
  });
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo codificar la portada PNG.'));
      },
      'image/png',
      1,
    );
  });
}
