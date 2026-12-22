import { useState, type FormEvent } from "react";

import { buildApiUrl, getApiHeaders } from "@/api/client";
import { useTranslation } from "@/hooks/useTranslation";
import { isMarketplaceSite } from "@/tenant/displayBrand";

const FIELD = "w-full min-h-11 rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-base text-text-primary";

/**
 * GUEST-200: a complaint on atlastays.com gets a ticket number. `POST /api/grievances` stores it and returns the
 * number; `POST /api/contact` stores nothing but e-mails the team, so it follows with the same number.
 */
export default function ComplaintForm() {
  const { t } = useTranslation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [booking, setBooking] = useState("");
  const [text, setText] = useState("");
  const [state, setState] = useState<{ sending?: boolean; ticket?: string; failed?: boolean }>({});

  if (!isMarketplaceSite()) return null;

  const post = (path: string, body: unknown) =>
    fetch(buildApiUrl(path), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...getApiHeaders() },
      body: JSON.stringify(body),
    });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setState({ sending: true });
    const description = [`Complaint from ${name.trim()}`, booking.trim() && `Booking: ${booking.trim()}`, text.trim()]
      .filter(Boolean)
      .join("\n");
    try {
      const res = await post("/api/grievances", { category: "other", submitterEmail: email.trim(), description });
      const data = (await res.json().catch(() => null)) as { ticketReference?: string } | null;
      if (!res.ok || !data?.ticketReference) {
        setState({ failed: true });
        return;
      }
      setState({ ticket: data.ticketReference });
      setText("");
      // The ticket is already saved, so a failed alert e-mail never tells the guest the complaint failed.
      void post("/api/contact", {
        name: name.trim(),
        email: email.trim(),
        destination: `Complaint ${data.ticketReference}`,
        description: description.slice(0, 2000),
      }).catch(() => undefined);
    } catch {
      setState({ failed: true });
    }
  };

  return (
    <section
      id="complaint"
      aria-labelledby="complaint-heading"
      className="mx-auto my-8 max-w-2xl space-y-3 rounded-2xl border border-border-subtle bg-bg-surface p-5"
      data-testid="complaint-form"
    >
      <h2 id="complaint-heading" className="text-xl font-bold text-text-primary">
        {t("marketplaceLegal.complaintTitle")}
      </h2>
      <p className="text-sm text-text-muted">{t("marketplaceLegal.complaintIntro")}</p>
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-sm font-semibold text-text-primary">
          {t("marketplaceLegal.complaintName")}
          <input className={FIELD} value={name} onChange={(e) => setName(e.target.value)} maxLength={200} required />
        </label>
        <label className="block text-sm font-semibold text-text-primary">
          {t("marketplaceLegal.complaintEmail")}
          <input className={FIELD} type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required />
        </label>
        <label className="block text-sm font-semibold text-text-primary">
          {t("marketplaceLegal.complaintBooking")}
          <input className={FIELD} value={booking} onChange={(e) => setBooking(e.target.value)} maxLength={60} />
        </label>
        <label className="block text-sm font-semibold text-text-primary">
          {t("marketplaceLegal.complaintText")}
          <textarea className={FIELD} rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={3500} required />
        </label>
        <button
          type="submit"
          disabled={state.sending}
          className="min-h-11 rounded-lg bg-cta-primary px-6 py-2 font-semibold text-[var(--text-on-cta)]"
        >
          {state.sending ? t("marketplaceLegal.complaintSending") : t("marketplaceLegal.complaintSend")}
        </button>
      </form>
      {state.ticket && (
        <p role="status" data-testid="complaint-ticket" className="font-semibold text-text-primary">
          {t("marketplaceLegal.complaintTicket", { ticket: state.ticket })}
        </p>
      )}
      {state.failed && (
        <p role="alert" className="text-sm font-semibold text-red-700">
          {t("marketplaceLegal.complaintFailed")}
        </p>
      )}
    </section>
  );
}
