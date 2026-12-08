import {
  ANALYSIS_WIDTH,
  downsampleGray,
  laplacianVariance,
  MAX_GLARE_FRACTION,
  measureGlare,
  MIN_SHARPNESS,
  toGrayscale,
} from "./cardEdgeDetector";

export const MIN_STATIC_EDGE_PX = 400;
export const MIN_STATIC_SHARPNESS = Math.round(MIN_SHARPNESS * 0.65);

export interface ImageQualityReport {
  ok: boolean;
  width: number;
  height: number;
  tooSmall: boolean;
  blurry: boolean;
  glared: boolean;
  warnings: string[];
}

const OK_UNMEASURED: ImageQualityReport = {
  ok: true,
  width: 0,
  height: 0,
  tooSmall: false,
  blurry: false,
  glared: false,
  warnings: [],
};

export async function checkStaticImageQuality(file: File): Promise<ImageQualityReport> {
  if (typeof document === "undefined" || typeof createImageBitmap !== "function") {
    return OK_UNMEASURED;
  }
  const probe = document.createElement("canvas");
  let probeCtx: CanvasRenderingContext2D | null;
  try {
    probeCtx = probe.getContext("2d");
  } catch {
    probeCtx = null;
  }
  if (!probeCtx) return OK_UNMEASURED;

  let bitmap: ImageBitmap | null = null;
  try {
    bitmap = await createImageBitmap(file);
    const width = bitmap.width;
    const height = bitmap.height;
    if (!width || !height) return OK_UNMEASURED;

    const tooSmall = Math.min(width, height) < MIN_STATIC_EDGE_PX;
    const w = Math.min(ANALYSIS_WIDTH, width);
    const h = Math.max(1, Math.round((height * w) / width));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return OK_UNMEASURED;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const img = ctx.getImageData(0, 0, w, h);
    const gray = downsampleGray(toGrayscale(img.data, w, h), ANALYSIS_WIDTH);

    const sharpness = laplacianVariance(gray);
    const glareRatio = measureGlare(gray);
    const blurry = sharpness < MIN_STATIC_SHARPNESS;
    const glared = glareRatio > MAX_GLARE_FRACTION;

    const warnings: string[] = [];
    if (tooSmall) warnings.push("This photo has low resolution. Small text may be hard to read.");
    if (blurry) warnings.push("This photo looks blurry. Consider retaking it in steady focus.");
    if (glared) warnings.push("Strong glare detected on the card. Tilt away from direct light if text is washed out.");

    return { ok: warnings.length === 0, width, height, tooSmall, blurry, glared, warnings };
  } catch {
    return OK_UNMEASURED;
  } finally {
    bitmap?.close?.();
  }
}
