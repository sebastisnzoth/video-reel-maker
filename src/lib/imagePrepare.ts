export interface PreparedImage {
  dataUrl: string;
  width: number | null;
  height: number | null;
  approxBytes: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('No se pudo leer la imagen seleccionada.'));
    reader.readAsDataURL(file);
  });
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64Len = dataUrl.length - commaIdx - 1;
  return Math.round((base64Len * 3) / 4);
}

/**
 * Resizes and compresses a local photo to JPEG <= maxDimension so it stays well under
 * Vercel's 4.5 MB serverless body limit while keeping crisp quality for Agnes Video 2.5.
 * Falls back cleanly to raw Data URL in non-canvas environments.
 */
export async function prepareImageForAgnes(
  file: File,
  maxDimension = 1280,
  quality = 0.85,
): Promise<PreparedImage> {
  const rawDataUrl = await readFileAsDataUrl(file);

  if (typeof Image === 'undefined' || typeof document === 'undefined') {
    return {
      dataUrl: rawDataUrl,
      width: null,
      height: null,
      approxBytes: file.size || estimateDataUrlBytes(rawDataUrl),
    };
  }

  return new Promise<PreparedImage>((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => {
      resolve({
        dataUrl: rawDataUrl,
        width: null,
        height: null,
        approxBytes: file.size || estimateDataUrlBytes(rawDataUrl),
      });
    }, 2500);

    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const natW = img.naturalWidth || img.width;
        const natH = img.naturalHeight || img.height;
        if (!natW || !natH) {
          resolve({
            dataUrl: rawDataUrl,
            width: null,
            height: null,
            approxBytes: estimateDataUrlBytes(rawDataUrl),
          });
          return;
        }

        // Keep dimensions within Agnes bounds (256–maxDimension) preserving aspect ratio
        let targetW = natW;
        let targetH = natH;
        const maxSide = Math.max(natW, natH);
        const minSide = Math.min(natW, natH);

        if (maxSide > maxDimension) {
          const ratio = maxDimension / maxSide;
          targetW = Math.round(natW * ratio);
          targetH = Math.round(natH * ratio);
        } else if (minSide < 256) {
          const ratio = 256 / Math.max(1, minSide);
          targetW = Math.min(maxDimension, Math.round(natW * ratio));
          targetH = Math.min(maxDimension, Math.round(natH * ratio));
        }

        // Align to multiples of 16 for clean video encoding
        targetW = Math.max(256, Math.round(targetW / 16) * 16);
        targetH = Math.max(256, Math.round(targetH / 16) * 16);

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({
            dataUrl: rawDataUrl,
            width: natW,
            height: natH,
            approxBytes: estimateDataUrlBytes(rawDataUrl),
          });
          return;
        }

        ctx.drawImage(img, 0, 0, targetW, targetH);
        let finalW = targetW;
        let finalH = targetH;
        let compressed = canvas.toDataURL('image/jpeg', quality);
        if (!compressed || !compressed.startsWith('data:image/')) {
          resolve({
            dataUrl: rawDataUrl,
            width: natW,
            height: natH,
            approxBytes: estimateDataUrlBytes(rawDataUrl),
          });
          return;
        }

        // Second-pass downscale if JPEG is still large so Base64 stays below Vercel's 4.5 MB cap
        if (estimateDataUrlBytes(compressed) > 2.4 * 1024 * 1024) {
          const maxRetry = 1024;
          const retryRatio = Math.min(1, maxRetry / Math.max(finalW, finalH));
          finalW = Math.max(256, Math.round((finalW * retryRatio) / 16) * 16);
          finalH = Math.max(256, Math.round((finalH * retryRatio) / 16) * 16);
          canvas.width = finalW;
          canvas.height = finalH;
          const retryCtx = canvas.getContext('2d');
          if (retryCtx) {
            retryCtx.drawImage(img, 0, 0, finalW, finalH);
            const smaller = canvas.toDataURL('image/jpeg', 0.72);
            if (smaller && smaller.startsWith('data:image/')) {
              compressed = smaller;
            }
          }
        }

        resolve({
          dataUrl: compressed,
          width: finalW,
          height: finalH,
          approxBytes: estimateDataUrlBytes(compressed),
        });
      } catch {
        resolve({
          dataUrl: rawDataUrl,
          width: null,
          height: null,
          approxBytes: estimateDataUrlBytes(rawDataUrl),
        });
      }
    };

    img.onerror = () => {
      window.clearTimeout(timer);
      resolve({
        dataUrl: rawDataUrl,
        width: null,
        height: null,
        approxBytes: file.size || estimateDataUrlBytes(rawDataUrl),
      });
    };

    img.src = rawDataUrl;
  });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
