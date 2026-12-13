import React, { useEffect, useState } from "react";
import { buildApiUrl, getApiHeaders } from "../../api/client";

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
      setError(contactChannel === "email" ? "Please enter your email address." : "Please enter your WhatsApp number.");
      return;
    }
    if (!consentGiven) {
      setError("Please confirm consent to receive search alerts.");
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
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.message || "Could not save search right now. Please try again.");
      }
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save search right now.");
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <h2 id="save-search-modal-title" className="text-lg font-semibold text-neutral-900">
            Save this search
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save search modal"
            className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
          >
            ✕
          </button>
        </div>

        {saved ? (
          <div role="status" className="mt-4 space-y-3" data-testid="save-search-success">
            <p className="text-sm text-emerald-700 font-medium">
              Search saved! We&apos;ll alert you when a matching stay opens up or drops in price.
            </p>
            <p className="text-xs text-neutral-500">
              You can unsubscribe in one tap from any alert.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] w-full rounded-xl bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900 focus-visible:ring-offset-2"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-3 space-y-4">
            <p className="text-sm text-neutral-600">
              Get notified when a stay matching your filters opens up or drops in price.
            </p>

            <div className="flex gap-2" role="radiogroup" aria-label="Alert channel">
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
                Email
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
                I agree to receive availability and price-drop alerts for this search (DPDP consent; one-tap unsubscribe anytime).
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
