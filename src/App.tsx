import React, { Suspense, useEffect, useState } from "react"
import { useTranslation } from "@/hooks/useTranslation"
import { captureVoiceCallId } from "./utils/voiceCallAttribution"
import { captureDirectLeadAttribution } from "./utils/directLeadAttribution"
import { BrowserRouter as Router, Routes, Route, useLocation, matchPath, Navigate, useParams } from "react-router-dom"
import './App.css'
import Navbar from "./components/commonComponents/navbar/Navbar"
import Footer from "./components/commonComponents/footer/Footer"
import GuestLinkFooter from "./components/commonComponents/footer/GuestLinkFooter"
import { extractGuideRouteTenantSlug, GuestLinkPageContext, isGuestLink, isGuestStayRoutePath } from "./utils/guestLinkPage"
import { clearStoredGuestStayMeta, GuestStayProvider, readStoredGuestStayMeta } from "./contexts/GuestStayContext"
import { isMarketplaceSite } from "./tenant/displayBrand"
import ScrollToTop from "./ScrollTop"
import ErrorBoundary from "./components/ErrorBoundary"
import { ToastContainer } from "react-toastify"
import "react-toastify/dist/ReactToastify.css"
import { BookingProvider } from "./contexts/BookingContext"
import { ListingPhotosProvider } from "./contexts/ListingPhotosContext"
import { CurrencyProvider } from "./contexts/CurrencyContext"
import { GuestAuthProvider, useGuestAuth } from "./contexts/GuestAuthContext"
import { usePushNotifications } from "./hooks/usePushNotifications"
import NativeShellBridge from "./native/NativeShellBridge"
import { trackEvent } from "./utils/analytics"
import { bindMetaPixelConsentListener, initMetaPixel, trackMetaPageView } from "./utils/metaPixel"
import { track } from "./lib/events"
import { isAtlastaysMarketplaceSurface, isMarketplaceMode } from "./tenant/tenantResolver"
import { getTenantContext } from "./tenant/tenantContext"
import { isTenantNotTakingBookings, NOT_TAKING_BOOKINGS_COPY } from "./tenant/paymentRail"
import { CITY_LANDING_SLUGS } from "./content/cities/cityLandingSlugs"
import InternalTenantRobotsMeta from "./components/InternalTenantRobotsMeta"
import MarketplaceLocationView from "./components/marketplace/MarketplaceLocationView"
import { SupportTriggerSlotProvider } from "./components/support-drawer/SupportTriggerSlot"
// TASK-4903 (ADR-0081): the theme mount point. Sole allowed import of `./themes/registry`
// outside `src/themes/` itself (ESLint boundary rule, eslint.config.js) — resolves which
// registered layout theme's Home/PropertyDetails/Gallery/About/Contact pages to render.
import { getCurrentLayoutThemeId, loadLayoutTheme } from "./themes/registry"
import {
  preloadBookingConfirmation,
  preloadGuestDetails,
  preloadReserve,
  preloadSelfCheckIn,
  registerListingDetailPreloader,
  startGuestIdleRoutePrefetch,
} from "./router/routePrefetch"

// PERF-164: Register the ADR-0081 layout theme loader with routePrefetch so card hover/idle can warm ListingDetail.
registerListingDetailPreloader(() => loadLayoutTheme(getCurrentLayoutThemeId()))

// TASK-4903: the five themed pages (home, listing detail, gallery, about, contact) are
// resolved from the boot-resolved layout theme's package instead of a fixed page-file path.
// `getCurrentLayoutThemeId()` is read lazily inside each loader — safe because React only
// invokes a `React.lazy()` loader on first render, well after `src/main.tsx`'s boot sequence
// has already called `setCurrentLayoutThemeId()`. The id comes from the tenant's server-resolved
// `effectiveThemeId` (TASK-4904 shipped it on `/tenants/from-domain`); it falls back to "classic" only
// when the tenant sets nothing, which renders the same page components as the pre-4903 direct
// imports below (classic re-exports them verbatim).
const Home = React.lazy(() => loadLayoutTheme(getCurrentLayoutThemeId()).then((mod) => ({ default: mod.Home })))
const ContactUs = React.lazy(() => loadLayoutTheme(getCurrentLayoutThemeId()).then((mod) => ({ default: mod.Contact })))
const Homepage_PropertyDetails = React.lazy(() => loadLayoutTheme(getCurrentLayoutThemeId()).then((mod) => ({ default: mod.PropertyDetails })))
const GalleryPage = React.lazy(() => loadLayoutTheme(getCurrentLayoutThemeId()).then((mod) => ({ default: mod.Gallery })))
const AboutPage = React.lazy(() => loadLayoutTheme(getCurrentLayoutThemeId()).then((mod) => ({ default: mod.About })))
const Homepage_LocationDetails = React.lazy(() => import("./components/homepage_components/homepage_locationsdetails/Homepage_LocationDetails"))
const ClusterQuotePage = React.lazy(() => import("./pages/ClusterQuotePage"))
const Policies = React.lazy(() => import("./pages/Policies"))
const Terms = React.lazy(() => import("./pages/Terms"))
const PrivacyPage = React.lazy(() => import("./pages/PrivacyPage"))
const Amenities = React.lazy(() => import("./pages/Amenities"))
const LocationPage = React.lazy(() => import("./pages/LocationPage"))
const OffersPage = React.lazy(() => import("./pages/OffersPage"))
const CorporateStaysPage = React.lazy(() => import("./pages/CorporateStaysPage"))
const FaqPage = React.lazy(() => import("./pages/FaqPage"))
const SitemapPage = React.lazy(() => import("./pages/SitemapPage"))
const BlogHome = React.lazy(() => import("./pages/blog/BlogHome"))
const BlogCategory = React.lazy(() => import("./pages/blog/BlogCategory"))
const BlogPostPage = React.lazy(() => import("./pages/blog/BlogPostPage"))
const SearchPage = React.lazy(() => import("./pages/SearchPage"))
const MarketplaceHomepage = React.lazy(() => import("./pages/MarketplaceHomepage"))
const ShortLinkRedirect = React.lazy(() => import("./components/ShortLinkRedirect"))
const ShortBookingLinkFallbackPage = React.lazy(() => import("./pages/ShortBookingLinkFallbackPage"))
const LegacyHomeRoomRedirect = React.lazy(() => import("./pages/home/LegacyHomeRoomRedirect"))
const TalkToUsVoiceWidget = React.lazy(() => import("./components/support/TalkToUsVoiceWidget"))
const SupportWidget = React.lazy(() => import("./components/support/SupportWidget"))
const Reserve = React.lazy(preloadReserve)
const BecomeHost = React.lazy(() => import("./pages/BecomeHost"))
const BookingConfirmationPage = React.lazy(preloadBookingConfirmation)
const TripSummarySharePage = React.lazy(() => import("./pages/TripSummarySharePage"))
const SecurityDepositPage = React.lazy(() => import("./pages/SecurityDepositPage")) // TASK-10299239
const SelfCheckIn = React.lazy(preloadSelfCheckIn) // TASK-1254
const KioskCheckIn = React.lazy(() => import("./pages/KioskCheckIn"))
const LobbyCheckinLinkPage = React.lazy(() => import("./pages/LobbyCheckinLinkPage")) // HSL-031
const HouseRulesAcceptPage = React.lazy(() => import("./pages/HouseRulesAcceptPage")) // TASK-guest-automation-phase3
const YourBookingPage = React.lazy(() => import("./pages/YourBookingPage")) // TASK-10299444
const RefundDetailsPage = React.lazy(() => import("./pages/RefundDetailsPage")) // PAY-085
const PayLinkPage = React.lazy(() => import("./pages/PayLinkPage")) // PAY-016
const CollectPage = React.lazy(() => import("./pages/CollectPage")) // PAY-100
const PayBatchPage = React.lazy(() => import("./pages/PayBatchPage")) // PAY-101
const ReviewSubmitPage = React.lazy(() => import("./pages/ReviewSubmitPage"))
const CommunicationPreferences = React.lazy(() => import("./pages/CommunicationPreferences"))
const MyDataPage = React.lazy(() => import("./pages/MyDataPage"))
const ProfilePage = React.lazy(() => import("./pages/ProfilePage"))
const MyBookingsPage = React.lazy(() => import("./pages/MyBookingsPage"))
const FavoritesPage = React.lazy(() => import("./pages/FavoritesPage"))
const RecentlyViewedPage = React.lazy(() => import("./pages/RecentlyViewedPage"))
const MarketplaceHostProfilePage = React.lazy(() => import("./pages/MarketplaceHostProfilePage")) // MKT-121
const MarketplaceInquiryThreadPage = React.lazy(() => import("./pages/MarketplaceInquiryThreadPage")) // MKT-110
const CookieConsentBanner = React.lazy(() => import("./components/CookieConsentBanner"))
const CleanerRoomListPage = React.lazy(() => import("./pages/CleanerRoomListPage"))
const PageNotFound = React.lazy(() => import("./pages/pagenotfound/PageNotFound"))
const AtlasOnlyCityLanding = React.lazy(() => import("./pages/AtlasOnlyCityLanding"))
const DestinationsPage = React.lazy(() => import("./pages/DestinationsPage"))
const CityVanityRedirect = React.lazy(() => import("./components/CityVanityRedirect"))
// TASK-2612: Two-step booking flow — guest details step after Reserve
const GuestDetailsPage = React.lazy(preloadGuestDetails)
// TASK-8093: Embeddable booking widget (iframe entry)
const EmbedPage = React.lazy(() => import("./pages/EmbedPage"))
const ClusterEmbedPage = React.lazy(() => import("./pages/ClusterEmbedPage"))
const ReviewsWidgetEmbedPage = React.lazy(() => import("./pages/ReviewsWidgetEmbedPage"))
// TASK-4017: Guest OTP login
const GuestLoginPage = React.lazy(() => import("./pages/GuestLoginPage"))
const QrMenuPage = React.lazy(() => import("./pages/QrMenuPage"))
// REV-046: the page a guest reaches by scanning the host's review QR code (`/rate/:tenantSlug/:code`).
const ReviewQrPage = React.lazy(() => import("./pages/ReviewQrPage"))
// MKTG-119: mobile link-in-bio hub (`/links` and `/links/:tenantSlug`).
const LinkInBioRoutePage = React.lazy(() => import("./pages/LinkInBioPage"))
// ADMIN-166: Guest-facing held-rooms claim & checkout page (`/group/:token`)
const GroupHoldBookingPage = React.lazy(() => import("./pages/GroupHoldBookingPage"))
// HSL-084: Hostel dorm group allotment pickup page (`/group-pickup/:code`)
const GroupPickupPage = React.lazy(() => import("./pages/GroupPickupPage"))
// CHN-084: Unified multi-property chain availability & starting-price search page
const ChainSearchPage = React.lazy(() => import("./pages/ChainSearchPage"))
// POS-153: Cross-device Customer-Facing Display (CFD) with live bill & scannable UPI QR
const PosCustomerDisplayGuestPage = React.lazy(() => import("./pages/PosCustomerDisplayGuestPage"))
// MKT-078: Rebooking Assist — similar available stays after host cancellation or stay disruption
const RebookingAssistPage = React.lazy(() => import("./pages/RebookingAssistPage"))
// BNB-060: Plain-text llms.txt / AI-readable overview page
const LlmsTxtPage = React.lazy(() => import("./pages/LlmsTxtPage"))
const GiftCertificatesPage = React.lazy(() => import("./pages/GiftCertificatesPage"))
const CustomWebsitePage = React.lazy(() => import("./pages/CustomWebsitePage"))
// BNB-122: Post-checkout two-tap repeat-guest direct rebook pass (`/repeat-pass/:token`).
const RepeatGuestPassPage = React.lazy(() => import("./pages/RepeatGuestPassPage"))
// PAY-078: Standalone public Quick-Pay checkout (`/quick-pay/:packageCode`).
const QuickPayPage = React.lazy(() => import("./pages/QuickPayPage"))
// NOTIF-174: Pre-arrival WhatsApp Flow fallback form (`/pre-arrival?bookingId=&token=`).
const PreArrivalFormPage = React.lazy(() => import("./pages/PreArrivalFormPage"))
// NOTIF-176: One-tap gap-night stay extension offer (`/stay-extension/:token`).
const StayExtensionPage = React.lazy(() => import("./pages/StayExtensionPage"))
// BNB-132: Public non-PII Digital Welcome Book for room QR posters (`/guide/:tenantSlug/:listingId`).
const GuestGuidebookPage = React.lazy(() => import("./pages/GuestGuidebookPage"))
// GUEST-175: Self-service "Find my booking" resend-link flow (`/find-booking`).
const FindBookingPage = React.lazy(() => import("./pages/FindBookingPage"))
// BILL-218: Self-service B2B client billing portal (`/client-billing/:token`).
const ClientBillingPortalPage = React.lazy(() => import("./pages/ClientBillingPortalPage"))

function LazyFallback() {
  const { t } = useTranslation();
  // TASK-7822: 50vh left the site footer in the first desktop viewport. Home then
  // replaced this fallback and shoved `footer.pt-16` down the page — that single
  // shift is CLS 0.377 of the measured 0.385 (Lighthouse 13.4 desktop on
  // dev.atlashomestays.com, 2026-08-13). 100vh keeps the footer below the fold
  // until the route chunk paints.
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={t('sweep.loadingPage2')}
      data-testid="lazy-route-fallback"
      style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '100vh' }}
    >
      <div style={{ textAlign: 'center' }}>
        <div style={{ width: 40, height: 40, border: '4px solid #f5ebe0', borderTopColor: 'var(--cta-primary, #b8472f)', borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 1rem' }} />
        <p style={{ color: 'var(--text-muted, #6b5a55)', fontSize: '14px' }}>{t('sweep.loadingPage')}</p>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}

export function PropertyDetailsLazyFallback() {
  const { t } = useTranslation();
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={t('propertyDetails.loadingDetailsAria')}
      data-testid="property-details-lazy-fallback"
      className="min-h-screen bg-bg-primary px-4 py-6"
    >
      <div className="mx-auto max-w-6xl space-y-5">
        <div className="atlas-shimmer motion-reduce:animate-none h-7 w-2/3 max-w-md rounded-lg" />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div className="atlas-shimmer motion-reduce:animate-none h-60 rounded-2xl md:col-span-2 md:h-96" />
            <div className="hidden gap-3 md:grid md:grid-rows-2">
              <div className="atlas-shimmer motion-reduce:animate-none rounded-2xl" />
              <div className="atlas-shimmer motion-reduce:animate-none rounded-2xl" />
            </div>
          </div>
          <div className="hidden lg:flex flex-col gap-3 rounded-2xl border border-border-subtle bg-bg-surface p-6">
            <div className="atlas-shimmer motion-reduce:animate-none h-8 w-36 rounded-md tabular-nums" />
            <div className="atlas-shimmer motion-reduce:animate-none h-24 w-full rounded-xl" />
            <div className="atlas-shimmer motion-reduce:animate-none h-12 w-full rounded-xl" />
          </div>
        </div>
        <span className="sr-only">{t('sweep.loadingPropertyDetails')}</span>
      </div>
    </div>
  )
}

function GuestNativeHooks() {
  const { auth, isLoading } = useGuestAuth();
  usePushNotifications(auth.isAuthenticated, auth.token);
  return <NativeShellBridge authLoading={isLoading} />;
}

/** GUEST-043: `/guest/portal` and `/portal` redirect to `/my-bookings` when authenticated, or `/check-in` when unauthenticated. */
export function GuestPortalAliasRedirect() {
  const { auth, isLoading } = useGuestAuth();
  const location = useLocation();
  if (isLoading) return <LazyFallback />;
  const target = auth.isAuthenticated ? '/my-bookings' : '/check-in';
  return <Navigate to={`${target}${location.search}`} replace />;
}

/** GUEST-052: `/checkin` redirects to `/check-in` preserving query parameters (e.g. `?t=...`). */
export function CheckinAliasRedirect() {
  const location = useLocation();
  return <Navigate to={`/check-in${location.search}`} replace />;
}

/** GUEST-052: `/checkin/:bookingRef` redirects to `/check-in/:bookingRef` preserving query parameters (e.g. `?t=...`). */
export function CheckinBookingRefAliasRedirect() {
  const { bookingRef } = useParams<{ bookingRef: string }>();
  const location = useLocation();
  if (!bookingRef) {
    return <Navigate to={`/check-in${location.search}`} replace />;
  }
  return <Navigate to={`/check-in/${encodeURIComponent(bookingRef)}${location.search}`} replace />;
}

/** TVOI-067: `/my-booking/:bookingId` redirects to `/booking/:bookingId` preserving query parameters and hash. */
export function MyBookingAliasRedirect() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const location = useLocation();
  if (!bookingId) {
    return <Navigate to={`/my-bookings${location.search}`} replace />;
  }
  return <Navigate to={`/booking/${encodeURIComponent(bookingId)}${location.search}${location.hash}`} replace />;
}

/** STAY-008: `/privacy-policy` redirects to `/privacy` preserving query parameters (e.g. `?stayHost=...`, `?stay=1`) and hash. */
export function PrivacyPolicyAliasRedirect() {
  const location = useLocation();
  return <Navigate to={`/privacy${location.search}${location.hash}`} replace />;
}

/** Razorpay compliance: `/refund` and `/refund-policy` redirect cleanly to `/policies`, preserving query string (e.g. `?brand=atlastays`) and hash. */
export function RefundPolicyAliasRedirect() {
  const location = useLocation();
  return <Navigate to={`/policies${location.search}${location.hash}`} replace />;
}

/** Redirects legacy `/property_details/:id`, `/properties/:id`, `/property/:id`, and `/listings/:id` routes to `/homes/:propertySlug/:id`, preserving query and hash (`#reviews`). */
export function LegacyPropertyRedirect() {
  const { id } = useParams();
  const location = useLocation();

  if (!id) {
    return <Navigate to="/" replace />;
  }

  const normalizedId = id.toLowerCase();
  const trailingNumericId = normalizedId.match(/(\d+)$/)?.[1];
  if (!trailingNumericId) {
    // TASK-1220: malformed legacy slugs (no numeric listing id) should still land on a
    // concrete not-found page instead of hanging behind the property-details resolver.
    return <Navigate to={`/homes/${normalizedId}${location.search}${location.hash}`} replace />;
  }
  const idParts = normalizedId.split('-').filter(Boolean);
  const canonicalPropertySlug = idParts.length >= 2 ? idParts.slice(0, 2).join('-') : 'atlas-homes';

  return <Navigate to={`/homes/${canonicalPropertySlug}/${trailingNumericId}${location.search}${location.hash}`} replace />;
}

function AppWrapper() {
  const { t } = useTranslation();
  const location = useLocation();
  const [, setLanguageVersion] = useState(0);
  const [tenantSearchEmpty, setTenantSearchEmpty] = useState(false);

  // TVOI-114 & AGT-1116: remember voice call and direct lead attribution (?src=ai_receptionist, utm_source, utm_campaign) across room hops.
  useEffect(() => {
    captureVoiceCallId(location.search)
    captureDirectLeadAttribution(location.search)
  }, [location.search])

  // TASK-4018: Listen for language changes across the app
  useEffect(() => {
    const handleLanguageChange = () => {
      setLanguageVersion((v) => v + 1);
    };
    window.addEventListener('i18n-language-changed', handleLanguageChange);
    return () => {
      window.removeEventListener('i18n-language-changed', handleLanguageChange);
    };
  }, []);

  // A tab opened from a message link keeps the guest's booking pages free of atlastays.com selling. Read once: the same
  // address reached from inside the site (after checkout, My bookings) keeps the normal site around it.
  // STAY-008 / STAY-001: stay-scoped /privacy and /terms visits (query param or stored stay context) stay free of marketplace chrome too.
  const isStayLegalRoute =
    location.pathname === '/privacy' ||
    location.pathname === '/privacy-policy' ||
    location.pathname === '/terms' ||
    location.pathname === '/terms-and-conditions';
  const hasStoredStayLegal = isStayLegalRoute && Boolean(readStoredGuestStayMeta()?.isStayContext);
  const guideRouteSlug = extractGuideRouteTenantSlug(location.pathname);
  const isGuideRoute = Boolean(guideRouteSlug);
  const isMismatchedGuideTenant =
    isGuideRoute && guideRouteSlug !== (getTenantContext()?.slug?.trim().toLowerCase() ?? '');
  const [openedFromGuestLink] = useState(
    () => isGuestLink(location.pathname, location.search) || hasStoredStayLegal,
  );
  // STAY-024: Tokenized post-booking stay links (and /guide room QR links) opened from outside
  // render distraction-free stay chrome across ALL hosts (custom domains, *.atlastays.com, ?tenant=,
  // and marketplace apex), suppressing the storefront "Where to?" navbar, marketing <Footer />,
  // floating "Chat with us" pill, TalkToUsVoiceWidget, and pre-booking voice/gift-cert fetches.
  const isDistractionFreeStayLink =
    isGuideRoute ||
    ((openedFromGuestLink || hasStoredStayLegal) &&
      (isGuestLink(location.pathname, location.search) || hasStoredStayLegal));
  // Marketplace-only / guide-only guest-link context: suppresses marketplace cross-selling and
  // preserves Founder Policy 3A ("Powered by Atlas" on host-domain SelfCheckIn / YourBookingPage).
  const isGuestLinkPage = isDistractionFreeStayLink && (isMarketplaceSite() || isGuideRoute);
  // index.html's own title sells the marketplace; wipe it without clobbering a host-branded child <SEO> title.
  useEffect(() => {
    if (isDistractionFreeStayLink && (!document.title || /atlastays|atlas homestays|atlas homes|atlas e2e/i.test(document.title))) {
      document.title = t('guestLink.documentTitle');
    }
  }, [isDistractionFreeStayLink, t]);

  const hideNavbarRoutes = ['/property_LocationDetails/:id'];
  // TASK-8093 / CLU-131: embed widget runs inside an iframe on a host's own site — no Atlas chrome.
  const isEmbedRoute = Boolean(matchPath('/embed/:embedKey', location.pathname) || matchPath('/embed/:embedKey/reviews', location.pathname) || matchPath('/embed/cluster/:clusterId', location.pathname));
  const isQrMenuRoute = Boolean(matchPath('/qr-menu/:tenantSlug', location.pathname));
  // REV-046: the review QR page is a standalone, one-screen page (no navbar, footer, support widget or cookie banner).
  const isReviewQrRoute = Boolean(matchPath('/rate/:tenantSlug/:code', location.pathname));
  // MKTG-119: mobile link-in-bio hub — standalone page with no navbar, footer, support widget or cookie banner.
  const isLinkInBioRoute = Boolean(matchPath('/links', location.pathname) || matchPath('/links/:tenantSlug', location.pathname));
  // KIOSK: Standalone touchscreen lobby terminal — hide navbar, footer, and support widget (keep DPDP CookieConsentBanner mounted).
  const isKioskRoute = Boolean(matchPath('/kiosk/:bookingRef', location.pathname)) || Boolean(matchPath('/kiosk', location.pathname));
  // PAY-078: Standalone copy-paste Quick-Pay checkout page.
  const isQuickPayRoute = Boolean(matchPath('/quick-pay/:packageCode', location.pathname));
  // 1st-party branded short booking link local-dev SPA fallback (/b/:code) — hide storefront chrome during redirect.
  const isShortBookingLinkRoute = Boolean(matchPath('/b/:code', location.pathname));

  const shouldHideNavbar = isDistractionFreeStayLink || isEmbedRoute || isQrMenuRoute || isReviewQrRoute || isLinkInBioRoute || isKioskRoute || isQuickPayRoute || isShortBookingLinkRoute || hideNavbarRoutes.some((pattern) =>
    Boolean(matchPath(pattern, location.pathname))
  );
  const shouldHideFooter = isDistractionFreeStayLink || isEmbedRoute || isQrMenuRoute || isReviewQrRoute || isLinkInBioRoute || isKioskRoute || isQuickPayRoute || isShortBookingLinkRoute;
  // GUEST-149: classic tenant home no longer inlines the DPDP card in the hero (it pushed room cards
  // below the fold at 393px). The slim floating bottom bar is used on every route, including `/`.
  const inlineHomeConsent = false;
  // GUEST-194: Checkout routes render DPDP CookieConsentBanner inline in normal document flow inside
  // GuestDetailsPage so the floating fixed overlay never occludes guest form inputs or sticky Pay bar.
  const isCheckoutConsentRoute =
    location.pathname.includes('/checkout') ||
    Boolean(matchPath('/book/:propertySlug/:unitSlug/details', location.pathname));
  // GUEST-198: Listing detail routes render DPDP CookieConsentBanner inline in normal document flow
  // at the bottom of PropertyDetails so the floating fixed overlay never covers the hero photo on
  // 1366x768 or stacks over the sticky Reserve bar / Host Card / WhatsApp CTAs on 360x800 / 390x844.
  const isListingDetailConsentRoute = Boolean(
    matchPath('/homes/:propertySlug/:unitSlug', location.pathname) ||
    matchPath('/property_details/:id', location.pathname) ||
    matchPath('/properties/:id', location.pathname) ||
    matchPath('/property/:id', location.pathname) ||
    matchPath('/listings/:id', location.pathname)
  );
  // GUEST-205: Search routes (/search and /search/) render DPDP CookieConsentBanner inline in normal
  // document flow at the bottom of SearchPage so the floating fixed bar never occludes List/Map,
  // Chat with us, or listing cards.
  const isSearchConsentRoute = location.pathname === '/search';
  const isSearchRoute = isSearchConsentRoute || (location.pathname.replace(/\/+$/, '') || '/') === '/search';
  const isInlineConsentRoute = isCheckoutConsentRoute || isListingDetailConsentRoute || isSearchConsentRoute || isSearchRoute;
  // MKT-055: keep SupportWidget in normal flow on marketplace discovery routes so it never overlaps cards or guide text at 393px.
  const isMarketplaceDiscoveryRoute =
    location.pathname === '/' ||
    location.pathname === '/destinations' ||
    location.pathname === '/explore' ||
    location.pathname.startsWith('/homestays-in-');
  const inlineReviewSupport =
    (isMarketplaceDiscoveryRoute && isMarketplaceMode() && isAtlastaysMarketplaceSurface()) ||
    (isSearchRoute && tenantSearchEmpty);

  const withBoundary = (element: React.ReactNode, name: string) => (
    <ErrorBoundary key={`${name}-${location.pathname}`} name={name}>
      {element}
    </ErrorBoundary>
  );

  useEffect(() => {
    bindMetaPixelConsentListener(() => getTenantContext()?.metaPixelId);
    const pixelId = getTenantContext()?.metaPixelId;
    if (pixelId) {
      initMetaPixel(pixelId);
    }
  }, []);

  useEffect(() => {
    trackEvent('page_view', { surface: 'router' }, { route: location.pathname });
    trackMetaPageView();
    if (!isEmbedRoute && !isQrMenuRoute && !isReviewQrRoute && !isKioskRoute && !isShortBookingLinkRoute) {
      track('site_visit', undefined, { tenantSlug: guideRouteSlug ?? getTenantContext()?.slug ?? null });
    }
  }, [location.pathname, isEmbedRoute, isQrMenuRoute, isReviewQrRoute, isKioskRoute, isShortBookingLinkRoute, guideRouteSlug]);

  // STAY-008-FE: clear stay privacy handoff when navigating to ordinary marketplace/site pages (not stay or legal routes).
  useEffect(() => {
    const p = location.pathname.toLowerCase();
    const isLegalPage = p === '/privacy' || p === '/privacy-policy' || p === '/terms' || p === '/terms-and-conditions';
    if (!isGuestStayRoutePath(location.pathname) && !isLegalPage) {
      clearStoredGuestStayMeta();
    }
  }, [location.pathname]);

  // PERF-164: Quietly prefetch booking-funnel lazy chunks during browser idle time on non-embed pages.
  useEffect(() => {
    if (isEmbedRoute) return;
    return startGuestIdleRoutePrefetch();
  }, [isEmbedRoute]);

  return (
    <GuestLinkPageContext.Provider value={isGuestLinkPage}>
      <InternalTenantRobotsMeta />
      <GuestNativeHooks />
      <a href="#main-content" className="skip-to-main">
        {t('sweep.skipToMainContent')}
      </a>
      {!shouldHideNavbar && <Navbar />}
      {!isMismatchedGuideTenant && isTenantNotTakingBookings(getTenantContext()) && (
        <div
          role="status"
          data-testid="tenant-not-taking-bookings-banner"
          style={{
            background: '#fef3c7',
            color: '#92400e',
            borderBottom: '1px solid #f59e0b',
            padding: '10px 16px',
            textAlign: 'center',
            fontWeight: 600,
            fontSize: '14px',
          }}
        >
          {NOT_TAKING_BOOKINGS_COPY}
        </div>
      )}
      <ScrollToTop />
      <ErrorBoundary name="router">
        <main
          id="main-content"
          tabIndex={-1}
          style={{ paddingTop: shouldHideNavbar ? 0 : 'var(--measured-nav-height, var(--nav-height))' }}
        >
        <Suspense fallback={<LazyFallback />} key={`suspense-${location.pathname}`}>
        <Routes key={location.pathname}>
          <Route
            path="/"
            element={withBoundary(<Suspense fallback={<LazyFallback />}>{isMarketplaceMode() && isAtlastaysMarketplaceSurface() ? <MarketplaceHomepage /> : <Home />}</Suspense>, isMarketplaceMode() && isAtlastaysMarketplaceSurface() ? "marketplace-home-route" : "home-route")}
          />
          <Route path="/contact" element={withBoundary(<Suspense fallback={<LazyFallback />}><ContactUs /></Suspense>, "contact-route")} />
          <Route path="/apartments" element={withBoundary(<Navigate to="/#our-homes" replace />, "apartments-redirect")} />
          <Route path="/homes" element={withBoundary(<Navigate to="/#our-homes" replace />, "homes-redirect")} />
          <Route path="/amenities" element={withBoundary(<Suspense fallback={<LazyFallback />}><Amenities /></Suspense>, "amenities-route")} />
          <Route
            path="/location"
            element={withBoundary(
              isMarketplaceSite() || (location.search ?? "").includes("brand=atlastays") ? (
                <MarketplaceLocationView />
              ) : (
                <Suspense fallback={<LazyFallback />}>
                  <LocationPage />
                </Suspense>
              ),
              "location-route",
            )}
          />
          <Route path="/gallery" element={withBoundary(<Suspense fallback={<LazyFallback />}><GalleryPage /></Suspense>, "gallery-route")} />
          <Route path="/offers" element={withBoundary(<Suspense fallback={<LazyFallback />}><OffersPage /></Suspense>, "offers-route")} />
          <Route path="/corporate-stays" element={withBoundary(<Suspense fallback={<LazyFallback />}><CorporateStaysPage /></Suspense>, "corporate-stays-route")} />
          <Route path="/about" element={withBoundary(<Suspense fallback={<LazyFallback />}><AboutPage /></Suspense>, "about-route")} />
          <Route path="/faq" element={withBoundary(<Suspense fallback={<LazyFallback />}><FaqPage /></Suspense>, "faq-route")} />
          {/* TASK-7194: city SEO landings are Atlas-only (AtlasOnlyCityLanding gates white-label). */}
          {CITY_LANDING_SLUGS.map((citySlug) => (
            <Route
              key={citySlug}
              path={`/homestays-in-${citySlug}`}
              element={withBoundary(
                <Suspense fallback={<LazyFallback />}>
                  <AtlasOnlyCityLanding citySlug={citySlug} />
                </Suspense>,
                `city-landing-${citySlug}-route`,
              )}
            />
          ))}
          {/* MKT-034: city directory hub. /explore is an alias of /destinations. Both MUST stay before /:shortCode. */}
          <Route path="/destinations" element={withBoundary(<Suspense fallback={<LazyFallback />}><DestinationsPage /></Suspense>, "destinations-route")} />
          <Route path="/explore" element={withBoundary(<Suspense fallback={<LazyFallback />}><DestinationsPage /></Suspense>, "explore-route")} />
          {/* MKT-034: naked city slugs (/coorg) redirect to /homestays-in-coorg on the marketplace surface. MUST stay before /:shortCode.
              No static short link (shortLinkMap) shares a slug with a city (pinned in cityVanityRoutes.test.tsx). */}
          {CITY_LANDING_SLUGS.map((citySlug) => (
            <Route
              key={`vanity-${citySlug}`}
              path={`/${citySlug}`}
              element={withBoundary(
                <Suspense fallback={<LazyFallback />}>
                  <CityVanityRedirect citySlug={citySlug} />
                </Suspense>,
                `city-vanity-${citySlug}-route`,
              )}
            />
          ))}
          <Route path="/search" element={withBoundary(<Suspense fallback={<LazyFallback />}><SearchPage onEmptyStateChange={setTenantSearchEmpty} /></Suspense>, "search-route")} />
          <Route path="/blog" element={withBoundary(<Suspense fallback={<LazyFallback />}><BlogHome /></Suspense>, "blog-home-route")} />
          {/* TASK-4307: single-segment /blog/:segment is handled by BlogCategory, which
              renders the article when the segment is a post slug (canonical /blog/<slug>)
              and the category listing otherwise. The old shadowed /blog/:slug route is gone. */}
          <Route path="/blog/:category" element={withBoundary(<Suspense fallback={<LazyFallback />}><BlogCategory /></Suspense>, "blog-category-route")} />
          <Route path="/blog/:category/:slug" element={withBoundary(<Suspense fallback={<LazyFallback />}><BlogPostPage /></Suspense>, "blog-post-route")} />
          <Route path="/quote/:token" element={withBoundary(<Suspense fallback={<LazyFallback />}><ClusterQuotePage /></Suspense>, "cluster-quote-route")} />
          <Route path="/policies" element={withBoundary(<Suspense fallback={<LazyFallback />}><Policies /></Suspense>, "policies-route")} />
          <Route path="/refund" element={withBoundary(<RefundPolicyAliasRedirect />, "refund-redirect-route")} />
          <Route path="/refund-policy" element={withBoundary(<RefundPolicyAliasRedirect />, "refund-policy-redirect-route")} />
          <Route path="/privacy" element={withBoundary(<Suspense fallback={<LazyFallback />}><PrivacyPage /></Suspense>, "privacy-route")} />
          <Route path="/privacy-policy" element={withBoundary(<PrivacyPolicyAliasRedirect />, "privacy-policy-redirect-route")} />
          <Route path="/terms" element={withBoundary(<Suspense fallback={<LazyFallback />}><Terms /></Suspense>, "terms-route")} />
          <Route path="/terms-and-conditions" element={withBoundary(<Suspense fallback={<LazyFallback />}><Terms /></Suspense>, "terms-legacy-route")} />
          <Route path="/homes/:propertySlug/:unitSlug" element={withBoundary(<Suspense fallback={<PropertyDetailsLazyFallback />}><Homepage_PropertyDetails /></Suspense>, "property-details-home-route")} />
          <Route path="/homes/:roomNo" element={withBoundary(<Suspense fallback={<LazyFallback />}><LegacyHomeRoomRedirect /></Suspense>, "home-details-route")} />
          <Route path="/property_details/:id" element={withBoundary(<Suspense fallback={<PropertyDetailsLazyFallback />}><LegacyPropertyRedirect /></Suspense>, "property-details-legacy-route")} />
          <Route path="/properties/:id" element={withBoundary(<Suspense fallback={<PropertyDetailsLazyFallback />}><LegacyPropertyRedirect /></Suspense>, "property-details-modern-redirect-route")} />
          <Route path="/property/:id" element={withBoundary(<Suspense fallback={<PropertyDetailsLazyFallback />}><LegacyPropertyRedirect /></Suspense>, "property-details-singular-redirect-route")} />
          <Route path="/listings/:id" element={withBoundary(<Suspense fallback={<PropertyDetailsLazyFallback />}><LegacyPropertyRedirect /></Suspense>, "property-details-listings-redirect-route")} />
          <Route path="/reserve" element={withBoundary(<Suspense fallback={<LazyFallback />}><Reserve /></Suspense>, "reserve-route")} />
          <Route path="/booking/:bookingId" element={withBoundary(<Suspense fallback={<LazyFallback />}><BookingConfirmationPage /></Suspense>, "booking-confirmation-route")} />
          <Route path="/my-booking/:bookingId" element={withBoundary(<MyBookingAliasRedirect />, "my-booking-alias-route")} />
          <Route path="/trip-summary/:shareToken" element={withBoundary(<Suspense fallback={<LazyFallback />}><TripSummarySharePage /></Suspense>, "trip-summary-share-route")} />
          {/* ADMIN-166 / BNB-111: Shared group-hold room selection, code lookup & claim page */}
          <Route path="/group" element={withBoundary(<Suspense fallback={<LazyFallback />}><GroupHoldBookingPage /></Suspense>, "group-hold-code-route")} />
          <Route path="/group/:token" element={withBoundary(<Suspense fallback={<LazyFallback />}><GroupHoldBookingPage /></Suspense>, "group-hold-booking-route")} />
          {/* HSL-084: Hostel dorm group allotment pickup page */}
          <Route path="/group-pickup/:code" element={withBoundary(<Suspense fallback={<LazyFallback />}><GroupPickupPage /></Suspense>, "group-pickup-route")} />
          {/* CHN-084: Unified multi-property chain availability & starting-price search */}
          <Route path="/chain-search" element={withBoundary(<Suspense fallback={<LazyFallback />}><ChainSearchPage /></Suspense>, "chain-search-route")} />
          <Route path="/hotels" element={withBoundary(<Suspense fallback={<LazyFallback />}><ChainSearchPage /></Suspense>, "chain-hotels-search-route")} />
          {/* TASK-10299239: security-deposit hold page, reached from the pre-arrival message; authorised by the same booking-link token (?t=). */}
          <Route path="/booking/:bookingId/deposit" element={withBoundary(<Suspense fallback={<LazyFallback />}><SecurityDepositPage /></Suspense>, "security-deposit-route")} />
          <Route path="/check-in/:bookingRef" element={withBoundary(<Suspense fallback={<LazyFallback />}><SelfCheckIn /></Suspense>, "self-checkin-route")} />
          <Route path="/check-in" element={withBoundary(<Suspense fallback={<LazyFallback />}><SelfCheckIn /></Suspense>, "self-checkin-noparam-route")} />
          {/* KIOSK: Freestanding lobby terminal check-in routes */}
          <Route path="/kiosk/:bookingRef" element={withBoundary(<Suspense fallback={<LazyFallback />}><KioskCheckIn /></Suspense>, "kiosk-ref-route")} />
          <Route path="/kiosk" element={withBoundary(<Suspense fallback={<LazyFallback />}><KioskCheckIn /></Suspense>, "kiosk-route")} />
          {/* HSL-031: lobby poster page, opened from the QR on the printed poster; holds nothing private. */}
          <Route path="/lobby/:token" element={withBoundary(<Suspense fallback={<LazyFallback />}><LobbyCheckinLinkPage /></Suspense>, "lobby-checkin-link-route")} />
          {/* GUEST-052: Unhyphenated /checkin aliases preserving query params (?t=...) */}
          <Route path="/checkin/:bookingRef" element={withBoundary(<CheckinBookingRefAliasRedirect />, "self-checkin-alias-ref-route")} />
          <Route path="/checkin" element={withBoundary(<CheckinAliasRedirect />, "self-checkin-alias-route")} />
          {/* BNB-102: Scoped single-day tokenized cleaner room list (zero PII/money) */}
          <Route path="/cleaner/:token" element={withBoundary(<CleanerRoomListPage />, "cleaner-room-list-route")} />
          {/* GUEST-043: /guest/portal and /portal aliases routing to /my-bookings (authenticated) or /check-in (unauthenticated) */}
          <Route path="/guest/portal" element={withBoundary(<GuestPortalAliasRedirect />, "guest-portal-alias-route")} />
          <Route path="/portal" element={withBoundary(<GuestPortalAliasRedirect />, "portal-alias-route")} />
          <Route path="/refund-details/:token" element={withBoundary(<Suspense fallback={<LazyFallback />}><RefundDetailsPage /></Suspense>, "refund-details-route")} />
          <Route path="/pay/:token" element={withBoundary(<Suspense fallback={<LazyFallback />}><PayLinkPage /></Suspense>, "pay-link-route")} />
          <Route path="/pre-arrival" element={withBoundary(<Suspense fallback={<LazyFallback />}><PreArrivalFormPage /></Suspense>, "pre-arrival-route")} />
          <Route path="/stay-extension/:token" element={withBoundary(<Suspense fallback={<LazyFallback />}><StayExtensionPage /></Suspense>, "stay-extension-route")} />
          <Route path="/quick-pay/:packageCode" element={withBoundary(<Suspense fallback={<LazyFallback />}><QuickPayPage /></Suspense>, "quick-pay-route")} />
          <Route path="/collect/:slug" element={withBoundary(<Suspense fallback={<LazyFallback />}><CollectPage /></Suspense>, "collect-route")} />
          <Route path="/pay-batch/:token" element={withBoundary(<Suspense fallback={<LazyFallback />}><PayBatchPage /></Suspense>, "pay-batch-route")} />
          <Route path="/house-rules/:bookingRef" element={withBoundary(<Suspense fallback={<LazyFallback />}><HouseRulesAcceptPage /></Suspense>, "house-rules-accept-route")} />
          {/* STAY-015-FE: bare /your-booking opens the self-service booking lookup (before /:shortCode) */}
          <Route path="/your-booking" element={withBoundary(<Suspense fallback={<LazyFallback />}><FindBookingPage /></Suspense>, "your-booking-lookup-route")} />
          <Route path="/your-booking/:token" element={withBoundary(<Suspense fallback={<LazyFallback />}><YourBookingPage /></Suspense>, "your-booking-route")} />
          <Route path="/rebooking-assist/:bookingRef" element={withBoundary(<Suspense fallback={<LazyFallback />}><RebookingAssistPage /></Suspense>, "rebooking-assist-ref-route")} />
          <Route path="/rebooking-assist" element={withBoundary(<Suspense fallback={<LazyFallback />}><RebookingAssistPage /></Suspense>, "rebooking-assist-route")} />
          <Route path="/marketplace/rebooking-assist/:bookingRef" element={withBoundary(<Suspense fallback={<LazyFallback />}><RebookingAssistPage /></Suspense>, "marketplace-rebooking-assist-ref-route")} />
          <Route path="/marketplace/rebooking-assist" element={withBoundary(<Suspense fallback={<LazyFallback />}><RebookingAssistPage /></Suspense>, "marketplace-rebooking-assist-route")} />
          {/* BNB-060: Plain-text AI-readable overview (/llms.txt and /ai-info) */}
          <Route path="/llms.txt" element={withBoundary(<Suspense fallback={<LazyFallback />}><LlmsTxtPage /></Suspense>, "llms-txt-route")} />
          {/* BNB-071: Public online gift certificate purchase */}
          <Route path="/gift-certificates" element={withBoundary(<Suspense fallback={<LazyFallback />}><GiftCertificatesPage /></Suspense>, "gift-certificates-route")} />
          {/* BNB-073: Host-authored custom website pages */}
          <Route path="/p/:slug" element={withBoundary(<Suspense fallback={<LazyFallback />}><CustomWebsitePage /></Suspense>, "custom-website-page-route")} />
          {/* BNB-122: Two-tap post-checkout repeat-guest direct rebook pass — MUST be before /:shortCode */}
          <Route path="/repeat-pass/:token" element={withBoundary(<Suspense fallback={<LazyFallback />}><RepeatGuestPassPage /></Suspense>, "repeat-guest-pass-route")} />
          <Route path="/ai-info" element={withBoundary(<Suspense fallback={<LazyFallback />}><LlmsTxtPage /></Suspense>, "ai-info-route")} />
          <Route path="/review/:bookingId" element={withBoundary(<Suspense fallback={<LazyFallback />}><ReviewSubmitPage /></Suspense>, "review-submit-route")} />
          <Route path="/communication-preferences" element={withBoundary(<Suspense fallback={<LazyFallback />}><CommunicationPreferences /></Suspense>, "communication-preferences-route")} />
          <Route path="/preferences/:guestToken" element={withBoundary(<Suspense fallback={<LazyFallback />}><CommunicationPreferences /></Suspense>, "communication-preferences-token-route")} />
          <Route path="/my-data/:guestToken" element={withBoundary(<Suspense fallback={<LazyFallback />}><MyDataPage /></Suspense>, "my-data-route")} />
          <Route path="/profile" element={withBoundary(<Suspense fallback={<LazyFallback />}><ProfilePage /></Suspense>, "profile-route")} />
          <Route path="/my-bookings" element={withBoundary(<Suspense fallback={<LazyFallback />}><MyBookingsPage /></Suspense>, "my-bookings-route")} />
          {/* TASK-4283: /bookings used to hit the catch-all "Link not found" — alias it to /my-bookings. */}
          <Route path="/bookings" element={withBoundary(<Navigate to="/my-bookings" replace />, "bookings-alias-route")} />
          {/* TASK-8093 / CLU-131: embeddable widget iframe — must be before /:shortCode catch-all, no navbar/footer */}
          <Route path="/embed/cluster/:clusterId" element={withBoundary(<Suspense fallback={<LazyFallback />}><ClusterEmbedPage /></Suspense>, "embed-cluster-widget-route")} />
          <Route path="/embed/:embedKey/reviews" element={withBoundary(<Suspense fallback={<LazyFallback />}><ReviewsWidgetEmbedPage /></Suspense>, "embed-reviews-widget-route")} />
          <Route path="/embed/:embedKey" element={withBoundary(<Suspense fallback={<LazyFallback />}><EmbedPage /></Suspense>, "embed-widget-route")} />
          {/* POS-153: cross-device Customer-Facing Display (CFD) — must be before /:shortCode catch-all */}
          <Route path="/pos/display" element={withBoundary(<Suspense fallback={<LazyFallback />}><PosCustomerDisplayGuestPage /></Suspense>, "pos-cfd-pair-route")} />
          <Route path="/pos/display/:pairCode" element={withBoundary(<Suspense fallback={<LazyFallback />}><PosCustomerDisplayGuestPage /></Suspense>, "pos-cfd-live-route")} />
          <Route path="/login" element={withBoundary(<Suspense fallback={<LazyFallback />}><GuestLoginPage /></Suspense>, "guest-login-route")} />
          <Route path="/favorites" element={withBoundary(<Suspense fallback={<LazyFallback />}><FavoritesPage /></Suspense>, "favorites-route")} />
          <Route path="/wishlists/:shareToken" element={withBoundary(<Suspense fallback={<LazyFallback />}><FavoritesPage /></Suspense>, "wishlists-route")} />
          <Route path="/saved" element={withBoundary(<Navigate to="/favorites" replace />, "saved-alias-route")} />
          {/* MKT-110: reply-alert link target — MUST be before /:shortCode */}
          <Route path="/marketplace/inquiries/:token" element={withBoundary(<Suspense fallback={<LazyFallback />}><MarketplaceInquiryThreadPage /></Suspense>, "marketplace-inquiry-thread-route")} />
          {/* MKT-121: public host profile — MUST be before /:shortCode */}
          <Route path="/host/:slug" element={withBoundary(<Suspense fallback={<LazyFallback />}><MarketplaceHostProfilePage /></Suspense>, "marketplace-host-profile-route")} />
          <Route path="/recent" element={withBoundary(<Suspense fallback={<LazyFallback />}><RecentlyViewedPage /></Suspense>, "recent-route")} />
          {/* LAND-100: legacy /become-host referral links redirect to /become-a-host preserving ?ref=&sub= query and hash before /:shortCode */}
          <Route path="/become-host" element={withBoundary(<BecomeHostAliasRedirect />, "become-host-alias-route")} />
          <Route path="/become-a-host" element={withBoundary(<Suspense fallback={<LazyFallback />}><BecomeHost /></Suspense>, "become-host-route")} />
          <Route path="/property_LocationDetails/:id" element={withBoundary(<Suspense fallback={<LazyFallback />}><Homepage_LocationDetails /></Suspense>, "location-details-route")} />
          {/* TASK-2612: Guest details step — MUST be before /:shortCode catch-all */}
          <Route path="/book/:propertySlug/:unitSlug/details" element={withBoundary(<Suspense fallback={<LazyFallback />}><GuestDetailsPage /></Suspense>, "guest-details-route")} />
          {/* TASK-10298855: Guest Room & Table QR Self-Ordering Web App */}
          <Route path="/qr-menu/:tenantSlug" element={withBoundary(<Suspense fallback={<LazyFallback />}><QrMenuPage /></Suspense>, "qr-menu-route")} />
          {/* REV-046: review QR page — MUST be before the /:shortCode catch-all, no navbar/footer */}
          <Route path="/rate/:tenantSlug/:code" element={withBoundary(<Suspense fallback={<LazyFallback />}><ReviewQrPage /></Suspense>, "review-qr-route")} />
          {/* MKTG-119: mobile link-in-bio hub — MUST be before the /:shortCode catch-all, no navbar/footer */}
          <Route path="/links" element={withBoundary(<Suspense fallback={<LazyFallback />}><LinkInBioRoutePage /></Suspense>, "link-in-bio-route")} />
          <Route path="/links/:tenantSlug" element={withBoundary(<Suspense fallback={<LazyFallback />}><LinkInBioRoutePage /></Suspense>, "link-in-bio-slug-route")} />
          <Route path="/group-pickup/:code" element={withBoundary(<Suspense fallback={<LazyFallback />}><GroupPickupPage /></Suspense>, "group-pickup-route")} />
          {/* BNB-132: Public non-PII room QR Digital Welcome Book — MUST be before /:shortCode */}
          <Route path="/guide/:tenantSlug/:listingId" element={withBoundary(<Suspense fallback={<LazyFallback />}><GuestGuidebookPage /></Suspense>, "guest-guidebook-route")} />
          {/* GUEST-175: Public "Find my booking" resend-link lookup — MUST be before /:shortCode */}
          <Route path="/find-booking" element={withBoundary(<Suspense fallback={<LazyFallback />}><FindBookingPage /></Suspense>, "find-booking-route")} />
          {/* BILL-218: B2B Client Billing Portal — MUST be before /:shortCode */}
          <Route path="/client-billing/:token" element={withBoundary(<Suspense fallback={<LazyFallback />}><ClientBillingPortalPage /></Suspense>, "client-billing-portal-route")} />
          {/* TASK-4308: human-readable sitemap page — MUST be before /:shortCode catch-all */}
          <Route path="/sitemap" element={withBoundary(<Suspense fallback={<LazyFallback />}><SitemapPage /></Suspense>, "sitemap-route")} />
          {/* 1st-party branded short booking links (/b/:code) — edge Function handles prod; SPA fallback handles local dev. MUST be before /:shortCode */}
          <Route path="/b/:code" element={withBoundary(<Suspense fallback={<LazyFallback />}><ShortBookingLinkFallbackPage /></Suspense>, "short-booking-link-route")} />
          <Route path="/:shortCode" element={withBoundary(<Suspense fallback={<LazyFallback />}><ShortLinkRedirect /></Suspense>, "shortlink-route")} />
          <Route path="/*" element={withBoundary(<Suspense fallback={<LazyFallback />}><PageNotFound /></Suspense>, "fallback-route")} />
        </Routes>
        </Suspense>
        </main>
      </ErrorBoundary>
      {!shouldHideFooter && <div className={inlineHomeConsent ? "home-inline-support" : inlineReviewSupport ? "review-inline-support" : undefined}><Suspense fallback={null}><SupportWidget placement={inlineReviewSupport ? "inline" : isSearchRoute ? "search" : "floating"} /></Suspense></div>}
      {!shouldHideFooter && <Suspense fallback={null}><TalkToUsVoiceWidget hideLauncher={isCheckoutConsentRoute} /></Suspense>}
      {!shouldHideFooter && <Footer />}
      {isDistractionFreeStayLink && <GuestLinkFooter />}
      {(!shouldHideFooter || isDistractionFreeStayLink || isKioskRoute) && !inlineHomeConsent && !isInlineConsentRoute && <Suspense fallback={null}><CookieConsentBanner /></Suspense>}
      <ToastContainer position="top-right" newestOnTop pauseOnFocusLoss={false} />
    </GuestLinkPageContext.Provider>
  );
}

export function BecomeHostAliasRedirect() {
  const location = useLocation();
  return <Navigate to={{ pathname: "/become-a-host", search: location.search, hash: location.hash }} replace />;
}

function App() {
  return (
    <GuestAuthProvider>
      <CurrencyProvider>
        <BookingProvider>
          <ListingPhotosProvider>
            <Router>
              <SupportTriggerSlotProvider><GuestStayProvider><AppWrapper /></GuestStayProvider></SupportTriggerSlotProvider>
            </Router>
          </ListingPhotosProvider>
        </BookingProvider>
      </CurrencyProvider>
    </GuestAuthProvider>
  );
}

export default App
