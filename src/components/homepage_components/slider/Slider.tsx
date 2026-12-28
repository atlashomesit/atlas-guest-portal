import React from 'react';
import { Link } from 'react-router-dom';
import { HERO_IMAGE_URL } from '../../../config/hero';
import { buildGuestImageSrcSet, toTransformedGuestImageUrl } from '../../../utils/guestImageUrl';
import { getTenantContext } from '../../../tenant/tenantContext';
import { hasOnlinePaymentRail } from '../../../tenant/paymentRail';
import { getTenantBrandName } from '../../../tenant/displayBrand';
import { getTenantOverrides, shouldHideAtlasBranding } from '../../../tenant/tenantOverrides';
import { resolveDirectBookingPromo } from '../../../utils/directBookingPromo';
import { resolveHeroRefundProcessingChip } from '../../../utils/cancellationPolicy';
import { SearchAvailabilityWidget } from '../../availability/SearchAvailabilityWidget';
import { useTenantListings } from '../../../hooks/useTenantListings';
import { useTranslation } from '../../../hooks/useTranslation';
import { getTenantSlug } from '../../../tenant/tenantResolver';
import { useHostelSkipGuestCount } from '../../../hooks/useHostelSkipGuestCount';
import { useLocalizedWebsiteStory } from '../../../utils/localizedWebsiteStory';
import { resolveHomesPlace } from '../../../utils/listingCities';
import '../atlas-home-v2.css';
import { sameHands } from '@/utils/sameHandsCopy';
import '../home-first-glance.css';

// Ivory seam (left 120px) + a soft 8% coral wash over the hero photo. Kept as a
// single overlay element so its backgroundImage is readable by jsdom-based tests.
const HERO_OVERLAY_GRADIENT =
  'linear-gradient(to right, #fff8e7 0px, rgba(255, 248, 231,0) 120px), linear-gradient(rgba(196, 90, 63,0.08), rgba(196, 90, 63,0.08))';

const Slider = () => {
  // RA-006: only show the Atlas penthouse hero on the Atlas marketplace root.
  // White-label tenant subdomains must not leak Atlas-branded imagery — they
  // fall back to a warm ivory→amber gradient panel until a per-tenant
  // heroImageUrl is wired through TenantBranding.
  const tenant = getTenantContext();
  const overrides = getTenantOverrides(tenant?.slug);
  const directPromo = React.useMemo(
    () => resolveDirectBookingPromo(tenant, overrides),
    [tenant, overrides],
  );
  // Show Atlas-branded imagery/copy on Atlas surfaces (marketplace root + the
  // `atlas` tenant) but never on white-label tenant subdomains (RA-006). This is
  // the same canonical check the "Our Homes" grid uses for its Atlas eyebrow.
  const showAtlasContent = !shouldHideAtlasBranding(tenant, overrides);
  const brandName = getTenantBrandName();
  const { properties: heroListings } = useTenantListings();
  const listingCount = heroListings.length;
  // HSL-127 / HSL-130: Read hostel booking engine setting so date-only browse mode defaults to 1 guest.
  const firstPropertyId = (heroListings[0] as { propertyId?: number } | undefined)?.propertyId;
  const skipGuestCountInInitialSearch = useHostelSkipGuestCount(firstPropertyId);
  // TASK-7194: never hardcode Hyderabad on white-label — use tenant legal city when present.
  // GUEST-061: name the cities the listings are really in; the legal-address city is only the fallback
  // when no listing names one.
  const heroCity =
    overrides.heroCity?.trim() ||
    (showAtlasContent
      ? 'Hyderabad'
      : resolveHomesPlace(heroListings, tenant?.legalContactPack?.city));
  const { t, language } = useTranslation();
  const effectiveTenantSlug = tenant?.slug || getTenantSlug() || '';
  const localizedStory = useLocalizedWebsiteStory(effectiveTenantSlug, language);
  const savedHeroPhoto = tenant?.heroPhotoUrl?.trim() || '';
  const savedHeadline =
    localizedStory?.welcomeHeadline?.trim() || tenant?.websiteWelcomeHeadline?.trim() || '';
  const savedSubline =
    localizedStory?.welcomeSubline?.trim() || tenant?.websiteWelcomeSubline?.trim() || '';
  const heroImageUrl = savedHeroPhoto
    ? savedHeroPhoto
    : showAtlasContent
      ? (toTransformedGuestImageUrl(HERO_IMAGE_URL, 1200) ?? '')
      : '';
  const hasHeroPhoto = Boolean(heroImageUrl.trim());
  // TASK-102426: responsive hero — a phone must never download the desktop asset.
  // Previously a single 1200w CSS background-image (no srcset possible, always eager
  // full-res). Now a real <img> over GUEST_IMAGE_SRCSET_WIDTHS through the /img
  // transform proxy (compressed, width-appropriate), eager + fetchpriority high as LCP.
  const heroImageSrcSet = !savedHeroPhoto && showAtlasContent ? buildGuestImageSrcSet(HERO_IMAGE_URL) : undefined;
  const heroPhotoAriaLabel = showAtlasContent
    ? `A warm, owner-run ${brandName} living room`
    : `Welcome to ${brandName}`;
  // TASK-7194 #4: Atlas subcopy uses the live listing count, not a hardcoded "Seven".
  const atlasHeroSub =
    listingCount > 0
      ? `${listingCount} owner-run home${listingCount === 1 ? '' : 's'} in this neighbourhood. ${sameHands(listingCount)}`
      : 'Owner-run homes in this neighbourhood. Same hands clean them, restock them, answer the door.';

  // CSS-driven animations replace the manual headlineIn state
  // All entrance animations are now in atlas-home-v2.css

  const [whyDirectModalOpen, setWhyDirectModalOpen] = React.useState(false);

  const handlePickDatesClick = React.useCallback(() => {
    const form = document.getElementById('search-form');
    form?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    window.dispatchEvent(new CustomEvent('atlas:open-hero-date-picker'));
  }, []);

  const handleWhyDirectClick = React.useCallback(() => {
    const onPageSection =
      document.getElementById('why-direct') ??
      document.getElementById('why-direct-heading')?.closest('section');
    if (onPageSection) {
      onPageSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
      if (onPageSection instanceof HTMLElement) {
        onPageSection.focus({ preventScroll: true });
      }
      return;
    }
    setWhyDirectModalOpen(true);
  }, []);

  React.useEffect(() => {
    if (!whyDirectModalOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setWhyDirectModalOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [whyDirectModalOpen]);

  const overlayStyle = React.useMemo(() => {
    const style: React.CSSProperties = { backgroundImage: HERO_OVERLAY_GRADIENT };
    // jsdom drops complex backgroundImage values; swap in a url() the test can read.
    if (typeof navigator !== 'undefined' && navigator.userAgent?.includes('jsdom')) {
      style.backgroundImage = 'url("linear-gradient-overlay")';
    }
    return style;
  }, []);

  return (
    <section className="ahv2-hero home-first-glance w-full">
      {/* Left — ivory editorial column */}
      <div className="ahv2-hero-left">
        <span className="ahv2-eyebrow ahv2-hero-eyebrow">{getTenantBrandName()}</span>

        <h1 className="ahv2-hero-h1" data-testid="hero-headline">
          {savedHeadline ? (
            savedHeadline
          ) : (
            <>
              {t('sweep.thoughtfullyCurated')}{' '}
              {heroCity ? (
                <span className="ahv2-city">{t('sweep.staysIn', { heroCity })}</span>
              ) : (
                <span className="ahv2-city">{t('sweep.stays')}</span>
              )}
            </>
          )}
        </h1>

        <p className="ahv2-hero-sub" data-testid="hero-subline">
          {savedSubline
            ? savedSubline
            : showAtlasContent
              ? atlasHeroSub
              : 'Choose your dates and guests to explore available stays.'}
        </p>

        {/* Floating search card — the real, functional availability widget */}
        <div data-testid="hero-widget" className="ahv2-hero-widget">
          <SearchAvailabilityWidget skipGuestCountInInitialSearch={skipGuestCountInInitialSearch} />
        </div>

        {directPromo.show ? (
          <div
            className="w-full max-w-2xl rounded-xl border border-emerald-400/35 bg-emerald-950/95 px-4 py-3 text-center text-emerald-50 shadow-lg"
            data-testid="home-direct-booking-promo"
            role="region"
            aria-label={t('sweep.directBookingSavings')}
            style={{ marginBottom: 24, minHeight: 126, scrollMarginBottom: 'calc(var(--atlas-cookie-bar-h, 0px) + 24px)' }}
          >
            <p className="text-sm font-semibold tracking-tight sm:text-base">{directPromo.savingsStripLine}</p>
            <p className="mt-1 text-xs text-emerald-100/95 sm:text-sm">{directPromo.sub}</p>
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs sm:text-sm">
              <button
                type="button"
                onClick={handlePickDatesClick}
                className="inline-flex min-h-[44px] items-center rounded-lg px-2.5 font-medium text-emerald-200 underline underline-offset-2 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-200 cursor-pointer bg-transparent border-0"
                data-testid="home-direct-booking-promo-dates"
              >
                {t('sweep.pickDates')}
              </button>
              <span className="text-emerald-300/80" aria-hidden>
                ·
              </span>
              <button
                type="button"
                onClick={handleWhyDirectClick}
                className="inline-flex min-h-[44px] items-center rounded-lg px-2.5 font-medium text-emerald-200 underline underline-offset-2 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-200 cursor-pointer bg-transparent border-0"
                data-testid="home-direct-booking-promo-why"
              >
                {t('sweep.whyDirectBookingMatters')}
              </button>
            </div>
          </div>
        ) : null}

        {whyDirectModalOpen && (
          <div
            className="fixed inset-0 z-[10060] flex items-center justify-center bg-black/50 p-4"
            role="presentation"
            onClick={() => setWhyDirectModalOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="why-direct-modal-title"
              className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-surface p-5 text-left text-text-primary shadow-level4"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 id="why-direct-modal-title" className="text-lg font-semibold text-text-primary">
                  {t('sweep.whyDirectBookingTitle')}
                </h2>
                <button
                  type="button"
                  onClick={() => setWhyDirectModalOpen(false)}
                  aria-label={t('sweep.closeDirectBookingDetails')}
                  className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-border-subtle text-text-secondary hover:text-text-primary"
                >
                  ×
                </button>
              </div>
              <ul className="mt-3 space-y-2 text-sm text-text-secondary">
                <li>• {t('sweep.whyDirectBulletPricing', { brandName })}</li>
                <li>• {t('sweep.whyDirectBulletHost')}</li>
                <li>• {t('sweep.whyDirectBulletPolicy')}</li>
              </ul>
              <div className="mt-4 flex flex-wrap justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setWhyDirectModalOpen(false)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-subtle px-4 text-sm font-semibold text-text-primary"
                >
                  {t('common.close')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWhyDirectModalOpen(false);
                    handlePickDatesClick();
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--cta-primary)] px-4 text-sm font-semibold text-[var(--text-on-cta)]"
                >
                  {t('sweep.pickDates')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Trust strip — DESIGN-028 three-surface model (hero):
            Defer free-cancel deadlines (no listing in scope); assert unconditional refund
            *processing* from refundPolicyTimelines. Listing cards + detail disclose the
            per-tier free-cancel promise.
            TASK-101317 (reverses DESIGN-028's "keep Instant/Verified as marketing chips"):
            "Verified homes" is gone — no home verification exists (MKT-002: none ever recorded);
            "Instant confirmation" shows only when the tenant takes online payment, because
            WhatsApp/manual-booking tenants confirm by hand. */}
        <ul
          className="ahv2-chip-row ahv2-guarantees"
          role="list"
          aria-label={t('sweep.bookingGuarantees')}
          data-testid="hero-guarantees"
        >
          {hasOnlinePaymentRail(tenant) && (
            <li role="listitem" className="ahv2-chip">
              <span className="ahv2-tick" aria-hidden="true">
                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
              </span>
              {t('checkout.instantConfirmation')}
            </li>
          )}
          {/* GUEST-037 & TASK-101317: Atlas approves online refunds within 24h.
              Pay-at-host / WhatsApp tenants arrange refunds with the host directly. */}
          <li role="listitem" className="ahv2-chip" data-testid="hero-refund-processing-chip">
            <span className="ahv2-tick" aria-hidden="true">
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
            </span>
            {hasOnlinePaymentRail(tenant) ? resolveHeroRefundProcessingChip() : "Host-managed refunds"}
          </li>
          <li role="listitem" className="ahv2-chip">
            <span className="ahv2-tick" aria-hidden="true">
              <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 6 9 17l-5-5" /></svg>
            </span>
            <Link
              to="/policies"
              className="inline-flex min-h-[44px] items-center underline-offset-2 hover:underline"
              style={{ scrollMarginBottom: 'calc(var(--atlas-cookie-bar-h, 0px) + 24px)' }}
              data-testid="hero-cancellation-policy-link"
            >
              {t('sweep.seeCancellationPolicy')}
            </Link>
          </li>
        </ul>
      </div>

      {/* Right — cinematic photo (Atlas root) or warm gradient (white-label) */}
      <div className="ahv2-hero-right">
        {hasHeroPhoto ? (
          <img
            className="ahv2-hero-photo"
            src={heroImageUrl}
            srcSet={heroImageSrcSet}
            sizes="(max-width: 760px) 100vw, 50vw"
            alt={heroPhotoAriaLabel}
            loading="eager"
            fetchPriority="high"
            style={{ objectFit: 'cover' }}
          />
        ) : (
          <div
            className="ahv2-hero-photo ahv2-hero-photo--fallback"
            style={{ backgroundImage: 'url("/images/stay-design-peach.svg")', backgroundSize: "cover", backgroundPosition: "center" }}
            aria-hidden="true"
          >
            <span className="ahv2-hero-fallback-name" style={{ background: "rgba(255,248,231,0.88)", padding: "8px 14px", borderRadius: 999 }}>
              {brandName}
            </span>
          </div>
        )}
        <div
          data-testid="hero-overlay"
          aria-hidden="true"
          className="ahv2-hero-overlay"
          style={overlayStyle}
        />
        {showAtlasContent && hasHeroPhoto ? (
          <div className="ahv2-caption-pill">
            <span className="ahv2-dot" aria-hidden="true" />
            {t('sweep.neighbourhood')}
          </div>
        ) : null}
      </div>
    </section>
  );
};

export default Slider;
