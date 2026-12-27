import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { buildApiUrl, getApiHeaders } from "../api/client";
import SEO from "../components/SEO";
import { useTranslation } from '@/hooks/useTranslation';
import { useRegisterGuestStayMeta } from "@/contexts/GuestStayContext";

interface HouseRulesData {
  bookingRef: string;
  listingName: string;
  houseRulesText: string;
  houseRulesPdfUrl: string | null;
  alreadyAccepted: boolean;
  acceptedAtUtc: string | null;
  bookingStatus?: string;
  outcome?: string;
}

function normalizeOutcome(raw: HouseRulesData): "pending" | "confirmed" | "declined" {
  const o = (raw.outcome ?? "").toLowerCase();
  if (o === "confirmed" || o === "declined" || o === "pending") return o;
  const status = (raw.bookingStatus ?? "").toLowerCase();
  if (status === "lead") return "pending";
  if (status === "confirmed" || status === "checkedin" || status === "checkedout") return "confirmed";
  if (status === "cancelled" || status === "expired" || status === "noshow") return "declined";
  return "pending";
}

export default function HouseRulesAcceptPage() {
  const { t } = useTranslation();
  const { bookingRef } = useParams<{ bookingRef: string }>();
  const [searchParams] = useSearchParams();
  const lastName = searchParams.get("lastName") ?? "";
  const token = (searchParams.get("t") ?? searchParams.get("token") ?? "").trim();

  const [data, setData] = useState<HouseRulesData | null>(null);
  useRegisterGuestStayMeta(
    data
      ? {
          hostBrandName: data.listingName?.trim() || null,
        }
      : null,
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [canRetryLoad, setCanRetryLoad] = useState(false);
  const rulesHeadingRef = useRef<HTMLHeadingElement>(null);
  const [accepting, setAccepting] = useState(false);
  // G3 journey 11: the API said the booking is no longer awaiting approval (409). The rules and the Accept button then go away: a button
  // that can only fail again, under a message saying it cannot be used, is a dead end.
  const [noLongerPending, setNoLongerPending] = useState(false);
  // TASK-10174 a11y half: focus target for the acceptance confirmation banner below, so a
  // screen-reader guest whose focus was on the (now-unmounted) Accept button lands somewhere
  // meaningful instead of falling back to <body>.
  const acceptedConfirmationRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);
    setCanRetryLoad(false);
    setNoLongerPending(false);
    if (!bookingRef || !lastName) {
      setError(t('sweep.thisLinkIsMissingInformationPlease'));
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const tokenQuery = token ? `&t=${encodeURIComponent(token)}` : "";
        const url = buildApiUrl(
          `/api/public/checkin/${encodeURIComponent(bookingRef)}/house-rules?lastName=${encodeURIComponent(lastName)}${tokenQuery}`,
        );
        const res = await fetch(url, { headers: getApiHeaders() });
        if (cancelled) return;
        if (!res.ok) {
          const temporary = res.status >= 500 || res.status === 408 || res.status === 429;
          setCanRetryLoad(temporary);
          setError(temporary
            ? t('sweep.weCouldNotLoadYourBooking')
            : t('sweep.weCouldnTFindThisBooking'));
          return;
        }
        const loaded = await res.json();
        if (!cancelled) setData(loaded);
      } catch {
        if (!cancelled) {
          setCanRetryLoad(true);
          setError(t('sweep.weCouldNotLoadYourBooking'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [bookingRef, lastName, token, loadAttempt]);

  useEffect(() => {
    if (loadAttempt > 0 && !loading && data && !(normalizeOutcome(data) === "pending" && data.alreadyAccepted)) rulesHeadingRef.current?.focus();
  }, [loadAttempt, loading, data]);

  const handleAccept = async () => {
    if (!bookingRef) return;
    setAccepting(true);
    setError(null);
    try {
      const tokenQuery = token ? `?t=${encodeURIComponent(token)}` : "";
      const url = buildApiUrl(`/api/public/checkin/${encodeURIComponent(bookingRef)}/accept-house-rules${tokenQuery}`);
      const res = await fetch(url, {
        method: "POST",
        headers: { ...getApiHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({ lastName, token: token || undefined }),
      });
      if (res.status === 409) {
        setError(t('sweep.thisBookingIsNoLongerAwaiting'));
        setNoLongerPending(true);
        // The 409 body names the booking's real state; show it through the page's own confirmed / declined banner when it is one.
        try {
          const body = (await res.json()) as { status?: string; outcome?: string };
          setData((prev) => (prev ? { ...prev, bookingStatus: body.status ?? prev.bookingStatus, outcome: body.outcome ?? prev.outcome } : prev));
        } catch {
          /* no readable body: the message above and the removed button are enough */
        }
        return;
      }
      if (!res.ok) {
        setError(t('sweep.weCouldnTRecordYourAcceptance'));
        return;
      }
      setData(await res.json());
    } catch {
      setError(t('sweep.somethingWentWrongPleaseTryAgain'));
    } finally {
      setAccepting(false);
    }
  };

  const outcome = data ? normalizeOutcome(data) : "pending";
  const pending = outcome === "pending";
  const showAcceptedConfirmation = pending && Boolean(data?.alreadyAccepted);

  // TASK-10174 a11y half: WCAG 4.1.3/2.4.3 -- the "I Accept" button unmounts the instant
  // acceptance succeeds (replaced by the confirmation banner below), so move focus to the
  // banner rather than letting it fall to <body> with nothing announced.
  useEffect(() => {
    if (showAcceptedConfirmation) acceptedConfirmationRef.current?.focus();
  }, [showAcceptedConfirmation]);

  const showStandaloneHeading = loading || !data;

  return (
    <div className="bg-bg-page px-4 py-6 sm:py-10">
      <SEO title={t('sweep.houseRules')} robots="noindex, nofollow" />
      <div className="mx-auto max-w-lg">
        <p className="text-center text-sm font-semibold uppercase tracking-widest text-text-muted mb-4 sm:mb-6">
          {t('sweep.confirmYourStay')}
        </p>

        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1">
          {showStandaloneHeading && (
            <h1 className="text-2xl font-bold text-text-primary mb-4">{t('sweep.houseRules')}</h1>
          )}

          {loading && <p role="status" className="text-text-secondary text-sm">{t('yourBooking.loading')}</p>}

          {!loading && error && (
            <p role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 mb-4">
              {error}
            </p>
          )}

          {!loading && !data && canRetryLoad && (
            <button type="button" onClick={() => setLoadAttempt((attempt) => attempt + 1)}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-cta-primary px-4 py-3 text-sm font-semibold text-[var(--text-on-cta)]">
              {t('yourBooking.tryAgain')}
            </button>
          )}

          {!loading && !data && !canRetryLoad && (
            <Link
              to="/"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] transition hover:opacity-90"
            >
              {t('favorites.backToHome')}
            </Link>
          )}

          {/* TASK-10174: this used to be gated on `!error` too, so a FAILED accept attempt
              (handleAccept sets `error` but never clears `data`) unmounted the house-rules
              text and the Accept button entirely, leaving only the alert above with no way
              back except a full page reload -- on a link a guest reached from an OTA email.
              Gating on `data` alone lets the error alert and the still-usable rules/button
              render together, so the SAME "I Accept the House Rules" button that just failed
              is still there as the retry control. */}
          {!loading && data && (
            <>
              <h1 ref={rulesHeadingRef} tabIndex={-1} className="text-2xl font-bold text-text-primary mb-1">{t('sweep.houseRules')}</h1>
              <p className="text-text-secondary text-sm mb-6">{data.listingName}</p>

              {outcome === "declined" && (
                <div
                  role="status"
                  data-testid="house-rules-outcome-declined"
                  className="rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3"
                >
                  {t('sweep.thisRequestWasDeclinedYourHost')}
                </div>
              )}

              {outcome === "confirmed" && (
                <div
                  role="status"
                  data-testid="house-rules-outcome-confirmed"
                  className="rounded-lg bg-green-50 border border-green-200 text-green-800 text-sm px-4 py-3"
                >
                  {t('sweep.yourStayIsConfirmedThankYou')}
                </div>
              )}

              {showAcceptedConfirmation && (
                <div
                  ref={acceptedConfirmationRef}
                  role="status"
                  tabIndex={-1}
                  className="rounded-lg bg-green-50 border border-green-200 text-green-800 text-sm px-4 py-3 outline-none"
                >
                  {t('sweep.youVeAcceptedTheHouseRules')}
                </div>
              )}

              {pending && !data.alreadyAccepted && !noLongerPending && (
                <>
                  <div className="rounded-lg border border-border-subtle bg-bg-page p-4 mb-6 whitespace-pre-wrap text-sm text-text-primary">
                    {data.houseRulesText || "No specific house rules have been provided for this property."}
                  </div>
                  {data.houseRulesPdfUrl && (
                    <a
                      href={data.houseRulesPdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-primary underline underline-offset-2 mb-4"
                    >
                      {t('sweep.viewFullHouseRulesDocument')}
                    </a>
                  )}
                  <button
                    type="button"
                    data-testid="house-rules-accept"
                    onClick={handleAccept}
                    disabled={accepting}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-cta-primary px-4 py-3 text-sm font-semibold text-[var(--text-on-cta)] disabled:opacity-60"
                  >
                    {accepting ? "Submitting…" : "I Accept the House Rules"}
                  </button>
                  <p className="text-xs text-text-muted mt-3 text-center">
                    {t('sweep.yourHostWillBeNotifiedAs')}
                  </p>
                </>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
