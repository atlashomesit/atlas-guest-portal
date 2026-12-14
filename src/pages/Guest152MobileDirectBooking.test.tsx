import fs from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import Navbar from '@/components/commonComponents/navbar/Navbar';
import CookieConsentBanner from '@/components/CookieConsentBanner';
import { COOKIE_BAR_OFFSET_VAR } from '@/components/property/propertyHelpEvents';
import { resetCookieConsent } from '@/utils/cookieConsent';
import { BookingProvider } from '@/contexts/BookingContext';
import { CurrencyProvider } from '@/contexts/CurrencyContext';

const marketplaceCss = fs.readFileSync(path.resolve(__dirname, 'marketplace-homepage.css'), 'utf8');
const propertyDetailsSrc = fs.readFileSync(
  path.resolve(__dirname, '../components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.tsx'),
  'utf8',
);

vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({ slug: 'marketplace-root', isMarketplaceRoot: true, name: 'Atlastays' }),
}));

vi.mock('@/tenant/tenantResolver', async () => {
  const actual = await vi.importActual<typeof import('@/tenant/tenantResolver')>('@/tenant/tenantResolver');
  return {
    ...actual,
    isMarketplaceMode: () => true,
    isAtlastaysMarketplaceSurface: () => true,
  };
});

describe('GUEST-152: Mobile direct booking UX (375x812 & 393x852)', () => {
  beforeEach(() => {
    resetCookieConsent();
    window.sessionStorage.clear();
    document.documentElement.style.removeProperty(COOKIE_BAR_OFFSET_VAR);
  });

  it('omits Navbar MobileSearchPill on the marketplace homepage so only ONE search pill renders above the fold', () => {
    render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <CurrencyProvider>
          <BookingProvider>
            <Navbar />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('mobile-search-pill')).toBeNull();
  });

  it('renders Navbar MobileSearchPill on inner pages like /homes/atlas101/1', () => {
    render(
      <MemoryRouter initialEntries={['/homes/atlas101/1']}>
        <CurrencyProvider>
          <BookingProvider>
            <Navbar />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );
    expect(screen.getByTestId('mobile-search-pill')).toBeInTheDocument();
  });

  it('collapses secondary filter/map/sort/save-search chrome on mobile <768px until Filters chip is opened', () => {
    expect(marketplaceCss).toContain('.marketplace-mobile-hide-chrome { display: none; }');
    expect(marketplaceCss).toContain('.marketplace-save-search-row { display: none; }');
    expect(marketplaceCss).toContain('[data-testid="marketplace-map-toggle"]');
  });

  it('renders slim single-row mobile DPDP cookie banner publishing --atlas-cookie-bar-h and clearing it on dismiss', () => {
    render(
      <MemoryRouter>
        <CookieConsentBanner />
      </MemoryRouter>,
    );

    const dialog = screen.getByTestId('cookie-consent-banner');
    expect(dialog.querySelector('[data-mobile-slim="true"]')).not.toBeNull();
    expect(document.documentElement.style.getPropertyValue(COOKIE_BAR_OFFSET_VAR)).not.toBe('');
    expect(document.documentElement.style.getPropertyValue(COOKIE_BAR_OFFSET_VAR)).not.toBe('0px');

    fireEvent.click(screen.getByTestId('cookie-consent-dismiss'));
    expect(document.documentElement.style.getPropertyValue(COOKIE_BAR_OFFSET_VAR)).toBe('0px');
  });

  it('lifts Ask the host above both sticky Reserve bar and cookie bar, and places mobile stay/price summary directly below hero gallery', () => {
    expect(propertyDetailsSrc).toContain('data-testid="mobile-top-stay-price-summary"');
    expect(propertyDetailsSrc).toMatch(/Your stay &amp; price breakdown|t\('propertyDetails\.yourStayPriceBreakdown'\)/);
    const galleryIdx = propertyDetailsSrc.indexOf('data-testid="property-photo-gallery"');
    const summaryIdx = propertyDetailsSrc.indexOf('data-testid="mobile-top-stay-price-summary"');
    const locationIdx = propertyDetailsSrc.indexOf('pp-v2-location');
    expect(galleryIdx).toBeGreaterThan(-1);
    expect(summaryIdx).toBeGreaterThan(galleryIdx);
    expect(summaryIdx).toBeLessThan(locationIdx);
    expect(propertyDetailsSrc).toContain('var(--atlas-cookie-bar-h, 0px)');
  });
});
