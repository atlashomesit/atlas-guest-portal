import React, { useEffect, useState } from "react";
import { buildApiUrl, getApiHeaders } from "../../api/client";
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText, serverReason } from "@/utils/serverReason";

export interface SavedSearchPayload {
  destination?: string;
  checkIn?: string;
  checkOut?: string;
  flexDays?: number;
  stayLength?: string;
  guests?: number;
  maxPrice?: number;
  languages?: string[];
  safety?: string[];
  polygon?: string;
  contactChannel: "email" | "whatsapp";
  contactValue: string;
  consentGiven: boolean;
}

export interface SaveSearchModalProps {
  open: boolean;
  onClose: () => void;
  searchCriteria: Omit<SavedSearchPayload, "contactChannel" | "contactValue" | "consentGiven">;
}

export const SaveSearchModal: React.FC<SaveSearchModalProps> = ({
  open,
  onClose,
  searchCriteria,
}) => {
  const { t } = useTranslation();
  const [contactChannel, setContactChannel] = useState<"email" | "whatsapp">("email");
  const [contactValue, setContactValue] = useState("");
  const [consentGiven, setConsentGiven] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSaved(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = contactValue.trim();
    if (!trimmed) {
      setError(contactChannel === "email" ? t('sweep.pleaseEnterYourEmailAddress') : t('sweep.pleaseEnterYourWhatsappNumber'));
      return;
    }
    if (!consentGiven) {
      setError(t('sweep.pleaseConfirmConsentToReceiveSearch'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(buildApiUrl("/api/marketplace/saved-searches"), {
        method: "POST",
        headers: { ...getApiHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          ...searchCriteria,
          contactChannel,
          contactValue: trimmed,
          consentGiven: true,
        } satisfies SavedSearchPayload),
      });
      if (!res.ok) {
        throw new Error(serverReason(await res.json().catch(() => null)) ?? t('sweep.couldNotSaveSearchRightNow'));
      }
      setSaved(true);
    } catch (err) {
      setError(guestErrorText(err, t('sweep.couldNotSaveSearchRightNow')));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-search-modal-title"
      data-testid="save-search-modal"
      className="fixed inset-0 z-[var(--z-modal-scrim,90)] flex items-center justify-center bg-black/50 backdrop-blur-[2px] p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="save-search-modal-title" className="text-lg font-semibold text-neutral-900">
            {t('marketplace.saveThisSearch')}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('sweep.closeSaveSearchModal')}
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
          >
            ✕
          </button>
        </div>

        {saved ? (
          <div role="status" className="mt-4 space-y-3" data-testid="save-search-success">
            <p className="text-sm text-emerald-700 font-medium">
              {t('sweep.searchSavedWeLlAlertYou')}
            </p>
            <p className="text-xs text-neutral-500">
              {t('sweep.youCanUnsubscribeInOneTap')}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] w-full rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2"
            >
              {t('sweep.done')}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-3 space-y-4">
            <p className="text-sm text-neutral-600">
              {t('sweep.getNotifiedWhenAStayMatching')}
            </p>

            <div className="flex gap-2" role="radiogroup" aria-label={t('sweep.alertChannel')}>
              <button
                type="button"
                role="radio"
                aria-checked={contactChannel === "email"}
                onClick={() => setContactChannel("email")}
                className={`min-h-[44px] flex-1 rounded-xl border px-3 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 ${
                  contactChannel === "email"
                    ? "border-neutral-900 bg-neutral-900 text-white"
                    : "border-neutral-300 bg-white text-neutral-700"
                }`}
              >
                {t('checkout.email')}
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={contactChannel === "whatsapp"}
                onClick={() => setContactChannel("whatsapp")}
                className={`min-h-[44px] flex-1 rounded-xl border px-3 py-2 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 ${
                  contactChannel === "whatsapp"
                    ? "border-neutral-900 bg-neutral-900 text-white"
                    : "border-neutral-300 bg-white text-neutral-700"
                }`}
              >
                WhatsApp
              </button>
            </div>

            <div>
              <label htmlFor="save-search-contact" className="block text-xs font-medium text-neutral-700 mb-1">
                {contactChannel === "email" ? "Email address" : "WhatsApp number"}
              </label>
              <input
                id="save-search-contact"
                type={contactChannel === "email" ? "email" : "tel"}
                value={contactValue}
                onChange={(e) => setContactValue(e.target.value)}
                placeholder={contactChannel === "email" ? "you@example.com" : "+91 98765 43210"}
                className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm"
                required
              />
            </div>

            <label className="flex items-start gap-2 text-xs text-neutral-600">
              <input
                type="checkbox"
                checked={consentGiven}
                onChange={(e) => setConsentGiven(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                {t('sweep.iAgreeToReceiveAvailabilityAnd')}
              </span>
            </label>

            {error && (
              <p role="alert" className="text-xs text-red-600">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save search & enable alerts"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

export default SaveSearchModal;
