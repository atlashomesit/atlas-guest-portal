/**
 * PERF-113: Client-side browser image compression helper using Canvas.toBlob.
 * Resizes oversized camera photos (> maxDimension) and compresses images > 400 KB
 * before upload on slow mobile data, while passing through PDFs and small files unchanged.
 */

export const DEFAULT_MAX_DIMENSION = 2048;
export const ID_MAX_DIMENSION = 1600;
export const DEFAULT_MIN_BYTES_TO_COMPRESS = 400 * 1024;
export const DEFAULT_JPEG_QUALITY = 0.85;

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|heic|heif)$/i;

export interface CompressImageOptions {
  /** Maximum width or height in pixels (default: 2048; use 1600 for IDs). */
  maxDimension?: number;
  /** JPEG output quality 0..1 (default: 0.85). */
  quality?: number;
  /** Skip re-encoding images strictly smaller than this byte threshold (default: 400 KB). */
  minBytes?: number;
  /** Force conversion even when below minBytes (e.g. HEIC -> JPEG). */
  forceConvert?: boolean;
  /** When true, rethrow decode/canvas errors instead of falling back to the original file. */
  throwOnError?: boolean;
}

export function isCompressibleImage(file: { name: string; type: string }): boolean {
  const mime = (file.type || "").toLowerCase();
  if (mime === "application/pdf" || /\.pdf$/i.test(file.name)) return false;
  return mime.startsWith("image/") || IMAGE_EXT_RE.test(file.name);
}

export function scaleDimensions(
  width: number,
  height: number,
  maxDimension = DEFAULT_MAX_DIMENSION
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxDimension || longest <= 0) return { width, height };
  const ratio = maxDimension / longest;
  return {
    width: Math.round(width * ratio),
    height: Math.round(height * ratio),
  };
}

async function decodeImageSource(
  file: File
): Promise<{ source: CanvasImageSource; width: number; height: number }> {
  if (typeof createImageBitmap === "function") {
    const bmp = await createImageBitmap(file);
    return { source: bmp, width: bmp.width, height: bmp.height };
  }
  // jsdom has no image decoder for blob: URLs, so Image.onload/onerror never fire.
  if (typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)) {
    throw new Error("decode unavailable");
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => reject(new Error("decode timeout")), 5000);
      el.onload = () => {
        clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        clearTimeout(timer);
        reject(new Error("decode failed"));
      };
      el.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * Resizes and compresses an image file in the browser via Canvas.toBlob.
 * - Non-image files (e.g. PDFs) are returned unchanged.
 * - Small images (< minBytes, default 400 KB) are returned unchanged unless forceConvert is set.
 * - On canvas/decode failure, falls back to returning the original file (unless throwOnError is set).
 */
export async function compressImageFile(
  file: File,
  options: CompressImageOptions = {}
): Promise<File> {
  const {
    maxDimension = DEFAULT_MAX_DIMENSION,
    quality = DEFAULT_JPEG_QUALITY,
    minBytes = DEFAULT_MIN_BYTES_TO_COMPRESS,
    forceConvert = false,
    throwOnError = false,
  } = options;

  if (!isCompressibleImage(file)) {
    return file;
  }

  if (!forceConvert && file.size < minBytes) {
    return file;
  }

  try {
    const { source, width, height } = await decodeImageSource(file);
    const dims = scaleDimensions(width, height, maxDimension);
    const canvas = document.createElement("canvas");
    canvas.width = dims.width;
    canvas.height = dims.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas context");
    ctx.drawImage(source, 0, 0, dims.width, dims.height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", quality)
    );
    if (!blob) throw new Error("canvas encode failed");

    // Keep original if it is already smaller and no format conversion was forced.
    if (!forceConvert && blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, "");
    return new File([blob], `${baseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    });
  } catch (err) {
    if (throwOnError) throw err;
    return file;
  }
}
