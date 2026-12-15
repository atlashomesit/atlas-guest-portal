import { buildApiUrl, getApiHeaders } from "../../api/client";
import { translate } from "@/i18n/i18n";
import type { IdScanDocumentType, IdScanResult } from "./idScanTypes";
import { serverReason } from "@/utils/serverReason";

export const MAX_ID_IMAGE_BYTES = 10 * 1024 * 1024;
const SKIP_DOWNSCALE_BYTES = 800 * 1024;
export const SCAN_MAX_EDGE_PX = 2000;
const SCAN_JPEG_QUALITY = 0.85;
const DECODE_TIMEOUT_MS = 4000;

export type IdScanHint = "auto" | Exclude<IdScanDocumentType, "unknown">;

export class IdScanUnavailableError extends Error {
  readonly reason: "unavailable" | "rate_limited" | "network";
  constructor(reason: "unavailable" | "rate_limited" | "network", message: string) {
    super(message);
    this.name = "IdScanUnavailableError";
    this.reason = reason;
  }
}

export class IdScanRejectedError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "IdScanRejectedError";
    this.code = code;
  }
}

const tooLargeMessage = (): string => translate('sweep.photoTooLarge');

function isCanceled(err: unknown): boolean {
  const e = err as { code?: string; name?: string } | null;
  return e?.code === "ERR_CANCELED" || e?.name === "CanceledError" || e?.name === "AbortError";
}

async function downscaleToJpeg(file: File, maxEdge: number, quality: number): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  const probe = document.createElement("canvas");
  let probeCtx: CanvasRenderingContext2D | null;
  try {
    probeCtx = probe.getContext("2d");
  } catch {
    probeCtx = null;
  }
  if (!probeCtx) return null;

  let source: CanvasImageSource | null = null;
  let width = 0;
  let height = 0;
  let release: (() => void) | null = null;

  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      source = bitmap;
      width = bitmap.width;
      height = bitmap.height;
      release = () => bitmap.close?.();
    } catch {
      source = null;
    }
  }
  if (!source) {
    if (typeof URL === "undefined" || typeof URL.createObjectURL !== "function") return null;
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement | null>((resolve) => {
        const el = new Image();
        const timer = setTimeout(() => resolve(null), DECODE_TIMEOUT_MS);
        el.onload = () => {
          clearTimeout(timer);
          resolve(el);
        };
        el.onerror = () => {
          clearTimeout(timer);
          resolve(null);
        };
        el.src = url;
      });
      if (!img) return null;
      source = img;
      width = img.naturalWidth;
      height = img.naturalHeight;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  if (!source || !width || !height) return null;

  try {
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", quality));
  } finally {
    release?.();
  }
}

function jpegName(original: string): string {
  const base = original.replace(/\.[^./\\]+$/, "") || "id-photo";
  return `${base}.jpg`;
}

export async function prepareImageForScan(file: File): Promise<File> {
  if (file.size <= SKIP_DOWNSCALE_BYTES) return file;
  let blob: Blob | null;
  try {
    blob = await downscaleToJpeg(file, SCAN_MAX_EDGE_PX, SCAN_JPEG_QUALITY);
  } catch {
    blob = null;
  }
  if (blob && blob.size > 0 && blob.size < file.size) {
    return new File([blob], jpegName(file.name), { type: "image/jpeg", lastModified: Date.now() });
  }
  if (file.size > MAX_ID_IMAGE_BYTES) throw new IdScanRejectedError("file_too_large", tooLargeMessage());
  return file;
}

export async function prepareImageForStorage(file: File): Promise<File> {
  if (file.size <= MAX_ID_IMAGE_BYTES) return file;
  const shrunk = await prepareImageForScan(file);
  if (shrunk.size > MAX_ID_IMAGE_BYTES) throw new IdScanRejectedError("file_too_large", tooLargeMessage());
  return shrunk;
}

export interface ScanGuestIdOptions {
  bookingRef: string;
  lastName?: string;
  token?: string;
  hint?: IdScanHint;
  signal?: AbortSignal;
}

export async function scanGuestIdImage(file: File, opts: ScanGuestIdOptions): Promise<IdScanResult> {
  const upload = await prepareImageForScan(file);
  const form = new FormData();
  form.append("file", upload);
  if (opts.hint && opts.hint !== "auto") form.append("documentTypeHint", opts.hint);

  const params = new URLSearchParams();
  if (opts.lastName?.trim()) params.set("lastName", opts.lastName.trim());
  if (opts.token?.trim()) params.set("t", opts.token.trim());
  const qs = params.toString();
  const url = buildApiUrl(
    `/api/public/checkin/${encodeURIComponent(opts.bookingRef.trim())}/scan-id${qs ? `?${qs}` : ""}`,
  );

  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: getApiHeaders(),
      body: form,
      signal: opts.signal,
    });
  } catch (err) {
    if (isCanceled(err)) throw err;
    throw new IdScanUnavailableError("network", "Couldn't reach the server to read this ID.");
  }

  let body: { code?: string; message?: string; error?: string } & Partial<IdScanResult> = {};
  try {
    body = (await res.json()) as typeof body;
  } catch {
    body = {};
  }

  if (res.ok) {
    return normalizeResult(body);
  }
  if (res.status === 503) {
    throw new IdScanUnavailableError("unavailable", serverReason(body) ?? "Automatic ID reading isn't available right now.");
  }
  if (res.status === 429) {
    throw new IdScanUnavailableError("rate_limited", "Too many scans in a short time. Wait a moment, or enter the details by hand.");
  }
  if (res.status === 400 || res.status === 413 || res.status === 415) {
    const code = body.code || (res.status === 413 ? "file_too_large" : res.status === 415 ? "unsupported_media_type" : "invalid_image");
    throw new IdScanRejectedError(code, serverReason(body) ?? (code === "file_too_large" ? tooLargeMessage() : translate('sweep.photoCannotBeUsed')));
  }
  throw new IdScanUnavailableError("unavailable", serverReason(body) ?? "Automatic ID reading isn't available right now.");
}

function normalizeResult(data: Partial<IdScanResult> | null | undefined): IdScanResult {
  const d = data ?? {};
  return {
    documentType: d.documentType ?? "unknown",
    fullName: d.fullName ?? null,
    dateOfBirth: d.dateOfBirth ?? null,
    yearOfBirth: d.yearOfBirth ?? null,
    gender: d.gender ?? null,
    maskedIdNumber: d.maskedIdNumber ?? null,
    nationality: d.nationality ?? null,
    nationalityName: d.nationalityName ?? null,
    address: d.address ?? null,
    pincode: d.pincode ?? null,
    expiryDate: d.expiryDate ?? null,
    confidenceScore: typeof d.confidenceScore === "number" ? d.confidenceScore : 0,
    warnings: Array.isArray(d.warnings) ? d.warnings : [],
    provider: d.provider,
  };
}
