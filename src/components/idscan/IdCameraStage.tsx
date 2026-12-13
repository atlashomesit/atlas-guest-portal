import React, { useCallback, useEffect, useRef, useState } from "react";
import { Camera, Image as ImageIcon, Loader2 } from "lucide-react";
import { analyzeFrame, computeGuideRect, FrameStabilityTracker } from "./cardEdgeDetector";
import { useIdCamera, type IdCameraErrorKind } from "./useIdCamera";
import { useTranslation } from '@/hooks/useTranslation';

const ANALYSIS_INTERVAL_MS = 150;

type Hint = "align" | "glare" | "focus" | "hold";

const HINT_TEXT: Record<Hint, string> = {
  align: "Align the card inside the frame",
  glare: "Too much glare — tilt the card slightly away from direct light",
  focus: "Move a little closer or further away until the text is sharp",
  hold: "Hold steady…",
};

const UNAVAILABLE_TEXT: Record<IdCameraErrorKind, string> = {
  denied: "Camera access is blocked for this page. Take the photo with your phone's camera or choose a file instead.",
  not_found: "No camera was found on this device. Choose a photo instead.",
  insecure: "The live camera needs a secure (https) page. Take the photo with your phone's camera instead.",
  unsupported: "The live camera isn't available in this browser. Take the photo with your phone's camera instead.",
  overconstrained: "The live camera isn't available on this device. Take the photo with your phone's camera instead.",
  other: "The live camera couldn't start. Take the photo with your phone's camera instead.",
};

export interface IdCameraStageProps {
  side: "front" | "back";
  aspect: number;
  onFile: (file: File) => void;
  disabled?: boolean;
}

export default function IdCameraStage({ side, aspect, onFile, disabled = false }: IdCameraStageProps) {
  const { t } = useTranslation();
  const { status, errorKind, videoRef, videoSize, start, stop, capture, grabAnalysisFrame } = useIdCamera();

  const [autoCapture, setAutoCapture] = useState(true);
  const [hint, setHint] = useState<Hint>("align");
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const trackerRef = useRef(new FrameStabilityTracker());
  const shootingRef = useRef(false);
  const autoRef = useRef(autoCapture);
  const onFileRef = useRef(onFile);
  const disabledRef = useRef(disabled);
  useEffect(() => {
    autoRef.current = autoCapture;
    onFileRef.current = onFile;
    disabledRef.current = disabled;
  });

  const captureInputRef = useRef<HTMLInputElement | null>(null);
  const chooseInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    void start();
    return () => stop();
  }, [start, stop]);

  const shoot = useCallback(async () => {
    if (shootingRef.current || disabledRef.current || !videoSize) return;
    shootingRef.current = true;
    setError(null);
    try {
      const guide = computeGuideRect(videoSize.width, videoSize.height, aspect);
      const file = await capture(guide, side);
      onFileRef.current(file);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('sweep.couldNotCaptureAPictureUse'));
    } finally {
      shootingRef.current = false;
    }
  }, [aspect, capture, side, videoSize]);

  useEffect(() => {
    if (status !== "live" || !videoSize) return undefined;
    const tracker = trackerRef.current;
    tracker.reset();
    setProgress(0);
    setHint("align");
    const timer = window.setInterval(() => {
      const frame = grabAnalysisFrame();
      if (!frame) return;
      const a = analyzeFrame(frame, aspect);
      const reading = tracker.update(frame, a.aligned && !a.glare && a.sharp, Date.now());
      setHint(!a.aligned ? "align" : a.glare ? "glare" : !a.sharp ? "focus" : "hold");
      setProgress(reading.progress);
      if (reading.steady && autoRef.current && !shootingRef.current && !disabledRef.current) {
        tracker.reset();
        void shoot();
      }
    }, ANALYSIS_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [status, videoSize, grabAnalysisFrame, aspect, shoot]);

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) onFile(file);
  };

  const hiddenInputs = (
    <>
      <input
        ref={chooseInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        data-testid="id-scan-file-input"
        onChange={pick}
      />
      <input
        ref={captureInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        data-testid="id-scan-capture-input"
        onChange={pick}
      />
    </>
  );

  const chooseButton = (
    <button
      type="button"
      onClick={() => chooseInputRef.current?.click()}
      disabled={disabled}
      data-testid="id-scan-choose-photo"
      className="min-h-12 inline-flex items-center justify-center gap-2 rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-sm font-medium text-neutral-800 hover:bg-neutral-50 disabled:opacity-50"
    >
      <ImageIcon className="w-4 h-4" />
      {t('sweep.chooseAPhotoInstead')}
    </button>
  );

  if (status === "unavailable") {
    return (
      <div className="flex flex-col gap-3" data-testid="id-scan-fallback">
        {hiddenInputs}
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 flex items-start gap-2.5">
          <Camera className="w-5 h-5 shrink-0 mt-0.5 text-blue-600" />
          <span>{UNAVAILABLE_TEXT[errorKind ?? "other"]}</span>
        </div>
        <button
          type="button"
          onClick={() => captureInputRef.current?.click()}
          disabled={disabled}
          data-testid="id-scan-take-photo"
          className="min-h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-brand-primary px-4 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          <Camera className="w-4 h-4" />
          {t('sweep.takePhoto')}
        </button>
        {chooseButton}
      </div>
    );
  }

  const live = status === "live" && !!videoSize;
  const vw = videoSize?.width ?? 16;
  const vh = videoSize?.height ?? 9;
  const guide = computeGuideRect(vw, vh, aspect);
  const aligned = hint !== "align";
  const stroke = progress >= 1 || hint === "hold" ? "#10b981" : aligned ? "#fbbf24" : "rgba(255,255,255,0.92)";
  const sw = Math.max(vw, vh) / 260;
  const arm = Math.min(guide.width, guide.height) * 0.12;
  const { x, y, width: w, height: h } = guide;
  const corners = [
    `M${x} ${y + arm}V${y}H${x + arm}`,
    `M${x + w - arm} ${y}H${x + w}V${y + arm}`,
    `M${x + w} ${y + h - arm}V${y + h}H${x + w - arm}`,
    `M${x + arm} ${y + h}H${x}V${y + h - arm}`,
  ].join("");

  return (
    <div className="flex flex-col gap-3">
      {hiddenInputs}
      <div
        className="relative w-full h-72 sm:h-96 bg-black rounded-2xl overflow-hidden"
        data-testid="id-scan-stage"
      >
        <video
          ref={videoRef}
          playsInline
          muted
          autoPlay
          className="w-full h-full object-contain block"
          aria-label={t('sweep.cameraPreviewOfTheId', { side })}
        />
        {live && (
          <svg
            viewBox={`0 0 ${vw} ${vh}`}
            preserveAspectRatio="xMidYMid meet"
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
            data-testid="id-scan-overlay"
          >
            <path fillRule="evenodd" fill="rgba(0,0,0,0.45)" d={`M0 0H${vw}V${vh}H0Z M${x} ${y}H${x + w}V${y + h}H${x}Z`} />
            <rect x={x} y={y} width={w} height={h} rx={arm * 0.35} fill="none" stroke={stroke} strokeWidth={sw} strokeOpacity={0.55} />
            <path d={corners} fill="none" stroke={stroke} strokeWidth={sw * 2.2} strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
        {!live && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white">
            <Loader2 className="w-7 h-7 animate-spin" />
            <span className="text-sm">{t('sweep.startingCamera')}</span>
          </div>
        )}
        {live && progress > 0 && (
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/60 px-3 py-1.5 text-xs font-semibold text-emerald-300">
            {Math.round(progress * 100)}%
          </div>
        )}
      </div>

      <p role="status" aria-live="polite" className="text-center text-sm font-semibold text-neutral-800 min-h-6" data-testid="id-scan-hint">
        {live ? HINT_TEXT[hint] : "Starting camera…"}
      </p>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="alert">
          {error}
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-sm text-neutral-700 cursor-pointer">
          <input
            type="checkbox"
            checked={autoCapture}
            onChange={(e) => setAutoCapture(e.target.checked)}
            className="h-4 w-4 accent-brand-primary"
          />
          {t('sweep.autoCaptureWhenSteady')}
        </label>
        <div className="flex flex-col sm:flex-row gap-2">
          {chooseButton}
          <button
            type="button"
            onClick={() => void shoot()}
            disabled={disabled || !live}
            data-testid="id-scan-shutter"
            className="min-h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            <Camera className="w-4 h-4" />
            {t('sweep.takePhoto')}
          </button>
        </div>
      </div>
    </div>
  );
}
