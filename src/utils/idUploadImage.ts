import {
  compressImageFile,
  DEFAULT_JPEG_QUALITY,
  DEFAULT_MIN_BYTES_TO_COMPRESS,
  ID_MAX_DIMENSION,
  scaleDimensions,
} from "./imageCompress";

export const ID_MAX_BYTES = 5 * 1024 * 1024;
export const ID_MAX_EDGE = ID_MAX_DIMENSION;
export const ID_JPEG_QUALITY = DEFAULT_JPEG_QUALITY;

export const ID_MSG_UNSUPPORTED_TYPE = "Invalid file type. Please upload a JPG, PNG, WebP, HEIC or PDF file.";
export const ID_MSG_HEIC_FAIL = "This photo format isn't supported. Please take a new photo or choose a JPG/PNG.";
export const ID_MSG_TOO_LARGE = "File size exceeds 5 MB limit. This photo is too large — retake it or choose a smaller one.";

const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "image/heic",
  "image/heif",
]);
const ALLOWED_EXT = /\.(jpe?g|png|webp|pdf|heic|heif)$/i;

export function isAllowedIdFile(file: { name: string; type: string }): boolean {
  const mime = (file.type || "").trim().toLowerCase();
  const name = (file.name || "").trim();
  const hasExt = /\.[a-z0-9]+$/i.test(name);
  if (mime && !ALLOWED_MIME.has(mime)) return false;
  if (hasExt && !ALLOWED_EXT.test(name)) return false;
  return Boolean(mime || hasExt);
}

export function isHeicFile(file: { name: string; type: string }): boolean {
  return /^image\/hei[cf]$/i.test(file.type || "") || /\.(heic|heif)$/i.test(file.name);
}

export function isPdfFile(file: { name: string; type: string }): boolean {
  return file.type === "application/pdf" || /\.pdf$/i.test(file.name);
}

export function scaleToFit(width: number, height: number, maxEdge = ID_MAX_EDGE) {
  return scaleDimensions(width, height, maxEdge);
}

export type PrepareIdResult = { ok: true; file: File } | { ok: false; error: string };

/**
 * Validates an ID upload and, for images >= 400 KB (or HEIC), resizes/recompresses to JPEG via canvas.
 * PDFs and small images (< 400 KB) are returned untouched.
 */
export async function prepareIdFile(file: File): Promise<PrepareIdResult> {
  if (!isAllowedIdFile(file)) return { ok: false, error: ID_MSG_UNSUPPORTED_TYPE };

  if (isPdfFile(file)) {
    return file.size > ID_MAX_BYTES ? { ok: false, error: ID_MSG_TOO_LARGE } : { ok: true, file };
  }

  const heic = isHeicFile(file);
  let out: File = file;
  try {
    out = await compressImageFile(file, {
      maxDimension: ID_MAX_EDGE,
      quality: ID_JPEG_QUALITY,
      minBytes: DEFAULT_MIN_BYTES_TO_COMPRESS,
      forceConvert: heic,
      throwOnError: heic,
    });
  } catch {
    if (heic) return { ok: false, error: ID_MSG_HEIC_FAIL };
  }

  if (out.size > ID_MAX_BYTES) return { ok: false, error: ID_MSG_TOO_LARGE };
  return { ok: true, file: out };
}
