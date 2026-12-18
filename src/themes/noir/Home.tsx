import { useTenantProcessingFee } from "../../hooks/useTenantProcessingFee";
/**
 * TASK-4906 / ADR-0081 D8 — "noir" layout theme's Home page.
 *
 * Founder-specified visual direction (ATLAS-DEVELOPER-TASKS.md TASK-4906): "dark luxury
 * noir" — nocturnal palette, gold accents, full-bleed imagery, minimal chrome; dark
 * backgrounds, a high-contrast photography-forward hero, restrained UI chrome around
 * booking/search. The composition below is genuinely different from `classic`'s
 * `Slider`-based split hero (ivory editorial column + photo panel) and from `heritage`'s
 * recovered pre-coral layout: a single edge-to-edge hero photograph with a dark scrim,
 * no persistent search-bar chrome above the fold beyond one restrained glass card, and no
 * decorative ribbon strip.
 *
 * All data-fetching, SEO/JSON-LD, tenant-branding, and analytics logic below reuses the
 * CURRENT shared implementation verbatim (`@/hooks`, `@/tenant`, `@/utils`, `@/components`,
 * `@/contexts`) — nothing here forks booking/payment/listing-data logic (ADR-0081 D1; this
 * task's stop-and-ask). The booking/search entry point is the real, shared
 * `SearchAvailabilityWidget` (the same component `classic`'s `Slider` uses), not a
 * re-implementation.
 */
import './Home.css';
import HomePage_Locations from '../../components/homepage_components/homepage_locations/HomePage_Locations';
import { useEffect, useMemo, useState } from 'react';
import { useTenantListings } from '../../hooks/useTenantListings';
import { getTenantOverrides, shouldHideAtlasBranding } from '../../tenant/tenantOverrides';
import { getTenantContext } from '../../tenant/tenantContext';
import { directBookingPriceClaim } from '../../tenant/paymentRail';
import { getFaqHighlights } from '../../content/faqHighlights';
import { trackEvent } from '../../utils/analytics';
import ServicesSection from '../../components/home/ServicesSection';
import TestimonialsSection from '../../components/home/TestimonialsSection';
import FooterCtaStrip from '../../components/home/FooterCtaStrip';
import SEO from '../../components/SEO';
import { LOGO_URL } from '../../config/branding';
import { HERO_IMAGE_URL } from '../../config/hero';
import { buildGuestImageSrcSet, sanitizeGuestImageUrl, toTransformedGuestImageUrl } from '../../utils/guestImageUrl';
import { CONTACT, getContactEmail } from '../../config/contact';
import { getTenantBrandName } from '../../tenant/displayBrand';
import { enableFooterMiniCtaAboveFooter } from '../../config/homepageUxFlags';
import { useBooking } from '../../contexts/BookingContext';
import { useLocation } from 'react-router-dom';
import { SearchAvailabilityWidget } from '../../components/availability/SearchAvailabilityWidget';
import { useHostelSkipGuestCount } from '../../hooks/useHostelSkipGuestCount';
import FaqHighlights from '../../components/faq/FaqHighlights';
import { getPublicSiteOrigin } from '../../config/siteOrigin';
import { buildHomepageJsonLd } from '../../pages/home/homepageJsonLd';

/* ---- Value strip — noir's minimal icon+copy presentation (no bordered card chrome) ---- */
const NOIR_VALUE_ITEMS = [
    {
        icon: (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
                <path d="m9 12 2 2 4-4" />
            </svg>
        ),
        heading: 'Every address, verified',
        body: 'The photographs on this page are the rooms you will walk into — nothing staged, nothing borrowed.',
    },
    {
        icon: (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 12V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-1" />
                <path d="M16 12h6v4h-6a2 2 0 0 1 0-4z" />
            </svg>
        ),
        heading: 'Pay the host, directly',
        body: '',
    },
] as const;

const NoirHome = () => {
    const { pendingScrollTarget, setPendingScrollTarget } = useBooking();
    const location = useLocation();
    const { properties: propertyData } = useTenantListings();
    const skipGuestCountInInitialSearch = useHostelSkipGuestCount();
    const tenant = getTenantContext();
    const overrides = getTenantOverrides(tenant?.slug);
    const hideAtlasBranding = shouldHideAtlasBranding(tenant, overrides);
    const schemaBrandName = getTenantBrandName();
    const schemaLogo = overrides.hideLogo ? undefined : sanitizeGuestImageUrl(overrides.logoUrl ?? tenant?.logoUrl) ?? LOGO_URL;
    const contactEmail = getContactEmail();
    const room101Cover = sanitizeGuestImageUrl(propertyData.find((property) => property.id === 101)?.property_img?.[0]);
    const primaryOgImage = room101Cover ?? (!overrides.hideLogo ? LOGO_URL : undefined);
    const listingAddress = propertyData.find((property) => property.property_location?.trim())?.property_location?.trim();

    // Full-bleed hero photo: the same allowlisted, public-read listing photo used by
    // `classic`'s `Slider` — reused verbatim (ADR-0081 D1: never fork imagery/data sourcing),
    // hidden for white-label tenants pending a per-tenant heroImageUrl (RA-006, same rule
    // Slider follows).
    const showAtlasContent = !hideAtlasBranding;
    /** TASK-8055: fee claim follows payment rail, not white-label branding alone. */
    const processingFeePercent = useTenantProcessingFee();
    const payDirectBody = directBookingPriceClaim(tenant, processingFeePercent);
    const noirValueItems = useMemo(() => {
        const items = hideAtlasBranding
            ? NOIR_VALUE_ITEMS.filter((item) => item.heading !== 'Every address, verified')
            : [...NOIR_VALUE_ITEMS];
        return items.map((item) =>
            item.heading === 'Pay the host, directly' ? { ...item, body: payDirectBody } : item,
        );
    }, [hideAtlasBranding, payDirectBody]);
    const heroImageUrl = showAtlasContent
        ? (toTransformedGuestImageUrl(HERO_IMAGE_URL, 1200) ?? '')
        : '';
    const heroImageSrcSet = showAtlasContent ? buildGuestImageSrcSet(HERO_IMAGE_URL) : undefined;
    const [heroFailed, setHeroFailed] = useState(false);
    const hasHeroPhoto = Boolean(heroImageUrl.trim()) && !heroFailed;
    const heroPhotoAriaLabel = showAtlasContent
        ? `A warm, owner-run ${schemaBrandName} living room, shown at night`
        : `Welcome to ${schemaBrandName}`;

    const faqHighlights = getFaqHighlights();
    const canonicalUrl = `${getPublicSiteOrigin()}/`;
    const homepageJsonLd = useMemo(
        () =>
            buildHomepageJsonLd({
                schemaBrandName,
                schemaLogo,
                canonicalUrl,
                contactEmail,
                hideAtlasBranding,
                faqHighlights,
                listingAddress,
            }),
        [schemaBrandName, schemaLogo, canonicalUrl, contactEmail, hideAtlasBranding, faqHighlights, listingAddress],
    );

    useEffect(() => {
        trackEvent('home_view', { surface: 'home', listings: propertyData.length });
    }, [propertyData.length]);

    useEffect(() => {
        const target = pendingScrollTarget || (location.state as { scrollTo?: string } | null)?.scrollTo;
        if (target !== 'search-form') return;

        const scrollToForm = () => {
            const form = document.getElementById('search-form');
            if (form) {
                form.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }
            setPendingScrollTarget(null);
        };

        const timer = window.setTimeout(scrollToForm, 120);
        return () => window.clearTimeout(timer);
    }, [location.state, pendingScrollTarget, setPendingScrollTarget]);

    return (
        <>
            <SEO
                title={
                    hideAtlasBranding
                        ? `${schemaBrandName} | Book your stay`
                        : `${schemaBrandName} | Find your perfect stay`
                }
                description={
                    hideAtlasBranding
                        ? `Book your stay with ${schemaBrandName}. Questions? Call ${CONTACT.business.phone} or email ${contactEmail}.`
                        : `Book serviced apartments with ${schemaBrandName}. Flexible stays, business-ready amenities, and attentive support.`
                }
                image={primaryOgImage}
                url={canonicalUrl}
                twitterCard="summary_large_image"
                // eslint-disable-next-line atlas-brand/no-atlas-string-leak -- Atlas marketplace Twitter handle; guarded by hideAtlasBranding (undefined on white-label tenants)
                twitterSite={hideAtlasBranding ? undefined : '@atlashomestays'}
                jsonLd={homepageJsonLd}
            />
            <section className="noir-home font-roboto" data-testid="noir-home">
                {/* Full-bleed hero — a single edge-to-edge photograph, dark scrim, minimal chrome:
                    no split editorial column, no persistent nav-bar treatment above the fold
                    beyond one restrained search card. */}
                <div className="noir-hero" data-testid="noir-hero">
                    {hasHeroPhoto ? (
                        <img
                            className="noir-hero-photo"
                            src={heroImageUrl}
                            srcSet={heroImageSrcSet}
                            sizes="100vw"
                            alt={heroPhotoAriaLabel}
                            fetchPriority="high"
                            onError={() => setHeroFailed(true)}
                        />
                    ) : (
                        <div
                            className="noir-hero-photo"
                            style={{ backgroundImage: 'var(--gradient-hero)' }}
                            aria-hidden="true"
                        />
                    )}
                    <div className="noir-hero-scrim" aria-hidden="true" data-testid="noir-hero-scrim" />
                    <div className="noir-hero-content">
                        <span className="noir-eyebrow">{schemaBrandName}</span>
                        <h1 className="noir-hero-h1">
                            After dark, <em>the city is yours</em>
                        </h1>
                        <p className="noir-hero-sub">
                            {showAtlasContent
                                ? 'Owner-run homes in this neighbourhood, kept immaculate and always ready — book direct, arrive to a home that is genuinely yours for the night.'
                                : `Direct from the owner — responsive support from ${schemaBrandName}.`}
                        </p>
                        <div id="search-form" data-testid="hero-widget" className="noir-hero-widget">
                            <SearchAvailabilityWidget skipGuestCountInInitialSearch={skipGuestCountInInitialSearch} />
                        </div>
                    </div>
                </div>

                <div className="noir-section">
                    <HomePage_Locations />
                </div>

                {/* Value strip — minimal icon+copy presentation, no bordered card chrome */}
                <section className="noir-value-strip" aria-labelledby="noir-why-direct-heading">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
                        <h2 id="noir-why-direct-heading" className="sr-only">Why book direct</h2>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-10">
                            {noirValueItems.map((item) => (
                                <div key={item.heading} className="noir-value-item">
                                    <span className="noir-value-icon" aria-hidden="true">{item.icon}</span>
                                    <h3 className="noir-value-heading">{item.heading}</h3>
                                    <p className="noir-value-body">{item.body}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </section>

                <div className="noir-section">
                    <ServicesSection />
                </div>
                <div className="noir-section px-4 lg:px-20 py-8">
                    <FaqHighlights />
                </div>
                <div className="noir-section">
                    <TestimonialsSection />
                </div>
                {enableFooterMiniCtaAboveFooter && <FooterCtaStrip />}
            </section>
        </>
    );
};

export default NoirHome;
