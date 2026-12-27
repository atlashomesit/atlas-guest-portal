import { useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { Camera, CheckCircle2, KeyRound, Wifi, ShieldCheck, ArrowRight, RotateCcw, AlertTriangle, Settings, Lock, Upload, ScanLine } from "lucide-react";
import IdScannerDialog, { type IdScanConfirmed } from "../components/idscan/IdScannerDialog";
import { scanGuestIdImage } from "../components/idscan/idScanApi";
import { checkStaticImageQuality } from "../components/idscan/imageQualityCheck";
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText } from "@/utils/serverReason";
import { useRegisterGuestStayMeta } from "@/contexts/GuestStayContext";

const KIOSK_KEY_STORAGE = "atlas_kiosk_key";

interface KioskBookingDetails {
  bookingRef: string;
  listingName: string;
  guestName?: string;
  checkinDate: string;
  checkoutDate: string;
  checkinTime: string;
  checkoutTime: string;
  doorCode?: string;
  bunkLabel?: string | null;
  accessReleased?: boolean;
  preArrivalGateActive?: boolean;
  doorCodeLockedReason?: string | null;
  wifiName?: string;
  wifiPassword?: string;
  houseRulesText?: string;
  emergencyContactPhone?: string;
  /** GCP-050: extra-guest charge pending host approval; null = nothing to pay. */
  extraGuestChargeInr?: number | null;
  extraGuestsPendingApproval?: number | null;
}

interface KioskCompleteResponse {
  message?: string;
  checkedIn?: boolean;
  bookingStatus?: string;
  accessReleased?: boolean;
  bunkLabel?: string | null;
  doorCode?: string | null;
  accessBlockedReason?: string | null;
  extraGuestChargeInr?: number | null;
  extraGuestsPendingApproval?: number | null;
}

type KioskStep = "welcome" | "lookup" | "id-scan" | "house-rules" | "pass";

function loadInitialKioskKey(): string {
  if (typeof window === "undefined") return "";
  try {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("kioskKey")?.trim();
    if (fromUrl) {
      window.localStorage.setItem(KIOSK_KEY_STORAGE, fromUrl);
      // Remove secret key from browser address bar immediately
      params.delete("kioskKey");
      const nextSearch = params.toString();
      const cleanUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ""}${window.location.hash}`;
      window.history.replaceState({}, "", cleanUrl);
      return fromUrl;
    }
    return window.localStorage.getItem(KIOSK_KEY_STORAGE)?.trim() || "";
  } catch {
    return "";
  }
}

export default function KioskCheckIn() {
  const { t } = useTranslation();
  const { bookingRef: routeRef } = useParams<{ bookingRef?: string }>();

  const [kioskKey, setKioskKey] = useState<string>(() => loadInitialKioskKey());
  const [showKeySetup, setShowKeySetup] = useState<boolean>(false);
  const [keyDraft, setKeyDraft] = useState<string>("");

  const [step, setStep] = useState<KioskStep>(routeRef ? "lookup" : "welcome");
  const [refInput, setRefInput] = useState(routeRef || "");
  const [lastNameInput, setLastNameInput] = useState("");
  const [details, setDetails] = useState<KioskBookingDetails | null>(null);
  useRegisterGuestStayMeta(
    details
      ? {
          hostBrandName: details.listingName?.trim() || null,
          hostPhone: details.emergencyContactPhone?.trim() || null,
        }
      : null,
  );
  const [completion, setCompletion] = useState<KioskCompleteResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ID capture state
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [capturedBackBlob, setCapturedBackBlob] = useState<Blob | null>(null);
  const [capturedPreview, setCapturedPreview] = useState<string | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [qualityWarnings, setQualityWarnings] = useState<string[]>([]);
  const [ocrScanning, setOcrScanning] = useState(false);
  const [scannedDocLabel, setScannedDocLabel] = useState<string | null>(null);
  const [scannedName, setScannedName] = useState<string>("");
  const [scannedMaskedId, setScannedMaskedId] = useState<string>("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Signature state
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hasSignature, setHasSignature] = useState(false);
  const drawingRef = useRef(false);

  const buildKioskHeaders = (extra?: Record<string, string>): Record<string, string> => {
    const base = { ...getApiHeaders(), ...(extra ?? {}) };
    if (kioskKey.trim()) {
      base["X-Kiosk-Key"] = kioskKey.trim();
    }
    return base;
  };

  const handleSaveKioskKey = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = keyDraft.trim();
    if (!cleaned) return;
    try {
      window.localStorage.setItem(KIOSK_KEY_STORAGE, cleaned);
    } catch {
      // ignore storage errors
    }
    setKioskKey(cleaned);
    setKeyDraft("");
    setShowKeySetup(false);
    setError(null);
  };

  // Inactivity timeout: Reset to welcome screen after 90 seconds
  const lastActivityRef = useRef<number>(Date.now());
  useEffect(() => {
    const handleActivity = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener("pointerdown", handleActivity);
    window.addEventListener("keydown", handleActivity);

    const timer = setInterval(() => {
      if (step !== "welcome" && Date.now() - lastActivityRef.current > 90000) {
        resetKiosk();
      }
    }, 5000);

    return () => {
      window.removeEventListener("pointerdown", handleActivity);
      window.removeEventListener("keydown", handleActivity);
      clearInterval(timer);
    };
  }, [step]);

  const resetKiosk = () => {
    stopCamera();
    setStep("welcome");
    setRefInput("");
    setLastNameInput("");
    setDetails(null);
    setCompletion(null);
    setCapturedBlob(null);
    setCapturedBackBlob(null);
    setCapturedPreview(null);
    setCameraError(null);
    setQualityWarnings([]);
    setScannedDocLabel(null);
    setScannedName("");
    setScannedMaskedId("");
    setScannerOpen(false);
    setHasSignature(false);
    setError(null);
  };

  // Lookup booking
  const handleLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleanRef = refInput.trim().toUpperCase();
    const cleanLast = lastNameInput.trim();
    if (!kioskKey.trim()) {
      setError(t('sweep.thisLobbyTabletNeedsAProperty'));
      setShowKeySetup(true);
      return;
    }
    if (!cleanRef) {
      setError(t('sweep.pleaseEnterYourBookingReferenceE'));
      return;
    }
    if (!cleanLast) {
      setError(t('sweep.pleaseEnterYourLastName'));
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const url = buildApiUrl(
        `/api/public/checkin/${encodeURIComponent(cleanRef)}?lastName=${encodeURIComponent(cleanLast)}&kiosk=true`
      );
      const res = await fetch(url, { headers: buildKioskHeaders() });
      if (!res.ok) {
        if (res.status === 404) {
          setError(t('sweep.bookingNotFoundForThisProperty'));
        } else {
          setError(t('sweep.unableToFindReservationPleaseContact'));
        }
        return;
      }
      const data = (await res.json()) as KioskBookingDetails;
      setDetails(data);
      setStep("id-scan");
      startCamera();
    } catch {
      setError(t('sweep.networkErrorCommunicatingWithFrontDesk'));
    } finally {
      setLoading(false);
    }
  };

  // Camera handling
  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setCameraError(t('sweep.cameraIsNotAvailableOnThis'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
    } catch {
      setCameraError(t('sweep.cameraAccessWasDeniedOrUnavailable'));
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  const runQualityCheck = async (file: File) => {
    const quality = await checkStaticImageQuality(file);
    setQualityWarnings(quality.ok ? [] : quality.warnings);
  };

  const runOcrOnCaptured = async () => {
    if (!capturedBlob || !details?.bookingRef) return;
    const file = capturedBlob instanceof File ? capturedBlob : new File([capturedBlob], "kiosk-guest-id.jpg", { type: "image/jpeg" });
    setOcrScanning(true);
    try {
      const res = await scanGuestIdImage(file, {
        bookingRef: details.bookingRef,
        lastName: lastNameInput.trim() || undefined,
      });
      if (res.documentType !== "unknown") {
        setScannedDocLabel(res.documentType.replace(/_/g, " "));
        if (res.fullName) setScannedName(res.fullName);
        if (res.maskedIdNumber) setScannedMaskedId(res.maskedIdNumber);
      }
    } catch {
      // OCR is best-effort; manual/photo-only check-in remains available
    } finally {
      setOcrScanning(false);
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth || 1280;
    canvas.height = videoRef.current.videoHeight || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(videoRef.current, 0, 0);
    canvas.toBlob((blob) => {
      if (!blob) return;
      setCapturedBlob(blob);
      setCapturedPreview(URL.createObjectURL(blob));
      stopCamera();
      const file = new File([blob], "kiosk-guest-id.jpg", { type: "image/jpeg" });
      void runQualityCheck(file);
    }, "image/jpeg", 0.9);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setCapturedBlob(file);
    setCapturedPreview(URL.createObjectURL(file));
    stopCamera();
    void runQualityCheck(file);
  };

  const handleScannerConfirm = (confirmed: IdScanConfirmed) => {
    setCapturedBlob(confirmed.front);
    setCapturedBackBlob(confirmed.back ?? null);
    setCapturedPreview(URL.createObjectURL(confirmed.front));
    setScannedDocLabel(confirmed.documentType.replace(/_/g, " "));
    setScannedName(confirmed.fields.fullName);
    setScannedMaskedId(confirmed.fields.maskedIdNumber);
    setScannerOpen(false);
    stopCamera();
  };

  const retakePhoto = () => {
    setCapturedBlob(null);
    setCapturedBackBlob(null);
    setCapturedPreview(null);
    setQualityWarnings([]);
    setScannedDocLabel(null);
    setScannedName("");
    setScannedMaskedId("");
    void startCamera();
  };

  // Signature handling
  const startDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    drawingRef.current = true;
    canvas.setPointerCapture(e.pointerId);
    const rect = canvas.getBoundingClientRect();
    ctx.beginPath();
    ctx.moveTo(e.clientX - rect.left, e.clientY - rect.top);
  };

  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const rect = canvas.getBoundingClientRect();
    ctx.lineTo(e.clientX - rect.left, e.clientY - rect.top);
    ctx.strokeStyle = "#1e293b";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.stroke();
    setHasSignature(true);
  };

  const stopDrawing = () => {
    drawingRef.current = false;
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasSignature(false);
  };

  // Finalize checkin
  const handleFinalize = async () => {
    if (!details) return;
    const cleanLast = lastNameInput.trim();
    const refEnc = encodeURIComponent(details.bookingRef);
    const lastParam = encodeURIComponent(cleanLast);
    setLoading(true);
    setError(null);
    try {
      // 1. Upload captured ID (front, and optional back) if present
      if (capturedBlob) {
        const form = new FormData();
        form.append("file", capturedBlob, "kiosk-guest-id.jpg");
        const idRes = await fetch(
          buildApiUrl(
            `/api/public/checkin/${encodeURIComponent(details.bookingRef)}/id-document?lastName=${encodeURIComponent(cleanLast)}&kiosk=true`
          ),
          { method: "POST", headers: buildKioskHeaders(), body: form }
        );
        if (!idRes.ok) {
          throw new Error("Could not upload your ID photo. Please try again.");
        }
      }
      if (capturedBackBlob) {
        const backForm = new FormData();
        backForm.append("file", capturedBackBlob, "kiosk-guest-id-back.jpg");
        const backRes = await fetch(
          buildApiUrl(`/api/public/checkin/${refEnc}/id-document?lastName=${lastParam}&kiosk=true&side=back`),
          { method: "POST", headers: buildKioskHeaders(), body: backForm }
        );
        if (!backRes.ok) {
          throw new Error("Could not upload the back of your ID. Please try again.");
        }
      }

      // 2. Record damage waiver signature so server check-in completion succeeds
      const waiverForm = new FormData();
      waiverForm.append("signatureType", "typed");
      waiverForm.append("typedName", details.guestName?.trim() || cleanLast);
      const waiverRes = await fetch(
        buildApiUrl(
          `/api/public/checkin/${encodeURIComponent(details.bookingRef)}/damage-waiver/sign?lastName=${encodeURIComponent(cleanLast)}&kiosk=true`
        ),
        { method: "POST", headers: buildKioskHeaders(), body: waiverForm }
      );
      if (!waiverRes.ok) {
        throw new Error("Waiver signature failed");
      }

      // 3. Accept house rules (409 is expected if booking is already Confirmed/CheckedIn)
      const rulesRes = await fetch(
        buildApiUrl(`/api/public/checkin/${refEnc}/accept-house-rules?kiosk=true`),
        {
          method: "POST",
          headers: buildKioskHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ accept: true, lastName: cleanLast }),
        }
      );
      if (!rulesRes.ok && rulesRes.status !== 409) {
        throw new Error("Could not record house rules acceptance. Please try again.");
      }

      // 4. Mark complete (server moves booking to CheckedIn and evaluates HSL-092 pre-arrival gate)
      const completeRes = await fetch(
        buildApiUrl(`/api/public/checkin/${refEnc}/complete?kiosk=true`),
        {
          method: "POST",
          headers: buildKioskHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ lastName: cleanLast, houseRulesAccepted: true }),
        }
      );
      if (!completeRes.ok) {
        throw new Error("Check-in could not be completed. Please try again or notify the desk.");
      }

      const completeData = (await completeRes.json().catch(() => ({}))) as KioskCompleteResponse;
      setCompletion(completeData);
      setStep("pass");
    } catch (err) {
      setError(guestErrorText(err, t('sweep.checkInCouldNotBeCompleted')));
    } finally {
      setLoading(false);
    }
  };

  const isTrulyCheckedIn = completion?.checkedIn === true;
  const accessReleased = completion ? completion.accessReleased !== false : details?.accessReleased !== false;
  const shownDoorCode = accessReleased ? (completion?.doorCode ?? details?.doorCode ?? "") : "";
  const shownBunkLabel = accessReleased ? (completion?.bunkLabel ?? details?.bunkLabel ?? null) : null;
  const blockedReason = !accessReleased
    ? (completion?.accessBlockedReason || details?.doorCodeLockedReason || "Complete pre-arrival check-in with the front desk to unlock your bunk and door code.")
    : null;
  const extraGuestChargeInr = completion?.extraGuestChargeInr ?? details?.extraGuestChargeInr ?? null;
  const extraGuestsPendingApproval = completion?.extraGuestsPendingApproval ?? details?.extraGuestsPendingApproval ?? null;

  return (
    <div className="min-h-screen bg-slate-900 text-white flex flex-col font-sans select-none" data-testid="kiosk-container">
      {/* Kiosk Header */}
      <header className="p-4 sm:p-6 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <ShieldCheck className="w-8 h-8 text-blue-400 shrink-0" />
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold tracking-tight truncate">{t('sweep.expressSelfCheckInKiosk')}</h1>
            <p className="text-xs text-slate-400">
              {kioskKey ? "Property Kiosk Connected" : "Setup Required"}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowKeySetup((v) => !v)}
            className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-medium transition"
            data-testid="kiosk-key-setup-btn"
          >
            <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">{kioskKey ? "Kiosk Key" : "Set Key"}</span>
          </button>
          {step !== "welcome" && (
            <button
              type="button"
              onClick={resetKiosk}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 px-3 sm:px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium transition"
              data-testid="kiosk-restart-btn"
            >
              <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" /> {t('sweep.startOver')}
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col items-center justify-center p-4 sm:p-8 max-w-4xl mx-auto w-full">
        {showKeySetup && (
          <form
            onSubmit={handleSaveKioskKey}
            className="w-full max-w-md mb-6 p-5 rounded-2xl bg-slate-800 border border-slate-700 space-y-3"
            data-testid="kiosk-key-setup-panel"
          >
            <div className="text-sm font-semibold text-white">{t('sweep.staffSetupPropertyKioskKey')}</div>
            <p className="text-xs text-slate-300">
              {t('sweep.generateAKioskKeyInProperties')}
            </p>
            <input
              type="password"
              value={keyDraft}
              onChange={(e) => setKeyDraft(e.target.value)}
              placeholder={t('sweep.akKiosk')}
              className="w-full min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-base sm:text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              data-testid="kiosk-key-input"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowKeySetup(false)}
                className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-sm font-medium transition"
              >
                {t('common.cancel')}
              </button>
              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-semibold transition"
                data-testid="kiosk-key-save-btn"
              >
                {t('sweep.saveKeyOnTablet')}
              </button>
            </div>
          </form>
        )}

        {error && (
          <div className="w-full mb-6 p-4 rounded-2xl bg-red-950/80 border border-red-500/50 flex items-center gap-3 text-red-200" data-testid="kiosk-error">
            <AlertTriangle className="w-6 h-6 shrink-0 text-red-400" />
            <span className="text-sm">{error}</span>
          </div>
        )}

        {/* STEP 1: WELCOME SCREEN */}
        {step === "welcome" && (
          <div className="w-full text-center py-6 sm:py-12 flex flex-col items-center gap-5 sm:gap-6" data-testid="kiosk-welcome-screen">
            <div className="w-24 h-24 rounded-full bg-blue-500/10 border-2 border-blue-500/30 flex items-center justify-center mb-2 animate-pulse">
              <KeyRound className="w-12 h-12 text-blue-400" />
            </div>
            <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
              {t('sweep.welcomeToYourStay')}
            </h2>
            <p className="text-base sm:text-lg text-slate-300 max-w-lg">
              {t('sweep.checkInVerifyYourIdentityAnd')}
            </p>
            <button
              type="button"
              onClick={() => setStep("lookup")}
              className="mt-4 sm:mt-6 w-full sm:w-auto min-h-[56px] px-6 sm:px-10 py-4 sm:py-5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-lg sm:text-xl font-bold tracking-wide shadow-lg shadow-blue-500/25 flex items-center justify-center gap-3 transition-transform active:scale-95"
              data-testid="kiosk-begin-btn"
            >
              {t('sweep.touchToBeginCheckIn')} <ArrowRight className="w-6 h-6 shrink-0" />
            </button>
          </div>
        )}

        {/* STEP 2: LOOKUP RESERVATION */}
        {step === "lookup" && (
          <div className="w-full max-w-md bg-slate-800/60 p-6 sm:p-8 rounded-3xl border border-slate-700/60 backdrop-blur" data-testid="kiosk-lookup-screen">
            <h2 className="text-2xl font-bold mb-2">{t('sweep.findYourReservation')}</h2>
            <p className="text-sm text-slate-400 mb-6">{t('sweep.enterYourBookingReferenceAndLast')}</p>

            <form onSubmit={handleLookup} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
                  {t('sweep.bookingReference')}
                </label>
                <input
                  type="text"
                  value={refInput}
                  onChange={(e) => setRefInput(e.target.value.toUpperCase())}
                  placeholder={t('sweep.egBookingCodeShort')}
                  className="w-full px-5 py-4 rounded-xl bg-slate-900 border border-slate-700 text-lg font-mono tracking-wider focus:outline-none focus:ring-2 focus:ring-blue-500"
                  autoFocus
                  data-testid="kiosk-ref-input"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-2">
                  {t('sweep.guestLastName')}
                </label>
                <input
                  type="text"
                  value={lastNameInput}
                  onChange={(e) => setLastNameInput(e.target.value)}
                  placeholder={t('sweep.egLastNameSharma')}
                  className="w-full px-5 py-4 rounded-xl bg-slate-900 border border-slate-700 text-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  data-testid="kiosk-lastname-input"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-4 py-4 rounded-xl bg-blue-600 hover:bg-blue-500 font-bold text-lg transition flex items-center justify-center gap-2"
                data-testid="kiosk-lookup-submit"
              >
                {loading ? "Searching…" : "Continue"}
              </button>
            </form>
          </div>
        )}

        {/* STEP 3: SCAN ID */}
        {step === "id-scan" && (
          <div className="w-full max-w-xl bg-slate-800/60 p-6 sm:p-8 rounded-3xl border border-slate-700/60 flex flex-col items-center" data-testid="kiosk-id-scan-screen">
            <h2 className="text-2xl font-bold mb-1">{t('sweep.verifyGovernmentId')}</h2>
            <p className="text-sm text-slate-400 mb-6 text-center">
              {t('sweep.pleasePresentYourAadhaarPassportDriving')}
            </p>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileUpload}
              className="hidden"
              data-testid="kiosk-file-upload-input"
            />

            {cameraError && !capturedPreview && (
              <div className="w-full mb-4 p-4 rounded-2xl bg-amber-950/70 border border-amber-500/40 text-amber-200 text-sm flex flex-col gap-3" data-testid="kiosk-camera-fallback">
                <span>{cameraError}</span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="self-start min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-semibold text-sm inline-flex items-center gap-2"
                  data-testid="kiosk-upload-fallback-btn"
                >
                  <Upload className="w-4 h-4" /> {t('sweep.uploadIdPhoto')}
                </button>
              </div>
            )}

            {capturedPreview ? (
              <div className="flex flex-col items-center gap-4 w-full">
                <img src={capturedPreview} alt="Captured ID" className="w-full max-h-72 object-cover rounded-2xl border-2 border-emerald-500/50" />
                {qualityWarnings.length > 0 && (
                  <div className="w-full p-3 rounded-xl bg-amber-950/70 border border-amber-500/40 text-amber-200 text-xs" data-testid="kiosk-quality-warning">
                    {qualityWarnings.join(" ")}
                  </div>
                )}
                {ocrScanning && (
                  <p className="text-xs text-blue-300" data-testid="kiosk-ocr-scanning">{t('sweep.readingIdDetails')}</p>
                )}
                {!ocrScanning && !scannedDocLabel && (
                  <button
                    type="button"
                    onClick={() => void runOcrOnCaptured()}
                    className="self-start min-h-[44px] px-4 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-sm font-medium text-slate-200 inline-flex items-center gap-1.5"
                    data-testid="kiosk-read-ocr-btn"
                  >
                    <ScanLine className="w-4 h-4" /> {t('sweep.autoReadIdDetails')}
                  </button>
                )}
                {(scannedDocLabel || scannedName || scannedMaskedId) && (
                  <div className="w-full p-3 rounded-xl bg-slate-900/80 border border-slate-700 text-xs text-slate-200 space-y-1" data-testid="kiosk-ocr-preview">
                    {scannedDocLabel && <div><span className="text-slate-400">Detected:</span> {scannedDocLabel}</div>}
                    {scannedName && <div><span className="text-slate-400">Name:</span> {scannedName}</div>}
                    {scannedMaskedId && <div><span className="text-slate-400">ID:</span> {scannedMaskedId}</div>}
                  </div>
                )}
                <div className="flex gap-4 w-full">
                  <button
                    type="button"
                    onClick={retakePhoto}
                    className="flex-1 min-h-[48px] py-3 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold text-sm transition"
                  >
                    {t('selfCheckIn.retakePhoto')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep("house-rules")}
                    className="flex-1 min-h-[48px] py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 font-semibold text-sm transition"
                    data-testid="kiosk-id-confirm-btn"
                  >
                    {t('sweep.useThisPhoto')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="relative w-full aspect-video bg-black rounded-2xl overflow-hidden border border-slate-700 flex items-center justify-center">
                <video ref={videoRef} playsInline autoPlay muted className="w-full h-full object-cover" />
                <div className="absolute inset-8 border-2 border-dashed border-blue-400/80 rounded-xl pointer-events-none flex items-center justify-center">
                  <span className="text-xs font-medium bg-black/60 px-3 py-1.5 rounded-full text-blue-200">
                    {t('sweep.alignIdCardInsideThisBox')}
                  </span>
                </div>
              </div>
            )}

            {!capturedPreview && (
              <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={capturePhoto}
                  className="px-6 sm:px-8 py-4 rounded-xl bg-blue-600 hover:bg-blue-500 font-bold flex items-center gap-2 text-base sm:text-lg transition active:scale-95"
                  data-testid="kiosk-capture-btn"
                >
                  <Camera className="w-5 h-5" /> {t('sweep.captureIdPhoto')}
                </button>
                <button
                  type="button"
                  onClick={() => setScannerOpen(true)}
                  className="px-5 py-4 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold flex items-center gap-2 text-sm transition"
                  data-testid="kiosk-guided-scanner-btn"
                >
                  <ScanLine className="w-4 h-4" /> {t('sweep.scanFrontBack')}
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-5 py-4 rounded-xl bg-slate-700 hover:bg-slate-600 font-semibold flex items-center gap-2 text-sm transition"
                  data-testid="kiosk-upload-btn"
                >
                  <Upload className="w-4 h-4" /> {t('sweep.uploadPhoto')}
                </button>
                <button
                  type="button"
                  onClick={() => { stopCamera(); setStep("house-rules"); }}
                  className="px-5 py-4 rounded-xl bg-slate-700 hover:bg-slate-600 text-sm font-semibold transition"
                  data-testid="kiosk-id-skip-btn"
                >
                  {t('sweep.idVerifiedAtDesk')}
                </button>
              </div>
            )}

            {details && (
              <IdScannerDialog
                open={scannerOpen}
                bookingRef={details.bookingRef}
                lastName={lastNameInput.trim() || undefined}
                onClose={() => setScannerOpen(false)}
                onConfirm={handleScannerConfirm}
              />
            )}
          </div>
        )}

        {/* STEP 4: HOUSE RULES & SIGNATURE */}
        {step === "house-rules" && (
          <div className="w-full max-w-xl bg-slate-800/60 p-6 sm:p-8 rounded-3xl border border-slate-700/60" data-testid="kiosk-rules-screen">
            <h2 className="text-2xl font-bold mb-1">{t('sweep.houseRulesTerms')}</h2>
            <p className="text-sm text-slate-400 mb-4">{t('sweep.pleaseReviewAndSignWithYour')}</p>

            <div className="p-4 rounded-xl bg-slate-900 text-xs text-slate-300 max-h-36 overflow-y-auto mb-4 border border-slate-800 space-y-1">
              <p>{t('sweep.checkOutTimeIsStrictlyAm')}</p>
              <p>{t('sweep.quietHoursAreObservedBetweenPm')}</p>
              <p>{t('sweep.smokingIsStrictlyProhibitedInsideThe')}</p>
              <p>{t('sweep.guestsAreResponsibleForAnyDamages')}</p>
            </div>

            <div className="mb-4">
              <div className="flex justify-between items-center mb-1">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  {t('sweep.touchSignaturePad')}
                </label>
                <button
                  type="button"
                  onClick={clearSignature}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg px-3 text-xs font-medium text-slate-300 hover:bg-slate-700/60 hover:text-white transition"
                >
                  {t('searchPage.clear')}
                </button>
              </div>
              <canvas
                ref={canvasRef}
                width={500}
                height={150}
                onPointerDown={startDrawing}
                onPointerMove={draw}
                onPointerUp={stopDrawing}
                className="w-full h-36 bg-white rounded-xl touch-none cursor-crosshair border border-slate-700"
                data-testid="kiosk-signature-pad"
              />
            </div>

            <button
              type="button"
              disabled={loading || !hasSignature}
              onClick={handleFinalize}
              className="w-full py-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-bold text-lg transition"
              data-testid="kiosk-rules-confirm-btn"
            >
              {loading ? "Completing Check-In…" : "Accept & Complete Check-In"}
            </button>
          </div>
        )}

        {/* STEP 5: ACCESS PASS / ROOM CODE */}
        {step === "pass" && details && (
          <div className="w-full max-w-lg bg-slate-800/80 p-6 sm:p-8 rounded-3xl border border-emerald-500/40 text-center flex flex-col items-center" data-testid="kiosk-pass-screen">
            <div className="w-16 h-16 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center mb-3 text-emerald-400">
              <CheckCircle2 className="w-10 h-10" />
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold mb-1" data-testid="kiosk-pass-heading">
              {isTrulyCheckedIn ? "You Are Checked In!" : "Check-in details received, the desk will confirm"}
            </h2>
            <p className="text-slate-400 text-sm mb-6">{t('sweep.welcome')} {details.guestName || "Guest"}. {t('sweep.enjoyYourStay')}</p>

            {Number(extraGuestChargeInr) > 0 && (
              <p
                data-testid="checkin-extra-guest-charge"
                data-extra-guests-pending={extraGuestsPendingApproval ?? undefined}
                className="w-full mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm font-semibold text-amber-200 text-left"
              >
                {t("r5.selfCheckIn.extraGuestCharge", {
                  amount: `₹${Number(extraGuestChargeInr).toLocaleString("en-IN")}`,
                })}
              </p>
            )}

            <div className="w-full bg-slate-900/90 p-5 rounded-2xl border border-slate-700/80 mb-4 text-left space-y-3">
              <div>
                <span className="text-xs uppercase tracking-wider text-slate-400 font-semibold block">{t('sweep.roomListing')}</span>
                <span className="text-lg font-bold text-white">{details.listingName}</span>
              </div>

              {!accessReleased && blockedReason && (
                <div className="pt-2 border-t border-slate-800 text-amber-300 text-xs flex items-start gap-2" data-testid="kiosk-access-blocked">
                  <Lock className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{blockedReason}</span>
                </div>
              )}

              {accessReleased && shownBunkLabel && (
                <div className="pt-2 border-t border-slate-800" data-testid="kiosk-bunk-label">
                  <span className="text-xs uppercase tracking-wider text-emerald-400 font-semibold block">{t('sweep.assignedBunkRoom')}</span>
                  <span className="text-lg font-bold text-white block mt-0.5">{shownBunkLabel}</span>
                </div>
              )}

              {accessReleased && shownDoorCode && (
                <div className="pt-2 border-t border-slate-800" data-testid="kiosk-door-code">
                  <span className="text-xs uppercase tracking-wider text-amber-400 font-semibold block flex items-center gap-1.5">
                    <KeyRound className="w-4 h-4" /> {t('sweep.doorLockAccessPin')}
                  </span>
                  <span className="text-2xl font-mono font-extrabold tracking-widest text-amber-300 block mt-0.5">
                    {shownDoorCode}
                  </span>
                </div>
              )}

              {details.wifiName && (
                <div className="pt-2 border-t border-slate-800">
                  <span className="text-xs uppercase tracking-wider text-blue-400 font-semibold block flex items-center gap-1.5">
                    <Wifi className="w-4 h-4" /> {t('sweep.guestWiFiNetwork')}
                  </span>
                  <span className="text-sm font-semibold text-white block">
                    {details.wifiName} {details.wifiPassword ? `(PW: ${details.wifiPassword})` : ""}
                  </span>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={resetKiosk}
              className="w-full min-h-[52px] py-4 rounded-xl bg-slate-700 hover:bg-slate-600 font-bold text-base transition"
              data-testid="kiosk-done-btn"
            >
              {t('sweep.doneReturnToWelcome')}
            </button>
          </div>
        )}
      </div>

      {/* Kiosk Footer */}
      <footer className="px-4 pt-4 pb-24 sm:pb-4 border-t border-slate-800/80 text-center text-xs text-slate-300">
        {t('sweep.poweredByAtlasPmsInactivityAuto')}
      </footer>
    </div>
  );
}
