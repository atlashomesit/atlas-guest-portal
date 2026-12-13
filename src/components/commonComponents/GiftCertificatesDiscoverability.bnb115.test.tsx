import { settle } from '@/test/settle';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { BookingProvider } from '@/contexts/BookingContext';
import Navbar from './navbar/Navbar';
import Footer from './footer/Footer';
import { onRequestGet as sitemapOnRequestGet } from '../../../functions/sitemap.xml';
import { _resetTenantSlugCacheForTests } from '../../../functions/_lib/tenantSlug';
import { clearGiftCertificateConfigCache } from '@/utils/giftCertificateConfig';

vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({
    slug: 'misty-hills',
    name: 'Misty Hills B&B',
    isMarketplaceRoot: false,
    onlinePaymentsEnabled: true,
    paymentProvider: 'RAZORPAY',
  }),
}));

vi.mock('@/tenant/tenantResolver', () => ({
  getTenantSlug: () => 'misty-hills',
  isMarketplaceMode: () => false,
  isAtlastaysMarketplaceSurface: () => false,
  isMarketplaceHostname: () => false,
}));

describe('BNB-115: /gift-certificates discoverability in Navbar, Footer, and sitemap.xml', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    _resetTenantSlugCacheForTests();
    clearGiftCertificateConfigCache();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows Gift Certificates link in Navbar and Footer and includes /gift-certificates in sitemap.xml when enabled', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/gift-certificates/config')) {
        return new Response(
          JSON.stringify({ tenantSlug: 'misty-hills', onlinePurchaseEnabled: true, allowedAmounts: [2000, 5000] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/tenants/from-domain')) {
        return new Response(JSON.stringify({ tenantSlug: 'misty-hills' }), { status: 200 });
      }
      if (url.includes('/listings/public')) {
        return new Response(JSON.stringify([{ id: 101, name: 'Garden Room', status: 'Active' }]), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter>
        <BookingProvider>
          <Navbar />
          <Footer />
        </BookingProvider>
      </MemoryRouter>,
    );

    await settle();
      const navLink = screen.getByTestId('navbar-gift-certificates-link');
      expect(navLink).toHaveAttribute('href', '/gift-certificates');
      const footerLink = screen.getByTestId('footer-gift-certificates-link');
      expect(footerLink).toHaveAttribute('href', '/gift-certificates');
    ;

    const sitemapResp = await sitemapOnRequestGet({
      request: new Request('https://misty-hills.atlastays.com/sitemap.xml'),
      env: { ATLAS_API_BASE_URL: 'https://api.atlaspms.in' },
    });
    const xml = await sitemapResp.text();
    expect(xml).toContain('<loc>https://misty-hills.atlastays.com/gift-certificates</loc>');
  });

  it('omits /gift-certificates from Navbar, Footer, and sitemap.xml when disabled for tenant', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/gift-certificates/config')) {
        return new Response(
          JSON.stringify({ tenantSlug: 'misty-hills', onlinePurchaseEnabled: false }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/tenants/from-domain')) {
        return new Response(JSON.stringify({ tenantSlug: 'misty-hills' }), { status: 200 });
      }
      if (url.includes('/listings/public')) {
        return new Response(JSON.stringify([{ id: 101, name: 'Garden Room', status: 'Active' }]), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    });

    render(
      <MemoryRouter>
        <BookingProvider>
          <Navbar />
          <Footer />
        </BookingProvider>
      </MemoryRouter>,
    );

    await settle();
      expect(fetchMock).toHaveBeenCalled();
    ;
    expect(screen.queryByTestId('navbar-gift-certificates-link')).not.toBeInTheDocument();
    expect(screen.queryByTestId('footer-gift-certificates-link')).not.toBeInTheDocument();

    const sitemapResp = await sitemapOnRequestGet({
      request: new Request('https://misty-hills.atlastays.com/sitemap.xml'),
      env: { ATLAS_API_BASE_URL: 'https://api.atlaspms.in' },
    });
    const xml = await sitemapResp.text();
    expect(xml).not.toContain('/gift-certificates');
  });
});
