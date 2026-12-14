import { useEffect, useRef, useState } from "react";
import { BookOpen, CreditCard, IdCard, Loader2, X } from "lucide-react";
import {
  IdScanRejectedError,
  IdScanUnavailableError,
  prepareImageForStorage,
  scanGuestIdImage,
  type IdScanHint,
} from "./idScanApi";
import { mergeScanResults } from "./mergeScanResults";
import {
  buildMaskedNumber,
  emptyIdScanFields,
  last4OfMasked,
  type IdScanConfirmed,
  type IdScanDocumentChoice,
  type IdScanDocumentType,
  type IdScanFields,
  type IdScanResult,
} from "./idScanTypes";
import { ID1_ASPECT, PASSPORT_ASPECT } from "./cardEdgeDetector";
import { checkStaticImageQuality } from "./imageQualityCheck";
import IdCameraStage from "./IdCameraStage";
import IdScanReview, { type IdScanNotice } from "./IdScanReview";
import { useTranslation } from '@/hooks/useTranslation';

export type { IdScanConfirmed, IdScanDocumentChoice, IdScanDocumentType, IdScanFields, IdScanResult } from "./idScanTypes";

export interface IdScannerDialogProps {
  open: boolean;
  bookingRef: string;
  lastName?: string;
  token?: string;
  onClose: () => void;
  onConfirm: (result: IdScanConfirmed) => Promise<void> | void;
  currentNationality?: string;
  confirmLabel?: string;
  initialDocumentChoice?: IdScanDocumentChoice;
}

type Step = "choose" | "front" | "back" | "scanning" | "review";

const CHOICE_LABEL: Record<IdScanDocumentChoice, string> = {
  aadhaar: "Aadhaar card",
  passport: "Passport",
  other_id: "Driving licence / Voter ID",
};

const FRONT_INSTRUCTION: Record<IdScanDocumentChoice, string> = {
  aadhaar: "Place the front of your Aadhaar card inside the frame.",
  passport: "Open your passport at the photo page, with the two lines of code at the bottom, and place it inside the frame.",
  other_id: "Place the front of your driving licence or voter ID inside the frame.",
};

function errorMessage(err: unknown, fallback: string): string {
  const e = err as { message?: string } | null;
  return e?.message || fallback;
}

function fillBlanks(prev: IdScanFields, next: IdScanFields): IdScanFields {
  const out = { ...prev };
  (Object.keys(next) as (keyof IdScanFields)[]).forEach((k) => {
    if (!String(prev[k] ?? "").trim() && String(next[k] ?? "").trim()) {
      (out[k] as string) = next[k];
    }
  });
  return out;
}

function noticeFor(error: unknown): IdScanNotice {
  if (error instanceof IdScanUnavailableError) return { kind: error.reason };
  if (error instanceof IdScanRejectedError) return { kind: "rejected", message: error.message };
  return { kind: "unavailable" };
}

type Attempt = { result: IdScanResult } | { error: unknown };

interface ScanState {
  scanned: boolean;
  confidence: number;
  warnings: string[];
  yearOfBirth: number | null;
}

function IdScannerFlow({
  bookingRef,
  lastName,
  token,
  onClose,
  onConfirm,
  currentNationality,
  confirmLabel = "Confirm & continue",
  initialDocumentChoice,
}: IdScannerDialogProps) {
  const { t } = useTranslation();
  const [step, setStep] = useState<Step>(initialDocumentChoice ? "front" : "choose");
  const [choice, setChoice] = useState<IdScanDocumentChoice>(initialDocumentChoice ?? "aadhaar");
  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [qualityWarnings, setQualityWarnings] = useState<string[]>([]);
  const [scanNonce, setScanNonce] = useState(0);

  const [documentType, setDocumentType] = useState<IdScanDocumentType>("aadhaar_front");
  const [fields, setFields] = useState<IdScanFields>(emptyIdScanFields());
  const [last4, setLast4] = useState("");
  const [scan, setScan] = useState<ScanState>({ scanned: false, confidence: 0, warnings: [], yearOfBirth: null });
  const [notice, setNotice] = useState<IdScanNotice>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const reviewedOnceRef = useRef(false);
  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const aspect = choice === "passport" ? PASSPORT_ASPECT : ID1_ASPECT;

  const startScan = () => {
    setScanNonce((n) => n + 1);
    setStep("scanning");
  };

  useEffect(() => {
    if (step !== "scanning" || !frontFile) return undefined;
    const controller = new AbortController();
    let cancelled = false;
    const hintFront: IdScanHint = choice === "aadhaar" ? "aadhaar_front" : choice === "passport" ? "passport" : "auto";

    const attempt = async (file: File, hint: IdScanHint): Promise<Attempt> => {
      try {
        return {
          result: await scanGuestIdImage(file, { bookingRef, lastName, token, hint, signal: controller.signal }),
        };
      } catch (error) {
        if (cancelled) throw error;
        return { error };
      }
    };

    void (async () => {
      try {
        const f = await attempt(frontFile, hintFront);
        const frontUnavailable = "error" in f && f.error instanceof IdScanUnavailableError;
        const hintBack: IdScanHint = choice === "aadhaar" ? "aadhaar_back" : "auto";
        const b = backFile && !frontUnavailable ? await attempt(backFile, hintBack) : null;
        if (cancelled) return;

        const merged = mergeScanResults(choice, "result" in f ? f.result : null, b && "result" in b ? b.result : null);
        if (merged.swapped && backFile) {
          setFrontFile(backFile);
          setBackFile(frontFile);
        }
        let nextNotice: IdScanNotice = null;
        if (!merged.scanned) {
          const failure = "error" in f ? f.error : b && "error" in b ? b.error : null;
          nextNotice = failure ? noticeFor(failure) : { kind: "unreadable" };
        }

        const firstTime = !reviewedOnceRef.current;
        const withFallbackNationality = (v: IdScanFields): IdScanFields =>
          !v.nationalityName.trim() && currentNationality?.trim() ? { ...v, nationalityName: currentNationality.trim() } : v;
        if (firstTime) {
          setFields(withFallbackNationality(merged.fields));
          setLast4(last4OfMasked(merged.fields.maskedIdNumber));
          setDocumentType(merged.documentType);
        } else {
          setFields((prev) => withFallbackNationality(fillBlanks(prev, merged.fields)));
          setLast4((prev) => prev || last4OfMasked(merged.fields.maskedIdNumber));
          if (merged.scanned) setDocumentType(merged.documentType);
        }
        reviewedOnceRef.current = true;
        setScan({ scanned: merged.scanned, confidence: merged.confidence, warnings: merged.warnings, yearOfBirth: merged.yearOfBirth });
        setNotice(nextNotice);
        setStep("review");
      } catch {
        /* cancelled */
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, scanNonce, frontFile, backFile, choice, bookingRef, lastName, token]);

  const handleFile = async (file: File) => {
    setFileError(null);
    setQualityWarnings([]);
    let stored: File;
    try {
      stored = await prepareImageForStorage(file);
    } catch (err) {
      if (mountedRef.current) setFileError(errorMessage(err, "That photo can't be used. Please try another one."));
      return;
    }
    const quality = await checkStaticImageQuality(stored);
    if (!mountedRef.current) return;
    if (!quality.ok) setQualityWarnings(quality.warnings);

    if (step === "front") {
      setFrontFile(stored);
      setBackFile(null);
      if (choice === "aadhaar" || choice === "other_id") setStep("back");
      else startScan();
    } else if (step === "back") {
      setBackFile(stored);
      startScan();
    }
  };

  const pickChoice = (c: IdScanDocumentChoice) => {
    setChoice(c);
    setFileError(null);
    setQualityWarnings([]);
    setStep("front");
  };

  const startOver = () => {
    reviewedOnceRef.current = false;
    setFrontFile(null);
    setBackFile(null);
    setFields(emptyIdScanFields());
    setLast4("");
    setNotice(null);
    setSubmitError(null);
    setFileError(null);
    setQualityWarnings([]);
    setStep(initialDocumentChoice ? "front" : "choose");
  };

  const confirm = async () => {
    if (!frontFile || submitting) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onConfirm({
        documentType,
        front: frontFile,
        back: backFile && documentType !== "passport" ? backFile : undefined,
        fields: { ...fields, maskedIdNumber: buildMaskedNumber(last4, documentType) },
        scanned: scan.scanned,
        confidenceScore: scan.confidence,
        warnings: scan.warnings,
      });
    } catch (err) {
      if (mountedRef.current) setSubmitError(errorMessage(err, "Could not save the ID. Please try again."));
    } finally {
      if (mountedRef.current) setSubmitting(false);
    }
  };

  const busy = submitting || step === "scanning";
  const titles: Record<Step, string> = {
    choose: "Scan your ID",
    front: choice === "passport" ? "Scan passport photo page" : `Scan ${CHOICE_LABEL[choice].toLowerCase()} — front`,
    back: choice === "aadhaar" ? "Scan Aadhaar — back (optional)" : "Scan ID — back (optional)",
    scanning: "Reading ID…",
    review: "Check your details",
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="id-scanner-title"
      data-testid="id-scanner-dialog"
    >
      <div className="w-full sm:max-w-3xl max-h-[95vh] bg-white text-neutral-900 rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-neutral-200">
          <h2 id="id-scanner-title" className="text-base sm:text-lg font-bold text-neutral-900">
            {titles[step]}
          </h2>
          <button
            type="button"
            aria-label={t('sweep.closeScanner')}
            onClick={onClose}
            disabled={busy}
            className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4">
          {step === "choose" && (
            <>
              <p className="text-sm text-neutral-600">
                {t('sweep.whichIdAreYouUsingLay')}
              </p>
              <div className="flex flex-col gap-2.5">
                {(
                  [
                    { key: "aadhaar" as const, icon: <IdCard className="w-5 h-5 text-brand-primary" />, testId: "id-scan-choose-aadhaar", hint: t('sweep.frontThenOptionallyTheBackFor') },
                    { key: "passport" as const, icon: <BookOpen className="w-5 h-5 text-brand-primary" />, testId: "id-scan-choose-passport", hint: t('sweep.photoPageWithTheTwoCode') },
                    { key: "other_id" as const, icon: <CreditCard className="w-5 h-5 text-brand-primary" />, testId: "id-scan-choose-other", hint: t('sweep.frontThenOptionallyTheBackFor') },
                  ]
                ).map((o) => (
                  <button
                    key={o.key}
                    type="button"
                    onClick={() => pickChoice(o.key)}
                    data-testid={o.testId}
                    className="w-full min-h-16 flex items-center gap-3 rounded-xl border border-neutral-200 bg-white px-4 py-3 text-left hover:border-brand-primary hover:bg-neutral-50 transition"
                  >
                    {o.icon}
                    <div>
                      <div className="text-sm font-semibold text-neutral-900">{CHOICE_LABEL[o.key]}</div>
                      <div className="text-xs text-neutral-500">{o.hint}</div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}

          {(step === "front" || step === "back") && (
            <>
              <p className="text-sm text-neutral-600">
                {step === "front"
                  ? FRONT_INSTRUCTION[choice]
                  : choice === "aadhaar"
                    ? "The back of your Aadhaar card has your address. Scan it too, or skip it."
                    : "The back of a driving licence or voter ID often has your address. Scan it too, or skip it."}
              </p>
              {fileError && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900" role="alert">
                  {fileError}
                </div>
              )}
              {qualityWarnings.length > 0 && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900" data-testid="id-scan-quality-warning">
                  {qualityWarnings.join(" ")}
                </div>
              )}
              <IdCameraStage key={step} side={step} aspect={aspect} onFile={(f) => void handleFile(f)} />
            </>
          )}

          {step === "scanning" && (
            <div className="flex flex-col items-center justify-center gap-3 py-10" role="status" aria-live="polite" data-testid="id-scan-scanning">
              <Loader2 className="w-8 h-8 animate-spin text-brand-primary" />
              <p className="text-base font-medium text-neutral-900">{t('sweep.readingYourId')}</p>
              <p className="text-xs text-neutral-500 text-center">{t('sweep.ifThisTakesLongYouCan')}</p>
            </div>
          )}

          {step === "review" && frontFile && (
            <IdScanReview
              documentType={documentType}
              onDocumentTypeChange={setDocumentType}
              fields={fields}
              onFieldsChange={(patch) => setFields((prev) => ({ ...prev, ...patch }))}
              last4={last4}
              onLast4Change={setLast4}
              yearOfBirth={scan.yearOfBirth}
              frontFile={frontFile}
              backFile={backFile}
              confidence={scan.confidence}
              warnings={scan.warnings}
              scanned={scan.scanned}
              notice={notice}
              onRetry={startScan}
              submitError={submitError}
              disabled={submitting}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 border-t border-neutral-200 bg-neutral-50">
          {step === "back" && (
            <button
              type="button"
              onClick={startScan}
              data-testid="id-scan-skip-back"
              className="min-h-11 px-4 py-2 rounded-xl border border-neutral-300 bg-white text-sm font-medium text-neutral-700 hover:bg-neutral-100"
            >
              {t('sweep.skipBackSide')}
            </button>
          )}
          {step === "review" && (
            <button
              type="button"
              onClick={startOver}
              disabled={submitting}
              data-testid="id-scan-start-over"
              className="min-h-11 mr-auto px-4 py-2 rounded-xl border border-neutral-300 bg-white text-sm font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
            >
              {t('sweep.startOver2')}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            data-testid="id-scan-cancel"
            className="min-h-11 px-4 py-2 rounded-xl border border-neutral-300 bg-white text-sm font-medium text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
          >
            {t('common.cancel')}
          </button>
          {step === "review" && (
            <button
              type="button"
              onClick={() => void confirm()}
              disabled={submitting}
              data-testid="id-scan-confirm"
              className="min-h-11 px-5 py-2 rounded-xl bg-brand-primary text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
            >
              {submitting ? "Saving…" : confirmLabel}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function IdScannerDialog(props: IdScannerDialogProps) {
  if (!props.open) return null;
  return <IdScannerFlow {...props} />;
}
