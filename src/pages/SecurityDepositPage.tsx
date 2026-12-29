import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { AlertCircle, CheckCircle2, CreditCard, Loader2, ShieldCheck } from "lucide-react";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { fetchListingById } from "../api/listingClient";
import {
  createPublicDepositOrder,
  DepositRequestError,
  verifyPublicDeposit,
  type DepositVerifyPayload,
  type PublicDepositOrder,
} from "../api/securityDepositClient";
import SEO from "../components/SEO";
import { HOLD_ENDS_SENTENCE, coversSentence } from "../components/stay/depositHoldCopy";
import { failureDetailsFromRazorpayEvent, reportPaymentFailure } from "../api/paymentFailureClient";
import { isRazorpayDomainOrBusinessFailure, mapRazorpayFailureCode } from "@/utils/razorpayGuestErrors";
import { useRegisterGuestStayMeta } from "@/contexts/GuestStayContext";
import { useTranslation } from "@/hooks/useTranslation";

/**
 * TASK-10299239: the guest's security-deposit page, reached from the pre-arrival message (or the booking link) at
 * `/booking/:bookingId/deposit?t=<booking-link token>`.
 *
 * It shows the stay and the deposit amount, then places a REFUNDABLE AUTHORIZATION HOLD on the guest's card through the two public
 * atlas-api endpoints (`public-order`, then `public-verify` after Razorpay Checkout). A hold is not a charge: the order is created
 * auth-only (`payment_capture: 0`) and only the host can later capture part of it for a damage claim. The amount is the listing's
 * configured deposit; this page never lets the guest choose or change it.
 *
 * Checkout is limited to cards, because only a card can be held; a UPI or netbanking payment would be taken at once.
 */

interface StaySummary {
  bookingId: number;
  listingId?: number;
  guestName?: string;
  guestPhone?: string;
  hostBrandName?: string | null;
  propertyName?: string;
  propertyPhone?: string | null;
  listingName?: string;
  checkinDate?: string;
  checkoutDate?: string;
  status?: string;
}

type Phase = "loading" | "ready" | "starting" | "paying" | "verifying" | "done" | "unavailable";

const LIVE_STATUSES = new Set(["confirmed", "checkedin"]);

const formatInr = (amountInr: number): string =>
  `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(amountInr)}`;

function loadRazorpayScript(onSuccess: () => void, onError: (message: string) => void): void {
  if (window.Razorpay) {
    onSuccess();
    return;
  }
  const script = document.createElement("script");
  script.src = "https://checkout.razorpay.com/v1/checkout.js";
  script.async = true;
  script.onload = () => (window.Razorpay ? onSuccess() : onError("Razorpay SDK loaded but failed to initialize."));
  script.onerror = () => onError("Failed to load the secure payment window. Please check your connection and try again.");
  document.head.appendChild(script);
}

const readListingNumber = (listing: Record<string, unknown>, key: string): number | null => {
  const raw = listing[key] ?? listing[key.charAt(0).toUpperCase() + key.slice(1)];
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw) : NaN;
  return Number.isFinite(n) ? n : null;
};

const readListingString = (listing: Record<string, unknown>, key: string): string | null => {
  const raw = listing[key] ?? listing[key.charAt(0).toUpperCase() + key.slice(1)];
  return typeof raw === "string" && raw.trim() ? raw.trim() : null;
};

export default function SecurityDepositPage() {
  const { t } = useTranslation();
  const { bookingId } = useParams<{ bookingId: string }>();
  const [searchParams] = useSearchParams();
  const token = (searchParams.get("t") ?? "").trim();

  const [phase, setPhase] = useState<Phase>("loading");
  const [stay, setStay] = useState<StaySummary | null>(null);
  const [depositInr, setDepositInr] = useState<number | null>(null);
  const [heldInr, setHeldInr] = useState<number | null>(null);
  const [coversUntilUtc, setCoversUntilUtc] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  const bookingPath = bookingId && token ? `/booking/${encodeURIComponent(bookingId)}?t=${encodeURIComponent(token)}` : "/";

  useRegisterGuestStayMeta(
    stay
      ? {
          hostBrandName: stay.hostBrandName || stay.propertyName,
          hostPhone: stay.propertyPhone,
        }
      : null,
  );

  // 1) The stay (the booking-link summary) and, best effort, the configured deposit amount to show before the guest pays.
  useEffect(() => {
    if (!bookingId || !token) {
      setError(t("r5.securityDeposit.invalidLink"));
      setPhase("unavailable");
      return;
    }

    const controller = new AbortController();
    (async () => {
      try {
        const res = await fetch(buildApiUrl(`/api/guest/bookings/${encodeURIComponent(bookingId)}/summary?t=${encodeURIComponent(token)}`), {
          headers: { Accept: "application/json", ...getApiHeaders() },
          signal: controller.signal,
        });
        if (!res.ok) {
          setError(
            res.status === 404
              ? t("r5.securityDeposit.bookingNotFound")
              : t("r5.securityDeposit.bookingLoadFailed"),
          );
          setPhase("unavailable");
          return;
        }
        const summary = (await res.json()) as StaySummary;
        setStay(summary);

        if (!LIVE_STATUSES.has(String(summary.status ?? "").toLowerCase())) {
          setError(t("r5.securityDeposit.notActive"));
          setPhase("unavailable");
          return;
        }

        let amount: number | null = null;
        let method: string | null = null;
        if (summary.listingId) {
          try {
            const listing = (await fetchListingById(summary.listingId, controller.signal)) as Record<string, unknown>;
            amount = readListingNumber(listing, "securityDepositAmount");
            method = readListingString(listing, "securityDepositCollectionMethod");
          } catch {
            // The amount is shown for information; the API stays the authority and answers at Pay.
          }
        }
        if (amount !== null && amount <= 0) {
          setError(t("r5.securityDeposit.noDepositNeeded"));
          setPhase("unavailable");
          return;
        }
        if (method !== null && method.toLowerCase() !== "online") {
          setError(t("r5.securityDeposit.collectedInPerson"));
          setPhase("unavailable");
          return;
        }
        setDepositInr(amount);
        setPhase("ready");
      } catch (e) {
        if ((e as { name?: string })?.name === "AbortError") return;
        setError(t("r5.securityDeposit.loadingWentWrong"));
        setPhase("unavailable");
      }
    })();
    return () => controller.abort();
  }, [bookingId, token]);

  // After success the Pay button is gone: move focus to the confirmation so a screen reader announces it.
  useEffect(() => {
    if (phase === "done") doneRef.current?.focus();
  }, [phase]);

  const finishFromFailure = useCallback((e: unknown) => {
    if (e instanceof DepositRequestError) {
      if (e.kind === "already-held") {
        setNotice(t("r5.securityDeposit.alreadyHeld"));
        setError(null);
        setPhase("done");
        return;
      }
      if (e.kind === "invalid-link") {
        setError(t("r5.securityDeposit.linkVerifyFailed"));
        setPhase("unavailable");
        return;
      }
      if (e.kind === "not-active") {
        setError(t("r5.securityDeposit.notActive"));
        setPhase("unavailable");
        return;
      }
      if (e.kind === "not-offered") {
        setError(t("r5.securityDeposit.notOffered"));
        setPhase("unavailable");
        return;
      }
    }
    setError(t("r5.securityDeposit.holdFailed"));
    setPhase("ready");
  }, [t]);

  // 2) Verify what Razorpay Checkout returned; the hold becomes Authorized only if the signature checks out.
  const verify = useCallback(
    async (payload: DepositVerifyPayload) => {
      if (!bookingId) return;
      setPhase("verifying");
      try {
        const status = await verifyPublicDeposit(bookingId, token, payload);
        if (status.status.toLowerCase() === "authorized") {
          if (status.amountInr > 0) setHeldInr(status.amountInr);
          setCoversUntilUtc(status.coversUntilUtc ?? null);
          setNotice(null);
          setError(null);
          setPhase("done");
          return;
        }
        setError(t("r5.securityDeposit.holdNotConfirmed"));
        setPhase("ready");
      } catch (e) {
        finishFromFailure(e);
      }
    },
    [bookingId, token, finishFromFailure, t],
  );

  const openCheckout = useCallback(
    (order: PublicDepositOrder) => {
      loadRazorpayScript(
        () => {
          const checkout = new window.Razorpay({
            key: order.razorpayKeyId,
            order_id: order.razorpayOrderId,
            amount: order.amountPaise,
            currency: order.currency || "INR",
            name: stay?.propertyName ?? "Security deposit",
            description: t("r5.securityDeposit.checkoutDescription"),
            prefill: { name: stay?.guestName ?? "", contact: stay?.guestPhone ?? "" },
            // Only a card can be HELD; any other method would be captured immediately.
            method: { card: true, upi: false, netbanking: false, wallet: false, emi: false, paylater: false },
            handler: (response: { razorpay_payment_id?: string; razorpay_order_id?: string; razorpay_signature?: string }) => {
              void verify({
                depositHoldId: order.depositHoldId,
                razorpayOrderId: response.razorpay_order_id ?? order.razorpayOrderId,
                razorpayPaymentId: response.razorpay_payment_id ?? "",
                razorpaySignature: response.razorpay_signature ?? "",
              });
            },
            modal: {
              ondismiss: () => {
                setNotice(t("r5.securityDeposit.windowClosed"));
                setPhase("ready");
              },
            },
          });
          checkout.on("payment.failed", (failRes: unknown) => {
            const details = failureDetailsFromRazorpayEvent(failRes);
            reportPaymentFailure(bookingId, token, null, {
              ...details,
              orderId: order.razorpayOrderId || details.orderId,
            });
            setError(
              isRazorpayDomainOrBusinessFailure(details)
                ? mapRazorpayFailureCode(details.code ?? undefined, details.description ?? undefined, details.reason, details.source)
                : t("r5.securityDeposit.cardNotHeld"),
            );
            setPhase("ready");
          });
          setPhase("paying");
          checkout.open();
        },
        (message) => {
          setError(message);
          setPhase("ready");
        },
      );
    },
    [bookingId, token, stay, verify, t],
  );

  // 3) Pay: create the auth-only order (the amount comes from the listing, server side), then open Checkout.
  const handlePay = async () => {
    if (!bookingId || !token) return;
    setError(null);
    setNotice(null);
    setPhase("starting");
    try {
      const order = await createPublicDepositOrder(bookingId, token);
      setDepositInr(order.amountPaise / 100);
      openCheckout(order);
    } catch (e) {
      finishFromFailure(e);
    }
  };

  const busy = phase === "starting" || phase === "paying" || phase === "verifying";

  const showStandaloneHeading = !stay || phase === "loading";

  return (
    <div className="bg-bg-page px-4 py-6 sm:py-10" data-testid="security-deposit-page">
      <SEO title={t("securityDeposit.title")} robots="noindex, nofollow" />
      <div className="mx-auto max-w-lg">
        {showStandaloneHeading ? (
          <h1 className="mb-5 flex items-center justify-center gap-2 text-center text-xl sm:text-2xl font-bold tracking-tight text-text-primary">
            <ShieldCheck className="h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>{t("securityDeposit.title")}</span>
          </h1>
        ) : (
          <p className="mb-5 flex items-center justify-center gap-1.5 text-center text-xs font-semibold uppercase tracking-widest text-text-muted">
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span>{t("securityDeposit.title")}</span>
          </p>
        )}

        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1">
          {phase === "loading" && (
            <div role="status">
              <div className="flex items-center gap-2 text-sm font-medium text-text-secondary">
                <Loader2 className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none" aria-hidden="true" />
                <span>{t("yourBooking.loading")}</span>
              </div>
              <div className="mt-4 space-y-3 animate-pulse motion-reduce:animate-none" aria-hidden="true">
                <div className="h-6 w-2/3 rounded-md bg-bg-muted" />
                <div className="h-4 w-1/2 rounded-md bg-bg-muted" />
                <div className="h-24 w-full rounded-xl bg-bg-muted" />
                <div className="h-12 w-full rounded-lg bg-bg-muted" />
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              data-testid="deposit-error"
              className={`${phase === "unavailable" && !(bookingId && token) ? "" : "mb-4 "}flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700`}
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {notice && phase !== "done" && (
            <p role="status" data-testid="deposit-notice" className="mb-4 rounded-xl border border-border-subtle bg-bg-page px-4 py-3 text-sm text-text-secondary">
              {notice}
            </p>
          )}

          {stay && phase !== "loading" && (
            <div className="mb-5" data-testid="deposit-stay">
              <h1 className="text-xl font-bold tracking-tight text-text-primary">{stay.propertyName ?? t("securityDeposit.yourStayFallback")}</h1>
              <p className="mt-0.5 text-sm text-text-secondary">
                {[stay.listingName, stay.checkinDate && stay.checkoutDate ? `${stay.checkinDate} to ${stay.checkoutDate}` : null]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          )}

          {(phase === "ready" || busy) && (
            <>
              <div className="mb-5 rounded-xl border border-border-subtle bg-bg-page p-4 text-sm text-text-primary">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    {t("securityDeposit.refundableDepositHold")}
                    {depositInr !== null && depositInr > 0 ? (
                      <span data-testid="deposit-amount" className="tabular-nums">: {formatInr(depositInr)}</span>
                    ) : null}
                  </p>
                  <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                    {t("securityDeposit.holdOnlyZeroCharged")}
                  </span>
                </div>
                <p className="mt-3 text-text-secondary leading-relaxed">
                  {t("securityDeposit.holdExplanation")}
                </p>
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-xs text-text-secondary">
                  <CreditCard className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
                  <span>{t("securityDeposit.cardOnlyNote")}</span>
                </div>
              </div>
              <button
                type="button"
                data-testid="deposit-pay"
                onClick={handlePay}
                disabled={busy}
                className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand py-3 text-sm font-semibold text-white shadow-level1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:opacity-60"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                <span>
                  {phase === "starting"
                    ? t("securityDeposit.preparing")
                    : phase === "paying"
                      ? t("securityDeposit.waitingForPaymentWindow")
                      : phase === "verifying"
                        ? t("securityDeposit.confirming")
                        : t("securityDeposit.holdDepositCta")}
                </span>
              </button>
              <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-text-muted">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                <span>{t("securityDeposit.encryptedByRazorpay")}</span>
              </p>
            </>
          )}

          {phase === "done" && (
            <div
              ref={doneRef}
              role="status"
              tabIndex={-1}
              data-testid="deposit-done"
              className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4 text-sm text-emerald-950 outline-none"
            >
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
              <div className="min-w-0 flex-1 leading-relaxed">
                {notice ?? (
                  <>
                    {heldInr !== null
                      ? t("securityDeposit.holdInPlaceWithAmount", { amount: formatInr(heldInr) })
                      : t("securityDeposit.holdInPlace")}{" "}
                    {coversSentence(coversUntilUtc)} {HOLD_ENDS_SENTENCE}
                  </>
                )}
              </div>
            </div>
          )}

          {bookingId && token ? (
            <p className="mt-5 text-center text-sm">
              <Link to={bookingPath} className="inline-flex min-h-[44px] items-center px-3 text-brand underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                {t("securityDeposit.backToMyBooking")}
              </Link>
            </p>
          ) : phase === "unavailable" ? (
            <p className="mt-4 text-center">
              <Link
                to="/"
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl border border-border-subtle bg-bg-page px-5 py-2.5 text-sm font-semibold text-brand hover:bg-bg-muted transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {t("favorites.backToHome")}
              </Link>
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
