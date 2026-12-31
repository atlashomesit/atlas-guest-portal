import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useNavigate, useLocation, matchPath } from 'react-router-dom';
import './navbar.css';
import './mobile-search.css';
import MobileSearchPill from './MobileSearchPill';

import { primaryNav, ctaNav, tripsMenuNav, resolveNavTo } from '../../../config/navigation';
import { isWordmarkLogo, resolveGuestLogoUrl } from '../../../config/branding';
import { getTenantContext } from '../../../tenant/tenantContext';
import { useCheckoutLogo } from '../../../tenant/checkoutBranding';
import { MARKETPLACE_BRAND_BASELINE, resolveTenantBrandName } from '../../../tenant/displayBrand';
import { getTenantOverrides, shouldShowHostAcquisitionCtas } from '../../../tenant/tenantOverrides';
import { getTenantSlug, isMarketplaceMode, isAtlastaysMarketplaceSurface } from '../../../tenant/tenantResolver';
import { getAdminPortalLoginUrl } from '../../../config/adminPortal';
import { formatDisplayNumber, getTelLink } from '../../../config/contact';
import { hasRuntimeConfig, getRuntimeConfig } from '../../../runtime-config';
import { trackEvent } from '../../../utils/analytics';
import { getFavoriteIds } from '../../../utils/guestHistory';
import { useBooking } from '../../../contexts/BookingContext';
import { useTranslation } from '../../../hooks/useTranslation';
import { LANGUAGE_SWITCHER_ENABLED } from '../../../i18n/i18n'; // TASK-4517
import { useGiftCertificatesEnabled } from '../../../utils/giftCertificateConfig';
import { observeElementResize } from '../../../utils/safeResizeObserver';

const Navbar = () => {
  const headerRef = useRef<HTMLElement>(null);
  const topBarRef = useRef<HTMLDivElement>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const isMenuOpenRef = useRef(isMenuOpen);
  isMenuOpenRef.current = isMenuOpen;

  useEffect(() => {
    const topBar = topBarRef.current;
    if (!topBar || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      // GUEST-188: observe ONLY the closed top bar (.navbar-topbar = .util-bar + .navbar-main)
      // and freeze --measured-nav-height while isMenuOpen is true so expanding .mobile-menu
      // inside <header> never feeds back into .mobile-menu's calc(100dvh - var(--measured-nav-height)).
      if (isMenuOpenRef.current) return;
      const nextHeight = `${Math.round(topBar.getBoundingClientRect().height)}px`;
      // GUEST-217: skip redundant :root writes and defer ResizeObserver callbacks onto rAF so
      // observing .navbar-topbar never causes synchronous ResizeObserver loop errors on <html>.
      if (document.documentElement.style.getPropertyValue('--measured-nav-height') === nextHeight) return;
      document.documentElement.style.setProperty('--measured-nav-height', nextHeight);
    };
    measure();
    const stopObserving = observeElementResize(topBar, measure);
    return () => {
      stopObserving();
      document.documentElement.style.removeProperty('--measured-nav-height');
    };
  }, []);

  // Re-sync --measured-nav-height once the mobile menu closes in case the viewport rotated/resized while open.
  useEffect(() => {
    if (isMenuOpen) return;
    const topBar = topBarRef.current;
    if (!topBar || typeof ResizeObserver === 'undefined') return;
    const nextHeight = `${Math.round(topBar.getBoundingClientRect().height)}px`;
    if (document.documentElement.style.getPropertyValue('--measured-nav-height') !== nextHeight) {
      document.documentElement.style.setProperty('--measured-nav-height', nextHeight);
    }
  }, [isMenuOpen]);
  const tenant = getTenantContext();
  // When /tenants/from-domain fails locally, tenant context is null — still honour
  // runtime config tenantKey so the marketplace lockup (and other atlas overrides) apply.
  const slug =
    tenant?.slug ||
    getTenantSlug({
      fallbackSlug: hasRuntimeConfig() ? getRuntimeConfig().tenantKey : undefined,
    });
  const overrides = getTenantOverrides(slug);
  // Repo-shipped per-tenant artwork (overrides.logoUrl) wins over the API logo;
  // both fall back to the brand-neutral placeholder for logo-less tenants.
  // PAY-087: on checkout the host's checkout-only logo wins.
  const checkoutLogo = useCheckoutLogo();
  const logoSrc = checkoutLogo ?? resolveGuestLogoUrl({
    overrideLogoUrl: overrides.logoUrl,
    tenantLogoUrl: tenant?.logoUrl,
    slug,
  });
  // RA-006 §3.5: prefer tenant name everywhere; only fall back to "Home" on the Atlas root.
  const brandName = resolveTenantBrandName(tenant);
  const showLogo = !overrides.hideLogo;
  const showHostAcquisition = shouldShowHostAcquisitionCtas(tenant, overrides);

  const [tripsMenuOpen, setTripsMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [ctaStatus, setCtaStatus] = useState<'idle' | 'navigating' | 'scrolling'>('idle');
  const [savedCount, setSavedCount] = useState(0);

  const navigate = useNavigate();
  const location = useLocation();
  const isCheckoutRoute = location.pathname === '/book' || location.pathname.startsWith('/book/');
  const isHomeRoute = location.pathname === '/' || location.pathname === '';
  const isTenantHome = location.pathname === '/' && !(isMarketplaceMode() && isAtlastaysMarketplaceSurface());
  const isMarketplaceBrand =
    location.search.includes('brand=atlastays') ||
    (typeof window !== 'undefined' && (window.location?.search ?? '').includes('brand=atlastays')) ||
    isMarketplaceMode();
  const isMarketplaceHome = isHomeRoute && (isMarketplaceBrand || Boolean(tenant?.isMarketplaceRoot));
  const navCtx = { marketplace: isMarketplaceBrand, search: location.search };
  const navTo = (to: string) => resolveNavTo({ label: to, to }, navCtx);
  const hasTenantIdentity = tenant && !tenant.isMarketplaceRoot && (
    tenant.guestCommsBrandingMode === 'Neutral' || tenant.legalContactPack?.isCustomDomain ||
    !['atlas', 'marketplace', 'marketplace-root'].includes(tenant.slug)
  );
  const isMarketplaceShell = isMarketplaceBrand && !hasTenantIdentity &&
    (new URLSearchParams(location.search).get('brand') === 'atlastays' || isAtlastaysMarketplaceSurface());
  const shellBrandName = isMarketplaceShell ? MARKETPLACE_BRAND_BASELINE : brandName;
  const { booking } = useBooking();
  const { t, language, changeLanguage, availableLanguages, getLanguageName } = useTranslation();
  // BNB-091: Respect host's enabledLocales when configured on a direct website
  const hostEnabledLocales = tenant?.websiteLanguages?.enabledLocales;
  const displayedLanguages =
    hostEnabledLocales && hostEnabledLocales.length > 0
      ? availableLanguages.filter((l) =>
          hostEnabledLocales.some((hl) => hl.toLowerCase() === l.toLowerCase()),
        )
      : availableLanguages;
  const effectiveLanguages = displayedLanguages.length > 0 ? displayedLanguages : availableLanguages;
  // BNB-087: Custom extra website pages published by the host
  const customWebsitePages = !isMarketplaceShell && Array.isArray(tenant?.websitePages)
    ? tenant.websitePages
    : [];
  // BNB-115: Show /gift-certificates link only when host has online gift certificates enabled
  const giftCertificatesEnabled = useGiftCertificatesEnabled(slug, !isMarketplaceShell);

  const telLink = getTelLink();

  /* Saved count badge (TASK-1458) — updates on navigation + same-tab toggles */
  useEffect(() => {
    const syncSaved = () => setSavedCount(getFavoriteIds().length);
    syncSaved();
    window.addEventListener('storage', syncSaved);
    window.addEventListener('atlas-favorites-changed', syncSaved);
    return () => {
      window.removeEventListener('storage', syncSaved);
      window.removeEventListener('atlas-favorites-changed', syncSaved);
    };
  }, [location.pathname]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `nav-link whitespace-nowrap shrink-0 ${isActive ? 'font-semibold underline underline-offset-4' : ''}`;

  const closeMobile = () => {
    setIsMenuOpen(false);
  };

  /* =========================
     ✅ FINAL BOOK NOW HANDLER
  ========================= */
  const handleBookNow = () => {
    const propertyMatch =
      matchPath('/homes/:propertySlug/:unitSlug', location.pathname) ??
      matchPath('/homes/:roomNo', location.pathname) ??
      matchPath('/property_details/:id', location.pathname) ??
      matchPath('/properties/:id', location.pathname);
    const routeParams = propertyMatch?.params as
      | { unitSlug?: string; roomNo?: string; id?: string }
      | undefined;
    const propertyIdFromRoute =
      routeParams?.unitSlug ?? routeParams?.roomNo ?? routeParams?.id ?? null;
    const isPropertyDetailsRoute = Boolean(propertyMatch);
    const bookingTarget = isPropertyDetailsRoute ? 'booking-form' : 'search';
    const bookingSurface = isPropertyDetailsRoute ? 'property_details' : 'navbar';

    setCtaStatus(isPropertyDetailsRoute ? 'scrolling' : 'navigating');

    const bookingState = {
      propertyId: booking.propertyId ?? propertyIdFromRoute ?? undefined,
      checkIn: booking.checkIn ?? undefined,
      checkOut: booking.checkOut ?? undefined,
      guests: booking.guests,
      // TASK-3938: forward the guest-count breakdown so SearchAvailabilityWidget preserves it
      // instead of re-deriving a 60/40 adults/children split from the total.
      adults: booking.adults ?? undefined,
      children: booking.children ?? undefined,
      infants: booking.infants ?? undefined,
      pets: booking.pets ?? undefined,
    };

    const searchDestination = resolveNavTo(ctaNav, navCtx);
    const destination = isPropertyDetailsRoute ? `${location.pathname}#${bookingTarget}` : searchDestination;

    trackEvent(
      'cta_book_now_clicked',
      {
        source: 'header',
        target: bookingTarget,
        surface: bookingSurface,
        propertyId: bookingState.propertyId,
        checkIn: bookingState.checkIn,
        checkOut: bookingState.checkOut,
        guests: booking.guests,
      },
      { route: destination },
    );

    if (isPropertyDetailsRoute) {
      const bookingForm = document.getElementById('booking-form') ?? document.querySelector('[data-testid="guest-booking-form"]');
      if (bookingForm) {
        bookingForm.scrollIntoView({ behavior: 'smooth', block: 'start' });

        if (bookingForm instanceof HTMLElement) {
          const hadTabIndex = bookingForm.hasAttribute('tabindex');
          if (!hadTabIndex) bookingForm.setAttribute('tabindex', '-1');
          bookingForm.focus({ preventScroll: true });
          if (!hadTabIndex) bookingForm.removeAttribute('tabindex');
        }

        window.setTimeout(() => setCtaStatus('idle'), 1200);
        closeMobile();
        return;
      }
    }

    navigate(searchDestination, {
      state: { bookingPrefill: bookingState },
    });

    closeMobile();
  };

  useEffect(() => {
    setIsMenuOpen(false);
    setTripsMenuOpen(false);
    setAccountMenuOpen(false);
    setLangMenuOpen(false);
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    if (!isMenuOpen && !tripsMenuOpen && !accountMenuOpen && !langMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setIsMenuOpen(false);
      setTripsMenuOpen(false);
      setAccountMenuOpen(false);
      setLangMenuOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isMenuOpen, tripsMenuOpen, accountMenuOpen, langMenuOpen]);

  const visibleNavItems = primaryNav.filter((item) => !item.hidden && item.label !== 'Trips');

  useEffect(() => {
    setCtaStatus('idle');
  }, [location.pathname]);

  const checkoutMatch = matchPath('/book/:propertySlug/:unitSlug/details', location.pathname);
  const checkoutBackHref = checkoutMatch?.params?.propertySlug && checkoutMatch?.params?.unitSlug
    ? navTo(`/homes/${checkoutMatch.params.propertySlug}/${checkoutMatch.params.unitSlug}`)
    : navTo('/');

  const brandLinkNode = (
    <Link
      to={isMarketplaceBrand ? "/?brand=atlastays" : "/"}
      className="flex items-center justify-center sm:justify-start gap-2 min-h-[44px] min-w-[44px] navbar-brand-link"
      // TASK-8215: the accessible name must not depend on visible text — the logo's
      // alt is decorative ("") and .navbar-logo-text is display:none below 640px, so
      // without this the link's accessible name computes to "" on mobile (axe
      // link-name, WCAG 2.4.4/4.1.2). Derive from the resolved tenant brand name
      // (falls back to the marketplace baseline, never empty) rather than hardcoding
      // "Atlas" so white-label tenants get their own name here too.
      aria-label={`${shellBrandName || 'Atlas'} — home`}
    >
      {isMarketplaceShell ? (
        <span className="navbar-marketplace-wordmark">{MARKETPLACE_BRAND_BASELINE}</span>
      ) : showLogo && (
        <img
          src={logoSrc}
          // Wordmark logos visually spell out the brand name, so they carry the real alt
          // text; a plain icon logo sits next to the navbar-logo-text span below, which
          // already names the brand as real text — repeating it in alt is redundant
          // (axe "image-redundant-alt"), so that case is marked decorative instead.
          alt={isWordmarkLogo(logoSrc) ? brandName || t('r5.navbar.siteLogo') : ""}
          className={`navbar-logo${isWordmarkLogo(logoSrc) ? " navbar-logo--wordmark" : ""}${logoSrc.includes("atlas-homes-logo") ? " navbar-logo--stacked" : ""}`}
          loading="eager"
          decoding="async"
          width={isWordmarkLogo(logoSrc) ? 52 : 48}
          height={isWordmarkLogo(logoSrc) ? 48 : 48}
        />
      )}
      {/* Wordmark logos already include the brand name — hide duplicate text */}
      {!isMarketplaceShell && brandName && !isWordmarkLogo(logoSrc) ? (
        <span className="navbar-logo-text">{brandName}</span>
      ) : null}
    </Link>
  );

  // UX-GP-B2: Distraction-free 56px minimal checkout header on /book/.../details routes.
  // Preserves the existing brand logo untouched while suppressing marketing nav & exit search pills.
  if (isCheckoutRoute) {
    return (
      <header
        ref={headerRef}
        className="navbar-container navbar-container--checkout"
        id="navbar_container"
      >
        <div ref={topBarRef} className="navbar-topbar navbar-topbar--checkout" data-testid="navbar-topbar">
          <div className="navbar-checkout-bar" data-testid="checkout-minimal-header">
            <Link
              to={checkoutBackHref}
              className="navbar-checkout-back"
              data-testid="checkout-header-back"
              aria-label={t('r5.guestDetails.backToProperty')}
            >
              <span aria-hidden="true">←</span>
              <span>{t('common.back')}</span>
            </Link>
            <div className="navbar-checkout-brand">{brandLinkNode}</div>
            <div className="navbar-checkout-spacer" aria-hidden="true" />
          </div>
        </div>
      </header>
    );
  }

  return (
    <header
      ref={headerRef}
      className={`navbar-container${isTenantHome ? ' navbar-home' : ''}${isMenuOpen ? ' navbar-container--menu-open' : ''}`}
      id="navbar_container"
    >
      <div ref={topBarRef} className="navbar-topbar" data-testid="navbar-topbar">
      {/* Slim utility bar — Home v2 design §1: dark strip above main header */}
      <div className="util-bar" aria-hidden="false">
        <div className="util-bar-inner">
          <div className="util-bar-left">
            {showHostAcquisition ? (
              <>
                <Link to={navTo('/become-a-host')} data-testid="navbar-list-property">
                  {t('nav.listYourProperty')}
                </Link>
                <a
                  href={getAdminPortalLoginUrl()}
                  rel="noopener noreferrer"
                  data-testid="navbar-host-login"
                >
                  {t('nav.hostLogin')}
                </a>
              </>
            ) : null}
          </div>
          <div className="util-bar-right">
            {telLink && formatDisplayNumber() && <>
              <a className="util-bar-phone" href={telLink}>{formatDisplayNumber()}</a>
              <span className="util-bar-sep" aria-hidden="true" />
            </>}
            {/* TASK-4018: Language switcher — GUEST-134: honest picker shows only fully translated locales */}
            {LANGUAGE_SWITCHER_ENABLED && (
              <div className="relative">
                <button
                  type="button"
                  className="util-bar-locale lang-switcher"
                  onClick={() => setLangMenuOpen(!langMenuOpen)}
                  onBlur={() => window.setTimeout(() => setLangMenuOpen(false), 150)}
                  aria-label={
                    language === 'en'
                      ? `${language.toUpperCase()} - ${t('nav.changeLanguage')}`
                      : `${language.toUpperCase()} - ${t('nav.changeLanguage')} (Change language)`
                  }
                  aria-expanded={langMenuOpen}
                >
                  {language.toUpperCase()}
                </button>
                {langMenuOpen && (
                  <div
                    className="absolute right-0 top-full z-50 mt-1 min-w-[8rem] rounded-lg border border-border-subtle bg-bg-surface shadow-lg"
                    role="menu"
                  >
                    {effectiveLanguages.map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        role="menuitem"
                        className={`block w-full text-left px-4 py-2 text-sm ${
                          language === lang
                            ? 'bg-brand-primary/10 font-semibold text-brand-primary'
                            : 'text-text-primary hover:bg-bg-muted'
                        }`}
                        onClick={() => {
                          changeLanguage(lang);
                          setLangMenuOpen(false);
                        }}
                      >
                        {getLanguageName(lang)}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="navbar-main">

        {/* LEFT - Logo and Mobile Menu Button */}
        <div className="flex items-center justify-between w-full min-w-0 lg:w-auto lg:shrink-0">
          {brandLinkNode}

          {/* DESIGN-026 / GUEST-152 / GUEST-187: persistent mobile search pill on inner pages only —
              homepages render ONE search bar in the hero and checkout routes (/book/...) stay
              distraction-free without an exit search bar. */}
          {!isTenantHome && !isCheckoutRoute && location.pathname !== '/' && location.pathname !== '' && <MobileSearchPill />}

          {/* Mobile Menu Button - Only visible on mobile */}
          <div className="lg:hidden shrink-0">
            <button
              type="button"
              className={`mobile-menu-button ${isMenuOpen ? 'open' : ''}`}
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              aria-label={t('nav.toggleNavigation')}
              aria-expanded={isMenuOpen}
              aria-controls="mobile-menu-panel"
            >
              <span className="sr-only">{t('nav.toggleNavigation')}</span>
              <span className="hamburger-bar" aria-hidden />
              <span className="hamburger-bar" aria-hidden />
              <span className="hamburger-bar" aria-hidden />
            </button>
          </div>
        </div>

        {/* CENTER - Desktop Navigation: Stays | Hyderabad | Trips | Help */}
        <div className="hidden lg:flex items-center flex-1 min-w-0 justify-center">
          {/* GUEST-189: omit redundant desktop header search pill on marketplace homepage where AirbnbSearchBar is the sole primary search bar */}
          {!isCheckoutRoute && !isMarketplaceHome && (
            <Link
              to={isMarketplaceBrand ? "/search?brand=atlastays" : "/search"}
              className="navbar-search-pill"
              data-testid="navbar-search-pill"
            >
              <span className="navbar-search-pill__label">{t('nav.whereTo')}</span>
              <span className="navbar-search-pill__hint">{t('nav.searchStays')}</span>
            </Link>
          )}
        </div>

        <div className="hidden lg:flex items-center">
          <div className="navbar-center flex gap-4 xl:gap-6">
            {visibleNavItems.map((item) => (
              <NavLink
                key={item.label}
                to={resolveNavTo(item, { marketplace: isMarketplaceBrand, search: location.search })}
                className={navLinkClass}
              >
                {item.label}
              </NavLink>
            ))}
            {customWebsitePages.map((pg) => (
              <NavLink
                key={`custom-page-${pg.slug}`}
                to={`/p/${encodeURIComponent(pg.slug)}`}
                className={navLinkClass}
                data-testid={`navbar-custom-page-${pg.slug}`}
              >
                {pg.title}
              </NavLink>
            ))}
            {giftCertificatesEnabled && (
              <NavLink
                to={navTo('/gift-certificates')}
                className={navLinkClass}
                data-testid="navbar-gift-certificates-link"
              >
                {t('nav.giftCertificates')}
              </NavLink>
            )}
            <div className="relative">
              <button
                type="button"
                className="nav-link whitespace-nowrap shrink-0"
                aria-expanded={tripsMenuOpen}
                aria-haspopup="true"
                data-testid="navbar-trips-menu"
                onClick={() => setTripsMenuOpen((o) => !o)}
                onBlur={() => window.setTimeout(() => setTripsMenuOpen(false), 150)}
              >
                {t('nav.trips')} ▾
              </button>
              {tripsMenuOpen && (
                <div
                  className="absolute left-0 top-full z-50 mt-2 min-w-[11rem] rounded-lg border border-border-subtle bg-bg-surface py-2 shadow-lg"
                  role="menu"
                >
                  {tripsMenuNav.map((item) => (
                    <Link
                      key={item.to}
                      to={resolveNavTo(item, navCtx)}
                      role="menuitem"
                      className="flex min-h-11 items-center px-4 py-2 text-sm text-text-primary hover:bg-brand-primary/10"
                      onClick={() => setTripsMenuOpen(false)}
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT - Desktop: Saved badge + account menu + Book Now (DESIGN-009) */}
        <div className="navbar-right hidden lg:flex items-center gap-4">
          <NavLink
            to={navTo('/favorites')}
            className={navLinkClass}
            data-testid="navbar-saved-link"
          >
            <span className="inline-flex items-center gap-1.5">
              {t('nav.saved')}
              {savedCount > 0 ? (
                <span
                  className="inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-cta-primary px-1 text-[10px] font-bold leading-none text-[var(--text-on-cta)]"
                  data-testid="navbar-saved-count"
                  aria-label={t('r5.navbar.savedListingsCount', { count: savedCount })}
                >
                  {savedCount > 99 ? '99+' : savedCount}
                </span>
              ) : null}
            </span>
          </NavLink>

          <div className="relative">
            <button
              type="button"
              className="navbar-account-avatar"
              aria-expanded={accountMenuOpen}
              aria-haspopup="true"
              aria-label={t('nav.accountMenu')}
              data-testid="navbar-account-menu-trigger"
              onClick={() => setAccountMenuOpen((o) => !o)}
              onBlur={() => window.setTimeout(() => setAccountMenuOpen(false), 150)}
            >
              <span aria-hidden="true">☺</span>
            </button>
            {accountMenuOpen && (
              <div
                className="absolute right-0 top-full z-50 mt-2 min-w-[12rem] rounded-lg border border-border-subtle bg-bg-surface py-2 shadow-lg"
                role="menu"
                data-testid="navbar-account-menu"
              >
                {tripsMenuNav.map((item) => (
                  <Link
                    key={item.to}
                    to={resolveNavTo(item, navCtx)}
                    role="menuitem"
                    className="flex min-h-11 items-center px-4 py-2 text-sm text-text-primary hover:bg-brand-primary/10"
                    onClick={() => setAccountMenuOpen(false)}
                  >
                    {item.label}
                  </Link>
                ))}
                <Link
                  to={navTo('/favorites')}
                  role="menuitem"
                  className="flex min-h-11 items-center px-4 py-2 text-sm text-text-primary hover:bg-brand-primary/10"
                  onClick={() => setAccountMenuOpen(false)}
                >
                  {t('nav.wishlists')}
                </Link>
                <Link
                  to={navTo('/contact')}
                  role="menuitem"
                  className="flex min-h-11 items-center px-4 py-2 text-sm text-text-primary hover:bg-brand-primary/10"
                  onClick={() => setAccountMenuOpen(false)}
                >
                  {t('nav.help')}
                </Link>
              </div>
            )}
          </div>

          <button
            type="button"
            className="book-now"
            onClick={handleBookNow}
            aria-busy={ctaStatus === 'navigating'}
            data-state={ctaStatus}
            data-testid="navbar-book-now"
          >
            {language === 'en' ? ctaNav.label : t('bookingWidget.book')}
          </button>
          {ctaStatus !== 'idle' && (
            <span className="book-now-status" role="status" aria-live="polite">
              {ctaStatus === 'navigating'
                ? t('nav.openingReservation')
                : t('nav.bringingBookingForm')}
            </span>
          )}
        </div>
      </div>
      </div>

      {/* MOBILE MENU */}
      {isMenuOpen && (
        <div
          className="mobile-menu lg:hidden open"
          id="mobile-menu-panel"
          role="region"
          aria-label={t('r5.navbar.mobileNavigation')}
        >
          {/* TASK-7088: each destination once. Help comes from primaryNav (visibleNavItems);
              Search stays / My bookings / Recently viewed / My profile come from tripsMenuNav
              under a single Account group. Do not re-render tripsMenuNav or a second Help link. */}
          {visibleNavItems.map((item) => (
            <NavLink
              key={item.label}
              onClick={closeMobile}
              to={resolveNavTo(item, { marketplace: isMarketplaceBrand, search: location.search })}
              className="block py-2"
            >
              {item.label}
            </NavLink>
          ))}
          {customWebsitePages.map((pg) => (
            <NavLink
              key={`mobile-custom-page-${pg.slug}`}
              onClick={closeMobile}
              to={`/p/${encodeURIComponent(pg.slug)}`}
              className="block py-2"
              data-testid={`mobile-custom-page-${pg.slug}`}
            >
              {pg.title}
            </NavLink>
          ))}
          {giftCertificatesEnabled && (
            <NavLink
              onClick={closeMobile}
              to={navTo('/gift-certificates')}
              className="block py-2"
              data-testid="mobile-gift-certificates-link"
            >
              {t('nav.giftCertificates')}
            </NavLink>
          )}

          {/* MOBILE ACTIONS — account links grouped (DESIGN-009 / TASK-7088) */}
          <div className="mt-2 flex flex-col gap-3">
            {LANGUAGE_SWITCHER_ENABLED && (
              <div className="flex items-center justify-between gap-2 py-1" data-testid="mobile-lang-switcher">
                <label htmlFor="mobile-navbar-lang-select" className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                  {t('common.language')}
                </label>
                <select
                  id="mobile-navbar-lang-select"
                  value={language}
                  onChange={(e) => {
                    changeLanguage(e.target.value as typeof language);
                    closeMobile();
                  }}
                  aria-label={t('nav.selectLanguage')}
                  className="min-h-11 rounded-lg border border-border-subtle bg-bg-surface px-3 py-1.5 text-base font-medium text-text-primary"
                >
                  {effectiveLanguages.map((lang) => (
                    <option key={lang} value={lang}>
                      {getLanguageName(lang)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            <p className="py-1 text-xs font-semibold uppercase tracking-wide text-text-muted">{t('nav.account')}</p>
            {tripsMenuNav.map((item) => (
              <NavLink
                key={item.to}
                onClick={closeMobile}
                to={resolveNavTo(item, navCtx)}
                className="block py-2 pl-2 font-semibold"
                data-testid={item.to === '/search' ? 'navbar-search-pill-mobile' : undefined}
              >
                {item.label}
              </NavLink>
            ))}
            <NavLink
              to={navTo('/favorites')}
              onClick={closeMobile}
              className="block py-2 pl-2 font-semibold"
              data-testid="navbar-saved-link-mobile"
            >
              {t('nav.saved')}
              {savedCount > 0 ? (
                <span className="ml-2 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-cta-primary px-1 text-[10px] font-bold text-[var(--text-on-cta)]">
                  {savedCount > 99 ? '99+' : savedCount}
                </span>
              ) : null}
            </NavLink>

            <button
              type="button"
              className="book-now text-center"
              onClick={handleBookNow}
              aria-busy={ctaStatus === 'navigating'}
              data-state={ctaStatus}
            >
              {language === 'en' ? ctaNav.label : t('bookingWidget.book')}
            </button>

            {ctaStatus !== 'idle' && (
              <span className="book-now-status" role="status" aria-live="polite">
                {ctaStatus === 'navigating'
                  ? t('nav.openingReservation')
                  : t('nav.bringingBookingForm')}
              </span>
            )}

          </div>
        </div>
      )}
    </header>
  );
};

export default Navbar;
