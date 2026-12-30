import { useNavigate } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import { useBooking } from '../contexts/BookingContext';
import { Button } from '../components/ui/Button';
import BookingProgressSteps from '../components/booking/BookingProgressSteps';
import BunkPreferenceSelector, { type BunkPositionPreference } from '../components/booking/BunkPreferenceSelector';
import Subheading from '../components/commonComponents/subheading/Subheading';
import SEO from '../components/SEO';
import { getTenantBrandName } from '../tenant/displayBrand';
import { formatHumanDate } from '../utils/formatting';
import { appendQuerySuffix } from '../utils/navigation';
import { recordMarketplaceFunnelEvent } from '../api/marketplaceFunnel';
import { fetchGuestPriceBreakdown } from '../api/pricingClient';
import { useTranslation } from '../i18n';

const Reserve = () => {
  const { booking, updateBooking } = useBooking();
  const navigate = useNavigate();
  const { t, intlLocale, formatCurrency, formatNumber } = useTranslation();
  const brandName = getTenantBrandName();

  const initialChildAges = Array.isArray(booking.childAges)
    ? booking.childAges
    : Array.from({ length: Math.max(0, booking.children ?? 0) }, () => 8);
  const [childAges, setChildAges] = useState<number[]>(initialChildAges);
  const [quotedTotal, setQuotedTotal] = useState<number | null>(null);
  const [childPricingSummary, setChildPricingSummary] = useState<string | null>(null);
  const [bunkPreference, setBunkPreference] = useState<BunkPositionPreference>(booking.bunkPreference ?? 'any');

  const hasSelection = Boolean(booking.listingDetailPath?.trim() && booking.checkIn && booking.checkOut);
  const isHostelBooking = Boolean(
    booking.holdDormGenderPolicy ||
      booking.holdDormMinAge != null ||
      booking.holdAllowGuestBunkSelection != null ||
      /\b(hostel|dorm|bunk|bed)\b/i.test(booking.propertyName ?? ''),
  );
  const showBunkSelector = isHostelBooking && booking.holdAllowGuestBunkSelection !== false;
  const stayNights =
    booking.checkIn && booking.checkOut
      ? Math.max(1, Math.round((new Date(booking.checkOut).getTime() - new Date(booking.checkIn).getTime()) / 86400000))
      : 1;
  const lowerBunkFeeInr =
    booking.holdLowerBunkSurchargePerNight != null && booking.holdLowerBunkSurchargePerNight > 0
      ? booking.holdLowerBunkSurchargePerNight * stayNights * Math.max(1, booking.guests ?? 1)
      : 0;

  const handleBunkPreferenceChange = (next: BunkPositionPreference) => {
    setBunkPreference(next);
    updateBooking({ bunkPreference: next });
  };
  const listingIdMatch = booking.listingDetailPath?.match(/(\d+)(?:[/?#]|$)/);
  const resolvedListingId = listingIdMatch ? Number(listingIdMatch[1]) : NaN;

  const handleChildCountChange = (nextCount: number) => {
    const clamped = Math.max(0, Math.min(6, nextCount));
    const nextAges = Array.from({ length: clamped }, (_, idx) => childAges[idx] ?? 8);
    setChildAges(nextAges);
    updateBooking({ children: clamped, childAges: nextAges });
  };

  const handleChildAgeChange = (index: number, rawAge: string | number) => {
    const parsed = typeof rawAge === 'number' ? rawAge : Number(rawAge);
    const clampedAge = Math.max(0, Math.min(17, Number.isFinite(parsed) ? parsed : 0));
    const nextAges = childAges.map((v, i) => (i === index ? clampedAge : v));
    setChildAges(nextAges);
    updateBooking({ children: nextAges.length, childAges: nextAges });
  };

  // MRP-064 / MRP-071: Refresh pricing breakdown with childAges when children are specified
  useEffect(() => {
    if (!hasSelection || !Number.isFinite(resolvedListingId) || resolvedListingId <= 0 || childAges.length === 0) {
      setQuotedTotal(null);
      setChildPricingSummary(null);
      return;
    }
    const controller = new AbortController();
    void fetchGuestPriceBreakdown(
      resolvedListingId,
      booking.checkIn!,
      booking.checkOut!,
      controller.signal,
      booking.listingRatePlanId ?? null,
      booking.guests,
      booking.holdTenantSlug ?? null,
      null,
      booking.pets ?? null,
      childAges,
    )
      .then((res) => {
        if (!controller.signal.aborted) {
          if (res.finalAmount != null) setQuotedTotal(res.finalAmount);
          setChildPricingSummary(res.childPricingSummary ?? null);
        }
      })
      .catch(() => {
        // Non-blocking: pricing is re-verified on checkout
      });
    return () => controller.abort();
  }, [hasSelection, resolvedListingId, booking.checkIn, booking.checkOut, booking.listingRatePlanId, booking.guests, booking.holdTenantSlug, booking.pets, childAges]);

  // TASK-4019: Guard against empty context — redirect to search with toast if no booking details
  useEffect(() => {
    if (!hasSelection) {
      toast.warn(t('reserve.openPropertyFirst', { brand: brandName }));
      navigate('/search', { replace: true });
      return;
    }
    // MKT-079: record marketplace BookingStarted funnel event
    const match = booking.listingDetailPath?.match(/(\d+)(?:[/?#]|$)/);
    const listingId = match ? Number(match[1]) : NaN;
    if (Number.isFinite(listingId) && listingId > 0) {
      void recordMarketplaceFunnelEvent({ eventType: 'BookingStarted', listingId });
    }
  }, [hasSelection, navigate, brandName, booking.listingDetailPath, t]);

  // Build a URL back to the property detail page with dates pre-filled so the
  // UnitBookingWidget can complete the Razorpay checkout without leaving the page.
  const goToPayment = () => {
    const base = booking.listingDetailPath?.trim();
    if (!base) {
      toast.error(t('reserve.openPropertyFromSearchFirst', { brand: brandName }));
      return;
    }

    const params = new URLSearchParams();
    if (booking.checkIn) params.set('checkIn', booking.checkIn);
    if (booking.checkOut) params.set('checkOut', booking.checkOut);
    if (booking.guests) params.set('guests', String(booking.guests));
    if (childAges.length > 0) params.set('childAges', childAges.join(','));
    if (isHostelBooking) {
      updateBooking({ bunkPreference });
    }

    navigate(appendQuerySuffix(base, params.toString()));
  };

  return (
    <>
    <SEO title={`Reserve | ${brandName}`} description={`Review your stay details and continue to secure payment with ${brandName}.`} robots="noindex, nofollow" />
    <section className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-8">
      {/* TASK-102109: numbered funnel progress — Reserve is step 3 (Review). */}
      <BookingProgressSteps
        currentStep={3}
        onStepClick={(step) => {
          if (step === 1) navigate('/search');
          else if (step === 2) navigate(-1);
        }}
      />
      <div className="pt-6">
        <Subheading />
      </div>

      <div className="space-y-3">
        <p className="text-sm uppercase tracking-[0.12em] text-text-muted font-semibold">{t('bookingWidget.reserve')}</p>
        <h1 className="text-3xl sm:text-4xl font-bold text-text-primary">{t('reserve.finalizeStay')}</h1>
        <p className="text-text-secondary">{t('reserve.prefilledSubtitle')}</p>
      </div>

      <div className="rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <p className="text-base text-text-muted">{t('reserve.property')}</p>
            <p className="text-lg font-semibold text-text-primary">
              {booking.propertyName ?? t('reserve.notSelected')}
            </p>
          </div>
          <div>
            <p className="text-base text-text-muted">{t('searchPage.guests')}</p>
            <p className="text-lg font-semibold text-text-primary">{formatNumber(booking.guests)}</p>
          </div>
          <div>
            <p className="text-sm text-text-muted">{t('searchPage.checkIn')}</p>
            <p className="text-lg font-semibold text-text-primary">
              {formatHumanDate(booking.checkIn, { locale: intlLocale, fallback: t('reserve.notSelected') })}
            </p>
          </div>
          <div>
            <p className="text-base text-text-muted">{t('searchPage.checkOut')}</p>
            <p className="text-lg font-semibold text-text-primary">
              {formatHumanDate(booking.checkOut, { locale: intlLocale, fallback: t('reserve.notSelected') })}
            </p>
          </div>
        </div>

        {/* MRP-064 / MRP-071: Child count + child ages for child-tier rate plan pricing */}
        <div className="border-t border-border-subtle pt-4 space-y-3" data-testid="reserve-children-section">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-semibold text-text-primary">{t('reserve.childrenHeading')}</p>
              <p className="text-xs text-text-muted">{t('reserve.childrenSubtitle')}</p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={t('reserve.decreaseChildren')}
                onClick={() => handleChildCountChange(childAges.length - 1)}
                disabled={childAges.length <= 0}
                className="h-9 w-9 max-sm:relative max-sm:-m-1 max-sm:h-11 max-sm:w-11 max-sm:border-0 max-sm:before:absolute max-sm:before:inset-1 max-sm:before:rounded-lg max-sm:before:border max-sm:before:border-border-subtle max-sm:before:content-[''] rounded-lg border border-border-subtle text-base font-semibold disabled:opacity-40"
              >
                −
              </button>
              <span data-testid="reserve-children-count" className="min-w-[2ch] text-center font-semibold text-text-primary">
                {formatNumber(childAges.length)}
              </span>
              <button
                type="button"
                aria-label={t('reserve.increaseChildren')}
                onClick={() => handleChildCountChange(childAges.length + 1)}
                disabled={childAges.length >= 6}
                className="h-9 w-9 max-sm:relative max-sm:-m-1 max-sm:h-11 max-sm:w-11 max-sm:border-0 max-sm:before:absolute max-sm:before:inset-1 max-sm:before:rounded-lg max-sm:before:border max-sm:before:border-border-subtle max-sm:before:content-[''] rounded-lg border border-border-subtle text-base font-semibold disabled:opacity-40"
              >
                +
              </button>
            </div>
          </div>

          {childAges.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {childAges.map((age, idx) => (
                <label key={idx} className="flex flex-col gap-1 text-xs text-text-secondary">
                  <span>{t('reserve.childAge', { index: idx + 1 })}</span>
                  <select
                    data-testid={`reserve-child-age-${idx}`}
                    value={age}
                    onChange={(e) => handleChildAgeChange(idx, e.target.value)}
                    className="max-sm:min-h-[44px] rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-2 text-sm text-text-primary"
                  >
                    {Array.from({ length: 18 }, (_, a) => (
                      <option key={a} value={a}>
                        {formatNumber(a)} {a === 1 ? t('reserve.year') : t('reserve.years')}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          )}

          {childPricingSummary && (
            <p data-testid="reserve-child-pricing-summary" className="text-xs text-text-secondary">
              {childPricingSummary}
            </p>
          )}
          {quotedTotal != null && (
            <p data-testid="reserve-child-quoted-total" className="text-sm font-medium text-text-primary">
              {t('bookingWidget.total')}: {formatCurrency(quotedTotal)}
            </p>
          )}
        </div>

        {/* HSL-063 / HSL-109: Guest bunk/bed preference picker for hostel dorm bookings */}
        {showBunkSelector && (
          <div className="border-t border-border-subtle pt-4" data-testid="reserve-hostel-bunk-section">
            <BunkPreferenceSelector
              value={bunkPreference}
              lowerBunkFeeInr={lowerBunkFeeInr}
              onChange={handleBunkPreferenceChange}
            />
          </div>
        )}

        {!hasSelection && (
          <div className="rounded-xl border border-support-error bg-[color:color-mix(in_srgb,var(--support-error)_10%,transparent)] text-support-error p-4 text-sm">
            {t('reserve.missingDetailsBanner')}
          </div>
        )}

        <div className="flex flex-wrap gap-3">
          <Button
            onClick={() => navigate(-1)}
            variant="secondary"
          >
            {t('reserve.backToPrevious')}
          </Button>
          <Button
            onClick={goToPayment}
            disabled={!hasSelection}
          >
            {t('reserve.continueToBooking')}
          </Button>
        </div>
      </div>
    </section>
    </>
  );
};

export default Reserve;
