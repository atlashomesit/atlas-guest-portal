import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText, serverReason } from "@/utils/serverReason";

export interface PublicClusterQuote {
  token: string;
  listingId: number;
  guestName: string;
  checkinDate: string;
  checkoutDate: string;
  guestsCount: number;
  roomRentInr: number;
  cleaningFeeInr: number;
  securityDepositInr: number;
  totalAmountInr: number;
  holdInventory: boolean;
  expiresAtUtc: string;
  status: string;
  isExpired: boolean;
}

export default function ClusterQuotePage({ initialQuote }: { initialQuote?: PublicClusterQuote | null }) {
  const { t } = useTranslation();
  const { token } = useParams<{ token: string }>();
  const [quote, setQuote] = useState<PublicClusterQuote | null>(initialQuote ?? null);
  const [loading, setLoading] = useState(!initialQuote);
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);

  useEffect(() => {
    if (initialQuote) return;
    const trimmedToken = token?.trim() ?? "";
    if (!trimmedToken) {
      setQuote(null);
      setError(t('sweep.quoteNotFound'));
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setQuote(null);
    fetch(buildApiUrl(`/api/public/cluster-quotes/${encodeURIComponent(trimmedToken)}`), {
      headers: getApiHeaders(),
    })
      .then((r) => {
        if (!r.ok) throw new Error("Quote not found");
        return r.json();
      })
      .then((data) => {
        if (!cancelled) {
          setQuote(data);
          setLoading(false);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setError(guestErrorText(e, t('sweep.failedToLoadQuote')));
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token, initialQuote]);

  async function handleAccept() {
    if (!quote) return;
    setAccepting(true);
    setError(null);
    try {
      const res = await fetch(buildApiUrl(`/api/public/cluster-quotes/${encodeURIComponent(quote.token)}/accept`), {
        method: "POST",
        headers: getApiHeaders(),
      });
      if (!res.ok) {
        setError(serverReason(await res.json().catch(() => null)) ?? t('sweep.failedToAcceptQuote'));
        return;
      }
      setQuote({ ...quote, status: "Converted" });
    } catch (e: unknown) {
      setError(guestErrorText(e, t('sweep.failedToAcceptQuote')));
    } finally {
      setAccepting(false);
    }
  }

  if (loading) {
    return <div className="p-6 text-center text-sm text-text-muted">{t('sweep.loadingVillaGroupQuote')}</div>;
  }

  if (error || !quote) {
    return <div className="p-6 text-center text-sm text-red-600">{error || "Quote not found"}</div>;
  }

  return (
    <div className="max-w-lg mx-auto p-4 sm:p-6 space-y-4" data-testid="cluster-quote-page">
      <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-lg font-semibold text-text-primary">{t('sweep.customVillaGroupQuote')}</h1>
          <span
            className="text-xs px-2.5 py-1 rounded-full border border-border-subtle text-text-muted"
            data-testid="quote-status-badge"
          >
            {quote.status}
          </span>
        </div>

        <p className="text-sm text-text-muted">
          {t('sweep.preparedFor')} <span className="font-medium text-text-primary">{quote.guestName}</span> · {quote.guestsCount} {t('bookingWidget.guestsLower')}
        </p>

        <div className="text-xs text-text-muted">
          Dates: {quote.checkinDate.slice(0, 10)} → {quote.checkoutDate.slice(0, 10)}
          {quote.holdInventory && !quote.isExpired && " · Inventory held until expiry"}
        </div>

        <div className="border-t border-border-subtle pt-3 space-y-1.5 text-sm">
          <div className="flex justify-between">
            <span>{t('sweep.roomRent')}</span>
            <span>₹{quote.roomRentInr.toLocaleString("en-IN")}</span>
          </div>
          <div className="flex justify-between">
            <span>{t('sweep.cleaningFee')}</span>
            <span>₹{quote.cleaningFeeInr.toLocaleString("en-IN")}</span>
          </div>
          <div className="flex justify-between">
            <span>{t('sweep.refundableSecurityDeposit')}</span>
            <span>₹{quote.securityDepositInr.toLocaleString("en-IN")}</span>
          </div>
          <div className="flex justify-between font-semibold border-t border-border-subtle pt-2">
            <span>{t('sweep.totalPayable')}</span>
            <span data-testid="quote-total">₹{quote.totalAmountInr.toLocaleString("en-IN")}</span>
          </div>
        </div>

        {quote.isExpired ? (
          <div className="rounded-lg bg-red-50 text-red-700 text-xs p-3">
            {t('sweep.thisQuoteHasExpiredPleaseContact')}
          </div>
        ) : quote.status === "Converted" ? (
          <div className="rounded-lg bg-green-50 text-green-700 text-xs p-3" data-testid="quote-converted-banner">
            {t('sweep.quoteConfirmedYourBookingHasBeen')}
          </div>
        ) : (
          <button
            type="button"
            disabled={accepting}
            onClick={handleAccept}
            data-testid="accept-quote-btn"
            className="w-full py-2.5 px-4 rounded-xl bg-accent-primary text-white font-medium text-sm disabled:opacity-50"
          >
            {accepting ? "Confirming…" : `Pay & Confirm ₹${quote.totalAmountInr.toLocaleString("en-IN")}`}
          </button>
        )}
      </div>
    </div>
  );
}
