import React, { useEffect, useRef, useState } from "react";
import { buildApiUrl, getApiHeaders } from "../../api/client";
import { formatCurrency } from "../../utils/formatting";
import { toSafeHttpsUrl } from "../../utils/safeUrl";
import { useTranslation } from '@/hooks/useTranslation';
import { guestSentence, serverReason } from "@/utils/serverReason";
import { loadRazorpayCheckout } from "../qrmenu/payNow";
import { razorpayOrderAmountInrToPaise } from '@/utils/razorpayOrderAmount';
import { failureDetailsFromRazorpayEvent, reportPaymentFailure } from '@/api/paymentFailureClient';
import { mapRazorpayFailureCode } from '@/utils/razorpayGuestErrors';

export interface ExtendQuoteResponse {
  available: boolean;
  extraNights?: number;
  extraTotalAmount?: number;
  extraTotalInr?: number;
  totalDifference?: number;
  subtotal?: number;
  taxAmount?: number;
  currency?: string;
  currentCheckoutDate?: string;
  requestedCheckoutDate?: string;
  unavailableReason?: string | null;
  reason?: string | null;
  message?: string;
}

export interface ExtendOrderResponse {
  orderId?: string;
  razorpayOrderId?: string;
  keyId?: string;
  razorpayKeyId?: string;
  amountPaise?: number;
  amountInr?: number;
  extraTotalAmount?: number;
  amount?: number;
  currency?: string;
  upiDeeplink?: string;
  paymentUrl?: string;
  extended?: boolean;
  checkoutDate?: string;
  newCheckoutDate?: string;
  totalAmount?: number;
  newTotalAmount?: number;
  message?: string;
}

interface StayExtensionCardProps {
  bookingId: number;
  token: string;
  currentCheckoutDateIso?: string;
  currentCheckoutDisplay: string;
  currency: string;
  guestName: string;
  guestPhone?: string;
  propertyName: string;
  onExtended?: (newCheckoutDateIso: string, newTotalAmount?: number) => void;
  onUnavailable?: () => void;
}

function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) return "";
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const StayExtensionCard: React.FC<StayExtensionCardProps> = ({
  bookingId,
  token,
  currentCheckoutDateIso,
  currentCheckoutDisplay,
  currency,
  guestName,
  guestPhone,
  propertyName,
  onExtended,
  onUnavailable,
}) => {
  const { t } = useTranslation();
  const [hiddenUnavailable, setHiddenUnavailable] = useState(false);
  const [open, setOpen] = useState(false);
  const [newCheckoutDate, setNewCheckoutDate] = useState("");
  const [quoteLoading, setQuoteLoading] = useState(false);
  const [quote, setQuote] = useState<ExtendQuoteResponse | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);
  const [upiLink, setUpiLink] = useState<string | null>(null);
  const [extendedMessage, setExtendedMessage] = useState<string | null>(null);
  const quoteSeqRef = useRef(0);
  const quoteAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      quoteAbortRef.current?.abort();
    };
  }, []);

  const minDate = currentCheckoutDateIso ? addDaysIso(currentCheckoutDateIso, 1) : undefined;

  async function handleDateChange(nextDate: string) {
    quoteAbortRef.current?.abort();
    const seq = ++quoteSeqRef.current;

    setNewCheckoutDate(nextDate);
    setQuote(null);
    setQuoteError(null);
    setPayError(null);
    setUpiLink(null);
    setExtendedMessage(null);

    if (!nextDate) {
      setQuoteLoading(false);
      return;
    }
    if (currentCheckoutDateIso && nextDate <= currentCheckoutDateIso.slice(0, 10)) {
      setQuoteLoading(false);
      setQuoteError(t('sweep.pleaseChooseACheckoutDateAfter'));
      return;
    }

    const controller = new AbortController();
    quoteAbortRef.current = controller;
    setQuoteLoading(true);
    try {
      const res = await fetch(
        buildApiUrl(
          `/api/public/bookings/${bookingId}/extend-quote?newCheckoutDate=${encodeURIComponent(nextDate)}&t=${encodeURIComponent(token)}`
        ),
        { signal: controller.signal, headers: getApiHeaders() }
      );
      if (seq !== quoteSeqRef.current) return;
      if (res.status === 404 || res.status === 501 || res.status === 503) {
        setHiddenUnavailable(true);
        onUnavailable?.();
        return;
      }
      const data = (await res.json().catch(() => null)) as ExtendQuoteResponse | null;
      if (seq !== quoteSeqRef.current) return;
      if (res.status === 409) {
        setQuote({
          available: false,
          unavailableReason:
            data?.unavailableReason ||
            data?.reason ||
            serverReason(data) ||
            "Those extra nights are not available on this unit. Try an earlier checkout date or message your host.",
        });
        return;
      }
      if (!res.ok || !data) {
        setQuoteError(serverReason(data) ?? t('sweep.couldNotCheckAvailabilityRightNow'));
        return;
      }
      setQuote(data);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (seq !== quoteSeqRef.current) return;
      setQuoteError(t('sweep.networkErrorWhileCheckingExtensionAvaila'));
    } finally {
      if (seq === quoteSeqRef.current) {
        setQuoteLoading(false);
      }
    }
  }

  const extraAmount = quote?.extraTotalAmount ?? quote?.extraTotalInr ?? quote?.totalDifference ?? 0;
  const quoteCurrency = quote?.currency || currency || "INR";

  async function handlePayToExtend() {
    if (!newCheckoutDate || !quote?.available || paying) return;
    setPaying(true);
    setPayError(null);
    setUpiLink(null);

    try {
      const res = await fetch(
        buildApiUrl(`/api/public/bookings/${bookingId}/extend-order?t=${encodeURIComponent(token)}`),
        {
          method: "POST",
          headers: { ...getApiHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ newCheckoutDate }),
        }
      );
      if (res.status === 404 || res.status === 501 || res.status === 503) {
        setHiddenUnavailable(true);
        onUnavailable?.();
        return;
      }
      const data = (await res.json().catch(() => null)) as ExtendOrderResponse | null;
      if (!res.ok || !data) {
        setPayError(serverReason(data) ?? t('sweep.couldNotStartExtensionPaymentPlease'));
        return;
      }

      if (data.extended) {
        const confirmedCheckout = data.checkoutDate || data.newCheckoutDate || newCheckoutDate;
        const confirmedTotal = typeof data.totalAmount === "number" ? data.totalAmount : data.newTotalAmount;
        setExtendedMessage(t('sweep.yourStayHasBeenExtendedTo', { newCheckoutDate: confirmedCheckout }));
        onExtended?.(confirmedCheckout, confirmedTotal);
        return;
      }

      const rzpOrderId = data.orderId || data.razorpayOrderId;
      const rzpKeyId = data.keyId || data.razorpayKeyId;
      type StayExtensionRazorpay = {
        open: () => void;
        on?: (event: string, handler: (res: unknown) => void) => void;
      };
      let RazorpayCtor = (
        window as unknown as { Razorpay?: new (opts: Record<string, unknown>) => StayExtensionRazorpay }
      ).Razorpay;
      if (!RazorpayCtor && rzpOrderId && rzpKeyId) {
        await loadRazorpayCheckout().catch(() => {});
        RazorpayCtor = (
          window as unknown as { Razorpay?: new (opts: Record<string, unknown>) => StayExtensionRazorpay }
        ).Razorpay;
      }

      if (RazorpayCtor && rzpOrderId && rzpKeyId) {
        const amountPaise =
          data.amountPaise ??
          razorpayOrderAmountInrToPaise(data.extraTotalAmount ?? data.amountInr ?? data.amount ?? extraAmount);
        const rzp = new RazorpayCtor({
          key: rzpKeyId,
          order_id: rzpOrderId,
          amount: amountPaise,
          currency: data.currency || quoteCurrency,
          name: propertyName,
          description: t('sweep.extendStayTo', { newCheckoutDate }),
          prefill: {
            name: guestName,
            contact: guestPhone || "",
          },
          method: { upi: true, card: true, netbanking: true },
          handler: async (response: Record<string, string>) => {
            try {
              const verifyRes = await fetch(
                buildApiUrl(`/api/public/bookings/${bookingId}/extend-verify?t=${encodeURIComponent(token)}`),
                {
                  method: "POST",
                  headers: { ...getApiHeaders(), "Content-Type": "application/json" },
                  body: JSON.stringify({
                    newCheckoutDate,
                    razorpayOrderId: response.razorpay_order_id || rzpOrderId,
                    razorpayPaymentId: response.razorpay_payment_id,
                    razorpaySignature: response.razorpay_signature,
                  }),
                }
              );
              if (verifyRes.ok) {
                const verified = (await verifyRes.json().catch(() => null)) as {
                  checkoutDate?: string;
                  totalAmount?: number;
                  newTotalAmount?: number;
                } | null;
                const confirmedCheckout = verified?.checkoutDate || newCheckoutDate;
                const confirmedTotal =
                  typeof verified?.totalAmount === "number"
                    ? verified.totalAmount
                    : verified?.newTotalAmount;
                setPayError(null);
                setExtendedMessage(t('sweep.paymentConfirmedYourStayIsNow', { newCheckoutDate: confirmedCheckout }));
                onExtended?.(confirmedCheckout, confirmedTotal);
              } else {
                const verifyErr = (await verifyRes.json().catch(() => null)) as {
                  error?: string;
                  code?: string;
                  paymentAlreadyCaptured?: boolean;
                  unavailableReason?: string;
                  reason?: string;
                  message?: string;
                } | null;
                const isConflict =
                  verifyRes.status === 409 ||
                  verifyErr?.error === "EXTENSION_CONFLICT" ||
                  verifyErr?.code === "EXTENSION_CONFLICT" ||
                  verifyErr?.paymentAlreadyCaptured === true;
                setExtendedMessage(null);
                if (isConflict) {
                  const reasonText =
                    guestSentence(verifyErr?.unavailableReason) ||
                    serverReason(verifyErr) ||
                    t('sweep.extensionConflictDefaultReason');
                  setPayError(t('sweep.extensionConflictAlert', { reason: reasonText }));
                } else {
                  setPayError(
                    serverReason(verifyErr) ?? t('sweep.paymentReceivedWeAreConfirmingYour')
                  );
                }
              }
            } catch {
              setPayError(t('sweep.paymentReceivedPleaseRefreshToSee'));
            }
          },
        });
        if (typeof rzp.on === "function") {
          rzp.on("payment.failed", (failRes: unknown) => {
            const details = failureDetailsFromRazorpayEvent(failRes);
            reportPaymentFailure(bookingId, token, null, {
              ...details,
              orderId: rzpOrderId || details.orderId,
            });
            setPayError(
              mapRazorpayFailureCode(
                details.code ?? undefined,
                details.description ?? undefined,
                details.reason,
                details.source,
              ),
            );
            setPaying(false);
          });
        }
        rzp.open();
        return;
      }

      if (data.upiDeeplink) {
        setUpiLink(data.upiDeeplink);
        return;
      }

      if (data.paymentUrl) {
        const safePaymentUrl = toSafeHttpsUrl(data.paymentUrl);
        if (safePaymentUrl) {
          window.location.assign(safePaymentUrl);
        } else {
          setPayError(t('sweep.receivedAnInvalidPaymentLinkPlease'));
        }
        return;
      }

      setPayError(t('sweep.paymentGatewayIsNotLoadedOn'));
    } catch {
      setPayError(t('sweep.networkErrorWhileStartingPaymentPlease'));
    } finally {
      setPaying(false);
    }
  }

  if (hiddenUnavailable) return null;

  return (
    <div className="pt-3" data-testid="extend-stay-card">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-brand-primary/40 bg-brand-primary/5 px-3.5 py-2 text-sm font-semibold text-brand-primary hover:bg-brand-primary/10 transition-colors"
        data-testid="extend-stay-trigger"
        aria-expanded={open}
      >
        <span>{t('stayPage.extendStay')}</span>
        <span aria-hidden="true">{open ? "▴" : "▾"}</span>
      </button>

      {open && (
        <div
          className="mt-3 rounded-xl border border-border-subtle bg-bg-page p-4 space-y-3"
          data-testid="extend-stay-drawer"
        >
          <div>
            <h3 className="text-sm font-semibold text-text-primary">{t('sweep.addExtraNightsInstantly')}</h3>
            <p className="text-xs text-text-secondary mt-0.5">
              {t('sweep.currentCheckOut')} <span className="font-medium text-text-primary">{currentCheckoutDisplay}</span>. {t('sweep.pickALaterDateToSee')}
            </p>
          </div>

          <label className="block text-xs font-medium text-text-secondary">
            {t('sweep.newCheckOutDate')}
            <input
              type="date"
              min={minDate}
              value={newCheckoutDate}
              onChange={(e) => handleDateChange(e.target.value)}
              data-testid="extend-stay-date-input"
              className="mt-1 w-full rounded-md border border-border-subtle bg-bg-surface px-3 py-2.5 text-base text-text-primary"
            />
          </label>

          {quoteLoading && (
            <p className="text-xs text-text-secondary" data-testid="extend-stay-loading">
              {t('sweep.checkingAvailabilityLivePrice')}
            </p>
          )}

          {quoteError && (
            <p className="text-xs text-support-error" role="alert" data-testid="extend-stay-error">
              {quoteError}
            </p>
          )}

          {quote && !quote.available && (
            <p
              className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
              role="status"
              data-testid="extend-stay-unavailable"
            >
              {quote.unavailableReason || quote.message || "Those extra nights are not available."}
            </p>
          )}

          {quote && quote.available && (
            <div
              className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 space-y-2.5"
              data-testid="extend-stay-quote-summary"
            >
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="text-text-secondary">
                  {quote.extraNights ? `+${quote.extraNights} extra ${quote.extraNights === 1 ? "night" : "nights"} (all-in)` : "All-in price difference"}
                </span>
                <span className="font-bold text-text-primary" data-testid="extend-stay-price-diff">
                  {formatCurrency(extraAmount, { currency: quoteCurrency })}
                </span>
              </div>

              <button
                type="button"
                onClick={handlePayToExtend}
                disabled={paying || extraAmount <= 0}
                data-testid="extend-stay-pay-btn"
                className="w-full min-h-11 rounded-lg bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 disabled:opacity-50"
              >
                {paying
                  ? "Starting UPI payment…"
                  : `Pay ${formatCurrency(extraAmount, { currency: quoteCurrency })} to extend`}
              </button>
            </div>
          )}

          {upiLink && (
            <div className="rounded-lg border border-brand-primary/30 bg-bg-surface p-3 space-y-2" data-testid="extend-stay-upi-box">
              <p className="text-xs text-text-secondary">{t('sweep.tapBelowToCompleteYourInstant')}</p>
              <a
                href={upiLink}
                data-testid="extend-stay-upi-link"
                className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-brand-primary px-4 py-2 text-sm font-semibold text-white"
              >
                {t('sweep.openUpiAppToPay')}
              </a>
            </div>
          )}

          {payError && (
            <p
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-support-error"
              role="alert"
              data-testid="extend-stay-pay-error"
            >
              {payError}
            </p>
          )}

          {extendedMessage && (
            <p
              className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800"
              role="status"
              data-testid="extend-stay-success"
            >
              {extendedMessage}
            </p>
          )}
        </div>
      )}
    </div>
  );
};

export default StayExtensionCard;
