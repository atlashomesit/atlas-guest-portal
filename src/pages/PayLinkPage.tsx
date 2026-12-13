import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2, Lock, ShieldCheck } from 'lucide-react';
import SEO from '../components/SEO';
import { UpiPaymentPanel } from '../components/checkout/UpiPaymentPanel';
import { VirtualBankAccountCard } from '../components/checkout/VirtualBankAccountCard';
import {
  createPayLinkOrder,
  getPayLink,
  PayLinkError,
  verifyPayLinkPayment,
  removeSavedUpi,
  type PayLinkOrder,
  type PayLinkSummary,
  type RazorpayCheckoutResult,
} from '../api/payLink';
import { openPayLinkCheckout, PayLinkCheckoutError } from '../utils/payLinkCheckout';
import { reportUpiPaid } from '../api/payment';
import { isUpiProvider, type UpiOrder } from '../utils/upiCheckout';
import { brandButtonStyle } from '../utils/brandButtonStyle';
import { toSafeHttpsUrl, toSafeRedirectUrl } from '../utils/safeUrl';

export { brandButtonStyle };

/**
 * PAY-016: the first-party pay page a host shares as `/pay/:token` (walk-in payment, deposit, balance). It shows the stay, the host and the amount, then:
 *  - UPI host (UPI_QR / UPI_DEEPLINK): the one-tap UPI intent + QR, and "I have paid" (tells the host; the booking stays unpaid until the host confirms),
 *  - Razorpay host: "Pay securely" opens Razorpay Checkout IN this page for the order the API created for exactly this amount; what Checkout returns goes to the
 *    API, which verifies the signature and the captured payment before anything is marked paid, and then the guest lands on the booking confirmation. Any refusal
 *    leaves the booking unpaid with a plain sentence. Razorpay's own hosted link is only the fallback when the checkout window cannot open.
 * The amount is the API's current balance; this page never computes money.
 */
function formatInr(amount: number, currency = 'INR'): string {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `₹${amount}`;
  }
}

function formatExpiryCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.floor(msRemaining / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;
  if (days > 0) return `${days}d ${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  return `${minutes}m ${seconds}s`;
}

function isMobileViewport(): boolean {
  try {
    return typeof window !== 'undefined' && window.matchMedia('(max-width: 768px)').matches;
  } catch {
    return false;
  }
}

function toUpiOrder(o: PayLinkOrder): UpiOrder | null {
  const isDynamic = Boolean(o.isDynamicQr || o.qrCodeId || o.mode.trim().toUpperCase() === 'RAZORPAY_DYNAMIC_QR');
  if (!isDynamic && (!isUpiProvider(o.mode) || !o.upiUri || !o.upiVpa)) return null;
  const qrUrl = o.qrImageUrl || (o.qrCodeUrl && (o.qrCodeUrl.startsWith('data:image/') || (isDynamic && o.qrCodeUrl.startsWith('https://'))) ? o.qrCodeUrl : '');
  return {
    provider: (isUpiProvider(o.mode) ? o.mode.trim().toUpperCase() : 'RAZORPAY_DYNAMIC_QR') as UpiOrder['provider'],
    upiUri: o.upiUri ?? '',
    upiVpa: o.upiVpa ?? '',
    qrCodeUrl: qrUrl,
    reference: o.txnRef ?? '',
    ...(isDynamic ? { isDynamicQr: true, qrCodeId: o.qrCodeId ?? null, qrImageUrl: o.qrImageUrl ?? null } : {}),
  };
}

export default function PayLinkPage() {
  const { token = '' } = useParams<{ token: string }>();
  const [searchParams] = useSearchParams();
  const rawInstalmentId = searchParams.get('instalmentId');
  const parsedInstalmentId = rawInstalmentId ? Number(rawInstalmentId) : null;
  const instalmentId = parsedInstalmentId && Number.isFinite(parsedInstalmentId) && parsedInstalmentId > 0 ? parsedInstalmentId : null;
  const navigate = useNavigate();

  const [summary, setSummary] = useState<PayLinkSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  /** A 5xx or network failure on load is worth one more try from the guest; a bad link (404) is not. */
  const [loadErrorTransient, setLoadErrorTransient] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [saveUpi, setSaveUpi] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [upi, setUpi] = useState<{ order: UpiOrder; raw: PayLinkOrder } | null>(null);
  const [reporting, setReporting] = useState(false);
  /** Razorpay Checkout returned but the API has not confirmed it yet: kept so "check again" never makes the guest pay twice. */
  const [unconfirmed, setUnconfirmed] = useState<RazorpayCheckoutResult | null>(null);
  const [checking, setChecking] = useState(false);
  /** CRM-157: confirmed add-on upsell receipt state right after payment verification. */
  const [upsellPaidReceipt, setUpsellPaidReceipt] = useState<{ title: string; quantity: number; bookingId: number; bookingToken?: string | null } | null>(null);
  /** PAY-049: live clock for expiry countdown and editable partial payment amount. */
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [partialAmountInput, setPartialAmountInput] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    setSummary(null);
    setLoadError(null);
    setLoadErrorTransient(false);
    setActionError(null);
    setUpi(null);
    setUnconfirmed(null);
    setUpsellPaidReceipt(null);
    setPartialAmountInput('');
    getPayLink(token, instalmentId)
      .then((s) => {
        if (!cancelled) {
          setSummary(s);
          const rem = typeof s.remainingInr === 'number' ? s.remainingInr : s.amountDueInr;
          setPartialAmountInput(String(rem));
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setLoadError(e instanceof Error ? e.message : 'We could not load this payment page.');
        setLoadErrorTransient(e instanceof PayLinkError && e.status >= 500);
      });
    return () => { cancelled = true; };
  }, [token, instalmentId, loadAttempt]);

  const retryLoad = useCallback(() => {
    setLoadError(null);
    setLoadErrorTransient(false);
    setLoadAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!summary?.expiresAtUtc || summary.alreadyPaid || summary.upgradeHoldLapsed) return;
    const expiryMs = Date.parse(summary.expiresAtUtc);
    if (!Number.isFinite(expiryMs)) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [summary?.expiresAtUtc, summary?.alreadyPaid, summary?.upgradeHoldLapsed]);

  const expiryMs = summary?.expiresAtUtc ? Date.parse(summary.expiresAtUtc) : NaN;
  const msUntilExpiry = Number.isFinite(expiryMs) ? expiryMs - nowMs : null;
  const isLinkExpired = Boolean(summary?.isExpired) || (msUntilExpiry !== null && msUntilExpiry <= 0);

  const effectiveRemaining = summary
    ? (typeof summary.remainingInr === 'number' ? summary.remainingInr : summary.amountDueInr)
    : 0;
  const minPartial = summary?.allowPartialPayments
    ? Math.min(effectiveRemaining, Math.max(100, summary.minPartialAmountInr ?? 100))
    : effectiveRemaining;
  const parsedPartial = summary?.allowPartialPayments ? Number(partialAmountInput) : effectiveRemaining;
  const partialValidationError = summary?.allowPartialPayments && !summary.alreadyPaid && !isLinkExpired
    ? (!Number.isFinite(parsedPartial) || parsedPartial <= 0
        ? 'Enter a valid payment amount.'
        : parsedPartial < minPartial
          ? `Minimum partial payment is ${formatInr(minPartial, summary.currency)}.`
          : parsedPartial > effectiveRemaining
            ? `Amount cannot exceed remaining balance (${formatInr(effectiveRemaining, summary.currency)}).`
            : null)
    : null;
  const effectivePayAmount = summary?.allowPartialPayments && !partialValidationError
    ? parsedPartial
    : effectiveRemaining;
  const isPartialAmountDifferent = Boolean(
    summary?.allowPartialPayments &&
      (partialValidationError || Math.abs(effectivePayAmount - effectiveRemaining) > 0.005),
  );

  /** Asks the API to verify what Checkout returned; on success opens the booking confirmation. Never throws. */
  const confirmPayment = useCallback(
    async (result: RazorpayCheckoutResult, bookingId: number): Promise<void> => {
      try {
        const verified = await verifyPayLinkPayment(token, result, instalmentId, saveUpi);
        setUnconfirmed(null);
        const id = verified.bookingId || bookingId;
        const t = verified.bookingToken;
        if (summary?.isAddOnUpsell) {
          setUpsellPaidReceipt({
            title: summary.upgradeTitle || 'Stay Add-on',
            quantity: summary.upsellQuantity && summary.upsellQuantity > 0 ? summary.upsellQuantity : 1,
            bookingId: id,
            bookingToken: t,
          });
          setSummary((prev) => (prev ? { ...prev, alreadyPaid: true, amountDueInr: 0 } : prev));
          return;
        }
        navigate(t ? `/booking/${id}?t=${encodeURIComponent(t)}` : `/booking/${id}`, { replace: true });
      } catch (e) {
        setUnconfirmed(result);
        setActionError(e instanceof Error ? e.message : 'We could not confirm your payment, so it is not marked paid. If money was taken, do not pay again - contact your host.');
      }
    },
    [token, instalmentId, navigate, saveUpi, summary],
  );

  const startPayment = useCallback(async () => {
    if (isLinkExpired || partialValidationError) return;
    setBusy(true);
    setActionError(null);
    try {
      const requestedAmount = summary?.allowPartialPayments ? effectivePayAmount : null;
      const order = await createPayLinkOrder(token, instalmentId, requestedAmount);
      const upiOrder = toUpiOrder(order);
      if (upiOrder) {
        setUpi({ order: upiOrder, raw: order });
      } else if (order.razorpayOrderId && order.razorpayKeyId && typeof order.amountPaise === 'number' && order.amountPaise > 0) {
        // In-page Razorpay Checkout for the server-created order.
        const hostName = summary?.hostName || summary?.propertyName || 'Your stay';
        let result: RazorpayCheckoutResult;
        try {
          const allowedMethods =
            order.allowedCheckoutMethods ??
            order.allowedPaymentMethods ??
            summary?.allowedCheckoutMethods ??
            summary?.allowedPaymentMethods ??
            null;
          result = await openPayLinkCheckout(
            {
              keyId: order.razorpayKeyId,
              orderId: order.razorpayOrderId,
              amountPaise: order.amountPaise,
              ...(allowedMethods ? { allowedCheckoutMethods: allowedMethods } : {}),
              ...(summary?.savedUpiVpa ? { upiVpa: summary.savedUpiVpa } : {}),
            },
            hostName,
            `Booking #${order.bookingId}`,
          );
        } catch (e) {
          const safePaymentUrl = toSafeHttpsUrl(order.paymentUrl);
          if (e instanceof PayLinkCheckoutError && e.code === 'UNAVAILABLE' && safePaymentUrl) {
            window.location.assign(safePaymentUrl); // the checkout window cannot open here: Razorpay's hosted link still works
            return;
          }
          setActionError(e instanceof Error ? e.message : 'The payment did not go through. You have not been charged. Please try again.');
          return;
        }
        await confirmPayment(result, order.bookingId);
      } else if (order.paymentUrl) {
        const safePaymentUrl = toSafeHttpsUrl(order.paymentUrl);
        if (safePaymentUrl) {
          window.location.assign(safePaymentUrl);
        } else {
          setActionError('We could not open a secure payment link. Please contact the host.');
        }
      } else {
        setActionError('We could not start the payment. Please contact the host.');
      }
    } catch (e) {
      setActionError(e instanceof PayLinkError || e instanceof Error ? e.message : 'We could not start the payment. Please try again.');
    } finally {
      setBusy(false);
    }
  }, [token, summary, confirmPayment, instalmentId, isLinkExpired, partialValidationError, effectivePayAmount]);

  const forgetSavedUpi = useCallback(async () => {
    setActionError(null);
    try {
      await removeSavedUpi(token);
      setSummary((s) => (s ? { ...s, savedUpiVpa: null } : s));
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'We could not remove your saved UPI ID. Please try again.');
    }
  }, [token]);

  const checkAgain = useCallback(async () => {
    if (!unconfirmed) return;
    setChecking(true);
    setActionError(null);
    try {
      await confirmPayment(unconfirmed, summary?.bookingId ?? 0);
    } finally {
      setChecking(false);
    }
  }, [unconfirmed, summary, confirmPayment]);

  const pollDynamicQrStatus = useCallback(async (): Promise<'pending' | 'paid' | 'expired'> => {
    const latest = await getPayLink(token, instalmentId);
    if (latest.alreadyPaid) return 'paid';
    if (latest.isExpired) return 'expired';
    return 'pending';
  }, [token, instalmentId]);

  const handleDynamicQrConfirmed = useCallback(() => {
    if (!upi) return;
    const t = upi.raw.bookingToken;
    navigate(t ? `/booking/${upi.raw.bookingId}?t=${encodeURIComponent(t)}` : `/booking/${upi.raw.bookingId}`, { replace: true });
  }, [upi, navigate]);

  const iHavePaid = useCallback(async () => {
    if (!upi) return;
    setReporting(true);
    setActionError(null);
    try {
      await reportUpiPaid(upi.raw.bookingId, upi.raw.bookingToken ?? null);
      const t = upi.raw.bookingToken;
      navigate(t ? `/booking/${upi.raw.bookingId}?t=${encodeURIComponent(t)}` : `/booking/${upi.raw.bookingId}`, { replace: true });
    } catch (e) {
      setActionError(e instanceof Error ? e.message : 'Could not tell the host. Please try again.');
    } finally {
      setReporting(false);
    }
  }, [upi, navigate]);

  return (
    <main className="mx-auto max-w-lg px-4 py-8 sm:py-10" data-testid="pay-link-page">
      <SEO title="Pay for your stay" description="Pay for your stay securely." robots="noindex, nofollow" />
      {!summary && !loadError && (
        <div
          className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-level1"
          role="status"
          data-testid="pay-link-loading"
        >
          <div className="flex items-center gap-2.5 text-sm font-medium text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none" aria-hidden="true" />
            <span>Loading your payment…</span>
          </div>
          <div className="mt-5 space-y-3 animate-pulse motion-reduce:animate-none" aria-hidden="true">
            <div className="h-6 w-2/3 rounded-md bg-bg-muted" />
            <div className="h-4 w-1/2 rounded-md bg-bg-muted" />
            <div className="mt-4 h-16 w-full rounded-xl bg-bg-muted" />
            <div className="h-12 w-full rounded-lg bg-bg-muted" />
          </div>
        </div>
      )}

      {loadError && (
        <div
          className="rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800 shadow-level1"
          role="alert"
          data-testid="pay-link-error"
        >
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-red-900">Unable to load payment link</p>
              <p className="mt-1 text-sm leading-relaxed">{loadError}</p>
            </div>
          </div>
          {loadErrorTransient && (
            <button
              type="button"
              onClick={retryLoad}
              className="mt-4 min-h-[44px] w-full rounded-lg border border-red-800 bg-white px-4 py-2.5 text-sm font-semibold text-red-800 transition-colors hover:bg-red-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-700 focus-visible:ring-offset-2"
              data-testid="pay-link-retry"
            >
              Try again
            </button>
          )}
        </div>
      )}

      {summary && (
        <>
          <header className="mb-5">
            {summary.hostLogoUrl?.startsWith('https://') && (
              <img
                src={summary.hostLogoUrl}
                alt={`${summary.hostName || summary.propertyName} logo`}
                className="mb-3 h-12 max-w-full object-contain"
                data-testid="pay-link-host-logo"
              />
            )}
            <p className="mb-1 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
              <Lock className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              Secure direct payment
            </p>
            <h1 className="text-xl font-semibold tracking-tight text-stone-900 sm:text-2xl" data-testid="pay-link-title">
              {summary.upgradeTitle
                ? summary.upgradeTitle
                : `${summary.guestFirstName ? `Hi ${summary.guestFirstName}, ` : ''}pay for your stay at ${summary.hostName || summary.propertyName}`}
            </h1>
          </header>

          {summary.upgradeHoldLapsed ? (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="alert" data-testid="pay-link-upgrade-lapsed">
              <p className="font-medium">This upgrade is no longer held for you.</p>
              {toSafeRedirectUrl(summary.checkInReturnUrl) && (
                <a
                  href={toSafeRedirectUrl(summary.checkInReturnUrl)!}
                  className="mt-2 inline-flex min-h-[44px] items-center font-semibold underline"
                  data-testid="pay-link-upgrade-back"
                >
                  Back to your check-in page
                </a>
              )}
            </div>
          ) : null}

          <section className="mb-4 rounded-2xl border border-stone-200 bg-white p-5 text-sm text-stone-800 shadow-level1" data-testid="pay-link-summary">
            <p className="text-base font-semibold text-stone-900">{[summary.propertyName, summary.listingName].filter(Boolean).join(' - ')}</p>
            <p className="mt-1 text-stone-600">
              {summary.checkIn} to {summary.checkOut} ({summary.nights} {summary.nights === 1 ? 'night' : 'nights'})
            </p>
            {(summary.isAddOnUpsell || summary.upgradeTitle) && (
              <div
                className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-sm text-stone-900"
                data-testid="pay-link-upsell-details"
              >
                <p className="font-semibold text-emerald-950">{summary.upgradeTitle || 'Stay Add-on'}</p>
                <p className="mt-0.5 text-xs text-stone-700">
                  Qty: {summary.upsellQuantity && summary.upsellQuantity > 0 ? summary.upsellQuantity : 1} · Stay reference: Booking #{summary.bookingId}
                </p>
              </div>
            )}
            <div className="mt-4 border-t border-stone-100 pt-3">
              <p className="text-lg font-bold tabular-nums text-stone-900" data-testid="pay-link-amount">
                {summary.upgradeHoldLapsed
                  ? 'Nothing charged'
                  : summary.alreadyPaid
                    ? 'Nothing left to pay'
                    : `Amount to pay: ${formatInr(effectiveRemaining, summary.currency)}`}
              </p>
            </div>

            {!summary.alreadyPaid && !summary.upgradeHoldLapsed && !isLinkExpired && msUntilExpiry !== null && msUntilExpiry > 0 && (
              <p
                className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-900"
                data-testid="pay-link-expiry"
                aria-live="polite"
              >
                <span>Link expires in {formatExpiryCountdown(msUntilExpiry)}</span>
              </p>
            )}

            {((typeof summary.paidSoFarInr === 'number' && summary.paidSoFarInr > 0) ||
              (summary.allowPartialPayments && typeof summary.totalAmountInr === 'number' && summary.totalAmountInr > 0)) && (() => {
              const progressPct = typeof summary.totalAmountInr === 'number' && summary.totalAmountInr > 0
                ? Math.min(100, Math.max(0, Math.round(((summary.paidSoFarInr ?? 0) / summary.totalAmountInr) * 100)))
                : null;
              return (
                <div className="mt-3 rounded-xl bg-stone-50 p-3 text-xs text-stone-700" data-testid="pay-link-partial-progress">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>Paid so far: <strong className="tabular-nums text-stone-900">{formatInr(summary.paidSoFarInr ?? 0, summary.currency)}</strong></span>
                    <span>Remaining: <strong className="tabular-nums text-stone-900">{formatInr(effectiveRemaining, summary.currency)}</strong></span>
                  </div>
                  {progressPct !== null && (
                    <div
                      className="mt-2 h-2 w-full overflow-hidden rounded-full bg-stone-200"
                      role="progressbar"
                      aria-valuenow={progressPct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`Payment progress: ${progressPct}% paid`}
                    >
                      <div
                        className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                        style={{ width: `${progressPct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })()}
          </section>

          {!summary.alreadyPaid && !summary.upgradeHoldLapsed && isLinkExpired && (
            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900" role="alert" data-testid="pay-link-expired">
              This payment link has expired. Please ask your host for a new link.
            </div>
          )}

          {summary.allowPartialPayments && !summary.alreadyPaid && !summary.upgradeHoldLapsed && !isLinkExpired && (
            <section className="mb-4 rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-800" data-testid="pay-link-partial-section">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="pay-link-partial-amount" className="font-medium text-stone-900">
                  Choose amount to pay ({summary.currency})
                </label>
                <button
                  type="button"
                  onClick={() => setPartialAmountInput(String(effectiveRemaining))}
                  className="text-xs font-semibold text-emerald-700 underline"
                  data-testid="pay-link-pay-remaining"
                >
                  Pay remaining {formatInr(effectiveRemaining, summary.currency)}
                </button>
              </div>
              <input
                id="pay-link-partial-amount"
                type="number"
                inputMode="decimal"
                min={minPartial}
                max={effectiveRemaining}
                step="any"
                value={partialAmountInput}
                onChange={(e) => setPartialAmountInput(e.target.value)}
                className="mt-2 w-full rounded-lg border border-stone-300 px-3 py-2 text-base text-stone-900 focus:border-emerald-600 focus:outline-none"
                data-testid="pay-link-partial-amount-input"
              />
              <p className="mt-1 text-xs text-stone-600">
                Enter between {formatInr(minPartial, summary.currency)} and {formatInr(effectiveRemaining, summary.currency)}.
              </p>
              {partialValidationError && (
                <p className="mt-1 text-xs font-medium text-red-700" role="alert" data-testid="pay-link-partial-error">
                  {partialValidationError}
                </p>
              )}
            </section>
          )}

          {(summary.alreadyPaid || upsellPaidReceipt) && !summary.upgradeHoldLapsed && (
            summary.isAddOnUpsell || upsellPaidReceipt ? (
              <div
                className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950"
                data-testid="pay-link-upsell-receipt"
              >
                <p className="font-semibold">
                  Confirmed: {upsellPaidReceipt?.title ?? summary.upgradeTitle ?? 'Stay Add-on'} (Qty: {upsellPaidReceipt?.quantity ?? summary.upsellQuantity ?? 1})
                </p>
                <p className="mt-1 text-xs text-emerald-900">
                  Payment received for Booking #{upsellPaidReceipt?.bookingId ?? summary.bookingId}. Your host has been notified in your stay chat.
                </p>
                {upsellPaidReceipt?.bookingToken && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate(
                        `/booking/${upsellPaidReceipt.bookingId}?t=${encodeURIComponent(upsellPaidReceipt.bookingToken!)}`,
                        { replace: true },
                      )
                    }
                    className="mt-3 rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white"
                  >
                    View booking summary
                  </button>
                )}
              </div>
            ) : (
              <div
                className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950 shadow-level1"
                role="status"
                data-testid="pay-link-paid"
              >
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
                <div>
                  <p className="font-semibold">This stay is paid up. Thank you!</p>
                  <p className="mt-1 text-xs text-emerald-900/90">Booking #{summary.bookingId} · No further payment is needed.</p>
                </div>
              </div>
            )
          )}

          {!summary.alreadyPaid && !summary.upgradeHoldLapsed && !isLinkExpired && summary.mode === 'UNAVAILABLE' && (
            <p className="rounded-xl bg-amber-50 p-4 text-amber-900" data-testid="pay-link-unavailable">
              Online payment is not available for this property right now. Please contact your host to pay.
            </p>
          )}

          {!summary.alreadyPaid && !summary.upgradeHoldLapsed && !isLinkExpired && !isPartialAmountDifferent && (summary.upiIntentUrl || summary.qrImageUrl) && !upi && (
            <section
              className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-sm text-stone-900"
              data-testid="pay-link-mobile-upi-card"
            >
              <p className="font-semibold text-emerald-950">Instant UPI Pay (Auto-confirms stay)</p>
              <p className="mt-1 text-xs text-stone-700">
                Tap to pay directly in GPay, PhonePe, or Paytm, or scan the QR below.
              </p>
              {summary.upiIntentUrl && (
                <a
                  href={summary.upiIntentUrl}
                  className="mt-3 flex min-h-[44px] w-full items-center justify-center rounded-lg bg-emerald-700 px-4 py-2.5 text-center text-base font-semibold text-white no-underline hover:bg-emerald-800"
                  style={brandButtonStyle(summary.brandColor)}
                  data-testid="pay-link-mobile-upi-intent"
                >
                  Pay {formatInr(effectivePayAmount, summary.currency)} with UPI App
                </a>
              )}
              {summary.qrImageUrl && (
                <div className="mt-3 flex justify-center">
                  <img
                    src={summary.qrImageUrl}
                    alt={`Scan UPI QR to pay ${formatInr(effectivePayAmount, summary.currency)}`}
                    className="h-44 w-44 rounded-lg border border-stone-200 bg-white p-2 object-contain"
                    data-testid="pay-link-dynamic-qr-image"
                  />
                </div>
              )}
            </section>
          )}

          {!summary.alreadyPaid && !summary.upgradeHoldLapsed && !isLinkExpired && summary.mode === 'RAZORPAY' && !unconfirmed && (
            <div className="mb-3 text-sm text-stone-700">
              {summary.savedUpiVpa ? (
                <p className="flex flex-wrap items-center gap-2" data-testid="pay-link-saved-upi">
                  <span className="break-all">Saved UPI ID: {summary.savedUpiVpa}</span>
                  <button type="button" onClick={() => void forgetSavedUpi()} className="min-h-[44px] font-semibold underline" data-testid="pay-link-saved-upi-remove">
                    Remove
                  </button>
                </p>
              ) : (
                <label className="flex min-h-[44px] items-center gap-2">
                  <input type="checkbox" checked={saveUpi} onChange={(e) => setSaveUpi(e.target.checked)} data-testid="pay-link-save-upi" />
                  Save my UPI ID for faster future stays
                </label>
              )}
            </div>
          )}

          {!summary.alreadyPaid && !summary.upgradeHoldLapsed && !isLinkExpired && summary.mode === 'RAZORPAY' && !unconfirmed && (
            <button
              type="button"
              onClick={() => void startPayment()}
              disabled={busy || Boolean(partialValidationError)}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-base font-semibold text-white shadow-level1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-60"
              style={brandButtonStyle(summary.brandColor)}
              data-testid="pay-link-razorpay-pay"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              <span>{busy ? 'Opening secure checkout…' : `Pay ${formatInr(effectivePayAmount, summary.currency)} securely`}</span>
            </button>
          )}

          {!summary.alreadyPaid && !summary.upgradeHoldLapsed && !isLinkExpired && isUpiProvider(summary.mode) && !upi && (
            <button
              type="button"
              onClick={() => void startPayment()}
              disabled={busy || Boolean(partialValidationError)}
              className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-base font-semibold text-white shadow-level1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-60"
              style={brandButtonStyle(summary.brandColor)}
              data-testid="pay-link-upi-start"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              <span>{busy ? 'Getting your UPI payment ready…' : `Pay ${formatInr(effectivePayAmount, summary.currency)} with UPI`}</span>
            </button>
          )}

          {!summary.alreadyPaid && !summary.upgradeHoldLapsed && !isLinkExpired && summary.mode !== 'UNAVAILABLE' && !upi && (
            <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-stone-500" data-testid="pay-link-trust-badge">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              <span>
                {summary.mode === 'RAZORPAY'
                  ? 'Encrypted checkout powered by Razorpay · Verified directly with host'
                  : 'Direct UPI payment · Verified by your host'}
              </span>
            </p>
          )}

          {(busy || checking) && (
            <p className="mt-2 text-center text-xs text-stone-500" role="status">
              Please keep this window open until we confirm your payment.
            </p>
          )}

          {upi && (
            <UpiPaymentPanel
              order={upi.order}
              amountInr={upi.raw.amountInr}
              payeeName={upi.raw.payeeName ?? summary.payeeName}
              countdown={null}
              holdActive={false}
              showHold={false}
              isMobile={isMobileViewport()}
              onIHavePaid={() => void iHavePaid()}
              busy={reporting}
              error={actionError}
              isDynamicQr={Boolean(upi.order.isDynamicQr)}
              pollStatus={upi.order.isDynamicQr ? pollDynamicQrStatus : undefined}
              onAutoConfirmed={upi.order.isDynamicQr ? handleDynamicQrConfirmed : undefined}
            />
          )}

          {!summary.alreadyPaid && !summary.upgradeHoldLapsed && !isLinkExpired && summary.virtualAccount && (
            <VirtualBankAccountCard account={summary.virtualAccount} currency={summary.currency} />
          )}

          {unconfirmed && (
            <button
              type="button"
              onClick={() => void checkAgain()}
              disabled={checking}
              className="mt-3 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-700 bg-white px-4 py-3 text-base font-semibold text-emerald-800 transition-colors hover:bg-emerald-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-60"
              data-testid="pay-link-check-again"
            >
              {checking && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              <span>{checking ? 'Checking your payment…' : 'Check my payment again'}</span>
            </button>
          )}

          {actionError && !upi && (
            <div
              className="mt-3 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
              role="alert"
              data-testid="pay-link-action-error"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <p className="leading-relaxed">{actionError}</p>
            </div>
          )}
        </>
      )}
    </main>
  );
}
