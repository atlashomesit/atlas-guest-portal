import { FormEvent, useEffect, useState } from "react";
import { buildApiUrl } from "../../api/client";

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
  const [items, setItems] = useState<PropertyQaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const headers: Record<string, string> = { Accept: "application/json" };
        if (tenantSlug) headers["X-Tenant-Slug"] = tenantSlug;
        const res = await fetch(buildApiUrl(`/api/public/listings/${listingId}/qa`), { headers });
        if (res.ok) {
          const data = (await res.json()) as PropertyQaItem[];
          if (!cancelled) setItems(data);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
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
      setMessage("Please write at least 8 characters.");
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      const headers: Record<string, string> = {
        Accept: "application/json",
        "Content-Type": "application/json",
      };
      if (tenantSlug) headers["X-Tenant-Slug"] = tenantSlug;
      const res = await fetch(buildApiUrl(`/api/public/listings/${listingId}/qa`), {
        method: "POST",
        headers,
        body: JSON.stringify({ question }),
      });
      if (res.status === 201) {
        setQ("");
        setMessage("Thanks — the host will answer before it appears here.");
      } else {
        setMessage("Could not send your question. Avoid phone numbers or emails.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="mt-8" data-testid="property-qa-section" aria-labelledby="property-qa-heading">
      <h2 id="property-qa-heading" className="text-lg font-semibold text-text-primary mb-3">
        Property Q&amp;A
      </h2>
      {visible.length > 0 && (
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Search answers"
          className="w-full mb-3 rounded-lg border border-border-subtle px-3 py-2 text-sm"
          data-testid="property-qa-search"
        />
      )}
      {loading ? (
        <p className="text-sm text-text-muted">Loading Q&amp;A…</p>
      ) : visible.length === 0 ? (
        <p className="text-sm text-text-muted mb-4">No published answers yet. Ask the host below.</p>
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
          Ask a question
        </label>
        <textarea
          id="property-qa-question"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          rows={3}
          maxLength={500}
          className="w-full rounded-lg border border-border-subtle px-3 py-2 text-sm"
          data-testid="property-qa-ask"
        />
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex min-h-[44px] items-center rounded-xl bg-brand-primary px-4 text-sm font-medium text-white disabled:opacity-60"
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