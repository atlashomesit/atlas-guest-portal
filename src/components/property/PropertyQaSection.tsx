import { FormEvent, useEffect, useState } from "react";
import { api, buildApiUrl, getApiHeaders } from "../../api/client";
import { useTranslation } from '@/hooks/useTranslation';

export type PropertyQaItem = {
  id: string;
  question: string;
  answer?: string | null;
  isPublished: boolean;
};

export default function PropertyQaSection({
  listingId,
  tenantSlug,
}: {
  listingId: number;
  tenantSlug?: string;
}) {
  const { t } = useTranslation();
  const [items, setItems] = useState<PropertyQaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    if (!Number.isFinite(listingId) || listingId <= 0) {
      setItems([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    const ac = new AbortController();
    (async () => {
      try {
        const res = await fetch(buildApiUrl(`/api/public/listings/${listingId}/qa`), {
          headers: getApiHeaders(tenantSlug),
          signal: ac.signal,
        });
        if (cancelled) return;
        // GUEST-174: Treat 404 (no published Q&A or endpoint disabled for tenant) as clean empty list [].
        if (res.status === 404 || !res.ok) {
          setItems([]);
          return;
        }
        const raw = typeof res.text === "function" ? await res.text() : JSON.stringify(await res.json());
        const parsed = raw ? (JSON.parse(raw) as unknown) : [];
        if (!cancelled && Array.isArray(parsed)) setItems(parsed as PropertyQaItem[]);
      } catch {
        // The Q&A list is optional; the listing page must still render without it.
        if (!cancelled) setItems([]);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      ac.abort();
    };
  }, [listingId, tenantSlug]);

  const visible = items
    .filter((i) => i.isPublished && i.answer?.trim())
    .filter((i) => {
      if (!filter.trim()) return true;
      return `${i.question} ${i.answer}`.toLowerCase().includes(filter.trim().toLowerCase());
    });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const question = q.trim();
    if (question.length < 8) {
      setMessage(t('sweep.pleaseWriteAtLeastCharacters'));
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      await api.post(`/api/public/listings/${listingId}/qa`, { question }, {
        headers: getApiHeaders(tenantSlug),
      });
      setQ("");
      setMessage(t('sweep.thanksTheHostWillAnswerBefore'));
    } catch {
      setMessage(t('sweep.couldNotSendYourQuestionAvoid'));
    } finally {
      setSubmitting(false);
    }
  }

  const cookieBarClearance =
    "calc(var(--atlas-cookie-bar-h, 0px) + var(--pp-sticky-bar-offset, 0px) + 32px)";

  return (
    <section
      className="mt-8"
      data-testid="property-qa-section"
      aria-labelledby="property-qa-heading"
      style={{ paddingBottom: cookieBarClearance, scrollMarginBottom: cookieBarClearance }}
    >
      <h2 id="property-qa-heading" className="text-lg font-semibold text-text-primary mb-3">
        {t('sweep.propertyQA')}
      </h2>
      {visible.length > 0 && (
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder={t('sweep.searchAnswers')}
          className="w-full min-h-[44px] mb-3 rounded-lg border border-border-subtle px-3 py-2 text-base md:text-sm"
          data-testid="property-qa-search"
        />
      )}
      {loading ? (
        <p className="text-sm text-text-muted">{t('sweep.loadingQA')}</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-text-muted mb-4">{t('sweep.noPublishedAnswersYetAskThe')}</p>
      ) : (
        <ul className="space-y-3 mb-4">
          {visible.map((item) => (
            <li key={item.id} className="rounded-lg border border-border-subtle p-3">
              <p className="text-sm font-medium text-text-primary">{item.question}</p>
              <p className="text-sm text-text-secondary mt-1 whitespace-pre-wrap">{item.answer}</p>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onSubmit} className="space-y-2">
        <label className="text-sm font-medium text-text-primary" htmlFor="property-qa-question">
          {t('propertyDetails.askAQuestion')}
        </label>
        <textarea
          id="property-qa-question"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          rows={3}
          maxLength={500}
          className="w-full rounded-lg border border-border-subtle px-3 py-2 text-base md:text-sm"
          style={{ scrollMarginBottom: cookieBarClearance }}
          data-testid="property-qa-ask"
        />
        <button
          type="submit"
          disabled={submitting}
          data-testid="property-qa-submit"
          style={{ scrollMarginBottom: cookieBarClearance }}
          className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--text-primary)] px-4 text-sm font-medium text-[var(--bg-primary)] disabled:opacity-60"
        >
          {submitting ? "Sending…" : "Submit question"}
        </button>
        {message && (
          <p className="text-sm text-text-secondary" role="status">
            {message}
          </p>
        )}
      </form>
    </section>
  );
}