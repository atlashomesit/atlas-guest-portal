import { useEffect, useState } from "react";
import { AlertTriangle, Info, RotateCw } from "lucide-react";
import {
  ID_SCAN_CONFIDENCE_LABEL,
  ID_SCAN_DOCUMENT_LABEL,
  ID_SCAN_WARNING_TEXT,
  idMaskPrefix,
  idScanConfidenceBand,
  isAadhaarType,
  sanitizeLast4,
  type IdScanDocumentType,
  type IdScanFields,
} from "./idScanTypes";
import { useTranslation } from '@/hooks/useTranslation';

export type IdScanNotice =
  | { kind: "unavailable" | "rate_limited" | "network" | "unreadable" | "rejected"; message?: string }
  | null;

const NOTICE_TEXT: Record<NonNullable<IdScanNotice>["kind"], string> = {
  unavailable: "Automatic reading isn't available right now. Enter the details below — the photo will still be attached.",
  rate_limited: "Too many scans in a short time. Enter the details below, or try again in a moment — the photo will still be attached.",
  network: "Couldn't reach the server to read this ID. Enter the details below — the photo will still be attached.",
  unreadable: "We couldn't read this ID. Enter the details below, or try again with a clearer photo — the photo will still be attached.",
  rejected: "This photo couldn't be read. Enter the details below, or retake it — the photo will still be attached.",
};

const REVIEW_TYPE_OPTIONS: IdScanDocumentType[] = ["aadhaar_front", "aadhaar_back", "passport", "driving_licence", "voter_id"];

function useObjectUrl(file: File | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file || typeof URL === "undefined" || typeof URL.createObjectURL !== "function") {
      setUrl(null);
      return undefined;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);
  return url;
}

export interface IdScanReviewProps {
  documentType: IdScanDocumentType;
  onDocumentTypeChange: (type: IdScanDocumentType) => void;
  fields: IdScanFields;
  onFieldsChange: (patch: Partial<IdScanFields>) => void;
  last4: string;
  onLast4Change: (last4: string) => void;
  yearOfBirth: number | null;
  frontFile: File;
  backFile: File | null;
  confidence: number;
  warnings: string[];
  scanned: boolean;
  notice: IdScanNotice;
  onRetry: () => void;
  retrying?: boolean;
  submitError: string | null;
  disabled?: boolean;
}

export default function IdScanReview(props: IdScanReviewProps) {
  const { t } = useTranslation();
  const {
    documentType,
    onDocumentTypeChange,
    fields,
    onFieldsChange,
    last4,
    onLast4Change,
    yearOfBirth,
    frontFile,
    backFile,
    confidence,
    warnings,
    scanned,
    notice,
    onRetry,
    retrying = false,
    submitError,
    disabled = false,
  } = props;

  const [shown, setShown] = useState<"front" | "back">("front");
  const frontUrl = useObjectUrl(frontFile);
  const backUrl = useObjectUrl(backFile);
  const imageUrl = shown === "back" && backUrl ? backUrl : frontUrl;

  const band = idScanConfidenceBand(confidence);
  const warningItems = warnings.map((code) => ({ code, ...(ID_SCAN_WARNING_TEXT[code] ?? null) })).filter((w) => !!w.text);
  const strong = warningItems.filter((w) => w.severity === "warning");
  const hints = warningItems.filter((w) => w.severity === "info");
  const isAadhaar = isAadhaarType(documentType);

  return (
    <div data-testid="id-scan-review" className="grid grid-cols-1 md:grid-cols-12 gap-4">
      <div className="md:col-span-5 rounded-xl border border-neutral-200 bg-neutral-50 p-3 flex flex-col gap-2 self-start">
        {backFile && (
          <div className="inline-flex self-center rounded-lg border border-neutral-200 bg-white p-0.5" role="group" aria-label={t('sweep.capturedSide')}>
            <button
              type="button"
              onClick={() => setShown("front")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium ${shown === "front" ? "bg-brand-primary text-white" : "text-neutral-700"}`}
            >
              {t('sweep.front')}
            </button>
            <button
              type="button"
              onClick={() => setShown("back")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium ${shown === "back" ? "bg-brand-primary text-white" : "text-neutral-700"}`}
            >
              {t('common.back')}
            </button>
          </div>
        )}
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={shown === "back" ? t('sweep.capturedIdBack') : t('sweep.capturedIdFront')}
            data-testid="id-scan-preview"
            className="w-full max-h-56 md:max-h-80 object-contain rounded-lg bg-white"
          />
        ) : (
          <p className="text-sm text-neutral-500 p-4 text-center">{frontFile.name}</p>
        )}
        <p className="text-xs text-neutral-500 text-center truncate">
          {shown === "back" && backFile ? backFile.name : frontFile.name}
        </p>
      </div>

      <div className="md:col-span-7 flex flex-col gap-3 min-w-0">
        {notice && (
          <div
            data-testid="id-scan-manual-note"
            className="rounded-xl border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-xs text-blue-900 flex items-center justify-between gap-2"
          >
            <div className="flex items-start gap-2">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-600" />
              <span>{notice.kind === "rejected" && notice.message ? notice.message : NOTICE_TEXT[notice.kind]}</span>
            </div>
            <button
              type="button"
              onClick={onRetry}
              disabled={disabled || retrying}
              data-testid="id-scan-retry"
              className="shrink-0 inline-flex items-center gap-1 rounded-lg border border-blue-300 bg-white px-2.5 py-1.5 text-xs font-medium text-blue-800 hover:bg-blue-100 disabled:opacity-50"
            >
              <RotateCw className="w-3.5 h-3.5" />
              {retrying ? "Reading…" : "Try again"}
            </button>
          </div>
        )}

        {scanned && (
          <div className="flex items-center gap-2 flex-wrap">
            <span
              data-testid="id-scan-confidence"
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                band === "high"
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : band === "medium"
                    ? "border-amber-300 bg-amber-50 text-amber-800"
                    : "border-red-300 bg-red-50 text-red-800"
              }`}
            >
              {ID_SCAN_CONFIDENCE_LABEL[band]}
            </span>
            <span className="text-xs text-neutral-500">{t('sweep.checkEachFieldAgainstYourId')}</span>
          </div>
        )}

        {strong.map((w) => (
          <div
            key={w.code}
            data-testid={`id-scan-warning-${w.code}`}
            className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 flex items-start gap-2"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
            <span>{w.text}</span>
          </div>
        ))}

        {hints.length > 0 && (
          <ul className="list-disc pl-5 text-xs text-neutral-600 space-y-0.5">
            {hints.map((w) => (
              <li key={w.code}>{w.text}</li>
            ))}
          </ul>
        )}

        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">{t('sweep.documentType')}</label>
          <select
            value={documentType === "unknown" ? "aadhaar_front" : documentType}
            onChange={(e) => onDocumentTypeChange(e.target.value as IdScanDocumentType)}
            disabled={disabled}
            data-testid="id-scan-field-documentType"
            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            {REVIEW_TYPE_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {ID_SCAN_DOCUMENT_LABEL[t]}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">{t('checkout.fullName')}</label>
          <input
            type="text"
            value={fields.fullName}
            onChange={(e) => onFieldsChange({ fullName: e.target.value })}
            disabled={disabled}
            maxLength={200}
            autoComplete="off"
            data-testid="id-scan-field-fullName"
            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">{t('selfCheckIn.dateOfBirth')}</label>
            <input
              type="date"
              value={fields.dateOfBirth}
              onChange={(e) => onFieldsChange({ dateOfBirth: e.target.value })}
              disabled={disabled}
              data-testid="id-scan-field-dob"
              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-brand-primary"
            />
            {!fields.dateOfBirth && yearOfBirth && (
              <p className="text-[11px] text-neutral-500 mt-1">{t('sweep.onlyTheYearOfBirthIs', { yearOfBirth })}</p>
            )}
          </div>
          <div>
            <label className="block text-xs font-medium text-neutral-700 mb-1">{t('sweep.gender')}</label>
            <select
              value={fields.gender}
              onChange={(e) => onFieldsChange({ gender: e.target.value as IdScanFields["gender"] })}
              disabled={disabled}
              data-testid="id-scan-field-gender"
              className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-brand-primary"
            >
              <option value="">{t('sweep.notStated')}</option>
              <option value="Male">{t('sweep.male')}</option>
              <option value="Female">{t('sweep.female')}</option>
              <option value="Other">{t('selfCheckIn.visaOther')}</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">{t('sweep.idNumberLastCharacters')}</label>
          <div className="flex items-center rounded-lg border border-neutral-300 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-brand-primary">
            <span className="px-3 py-2 bg-neutral-100 text-xs font-mono text-neutral-600 border-r border-neutral-300">
              {idMaskPrefix(documentType)}
            </span>
            <input
              type="text"
              value={last4}
              onChange={(e) => onLast4Change(sanitizeLast4(e.target.value))}
              disabled={disabled}
              maxLength={4}
              autoComplete="off"
              data-testid="id-scan-field-last4"
              className="flex-1 px-3 py-2 text-sm font-mono text-neutral-900 focus:outline-none"
            />
          </div>
          <p className="text-[11px] text-neutral-500 mt-1">{t('sweep.onlyTheLastFourCharactersAre')}</p>
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">{t('checkout.nationality')}</label>
          <input
            type="text"
            value={fields.nationalityName}
            onChange={(e) => onFieldsChange({ nationalityName: e.target.value })}
            disabled={disabled}
            maxLength={100}
            data-testid="id-scan-field-nationality"
            placeholder={t('sweep.egIndia')}
            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
          <p className="text-[11px] text-neutral-500 mt-1">
            {isAadhaar
              ? t('sweep.citizenshipCountryAadhaarHint')
              : t('sweep.citizenshipCountry')}
          </p>
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">{t('sweep.addressForCheckingOnly')}</label>
          <textarea
            rows={2}
            value={fields.address}
            onChange={(e) => onFieldsChange({ address: e.target.value })}
            disabled={disabled}
            maxLength={500}
            data-testid="id-scan-field-address"
            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
        </div>

        <div className="sm:max-w-48">
          <label className="block text-xs font-medium text-neutral-700 mb-1">{t('sweep.pincode')}</label>
          <input
            type="text"
            inputMode="numeric"
            value={fields.pincode}
            onChange={(e) => onFieldsChange({ pincode: e.target.value.replace(/\D/g, "").slice(0, 6) })}
            disabled={disabled}
            maxLength={6}
            data-testid="id-scan-field-pincode"
            className="w-full rounded-lg border border-neutral-300 bg-white px-3 py-2 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
        </div>

        {submitError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800" role="alert" data-testid="id-scan-submit-error">
            {submitError}
          </div>
        )}
      </div>
    </div>
  );
}
