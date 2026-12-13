import { useEffect, useState } from "react";
import { buildApiUrl, getApiHeaders } from "@/api/client";
import { useTranslation } from '@/hooks/useTranslation';

export interface BnbCustomQuestion {
  id: string;
  label: string;
  fieldType: "Text" | "Boolean" | "Select";
  options?: string[] | null;
  required: boolean;
  showOnToday: boolean;
}

interface BnbCustomQuestionsSectionProps {
  bookingId: number;
  token: string;
}

/**
 * BNB-101: Renders per-property B&B custom check-in questions (Text | Boolean | Select)
 * and persists guest answers via POST /api/guest/bookings/{id}/custom-answers?t=<token>.
 */
export default function BnbCustomQuestionsSection({ bookingId, token }: BnbCustomQuestionsSectionProps) {
  const { t } = useTranslation();
  const [questions, setQuestions] = useState<BnbCustomQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!bookingId || !token) return;
    let cancelled = false;
    fetch(
      buildApiUrl(`/api/guest/bookings/${bookingId}/custom-questions?t=${encodeURIComponent(token)}`),
      { headers: getApiHeaders() }
    )
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { questions?: BnbCustomQuestion[]; answers?: Record<string, string> } | null) => {
        if (cancelled || !data) return;
        if (Array.isArray(data.questions)) setQuestions(data.questions);
        if (data.answers && typeof data.answers === "object") setAnswers(data.answers);
      })
      .catch(() => {
        // Non-blocking: property may not have B&B custom questions configured.
      });
    return () => {
      cancelled = true;
    };
  }, [bookingId, token]);

  if (questions.length === 0) return null;

  const handleSave = async () => {
    const missing = questions.find((q) => q.required && !(answers[q.id] ?? "").trim());
    if (missing) {
      setError(t('sweep.pleaseAnswer', { label: missing.label }));
      return;
    }
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch(
        buildApiUrl(`/api/guest/bookings/${bookingId}/custom-answers?t=${encodeURIComponent(token)}`),
        {
          method: "POST",
          headers: { ...getApiHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify(answers),
        }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setSaved(true);
    } catch {
      setError(t('sweep.couldNotSaveYourPreferencesPlease'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      className="mb-5 rounded-xl border border-border-subtle bg-bg-surface p-4"
      data-testid="bnb-custom-questions-section"
      aria-label={t('sweep.hostCheckInQuestions')}
    >
      <h3 className="text-sm font-semibold text-text-primary mb-3">{t('sweep.quickStayQuestionsFromYourHost')}</h3>
      <div className="space-y-3">
        {questions.map((q) => {
          const val = answers[q.id] ?? "";
          return (
            <div key={q.id} className="space-y-1">
              <label htmlFor={`bnb-q-${q.id}`} className="block text-xs font-medium text-text-secondary">
                {q.label}
                {q.required ? <span className="text-red-600 ml-0.5">*</span> : null}
              </label>
              {q.fieldType === "Boolean" ? (
                <div className="flex gap-2">
                  {["Yes", "No"].map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      data-testid={`bnb-q-${q.id}-${opt.toLowerCase()}`}
                      onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border ${
                        val === opt
                          ? "bg-brand-primary text-white border-brand-primary"
                          : "bg-bg-surface text-text-primary border-border-subtle"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              ) : q.fieldType === "Select" && q.options && q.options.length > 0 ? (
                <select
                  id={`bnb-q-${q.id}`}
                  value={val}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  className="w-full rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-sm text-text-primary"
                >
                  <option value="">{t('sweep.selectAnOption')}</option>
                  {q.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={`bnb-q-${q.id}`}
                  type="text"
                  value={val}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  className="w-full rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-sm text-text-primary"
                  placeholder={t('sweep.yourAnswer')}
                />
              )}
            </div>
          );
        })}
      </div>
      {error && <p role="alert" className="mt-2 text-xs text-red-600">{error}</p>}
      {saved && <p role="status" className="mt-2 text-xs text-emerald-700" data-testid="bnb-custom-questions-saved">{t('sweep.preferencesSaved2')}</p>}
      <button
        type="button"
        disabled={saving}
        onClick={() => void handleSave()}
        data-testid="bnb-custom-questions-save"
        className="mt-3 rounded-lg bg-brand-primary px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
      >
        {saving ? "Saving…" : "Save preferences"}
      </button>
    </section>
  );
}
