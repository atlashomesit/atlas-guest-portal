/** ID-1 card (Aadhaar PVC, driving licence, voter card): 85.6 x 53.98 mm. */
export const ID1_ASPECT = 85.6 / 53.98;
/** Passport data page (ID-3 booklet): 125 x 88 mm. */
export const PASSPORT_ASPECT = 125 / 88;

export const ANALYSIS_WIDTH = 160;
export const GUIDE_FILL = 0.82;
export const SIDE_TRIM = 0.15;
export const EDGE_TOLERANCE_FRAC = 0.04;
export const SEARCH_WINDOW_FRAC = 0.1;
export const MIN_EDGE_STRENGTH = 12;
export const MIN_PEAK_RATIO = 1.8;
export const MIN_ALIGNED_SIDES = 3;
export const MIN_SHARPNESS = 60;
export const GLARE_PIXEL_THRESHOLD = 248;
export const MAX_GLARE_FRACTION = 0.08;
export const MOTION_THRESHOLD = 4;
export const HOLD_MS = 900;

export interface GrayFrame {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export interface GuideRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type GuideSide = "top" | "bottom" | "left" | "right";

export interface SideAlignment {
  side: GuideSide;
  aligned: boolean;
  strength: number;
  ratio: number;
  offset: number;
}

export interface AlignmentResult {
  sides: SideAlignment[];
  alignedSides: number;
  aligned: boolean;
}

export interface FrameAnalysis {
  guide: GuideRect;
  alignment: AlignmentResult;
  sharpness: number;
  glareRatio: number;
  aligned: boolean;
  sharp: boolean;
  glare: boolean;
}

export function toGrayscale(rgba: ArrayLike<number>, width: number, height: number): GrayFrame {
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = (77 * rgba[p] + 150 * rgba[p + 1] + 29 * rgba[p + 2]) >> 8;
  }
  return { data: out, width, height };
}

export function downsampleGray(frame: GrayFrame, targetWidth: number): GrayFrame {
  if (targetWidth >= frame.width) return frame;
  const scale = frame.width / targetWidth;
  const width = Math.max(1, Math.round(targetWidth));
  const height = Math.max(1, Math.round(frame.height / scale));
  const out = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.floor(y * scale);
    const y1 = Math.min(frame.height, Math.max(y0 + 1, Math.floor((y + 1) * scale)));
    for (let x = 0; x < width; x++) {
      const x0 = Math.floor(x * scale);
      const x1 = Math.min(frame.width, Math.max(x0 + 1, Math.floor((x + 1) * scale)));
      let sum = 0;
      for (let yy = y0; yy < y1; yy++) {
        const row = yy * frame.width;
        for (let xx = x0; xx < x1; xx++) sum += frame.data[row + xx];
      }
      out[y * width + x] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
  return { data: out, width, height };
}

export function computeGuideRect(width: number, height: number, aspect: number, fill: number = GUIDE_FILL): GuideRect {
  let w = width * fill;
  let h = w / aspect;
  if (h > height * fill) {
    h = height * fill;
    w = h * aspect;
  }
  return { x: (width - w) / 2, y: (height - h) / 2, width: w, height: h };
}

export function sobelGradients(frame: GrayFrame): { gx: Float32Array; gy: Float32Array } {
  const { data, width, height } = frame;
  const gx = new Float32Array(width * height);
  const gy = new Float32Array(width * height);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const tl = data[i - width - 1], tc = data[i - width], tr = data[i - width + 1];
      const ml = data[i - 1], mr = data[i + 1];
      const bl = data[i + width - 1], bc = data[i + width], br = data[i + width + 1];
      gx[i] = (tr + 2 * mr + br - tl - 2 * ml - bl) / 4;
      gy[i] = (bl + 2 * bc + br - tl - 2 * tc - tr) / 4;
    }
  }
  return { gx, gy };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function lineEnergy(grad: Float32Array, width: number, height: number, horizontal: boolean, index: number, from: number, to: number): number {
  let sum = 0;
  let n = 0;
  if (horizontal) {
    if (index < 1 || index > height - 2) return 0;
    for (let x = Math.max(1, from); x < Math.min(width - 1, to); x++) {
      sum += Math.abs(grad[index * width + x]);
      n++;
    }
  } else {
    if (index < 1 || index > width - 2) return 0;
    for (let y = Math.max(1, from); y < Math.min(height - 1, to); y++) {
      sum += Math.abs(grad[y * width + index]);
      n++;
    }
  }
  return n ? sum / n : 0;
}

function measureSide(
  side: GuideSide,
  grads: { gx: Float32Array; gy: Float32Array },
  frame: GrayFrame,
  guide: GuideRect,
): SideAlignment {
  const horizontal = side === "top" || side === "bottom";
  const shorter = Math.min(guide.width, guide.height);
  const win = Math.max(2, Math.round(SEARCH_WINDOW_FRAC * shorter));
  const tol = Math.max(1, Math.round(EDGE_TOLERANCE_FRAC * shorter));
  const lineAt = Math.round(
    side === "top" ? guide.y : side === "bottom" ? guide.y + guide.height : side === "left" ? guide.x : guide.x + guide.width,
  );
  const spanStart = horizontal ? guide.x : guide.y;
  const spanLen = horizontal ? guide.width : guide.height;
  const from = Math.round(spanStart + SIDE_TRIM * spanLen);
  const to = Math.round(spanStart + (1 - SIDE_TRIM) * spanLen);
  const grad = horizontal ? grads.gy : grads.gx;

  let peakOffset = 0;
  let peak = -1;
  let innerSum = 0, innerN = 0, outerSum = 0, outerN = 0;
  const energies: { offset: number; e: number }[] = [];
  for (let off = -win; off <= win; off++) {
    const e = lineEnergy(grad, frame.width, frame.height, horizontal, lineAt + off, from, to);
    energies.push({ offset: off, e });
    if (e > peak) {
      peak = e;
      peakOffset = off;
    }
  }
  const inwardSign = side === "top" || side === "left" ? 1 : -1;
  for (const { offset, e } of energies) {
    if (Math.abs(offset - peakOffset) <= Math.max(1, tol)) continue;
    if (offset * inwardSign > peakOffset * inwardSign) {
      innerSum += e;
      innerN++;
    } else {
      outerSum += e;
      outerN++;
    }
  }
  const inner = innerN ? innerSum / innerN : 0;
  const outer = outerN ? outerSum / outerN : 0;
  const surround = (inner + outer) / 2;
  const ratio = peak / (surround + 1e-3);
  const aligned = peak >= MIN_EDGE_STRENGTH && ratio >= MIN_PEAK_RATIO && Math.abs(peakOffset) <= tol;
  return { side, aligned, strength: Math.max(0, peak), ratio: Number.isFinite(ratio) ? ratio : 0, offset: peakOffset };
}

export function measureAlignment(frame: GrayFrame, guide: GuideRect): AlignmentResult {
  const grads = sobelGradients(frame);
  const sides = (["top", "bottom", "left", "right"] as const).map((s) => measureSide(s, grads, frame, guide));
  const alignedSides = sides.filter((s) => s.aligned).length;
  return { sides, alignedSides, aligned: alignedSides >= MIN_ALIGNED_SIDES };
}

export function laplacianVariance(frame: GrayFrame, region?: GuideRect): number {
  const { data, width, height } = frame;
  const x0 = Math.max(1, Math.floor(region?.x ?? 1));
  const y0 = Math.max(1, Math.floor(region?.y ?? 1));
  const x1 = Math.min(width - 1, Math.ceil(region ? region.x + region.width : width - 1));
  const y1 = Math.min(height - 1, Math.ceil(region ? region.y + region.height : height - 1));
  let sum = 0, sumSq = 0, n = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = y * width + x;
      const l = 4 * data[i] - data[i - 1] - data[i + 1] - data[i - width] - data[i + width];
      sum += l;
      sumSq += l * l;
      n++;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

export function measureGlare(frame: GrayFrame, region?: GuideRect): number {
  const { data, width, height } = frame;
  const x0 = Math.max(0, Math.floor(region?.x ?? 0));
  const y0 = Math.max(0, Math.floor(region?.y ?? 0));
  const x1 = Math.min(width, Math.ceil(region ? region.x + region.width : width));
  const y1 = Math.min(height, Math.ceil(region ? region.y + region.height : height));
  let over = 0;
  let n = 0;
  for (let y = y0; y < y1; y++) {
    const row = y * width;
    for (let x = x0; x < x1; x++) {
      if (data[row + x] >= GLARE_PIXEL_THRESHOLD) over++;
      n++;
    }
  }
  return n ? over / n : 0;
}

export function meanAbsDiff(a: GrayFrame, b: GrayFrame): number {
  if (a.width !== b.width || a.height !== b.height) return Number.POSITIVE_INFINITY;
  let sum = 0;
  for (let i = 0; i < a.data.length; i++) sum += Math.abs(a.data[i] - b.data[i]);
  return sum / a.data.length;
}

export function analyzeFrame(frame: GrayFrame, aspect: number): FrameAnalysis {
  const guide = computeGuideRect(frame.width, frame.height, aspect);
  const alignment = measureAlignment(frame, guide);
  const sharpness = laplacianVariance(frame, guide);
  const glareRatio = measureGlare(frame, guide);
  return {
    guide,
    alignment,
    sharpness,
    glareRatio,
    aligned: alignment.aligned,
    sharp: sharpness >= MIN_SHARPNESS,
    glare: glareRatio > MAX_GLARE_FRACTION,
  };
}

export interface StabilityReading {
  motion: number;
  progress: number;
  steady: boolean;
}

export class FrameStabilityTracker {
  private prev: GrayFrame | null = null;
  private since: number | null = null;

  constructor(
    private readonly holdMs: number = HOLD_MS,
    private readonly motionThreshold: number = MOTION_THRESHOLD,
  ) {}

  update(frame: GrayFrame, ready: boolean, nowMs: number): StabilityReading {
    const motion = this.prev ? meanAbsDiff(this.prev, frame) : Number.POSITIVE_INFINITY;
    this.prev = frame;
    if (ready && motion <= this.motionThreshold) {
      if (this.since === null) this.since = nowMs;
    } else {
      this.since = null;
    }
    const progress = this.since === null ? 0 : clamp((nowMs - this.since) / this.holdMs, 0, 1);
    return { motion, progress, steady: progress >= 1 };
  }

  reset(): void {
    this.prev = null;
    this.since = null;
  }
}
