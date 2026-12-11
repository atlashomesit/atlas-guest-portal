import { clampMin, toEditableInt } from "../../utils/numericInput";
import React, { useEffect, useState } from "react";
import { buildApiUrl } from "../../api/client";
import { formatCurrency } from "../../utils/formatting";

interface StayModifyOptions {
  allowed: boolean;
  cutoffHours: number;
  checkinDate: string;
  checkoutDate: string;
  guests: number;
  maxGuests: number;
}

interface StayModifyQuote {
  newTotal: number;
  difference: number;
  balanceDueAfter: number;
}

interface Props {
  bookingId: number;
  token: string;
  currency: string;
  /** Reload the booking once the stay has changed (new dates, total and pay link). */
  onChanged: () => void;
}

const FAILED = "Could not reach the server. Please try again.";

/** BNB-103: a direct-booking guest changes their own dates or guest count. Hidden unless the host allows it. */
const StayModifyCard: React.FC<Props> = ({ bookingId, token, currency, onChanged }) => {
  const [options, setOptions] = useState<StayModifyOptions | null>(null);
  const [open, setOpen] = useState(false);
  const [checkin, setCheckin] = useState("");
  const [checkout, setCheckout] = useState("");
  const [guests, setGuests] = useState(1);
  const [quote, setQuote] = useState<StayModifyQuote | null>(null);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);

  const url = (path: string) => buildApiUrl(`/api/public/bookings/${bookingId}/modify-stay${path}?t=${encodeURIComponent(token)}`);

  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const res = await fetch(url(""));
        const data = res.ok ? ((await res.json()) as StayModifyOptions) : null;
        if (!live || !data?.allowed) {
          if (live) setOptions(null);
          return;
        }
        setOptions(data);
        setCheckin(data.checkinDate);
        setCheckout(data.checkoutDate);
        setGuests(data.guests);
      } catch {
        // No card when we cannot ask; the booking page still works.
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookingId, token, version]);

  if (!options) return null;

  const unchanged = checkin === options.checkinDate && checkout === options.checkoutDate && guests === options.guests;
  const money = (n: number) => formatCurrency(n, { currency });
  const edit = (apply: () => void) => {
    apply();
    setQuote(null);
    setMessage(null);
  };

  async function send(path: string, body: Record<string, unknown>) {
    const res = await fetch(url(path), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ checkinDate: checkin, checkoutDate: checkout, guests, ...body }),
    });
    const data = (await res.json().catch(() => null)) as (StayModifyQuote & { message?: string }) | null;
    if (!res.ok || !data) throw new Error(data?.message || FAILED);
    return data;
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (e) {
      setQuote(null);
      setMessage({ error: true, text: e instanceof Error && e.name === "Error" ? e.message : FAILED });
    } finally {
      setBusy(false);
    }
  }

  const check = () => run(async () => setQuote(await send("/quote", {})));
  const confirm = () =>
    run(async () => {
      const done = await send("", { expectedDifference: quote!.difference });
      setQuote(null);
      setOpen(false);
      setMessage({
        error: false,
        text:
          done.balanceDueAfter > 0
            ? `Your stay is changed. ${money(done.balanceDueAfter)} is now due.`
            : "Your stay is changed.",
      });
      setVersion((v) => v + 1);
      onChanged();
    });

  const field = "mt-1 w-full min-w-0 rounded-md border border-border-subtle bg-bg-surface px-3 py-2.5 text-base text-text-primary";

  return (
    <div className="pt-3" data-testid="modify-stay-card">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        data-testid="modify-stay-trigger"
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-brand-primary/40 bg-brand-primary/5 px-3.5 py-2 text-sm font-semibold text-brand-primary"
      >
        <span>Change dates or guests</span>
        <span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>

      {open && (
        <div className="mt-3 rounded-xl border border-border-subtle bg-bg-page p-4 space-y-3">
          <p className="text-xs text-text-secondary">
            You can change this booking up to {options.cutoffHours} hours before check-in.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block text-xs font-medium text-text-secondary">
              Check-in
              <input type="date" value={checkin} data-testid="modify-stay-checkin" className={field}
                onChange={(e) => edit(() => setCheckin(e.target.value))} />
            </label>
            <label className="block text-xs font-medium text-text-secondary">
              Check-out
              <input type="date" value={checkout} min={checkin} data-testid="modify-stay-checkout" className={field}
                onChange={(e) => edit(() => setCheckout(e.target.value))} />
            </label>
            <label className="block text-xs font-medium text-text-secondary">
              Guests
              <select value={guests} data-testid="modify-stay-guests" className={field}
                onChange={(e) => edit(() => setGuests(clampMin(toEditableInt(e.target.value), 1)))}>
                {Array.from({ length: Math.max(options.maxGuests, options.guests) }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </label>
          </div>
          {!quote && (
            <button type="button" onClick={() => void check()} disabled={busy || unchanged || !checkin || !checkout}
              data-testid="modify-stay-check"
              className="w-full min-h-11 rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              {busy ? "Checking…" : "Check availability and price"}
            </button>
          )}
          {quote && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 space-y-2" data-testid="modify-stay-quote">
              <p className="text-sm text-text-primary">
                {quote.difference > 0 ? `${money(quote.difference)} extra. New total ${money(quote.newTotal)}.` : `No change in price. Total ${money(quote.newTotal)}.`}
              </p>
              <button type="button" onClick={() => void confirm()} disabled={busy} data-testid="modify-stay-confirm"
                className="w-full min-h-11 rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                {busy ? "Saving…" : "Confirm change"}
              </button>
            </div>
          )}
        </div>
      )}

      {message && (
        <p role={message.error ? "alert" : "status"} data-testid="modify-stay-message"
          className={`mt-2 text-xs ${message.error ? "text-support-error" : "text-text-primary font-medium"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
};

export default StayModifyCard;
