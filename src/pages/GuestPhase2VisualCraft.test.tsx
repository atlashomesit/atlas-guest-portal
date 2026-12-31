import fs from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Navbar from '@/components/commonComponents/navbar/Navbar';
import SupportWidgetTrigger from '@/components/support-drawer/SupportWidgetTrigger';
import PropertyMobileStickyBar from '@/components/property/PropertyMobileStickyBar';
import SkeletonCard from '@/components/apartments/SkeletonCard';
import { LoadingState } from '@/components/LoadingState';
import { PrivatePromoAndBlendedStayCard } from '@/components/availability/PrivatePromoAndBlendedStayCard';
import { BookingProvider } from '@/contexts/BookingContext';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { _setTenantContextForTests, type TenantInfo } from '@/tenant/tenantContext';
import { _resetTenantResolutionForTests } from '@/tenant/tenantResolver';

vi.mock('@/utils/analytics', () => ({ trackEvent: vi.fn() }));
vi.mock('@/hooks/useBookingContentVisible', () => ({
  useBookingContentVisible: () => false,
}));

const readRepo = (relPath: string) =>
  fs.readFileSync(path.resolve(__dirname, '../..', relPath), 'utf8');

// The phone Reserve bar is solid since guest PR #1091 (30-12-2026): the page must not show through it.
const SOLID_STICKY_BAR = /\.pp-m-sticky\s*\{[^}]*background-color:\s*#f{6};[^}]*[^-]backdrop-filter:\s*none;/;

describe('Phase 2 Visual Craft — UX-MKT-B1, UX-GP-B1, UX-GP-B2 & Performance Polish', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
  });

  afterEach(() => {
    cleanup();
    _resetTenantResolutionForTests();
    _setTenantContextForTests(null);
  });

  it('UX-MKT-B1: preloads Cormorant Garamond italic and renders calm ivory editorial boot shell', () => {
    const html = readRepo('index.html');
    expect(html).toContain('href="/fonts/cormorant-garamond-latin-wght-italic.woff2"');
    expect(html).toContain('grid-template-columns: 1fr 1.1fr');
    expect(html).toContain('background: var(--boot-ivory)');
    expect(html).not.toContain('linear-gradient(145deg, #fde0c8');
  });

  it('UX-MKT-B1: fixes 360px hero date truncation, removes dead vertical space under guests, and masks horizontal category pill strips', () => {
    const firstGlanceCss = readRepo('src/components/homepage_components/home-first-glance.css');
    expect(firstGlanceCss).toContain('overflow:visible;text-overflow:clip');
    expect(firstGlanceCss).toContain('font-variant-numeric:tabular-nums');
    expect(firstGlanceCss).toContain('padding:11px 20px');

    const marketCss = readRepo('src/pages/marketplace-homepage.css');
    expect(marketCss).toContain('mask-image: linear-gradient(to right');
    expect(marketCss).toContain('-webkit-mask-image: linear-gradient(to right');
  });

  it('UX-MKT-B1: compacts floating Chat with us launcher on mobile while keeping >=44px hit area and full accessible label', () => {
    render(<SupportWidgetTrigger bottomSpacing="1rem" onOpen={() => {}} />);
    const trigger = screen.getByTestId('support-widget-trigger');
    expect(trigger.className).toContain('min-h-[44px]');
    expect(trigger.className).toContain('px-3');
    expect(trigger.className).toContain('md:px-4');
    // Secondary helper text is visually compact on mobile (sr-only md:not-sr-only)
    expect(trigger.innerHTML).toContain('sr-only md:not-sr-only');
  });

  it('UX-GP-B1: formats mobile sticky Reserve bar price with space before / night on a solid bar + tabular-nums', () => {
    render(
      <PropertyMobileStickyBar
        bookable
        nightlyFallback={7272}
        nightlyIsSynthetic={false}
        summary={null}
        onReserveClick={() => {}}
      />,
    );
    const bar = screen.getByTestId('mobile-reserve-bar');
    expect(bar.textContent).toContain('₹7,272 / night');
    expect(bar.textContent).not.toContain('₹7,272/ night');

    const stickyCss = readRepo('src/components/property/PropertyMobileStickyBar.css');
    expect(stickyCss).toMatch(SOLID_STICKY_BAR);
    expect(stickyCss).toContain('font-variant-numeric: tabular-nums');
  });

  it('UX-GP-B1: compresses mobile listing header above hero photo, removes orphaned photos count above booking card, and widens offer-code input', () => {
    for (const rel of [
      'src/components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.css',
      'src/themes/heritage/PropertyDetails.css',
    ]) {
      const css = readRepo(rel);
      expect(css).toMatch(/@media\s*\(max-width:\s*767px\)[\s\S]*?\.pp-eyebrow\s*\{\s*display:\s*none;/);
      expect(css).toMatch(SOLID_STICKY_BAR);
    }

    const classicDetails = readRepo('src/components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.tsx');
    expect(classicDetails).not.toContain("t('propertyDetails.photosCountMany'");
    const heritageDetails = readRepo('src/themes/heritage/PropertyDetails.tsx');
    expect(heritageDetails).not.toContain("<span>{galleryUrls.length} photo");

    render(<PrivatePromoAndBlendedStayCard listingId={7} />);
    const input = screen.getByLabelText('Private offer voucher code');
    expect(input.className).toContain('w-full');
    expect(input.parentElement?.className).not.toContain('sm:flex-row');
  });

  it('UX-GP-B2: renders calm 56px minimal checkout header on /book/.../details preserving existing brand logo untouched', () => {
    _setTenantContextForTests({
      slug: 'atlas',
      name: 'Atlas Homes',
      logoUrl: '/images/atlas-homes-logo.png',
    } as TenantInfo);

    render(
      <MemoryRouter initialEntries={['/book/atlas301/5/details']}>
        <CurrencyProvider>
          <BookingProvider>
            <Navbar />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    const minimalHeader = screen.getByTestId('checkout-minimal-header');
    expect(minimalHeader).toBeInTheDocument();
    expect(screen.getByTestId('checkout-header-back')).toHaveAttribute('href', '/homes/atlas301/5');

    // Existing brand logo preserved untouched inside centered checkout header
    const logoImg = minimalHeader.querySelector('img.navbar-logo') as HTMLImageElement | null;
    expect(logoImg).not.toBeNull();
    expect(logoImg?.src).toContain('atlas-homes-logo.png');

    // Marketing nav, utility bar, search pills, and mobile hamburger suppressed on checkout
    expect(screen.queryByTestId('mobile-search-pill')).toBeNull();
    expect(screen.queryByTestId('navbar-search-pill')).toBeNull();
    expect(screen.queryByTestId('navbar-book-now')).toBeNull();
    expect(screen.queryByRole('button', { name: /toggle navigation/i })).toBeNull();
  });

  it('UX-GP-B2: removes clashing emerald/mint focus halo on checkout modal CTA and keeps modal scrims strictly above CookieConsentBanner (z=60)', () => {
    const guestDetailsSrc = readRepo('src/pages/booking/GuestDetailsPage.tsx');
    expect(guestDetailsSrc).toMatch(/\.gd-modal-cta:focus-visible\s*\{[^}]*box-shadow:\s*none;/);
    expect(guestDetailsSrc).toMatch(/\.gd-modal-shade\s*\{[^}]*z-index:\s*100;/);

    const baseCss = readRepo('src/styles/themes/base.css');
    expect(baseCss).toMatch(/--z-modal-scrim:\s*90;/);

    const marketSrc = readRepo('src/pages/MarketplaceHomepage.tsx');
    expect(marketSrc).toContain('z-[var(--z-modal-scrim,90)]');
  });

  it('Performance polish: uses GPU directional .atlas-shimmer skeletons with motion-reduce:animate-none and zero raw animate-pulse', () => {
    const { container: cardContainer } = render(<SkeletonCard />);
    expect(cardContainer.innerHTML).toContain('atlas-shimmer');
    expect(cardContainer.innerHTML).toContain('motion-reduce:animate-none');
    expect(cardContainer.innerHTML).not.toContain('animate-pulse');

    const { container: loadingContainer } = render(<LoadingState kind="skeleton-card" count={2} />);
    expect(loadingContainer.innerHTML).toContain('atlas-shimmer');
    expect(loadingContainer.innerHTML).toContain('motion-reduce:animate-none');
    expect(loadingContainer.innerHTML).not.toContain('animate-pulse');
  });
});
