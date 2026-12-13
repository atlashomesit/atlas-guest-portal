import { FormEvent, useState } from "react";
import { createPortal } from "react-dom";
import { buildApiUrl } from "@/api/client";
import { useTranslation } from '@/hooks/useTranslation';

const REASONS = [
  "Misleading photos or description",
  "Wrong map location",
  "Safety concern",
  "Suspected scam or fraud",
  "Other",
] as const;

export default function ReportListingModal({
  listingId,
  open,
  onClose,
}: {
  listingId: number;
  open: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<string>(REASONS[0]);
  const [note, setNote] = useState("");
  const [status, setStatus] = useState<"idle" | "submitting" | "done" | "error">("idle");

  if (!open) return null;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setStatus("submitting");
    try {
      const res = await fetch(buildApiUrl(`/marketplace/listings/${listingId}/report`), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ reason, note: note.trim() || null }),
      });
      if (res.status === 202) {
        setStatus("done");
        return;
      }
      setStatus("error");
    } catch {
      setStatus("error");
    }
  }

  // Portalled and above the cookie notice and booking bar, which otherwise cover the Submit button.
  return createPortal(
    <div style={{ zIndex: 10000 }} className="fixed inset-0 flex items-end sm:items-center justify-center bg-black/40 p-4" role="dialog" aria-labelledby="report-listing-title">
      <form
        onSubmit={submit}
        className="w-full max-w-md rounded-2xl bg-bg-surface p-5 shadow-lg"
        data-testid="report-listing-modal"
      >
        <h2 id="report-listing-title" className="text-lg font-semibold text-text-primary mb-3">
          {t('sweep.reportThisListing')}
        </h2>
        <label className="block text-sm font-medium mb-1" htmlFor="report-reason">
          {t('sweep.reason')}
        </label>
        <select
          id="report-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm mb-3 min-h-[44px]"
        >
          {REASONS.map((r) => (
            <option key={r} value={r}>
              {r}
            </option>
          ))}
        </select>
        <label className="block text-sm font-medium mb-1" htmlFor="report-note">
          {t('sweep.detailsOptional')}
        </label>
        <textarea
          id="report-note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={3}
          maxLength={500}
          className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm mb-4"
        />
        {status === "done" && (
          <p className="text-sm text-green-700 mb-3" role="status">
            {t('sweep.thanksOurTeamWillReviewThis')}
          </p>
        )}
        {status === "error" && (
          <p className="text-sm text-red-700 mb-3" role="alert">
            {t('sweep.couldNotSendReportTryAgain')}
          </p>
        )}
        <div className="flex gap-2 justify-end">
          <button type="button" className="min-h-[44px] px-4 text-sm font-medium" onClick={onClose}>
            {t('common.close')}
          </button>
          <button
            type="submit"
            disabled={status === "submitting" || status === "done"}
            className="min-h-[44px] rounded-xl bg-brand-primary px-4 text-sm font-medium text-white disabled:opacity-60"
          >
            {status === "submitting" ? "Sending…" : "Submit report"}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}