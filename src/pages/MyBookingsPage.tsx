import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useSearchParams, Link } from "react-router-dom";
import SEO from "../components/SEO";
import StateMessage, { type StateAction } from "../components/StateMessage";
import { LoadingState } from "../components/LoadingState";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { messageFromApiResponse } from "../utils/serverErrorFromResponse";
import { getContactEmail, getTelLink, hasHostContact } from "../config/contact";
import { getTenantBrandName } from "../tenant/displayBrand";
import { isMarketplaceMode } from "../tenant/tenantResolver";
import { useGuestAuth } from "../contexts/GuestAuthContext";
import { formatCurrency, parseDate } from "../utils/formatting";
import { buildHomeUnitPath, getPropertySlug } from "../utils/navigation";
import { useTranslation } from "../i18n";
import { guestErrorText } from "@/utils/serverReason";

/**
 * TASK-6056: a signed-in guest whose JWT had merely expired was shown "Bookings not found" —
 * indistinguishable from an actually-empty account — because the error UI picked its headline
 * from `auth.isAuthenticated` (still `true` for a dead token) instead of from *why* the load
 * failed. Every failure mode below is a distinct, named state so the headline can never imply
 * the guest's bookings don't exist when the real cause is a session/network/server problem.
 *
 * `link-invalid` covers the magic-link (`?guestId=&t=`) 404 for the same reason: an unrecognized
 * or mistyped link is not proof the underlying booking doesn't exist.
 */
type BookingsErrorKind = "unauthenticated" | "session-expired" | "load-failed" | "link-invalid";

class BookingsLoadError extends Error {
  readonly kind: BookingsErrorKind;
  constructor(kind: BookingsErrorKind, message: string) {
    super(message);
    this.name = "BookingsLoadError";
    this.kind = kind;
  }
}

interface BookingItem {
  id: number;
  bookingRef: string;
  propertyName: string;
  listingName: string;
  checkinDate: string;
  checkoutDate: string;
  status: string;
  totalAmount: number;
  token: string;
  hasUnreadMessages?: boolean; // TASK-4359: guest portal messaging unread indicator
  reviewed?: boolean; // TASK-4360 AC2: server-supplied "already reviewed" flag (optional; forward-compatible)
  // TASK-10091: minimal listing route identity for the "Book this home again" CTA. The server
  // already nulls this out for a missing/deleted/cross-tenant/unpublished/inactive listing, so
  // "present" here already means "safe to link to" — no client-side re-validation needed.
  // NOTE: as of this task, only the magic-link endpoint (`/api/guest/bookings`) returns this
  // field; the JWT-authenticated endpoint (`/api/guest/auth/bookings`, GuestAuthController.
  // GetMyBookings) does not yet, so the CTA is gracefully absent for logged-in guests until that
  // endpoint is updated to match (see PR description / task report for the exact diff needed).
  listingId?: number;
  /** MKT-129: Host identity for cross-host marketplace trips (enables 1-tap rebook across hosts). */
  tenantSlug?: string | null;
  tenantName?: string | null;
}

const STATUS_COLORS: Record<string, string> = {
  Confirmed: "bg-green-100 text-green-800",
  CheckedIn: "bg-blue-100 text-blue-800",
  CheckedOut: "bg-gray-100 text-gray-700",
  Cancelled: "bg-red-100 text-red-700",
  Lead: "bg-yellow-100 text-yellow-800",
};

type BookingsTab = "upcoming" | "past" | "cancelled";
const BOOKINGS_TABS = ["upcoming", "past", "cancelled"] as const;

// TASK-6061: this was previously named `startOfTodayUtc` despite computing LOCAL midnight
// (`setHours` is local-time) — the name lied, and the mismatch against the *actually* UTC-parsed
// `parseBookingDate` below was the tab-bucketing half of the bug (a same-day checkout could land
// on the wrong side of "today" for a guest west of UTC). Renamed to say what it does.
function startOfTodayLocal(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

// TASK-6061: booking dates are date-only (`YYYY-MM-DD`) calendar days, not instants — normalize
// to the date-only prefix exactly as before (kept in case the API ever sends a fuller timestamp),
// then delegate to `parseDate` (utils/formatting.ts), which constructs date-only values as LOCAL
// midnight so this always lands on the same side of `startOfTodayLocal()`'s boundary as the guest
// actually sees the date. The previous implementation here parsed the same prefix via
// `new Date(iso)` (UTC midnight per spec), which disagreed with the local-midnight `today` used
// below for any guest west of UTC — the tab-bucketing half of this bug.
function parseBookingDate(s: string): Date {
  const t = s.trim();
  const dateOnly = /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : t;
  return parseDate(dateOnly) ?? new Date(0);
}

// Card dates read like the booking page ("Tue, 12 Jan 2027"). A value that is not a date stays as sent.
function formatStayDate(value: string, locale: string): string {
  if (!/^\d{4}-\d{2}-\d{2}/.test(value.trim())) return value;
  return parseBookingDate(value).toLocaleDateString(locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
}

export default function MyBookingsPage() {
  const { t, intlLocale, formatNumber } = useTranslation();
  const brandName = getTenantBrandName();
  const [searchParams] = useSearchParams();
  const guestId = searchParams.get("guestId");
  const token = searchParams.get("t");
  const { auth, isLoading: authLoading } = useGuestAuth();

  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<BookingsErrorKind | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const [tab, setTab] = useState<BookingsTab>("upcoming");
  const tabsId = useId();
  const panelId = `${tabsId}-results`;
  const tabRefs = useRef<Partial<Record<BookingsTab, HTMLButtonElement | null>>>({});

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, current: BookingsTab) => {
    const index = BOOKINGS_TABS.indexOf(current);
    let next: BookingsTab;
    switch (event.key) {
      case "ArrowRight": next = BOOKINGS_TABS[(index + 1) % BOOKINGS_TABS.length]; break;
      case "ArrowLeft": next = BOOKINGS_TABS[(index + BOOKINGS_TABS.length - 1) % BOOKINGS_TABS.length]; break;
      case "Home": next = BOOKINGS_TABS[0]; break;
      case "End": next = BOOKINGS_TABS[BOOKINGS_TABS.length - 1]; break;
      default: return;
    }
    event.preventDefault();
    setTab(next);
    tabRefs.current[next]?.focus();
  };

  useEffect(() => {
    if (authLoading) return;

    let cancelled = false;

    const loadFromMagicLink = async () => {
      const url = buildApiUrl(
        `/api/guest/bookings?guestId=${encodeURIComponent(guestId!)}&t=${encodeURIComponent(token!)}`
      );
      const res = await fetch(url, { headers: { Accept: "application/json", ...getApiHeaders() } });
      if (res.status === 404) {
        // TASK-6056: an unrecognized/mistyped link is not proof the booking doesn't exist —
        // never assert absence from an error response.
        throw new BookingsLoadError(
          "link-invalid",
          "This link didn't match a booking. Please use the link from your booking confirmation email, or contact support if you think this is a mistake.",
        );
      }
      if (!res.ok) throw new BookingsLoadError("load-failed", await messageFromApiResponse(res));
      return res.json() as Promise<BookingItem[]>;
    };

    const loadFromJwt = async () => {
      const url = buildApiUrl("/api/guest/auth/bookings");
      const marketplace = isMarketplaceMode();
      const res = await fetch(url, {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${auth.token}`,
          ...getApiHeaders(),
          ...(marketplace ? { "X-Atlas-Surface": "marketplace" } : {}),
        },
      });
      if (res.status === 401) {
        throw new BookingsLoadError("session-expired", t("myBookings.sessionExpiredMsg"));
      }
      if (res.status === 404) {
        // TASK-6056: same principle as the magic-link 404 above — a signed-in guest getting a
        // 404 from their own bookings endpoint is a load failure, not confirmation they have
        // zero bookings. Absence is only ever claimed from a successful empty response (below).
        throw new BookingsLoadError(
          "load-failed",
          "We couldn't load your bookings right now. Please try again, or contact support if this keeps happening.",
        );
      }
      if (!res.ok) throw new BookingsLoadError("load-failed", await messageFromApiResponse(res));
      return res.json() as Promise<BookingItem[]>;
    };

    const load = async () => {
      setLoading(true);
      setError(null);
      setErrorKind(null);
      try {
        const hasMagicLink = Boolean(guestId && token);
        const hasJwt = Boolean(auth.isAuthenticated && auth.token);

        if (!hasMagicLink && !hasJwt) {
          setErrorKind("unauthenticated");
          setError(t("myBookings.unauthenticatedMsg"));
          setBookings([]);
          return;
        }

        // Prefer the authenticated JWT session when present; a stale/bookmarked ?guestId=&t= magic link
        // should not override (or break) a logged-in guest's view of their own trips.
        const data = hasJwt ? await loadFromJwt() : await loadFromMagicLink();
        if (!cancelled) setBookings(Array.isArray(data) ? data : []);
      } catch (err: unknown) {
        console.error(err);
        if (!cancelled) {
          if (err instanceof BookingsLoadError) {
            // NOTE: deliberately NOT calling `logout()` here even though the token is
            // confirmedly dead — `auth.isAuthenticated` is an effect dependency below, so
            // flipping it inside this same catch would re-run the effect immediately, fall into
            // the generic "unauthenticated" branch, and silently overwrite this more specific
            // "Your session expired" message before the guest ever sees it. The "Log in again"
            // CTA below sends them through the normal login flow regardless.
            setErrorKind(err.kind);
            setError(err.message);
          } else {
            setErrorKind("load-failed");
            setError(guestErrorText(err, t("r5.myBookings.loadFailed")));
          }
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [guestId, token, auth.isAuthenticated, auth.token, authLoading, retryCount]);

  const tabCounts = useMemo(() => {
    const today = startOfTodayLocal();
    let upcoming = 0;
    let past = 0;
    let cancelled = 0;
    for (const b of bookings) {
      if (b.status?.toLowerCase() === "cancelled") {
        cancelled += 1;
      } else if (parseBookingDate(b.checkoutDate) >= today) {
        upcoming += 1;
      } else {
        past += 1;
      }
    }
    return { upcoming, past, cancelled };
  }, [bookings]);

  const filteredBookings = useMemo(() => {
    const today = startOfTodayLocal();
    const isCancelled = (b: BookingItem) => b.status?.toLowerCase() === "cancelled";
    if (tab === "cancelled") return bookings.filter(isCancelled);
    return bookings.filter((b) => {
      if (isCancelled(b)) return false;
      // TASK-2568: classify by checkout date so in-progress stays (checked in, not yet out) show under "Upcoming"
      const cout = parseBookingDate(b.checkoutDate);
      if (tab === "upcoming") return cout >= today;
      /* past — checkout is in the past */
      return cout < today;
    });
  }, [bookings, tab]);

  if (loading || authLoading) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10">
        <LoadingState kind="skeleton-list" count={4} message={t("myBookings.loading")} />
      </div>
    );
  }

  if (error) {
    // TASK-6056: headline + primary action are chosen by *why* the load failed, never by
    // `auth.isAuthenticated` alone (that flag stays `true` for a guest whose token just expired,
    // which is exactly how "Bookings not found" got shown to a paying guest with a live booking).
    const title =
      errorKind === "session-expired"
        ? t("myBookings.sessionExpiredTitle")
        : errorKind === "unauthenticated"
          ? t("myBookings.signInTitle")
          : errorKind === "link-invalid"
            ? t("myBookings.linkInvalidTitle")
            : t("myBookings.loadFailedTitle");

    const primaryAction: StateAction =
      errorKind === "session-expired"
        ? { label: t("myBookings.logInAgain"), to: "/login" }
        : errorKind === "unauthenticated"
          ? { label: t("myBookings.logIn"), to: "/login" }
          : errorKind === "load-failed"
            ? { label: t("yourBooking.tryAgain"), onClick: () => setRetryCount((n) => n + 1) }
            : { label: t("myBookings.browseHomes"), to: "/" };

    return (
      <StateMessage
        data-testid="my-bookings-error-state"
        icon="📋"
        title={title}
        message={error}
        primaryAction={primaryAction}
        secondaryActions={[
          {
            label: t("myBookings.emailSupport"),
            href: `mailto:${getContactEmail()}?subject=${encodeURIComponent(`${brandName} booking history link`)}`,
          },
          { label: t("myBookings.returnHomepage"), to: "/" },
        ]}
      />
    );
  }

  const tabLabel = (id: BookingsTab) =>
    id === "upcoming"
      ? t("myBookings.tabUpcoming")
      : id === "past"
        ? t("myBookings.tabPast")
        : t("myBookings.tabCancelled");

  return (
    <>
      <SEO title={t("myBookings.title")} description={`View your booking history at ${brandName}.`} />
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-text-primary">{t("myBookings.title")}</h1>
          <p className="text-sm text-text-secondary">
            {bookings.length === 1
              ? t("myBookings.bookingsFoundOne", { count: formatNumber(bookings.length) })
              : t("myBookings.bookingsFoundMany", { count: formatNumber(bookings.length) })}
          </p>
        </div>

        {bookings.length > 0 && (
          <div className="flex flex-wrap gap-2 max-sm:flex-nowrap max-sm:gap-1.5" role="tablist" aria-label={t("myBookings.filterLabel")}>
            {BOOKINGS_TABS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`${tabsId}-${id}`}
                ref={(element) => { tabRefs.current[id] = element; }}
                aria-controls={panelId}
                aria-selected={tab === id}
                tabIndex={tab === id ? 0 : -1}
                onKeyDown={(event) => handleTabKeyDown(event, id)}
                onClick={() => setTab(id)}
                data-count={formatNumber(tabCounts[id])}
                className={`inline-flex min-h-11 items-center gap-2 max-sm:gap-1.5 rounded-full px-4 max-sm:px-3 max-sm:whitespace-nowrap py-2 text-sm font-semibold capitalize transition-colors border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 after:content-[attr(data-count)] after:inline-flex after:min-w-[20px] after:items-center after:justify-center after:rounded-full after:px-1.5 after:py-0.5 after:text-xs after:font-semibold ${
                  tab === id
                    ? "bg-brand-primary text-white border-brand-primary shadow-level1 after:bg-white/20 after:text-white"
                    : "bg-bg-surface text-text-primary border-border-subtle hover:bg-bg-muted after:bg-bg-muted after:text-text-secondary"
                }`}
              >
                {tabLabel(id)}
              </button>
            ))}
          </div>
        )}

        {bookings.length === 0 ? (
          <StateMessage
            data-testid="my-bookings-empty-state"
            icon="🧳"
            title={t("myBookings.noBookingsTitle")}
            message={t("myBookings.noBookingsMessage")}
            primaryAction={{ label: t("myBookings.browseOurHomes"), to: "/" }}
            secondaryActions={hasHostContact() ? [{ label: t("myBookings.callToFind"), href: getTelLink() }] : []}
          />
        ) : (
          <div role="tabpanel" id={panelId} aria-labelledby={`${tabsId}-${tab}`} tabIndex={0}>
          {filteredBookings.length === 0 ? (
          <StateMessage
            data-testid="my-bookings-filter-empty"
            icon="🔍"
            title={t("myBookings.noTabBookings", { tab: tabLabel(tab).toLowerCase() })}
            message={t("myBookings.tryAnotherTab")}
            primaryAction={{ label: tab === "upcoming" ? t("myBookings.viewPastStays") : t("myBookings.viewUpcoming"), onClick: () => setTab(tab === "upcoming" ? "past" : "upcoming") }}
          />
        ) : (
          <div className="space-y-3">
            {filteredBookings.map((b) => {
              const statusClass = STATUS_COLORS[b.status] ?? "bg-gray-100 text-gray-700";
              const inStay = b.status === "CheckedIn";
              const checkoutFormatted = parseBookingDate(b.checkoutDate).toLocaleDateString(intlLocale, {
                day: "2-digit", month: "short", year: "numeric",
              });
              const statusLabel = inStay
                ? t("myBookings.inProgressCheckout", { date: checkoutFormatted })
                : b.status === "CheckedOut"
                  ? t("r5.bookingConfirm.statusCheckedOut")
                  : b.status;
              // TASK-4360: funnel in-portal browsers of completed stays to the review page.
              // Eligibility is derived client-side (Past tab = checkout passed, non-cancelled);
              // ReviewSubmitPage's server check (`checkedOut`/`alreadyReviewed`) stays the source
              // of truth, so an ineligible/already-reviewed click still lands on its own message.
              const reviewEligible = tab === "past" && b.status !== "Lead";
              // TASK-4360 AC2: once the my-bookings payload carries a `reviewed` flag, an
              // already-reviewed past stay shows a quiet "✓ Reviewed" state instead of the CTA
              // (no re-nagging). Until that flag ships, `reviewed` is undefined and eligible past
              // stays keep showing the CTA — server-side eligibility remains the source of truth.
              const alreadyReviewed = reviewEligible && b.reviewed === true;
              const canReview = reviewEligible && !alreadyReviewed;
              // TASK-10091: a completed (Past, non-cancelled) stay can seed an honest rebook —
              // this coexists with, never replaces, the review CTA/badge above. Eligibility reuses
              // `reviewEligible` (Past tab already excludes Cancelled) but additionally requires a
              // server-supplied `listingId`, which the API only returns for a listing that is still
              // published/active/same-tenant — so a missing/deleted/unpublished listing simply
              // hides the CTA rather than linking to a dead route.
              const canRebook = reviewEligible && b.listingId != null && b.listingId > 0;
              const rebookBase = canRebook
                ? buildHomeUnitPath(getPropertySlug({ property_name: b.propertyName }), b.listingId!)
                : null;
              const rebookHref = rebookBase
                ? isMarketplaceMode() && b.tenantSlug
                  ? `${rebookBase}?tenant=${encodeURIComponent(b.tenantSlug)}&brand=atlastays`
                  : rebookBase
                : null;
              const bookingDetailHref =
                isMarketplaceMode() && b.tenantSlug
                  ? `/booking/${b.id}?t=${encodeURIComponent(b.token)}&tenant=${encodeURIComponent(b.tenantSlug)}`
                  : `/booking/${b.id}?t=${encodeURIComponent(b.token)}`;
              return (
                <div key={b.id} className="rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 hover:border-brand-primary/40 hover:shadow-level2 transition-all">
                <Link
                  to={bookingDetailHref}
                  className="group block rounded-2xl px-4 sm:px-5 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-base font-semibold text-text-primary group-hover:text-brand-primary transition-colors">
                          {b.listingName}
                        </p>
                        {/* TASK-4359: unread message indicator on booking card */}
                        {b.hasUnreadMessages && (
                          <span
                            className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700"
                          >
                            <span className="inline-flex w-2 h-2 bg-blue-500 rounded-full" aria-hidden="true" data-testid="my-bookings-unread-dot" />
                            {t("myBookings.unreadMessages")}
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-text-muted">{b.propertyName}</p>
                    </div>
                    <span
                      className={`text-xs font-semibold px-2.5 py-1 rounded-full shrink-0 ${statusClass}`}
                      data-testid={inStay ? "my-bookings-in-stay-badge" : undefined}
                    >
                      {statusLabel}
                    </span>
                  </div>
                  <div className="mt-3 pt-3 border-t border-border-subtle flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-text-secondary">
                    <span className="font-medium text-text-primary">{formatStayDate(b.checkinDate, intlLocale)} → {formatStayDate(b.checkoutDate, intlLocale)}</span>
                    <span className="font-mono text-xs text-text-muted">#{b.bookingRef}</span>
                    <span className="ml-auto font-semibold text-text-primary">{formatCurrency(b.totalAmount ?? 0, { locale: intlLocale })}</span>
                  </div>
                  {inStay && (
                    <p className="mt-2 text-xs text-text-muted" data-testid="my-bookings-in-stay-hint">
                      {t("myBookings.inStayHint")}
                    </p>
                  )}
                </Link>
                {(canReview || alreadyReviewed || (canRebook && rebookHref)) && (
                <div className="flex flex-wrap items-center gap-2 px-4 sm:px-5 pb-4">
                  {canReview && (
                    <Link
                      to={`/review/${b.id}?t=${encodeURIComponent(b.token)}`}
                      data-testid="my-bookings-review-cta"
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-brand-primary/40 bg-bg-surface px-3.5 py-2 text-sm font-semibold text-brand-primary hover:bg-brand-primary/5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
                    >
                      <span aria-hidden="true">★</span> {t("myBookings.rateYourStay")}
                    </Link>
                  )}
                  {alreadyReviewed && (
                    <span
                      data-testid="my-bookings-reviewed-badge"
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700"
                    >
                      <span aria-hidden="true">✓</span> {t("myBookings.reviewed")}
                    </span>
                  )}
                  {/* TASK-10091: convenience link only — blank dates/guests, no reconstructed
                      quote/price/discount/token/hold. Coexists with the review CTA/badge above. */}
                  {canRebook && rebookHref && (
                    <Link
                      to={rebookHref}
                      data-testid="my-bookings-rebook-cta"
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border-subtle bg-bg-surface px-3.5 py-2 text-sm font-semibold text-text-primary hover:bg-bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
                    >
                      <span aria-hidden="true">↻</span> {t("myBookings.bookHomeAgain")}
                    </Link>
                  )}
                </div>
                )}
                </div>
              );
            })}
          </div>
          )}
          </div>
        )}

        {bookings.length > 0 && bookings[0].id && bookings[0].token && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-3 shadow-level1 grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Link
              to={`/profile?bookingId=${bookings[0].id}&t=${encodeURIComponent(bookings[0].token)}`}
              className="inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2 text-sm font-medium text-text-primary hover:bg-bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
              data-testid="my-bookings-update-profile"
            >
              {t("myBookings.updateContactDetails")}
            </Link>
            <Link
              to={`/preferences/${encodeURIComponent(bookings[0].token)}`}
              className="inline-flex min-h-11 items-center justify-center rounded-xl px-4 py-2 text-sm font-medium text-text-primary hover:bg-bg-muted transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
              data-testid="my-bookings-manage-preferences"
            >
              {t("myBookings.managePreferences")}
            </Link>
          </div>
        )}
      </div>
    </>
  );
}
