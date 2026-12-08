import { useCallback, useEffect, useRef, useState } from "react";
import { downsampleGray, toGrayscale, ANALYSIS_WIDTH, type GrayFrame } from "./cardEdgeDetector";

export type IdCameraStatus = "idle" | "starting" | "live" | "unavailable";

export type IdCameraErrorKind =
  | "unsupported"
  | "insecure"
  | "denied"
  | "not_found"
  | "overconstrained"
  | "other";

export interface CaptureGuide {
  x: number;
  y: number;
  width: number;
  height: number;
}

const GUIDE_MARGIN = 0.06;
const CAPTURE_JPEG_QUALITY = 0.92;

function classify(err: unknown): IdCameraErrorKind {
  const name = (err as { name?: string } | null)?.name;
  switch (name) {
    case "NotAllowedError":
    case "SecurityError":
    case "PermissionDeniedError":
      return "denied";
    case "NotFoundError":
    case "DevicesNotFoundError":
      return "not_found";
    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return "overconstrained";
    default:
      return "other";
  }
}

export function useIdCamera() {
  const [status, setStatus] = useState<IdCameraStatus>("idle");
  const [errorKind, setErrorKind] = useState<IdCameraErrorKind | null>(null);
  const [videoEl, setVideoEl] = useState<HTMLVideoElement | null>(null);
  const [videoSize, setVideoSize] = useState<{ width: number; height: number } | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const generationRef = useRef(0);
  const wantedRef = useRef(false);
  const mountedRef = useRef(true);

  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const setVideoRef = useCallback((el: HTMLVideoElement | null) => {
    videoElRef.current = el;
    setVideoEl(el);
  }, []);

  const releaseStream = useCallback(() => {
    const stream = streamRef.current;
    streamRef.current = null;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    if (videoElRef.current) videoElRef.current.srcObject = null;
  }, []);

  const stop = useCallback(() => {
    wantedRef.current = false;
    generationRef.current += 1;
    releaseStream();
    setVideoSize(null);
    setStatus((s) => (s === "unavailable" ? s : "idle"));
  }, [releaseStream]);

  const start = useCallback(async () => {
    wantedRef.current = true;
    const generation = ++generationRef.current;
    releaseStream();
    setErrorKind(null);

    const fail = (kind: IdCameraErrorKind) => {
      if (generationRef.current !== generation || !mountedRef.current) return;
      setErrorKind(kind);
      setStatus("unavailable");
    };

    if (typeof navigator === "undefined" || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      fail("unsupported");
      return;
    }
    if (typeof window !== "undefined" && window.isSecureContext === false) {
      fail("insecure");
      return;
    }
    setStatus("starting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      if (generationRef.current !== generation || !mountedRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      streamRef.current = stream;
      setStatus("live");
    } catch (err) {
      fail(classify(err));
    }
  }, [releaseStream]);

  useEffect(() => {
    if (status !== "live" || !videoEl || !streamRef.current) return;
    videoEl.srcObject = streamRef.current;
    const onMeta = () => {
      if (videoEl.videoWidth && videoEl.videoHeight) setVideoSize({ width: videoEl.videoWidth, height: videoEl.videoHeight });
    };
    videoEl.addEventListener("loadedmetadata", onMeta);
    onMeta();
    void Promise.resolve(videoEl.play?.()).catch(() => {});
    return () => videoEl.removeEventListener("loadedmetadata", onMeta);
  }, [status, videoEl]);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        if (streamRef.current) {
          generationRef.current += 1;
          releaseStream();
          setVideoSize(null);
          setStatus((s) => (s === "live" || s === "starting" ? "idle" : s));
        }
      } else if (wantedRef.current && !streamRef.current) {
        void start();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [releaseStream, start]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      wantedRef.current = false;
      generationRef.current += 1;
      const stream = streamRef.current;
      streamRef.current = null;
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const grabAnalysisFrame = useCallback((): GrayFrame | null => {
    if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight || typeof document === "undefined") return null;
    try {
      const w = Math.min(ANALYSIS_WIDTH, videoEl.videoWidth);
      const h = Math.max(1, Math.round((videoEl.videoHeight * w) / videoEl.videoWidth));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(videoEl, 0, 0, w, h);
      const img = ctx.getImageData(0, 0, w, h);
      return downsampleGray(toGrayscale(img.data, w, h), ANALYSIS_WIDTH);
    } catch {
      return null;
    }
  }, [videoEl]);

  const capture = useCallback(
    async (guide: CaptureGuide, side: string): Promise<File> => {
      if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) throw new Error("The camera has no picture yet.");
      const vw = videoEl.videoWidth;
      const vh = videoEl.videoHeight;
      const mx = guide.width * GUIDE_MARGIN;
      const my = guide.height * GUIDE_MARGIN;
      const sx = Math.max(0, Math.floor(guide.x - mx));
      const sy = Math.max(0, Math.floor(guide.y - my));
      const sw = Math.min(vw - sx, Math.ceil(guide.width + 2 * mx));
      const sh = Math.min(vh - sy, Math.ceil(guide.height + 2 * my));
      const canvas = document.createElement("canvas");
      canvas.width = sw;
      canvas.height = sh;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("This browser cannot capture a picture. Use the photo picker instead.");
      ctx.drawImage(videoEl, sx, sy, sw, sh, 0, 0, sw, sh);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((b) => resolve(b), "image/jpeg", CAPTURE_JPEG_QUALITY));
      if (!blob) throw new Error("Could not capture a picture. Try again or use the photo picker.");
      return new File([blob], `id-${side}-${Date.now()}.jpg`, { type: "image/jpeg" });
    },
    [videoEl],
  );

  return { status, errorKind, videoRef: setVideoRef, videoSize, start, stop, capture, grabAnalysisFrame };
}

export type IdCamera = ReturnType<typeof useIdCamera>;
