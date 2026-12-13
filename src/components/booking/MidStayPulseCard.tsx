import { useEffect, useState } from "react";
import { buildApiUrl, getApiHeaders } from "../../api/client";

interface MidStayPulseState {
  isInHouse: boolean;
  submitted: boolean;
  status?: "Great" | "NeedsAttention" | string | null;
  note?: string | null;
  opsTaskId?: number | null;
}

export function MidStayPulseCard({
  bookingId,
  token,
}: {
  bookingId: string | number;
  token: string;
}) {
  const [pulse, setPulse] = useState<MidStayPulseState | null>(null);
  const [showNoteForm, setShowNoteForm] = useState(false);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(
          buildApiUrl(`/api/guest/bookings/${bookingId}/mid-stay-pulse?t=${encodeURIComponent(token)}`),
          { headers: getApiHeaders() },
        );
        if (!res.ok) return;
        const data = (await res.json()) as MidStayPulseState;
        if (!cancelled) setPulse(data);
      } catch {
        // non-blocking optional card
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [bookingId, token]);

  if (!pulse || !pulse.isInHouse) return null;

  const submit = async (status: "Great" | "NeedsAttention", noteText?: string) => {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(
        buildApiUrl(`/api/guest/bookings/${bookingId}/mid-stay-pulse?t=${encodeURIComponent(token)}`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getApiHeaders() },
          body: JSON.stringify({
            status,
            ...(noteText && noteText.trim() ? { note: noteText.trim() } : {}),
          }),
        },
      );
      if (!res.ok) {
        setError("Could not send your check-in pulse. Please try again.");
        return;
      }
      const data = (await res.json()) as { status?: string; note?: string | null; opsTaskId?: number | null };
      setPulse({
        isInHouse: true,
        submitted: true,
        status: data.status ?? status,
        note: data.note ?? noteText ?? null,
        opsTaskId: data.opsTaskId ?? null,
      });
      setShowNoteForm(false);
    } catch {
      setError("Could not send your check-in pulse. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (pulse.submitted) {
    return (
      <div
        data-testid="mid-stay-pulse-confirmed"
        className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
      >
        {pulse.status === "NeedsAttention"
          ? "Thanks for letting us know — our team has been alerted and will follow up shortly."
          : "Thanks! Glad everything is going great with your stay."}
      </div>
    );
  }

  return (
    <div
      data-testid="mid-stay-pulse-card"
      className="rounded-xl border border-border-subtle bg-bg-surface p-4 space-y-3"
    >
      <div>
        <p className="text-sm font-semibold text-text-primary">How is your stay going so far?</p>
        <p className="text-xs text-text-secondary">
          One tap lets your host know everything is smooth — or flags anything that needs attention.
        </p>
      </div>
      {error && (
        <p className="text-xs text-red-600" role="alert">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={submitting}
          data-testid="mid-stay-pulse-great"
          onClick={() => void submit("Great")}
          className="rounded-lg border border-emerald-600 bg-emerald-50 px-3.5 py-2 text-sm font-medium text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
        >
          Everything is great
        </button>
        <button
          type="button"
          disabled={submitting}
          data-testid="mid-stay-pulse-needs-attention"
          onClick={() => setShowNoteForm(true)}
          className="rounded-lg border border-amber-600 bg-amber-50 px-3.5 py-2 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-50"
        >
          Needs attention
        </button>
      </div>
      {showNoteForm && (
        <div className="space-y-2 pt-1">
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Tell us what needs attention (optional, e.g. AC remote, extra towels)"
            data-testid="mid-stay-pulse-note"
            className="w-full rounded-lg border border-border-subtle bg-white p-2 text-sm text-text-primary"
          />
          <button
            type="button"
            disabled={submitting}
            data-testid="mid-stay-pulse-submit"
            onClick={() => void submit("NeedsAttention", note)}
            className="rounded-lg bg-brand-primary px-4 py-2 text-sm font-semibold text-white hover:bg-brand-primary/90 disabled:opacity-50"
          >
            {submitting ? "Sending..." : "Send to host"}
          </button>
        </div>
      )}
    </div>
  );
}
