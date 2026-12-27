import React, { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { buildApiUrl } from '@/api/client';
import { formatCurrency } from '@/utils/formatting';
import { buildHomeUnitPath, getPropertySlug } from '@/utils/navigation';
import { useTranslation } from '@/hooks/useTranslation';
import SEO from '@/components/SEO';
import { serverReason } from '@/utils/serverReason';

interface AlternativeStay {
  id: number;
  name?: string;
  title?: string;
  propertyName?: string;
  tenantName?: string;
  city?: string;
  tenantSlug?: string;
  nightlyRate?: number | null;
  pricePerNight?: number | null;
  matchedTotalPrice?: number | null;
  maxGuests?: number | null;
  coverImageUrl?: string | null;
  rating?: number | null;
  reviewCount?: number | null;
  isInstantBookable?: boolean;
}

interface ClaimSuccessState {
  action: 'rebook' | 'refund';
  newBookingId?: number;
  newBookingRef?: string;
  newBookingStatus?: string;
  balanceDifference?: number;
  balancePaymentUrl?: string | null;
  bookingId?: number;
  message: string;
}

type DisruptionReason = 'host_cancelled' | 'listing_mismatch' | '';

const RebookingAssistPage: React.FC = () => {
  const { bookingRef } = useParams<{ bookingRef?: string }>();
  const [searchParams] = useSearchParams();
  const { t } = useTranslation();

  // MKT-125 / marketplace#1: accept BOTH ?t= and ?token= signed offer query parameters.
  const offerToken = searchParams.get('t')?.trim() || searchParams.get('token')?.trim() || '';
  const queryReason = (searchParams.get('reason')?.trim().toLowerCase() || '') as DisruptionReason;
  const city = searchParams.get('city')?.trim() || '';
  const checkIn = searchParams.get('checkIn')?.trim() || '';
  const checkOut = searchParams.get('checkOut')?.trim() || '';
  const guests = searchParams.get('guests')?.trim() || '';

  const [resolvedReason, setResolvedReason] = useState<DisruptionReason>(queryReason);
  const [resolvedCity, setResolvedCity] = useState(city);
  const [resolvedCheckIn, setResolvedCheckIn] = useState(checkIn);
  const [resolvedCheckOut, setResolvedCheckOut] = useState(checkOut);
  const [resolvedGuests, setResolvedGuests] = useState(guests);
  const [originalTotal, setOriginalTotal] = useState<number | null>(null);
  const [capturedAmount, setCapturedAmount] = useState<number>(0);
  const [alternatives, setAlternatives] = useState<AlternativeStay[]>([]);
  const [loading, setLoading] = useState(true);
  const [tokenInvalid, setTokenInvalid] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [claimingKey, setClaimingKey] = useState<string | null>(null);
  const [claimSuccess, setClaimSuccess] = useState<ClaimSuccessState | null>(null);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [brokenImageIds, setBrokenImageIds] = useState<Record<number, boolean>>({});

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setResolvedReason(queryReason);
    setResolvedCity(city);
    setResolvedCheckIn(checkIn);
    setResolvedCheckOut(checkOut);
    setResolvedGuests(guests);
    setTokenInvalid(false);

    // MKT-125: Fail closed when a bookingRef route is opened without a signed offer token (?t= or ?token=).
    if (bookingRef && !offerToken) {
      setTokenInvalid(true);
      setAlternatives([]);
      setLoading(false);
      return () => {
        cancelled = true;
      };
    }

    const qs = new URLSearchParams();
    if (bookingRef && offerToken) qs.set('t', offerToken);
    if (city) qs.set('city', city);
    if (checkIn) qs.set('checkIn', checkIn);
    if (checkOut) qs.set('checkOut', checkOut);
    if (guests) qs.set('guests', guests);
    const url = bookingRef
      ? buildApiUrl(`/marketplace/rebooking-assist/${encodeURIComponent(bookingRef)}?${qs.toString()}`)
      : (() => {
          qs.set('pageSize', '12');
          return buildApiUrl(`/marketplace/listings?${qs.toString()}`);
        })();

    fetch(url)
      .then(async (res) => {
        if (bookingRef && (res.status === 401 || res.status === 404)) {
          const body = (await res.json().catch(() => null)) as { error?: string } | null;
          throw Object.assign(new Error(body?.error || t('rebookingAssist.tokenInvalidTitle')), {
            isTokenError: true,
          });
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        if (data?.reason === 'listing_mismatch' || data?.reason === 'host_cancelled') {
          setResolvedReason(data.reason);
        }
        if (data?.city) setResolvedCity(data.city);
        if (data?.checkInDate) setResolvedCheckIn(data.checkInDate);
        if (data?.checkOutDate) setResolvedCheckOut(data.checkOutDate);
        if (data?.guests) setResolvedGuests(String(data.guests));
        if (typeof data?.originalTotal === 'number') setOriginalTotal(data.originalTotal);
        if (typeof data?.capturedAmount === 'number') setCapturedAmount(data.capturedAmount);
        const rows: AlternativeStay[] = Array.isArray(data?.alternatives)
          ? data.alternatives
          : Array.isArray(data?.listings)
            ? data.listings
            : Array.isArray(data?.items)
              ? data.items
              : [];
        setAlternatives(rows);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if ((err as { isTokenError?: boolean })?.isTokenError) {
          setTokenInvalid(true);
          setAlternatives([]);
          return;
        }
        setError(t('rebookingAssist.loadError'));
        setAlternatives([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookingRef, offerToken, queryReason, city, checkIn, checkOut, guests, t]);

  const handleClaim = async (action: 'rebook' | 'refund', alternativeListingId?: number) => {
    if (!bookingRef || !offerToken || claimingKey) return;
    const key = action === 'refund' ? 'refund' : `rebook:${alternativeListingId}`;
    setClaimingKey(key);
    setClaimError(null);

    try {
      const url = buildApiUrl(
        `/marketplace/rebooking-assist/${encodeURIComponent(bookingRef)}/claim?t=${encodeURIComponent(offerToken)}`,
      );
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          action,
          ...(alternativeListingId != null ? { alternativeListingId } : {}),
        }),
      });
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        newBookingId?: number;
        newBookingRef?: string;
        newBookingStatus?: string;
        balanceDifference?: number;
        balancePaymentUrl?: string | null;
        bookingId?: number;
      } | null;

      if (!res.ok) {
        if (res.status === 401 || res.status === 404) {
          setTokenInvalid(true);
        }
        setClaimError(serverReason(body) ?? t('rebookingAssist.claimErrorFallback'));
        return;
      }

      if (action === 'refund') {
        setClaimSuccess({
          action: 'refund',
          bookingId: body?.bookingId,
          message: t('rebookingAssist.refundSuccess'),
        });
      } else {
        const resolvedRef =
          body?.newBookingRef || (body?.newBookingId ? `BK-${body.newBookingId}` : undefined);
        const balanceDifference =
          typeof body?.balanceDifference === 'number' && body.balanceDifference > 0
            ? body.balanceDifference
            : 0;
        const balancePaymentUrl = body?.balancePaymentUrl || null;
        const isPendingBalance =
          balanceDifference > 0 ||
          Boolean(balancePaymentUrl) ||
          body?.newBookingStatus === 'PaymentPending';
        const formattedDiff = formatCurrency(balanceDifference);
        setClaimSuccess({
          action: 'rebook',
          newBookingId: body?.newBookingId,
          newBookingRef: resolvedRef,
          newBookingStatus: body?.newBookingStatus,
          balanceDifference,
          balancePaymentUrl,
          message: isPendingBalance
            ? resolvedRef
              ? t('rebookingAssist.rebookPendingWithRef', { ref: resolvedRef, amount: formattedDiff })
              : t('rebookingAssist.rebookPendingNoRef', { amount: formattedDiff })
            : resolvedRef
              ? t('rebookingAssist.rebookConfirmedWithRef', { ref: resolvedRef })
              : t('rebookingAssist.rebookConfirmedNoRef'),
        });
      }
    } catch {
      setClaimError(t('rebookingAssist.networkError'));
    } finally {
      setClaimingKey(null);
    }
  };

  const buildBookingLink = (stay: AlternativeStay) => {
    const slug = getPropertySlug({
      property_name: stay.propertyName || stay.tenantName,
      name: stay.name,
      title: stay.title || 'stay',
    });
    const base = buildHomeUnitPath(slug, stay.id);
    const params = new URLSearchParams();
    if (stay.tenantSlug) params.set('tenant', stay.tenantSlug);
    if (resolvedCheckIn) params.set('checkIn', resolvedCheckIn);
    if (resolvedCheckOut) params.set('checkOut', resolvedCheckOut);
    if (resolvedGuests) params.set('guests', resolvedGuests);
    params.set('brand', 'atlastays');
    return `${base}?${params.toString()}`;
  };

  const isMismatch = resolvedReason === 'listing_mismatch';
  const headingText = isMismatch
    ? t('rebookingAssist.headingMismatch')
    : resolvedReason === 'host_cancelled'
      ? t('rebookingAssist.headingCancelled')
      : t('rebookingAssist.headingDefault');

  const subtitleText = isMismatch
    ? bookingRef
      ? t('rebookingAssist.subtitleMismatchWithRef', { ref: bookingRef })
      : t('rebookingAssist.subtitleMismatchNoRef')
    : bookingRef
      ? t('rebookingAssist.subtitleCancelledWithRef', { ref: bookingRef })
      : t('rebookingAssist.subtitleCancelledNoRef');

  return (
    <>
      <SEO
        title={t('rebookingAssist.seoTitle')}
        description={t('rebookingAssist.seoDescription')}
        robots="noindex, nofollow"
      />
      <section
        data-testid="rebooking-assist-page"
        data-disruption-reason={resolvedReason || 'default'}
        className="mx-auto max-w-5xl px-4 pt-5 pb-24 sm:px-6 sm:py-6 lg:px-8 space-y-5 sm:space-y-6"
      >
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 sm:p-6 space-y-2.5 sm:space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-900">
            {t('rebookingAssist.eyebrow')}
          </p>
          <h1 data-testid="rebooking-assist-heading" className="text-xl sm:text-3xl font-bold text-text-primary">
            {headingText}
          </h1>
          <p data-testid="rebooking-assist-subtitle" className="text-sm text-text-secondary">
            {subtitleText}
          </p>
          {(resolvedCity || resolvedCheckIn || resolvedGuests || originalTotal != null) && (
            <div className="flex flex-wrap gap-2 pt-1 text-xs font-medium text-amber-950">
              {resolvedCity && <span className="rounded-full bg-white px-3 py-1 border border-amber-200">{resolvedCity}</span>}
              {resolvedCheckIn && resolvedCheckOut && (
                <span className="rounded-full bg-white px-3 py-1 border border-amber-200">
                  {`${resolvedCheckIn} → ${resolvedCheckOut}`}
                </span>
              )}
              {resolvedGuests && (
                <span className="rounded-full bg-white px-3 py-1 border border-amber-200">
                  {Number(resolvedGuests) === 1
                    ? t('rebookingAssist.guestOne', { count: resolvedGuests })
                    : t('rebookingAssist.guestMany', { count: resolvedGuests })}
                </span>
              )}
              {capturedAmount > 0 && (
                <span className="rounded-full bg-white px-3 py-1 border border-emerald-200 text-emerald-900">
                  {t('rebookingAssist.paidAmount', { amount: formatCurrency(capturedAmount) })}
                </span>
              )}
            </div>
          )}

          {bookingRef && offerToken && !tokenInvalid && !claimSuccess && capturedAmount > 0 && (
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-testid="rebooking-claim-refund"
                disabled={Boolean(claimingKey)}
                onClick={() => void handleClaim('refund')}
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl border border-red-300 bg-white px-4 py-2.5 text-sm font-semibold text-red-800 hover:bg-red-50 disabled:opacity-60"
              >
                {claimingKey === 'refund'
                  ? t('rebookingAssist.processingRefund')
                  : t('rebookingAssist.requestFullRefund', { amount: formatCurrency(capturedAmount) })}
              </button>
            </div>
          )}
        </div>

        {claimSuccess && (
          <div
            role="status"
            data-testid="rebooking-claim-success"
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 space-y-2"
          >
            <p className="font-semibold">{claimSuccess.message}</p>
            {claimSuccess.balanceDifference && claimSuccess.balanceDifference > 0 ? (
              <p className="text-xs font-medium text-amber-900" data-testid="rebooking-balance-due">
                {t('rebookingAssist.remainingBalanceDue', { amount: formatCurrency(claimSuccess.balanceDifference) })}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              {claimSuccess.balancePaymentUrl ? (
                <a
                  href={claimSuccess.balancePaymentUrl}
                  data-testid="rebooking-pay-balance-cta"
                  className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800"
                >
                  {claimSuccess.balanceDifference && claimSuccess.balanceDifference > 0
                    ? t('rebookingAssist.payRemainingBalanceWithAmount', { amount: formatCurrency(claimSuccess.balanceDifference) })
                    : t('rebookingAssist.payRemainingBalance')}
                </a>
              ) : null}
              <Link
                to="/my-bookings"
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-emerald-800 px-4 py-2.5 text-sm font-semibold text-white"
              >
                {t('rebookingAssist.viewMyBookings')}
              </Link>
            </div>
          </div>
        )}

        {claimError && (
          <div
            role="alert"
            data-testid="rebooking-claim-error"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
          >
            {claimError}
          </div>
        )}

        {loading && (
          <div data-testid="rebooking-assist-loading" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-64 rounded-2xl bg-bg-muted animate-pulse" />
            ))}
          </div>
        )}

        {!loading && tokenInvalid && (
          <div
            role="alert"
            data-testid="rebooking-token-invalid"
            className="rounded-xl border border-amber-300 bg-amber-50 p-5 text-sm text-amber-950 space-y-3"
          >
            <p className="font-semibold">{t('rebookingAssist.tokenInvalidTitle')}</p>
            <p className="text-xs text-amber-900">{t('rebookingAssist.tokenInvalidBody')}</p>
            <Link
              to="/?brand=atlastays"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] transition-opacity hover:opacity-95"
            >
              {t('rebookingAssist.browseAllStays')}
            </Link>
          </div>
        )}

        {!loading && !tokenInvalid && error && (
          <div
            role="alert"
            data-testid="rebooking-assist-error"
            className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-3"
          >
            <p>{error}</p>
            <Link
              to="/?brand=atlastays"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] transition-opacity hover:opacity-95"
            >
              {t('rebookingAssist.browseAllStays')}
            </Link>
          </div>
        )}

        {!loading && !tokenInvalid && !error && alternatives.length === 0 && (
          <div
            data-testid="rebooking-assist-empty"
            className="rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center shadow-level1 space-y-3"
          >
            <h2 className="text-lg font-semibold text-text-primary">
              {t('rebookingAssist.emptyTitle')}
            </h2>
            <p className="text-sm text-text-muted">
              {t('rebookingAssist.emptyBody')}
            </p>
            <Link
              to="/?brand=atlastays"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] transition-opacity hover:opacity-95"
            >
              {t('rebookingAssist.exploreAllStays')}
            </Link>
          </div>
        )}

        {!loading && !tokenInvalid && !error && alternatives.length > 0 && (
          <div
            data-testid="rebooking-assist-grid"
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5"
          >
            {alternatives.map((stay) => {
              const title = stay.name || stay.title || t('rebookingAssist.verifiedStay');
              const claimKey = `rebook:${stay.id}`;
              const showImage = Boolean(stay.coverImageUrl) && !brokenImageIds[stay.id];
              return (
                <article
                  key={stay.id}
                  data-testid={`rebooking-alternative-${stay.id}`}
                  className="flex flex-col overflow-hidden rounded-2xl border border-border-subtle bg-bg-surface shadow-level1"
                >
                  <div className="aspect-[16/10] w-full bg-bg-muted overflow-hidden">
                    {showImage ? (
                      <img
                        src={stay.coverImageUrl!}
                        alt={title}
                        onError={() => setBrokenImageIds((prev) => ({ ...prev, [stay.id]: true }))}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xs text-text-muted">
                        {t('rebookingAssist.photoComingSoon')}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-1 flex-col justify-between p-4 space-y-3">
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <h2 className="text-base font-semibold text-text-primary line-clamp-2">
                          {title}
                        </h2>
                        {stay.rating != null && stay.rating >= 4 && (stay.reviewCount ?? 0) > 0 && (
                          <span className="shrink-0 text-xs font-semibold text-text-primary">
                            {`★ ${stay.rating.toFixed(1)}`}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-text-muted">
                        {[
                          stay.city,
                          stay.maxGuests ? t('rebookingAssist.upToGuests', { count: stay.maxGuests }) : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                      {stay.isInstantBookable && (
                        <span className="inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                          {t('rebookingAssist.instantBook')}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col gap-3 pt-3 border-t border-border-subtle sm:flex-row sm:items-center sm:justify-between">
                      <div>
                        {(stay.nightlyRate ?? stay.pricePerNight) != null && (stay.nightlyRate ?? stay.pricePerNight)! > 0 ? (
                          <p className="text-sm font-bold text-text-primary">
                            {formatCurrency((stay.nightlyRate ?? stay.pricePerNight)!)}
                            <span className="text-xs font-normal text-text-muted">{` ${t('rebookingAssist.perNight')}`}</span>
                          </p>
                        ) : (
                          <p className="text-xs text-text-muted">{t('rebookingAssist.checkLivePrice')}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 w-full sm:w-auto">
                        {bookingRef && offerToken && !claimSuccess ? (
                          <button
                            type="button"
                            data-testid={`rebooking-claim-rebook-${stay.id}`}
                            disabled={Boolean(claimingKey)}
                            onClick={() => void handleClaim('rebook', stay.id)}
                            className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] transition-opacity hover:opacity-95 disabled:opacity-60"
                          >
                            {claimingKey === claimKey ? t('rebookingAssist.switchingStay') : t('rebookingAssist.switchToStay')}
                          </button>
                        ) : (
                          <Link
                            to={buildBookingLink(stay)}
                            data-testid={`rebooking-book-${stay.id}`}
                            className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] transition-opacity hover:opacity-95"
                          >
                            {t('rebookingAssist.bookAlternative')}
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
};

export default RebookingAssistPage;
