/**
 * TASK-7428 (Done-when #4) over TASK-4161: the merchant-of-record footer disclosure on custom
 * domains is two separate claims. "Booking engine by Atlas PMS" is true for every white-label
 * tenant and stays unconditional. "Payments secured by Razorpay" describes how the guest's money
 * moves and must not render on a tenant where no payment is taken on the site at all
 * (tenants 45 `staybycf` / 55 `millionairesmansion`: paymentProvider null, bookingMode WHATSAPP).
 */

import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import type { TenantInfo } from '@/tenant/tenantContext';

const tenantCtxMock = vi.hoisted(() => ({ getTenantContext: vi.fn() }));
vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: (...args: unknown[]) => tenantCtxMock.getTenantContext(...args),
}));

const customDomainTenant = (over: Partial<TenantInfo>): TenantInfo => ({
  name: 'Sunrise Villas',
  slug: 'sunrise-villas',
  legalContactPack: {
    legalName: 'Sunrise Villas Hospitality Pvt Ltd',
    displayName: 'Sunrise Villas',
    contactEmail: 'grievance@sunrisevillas.com',
    showAtlasFooterCredit: false,
    isCustomDomain: true,
  },
  ...over,
});

const renderFooter = async () => {
  const { default: Footer } = await import('./Footer');
  return render(
    <MemoryRouter>
      <Footer />
    </MemoryRouter>,
  );
};

describe('TASK-7428: MOR footer disclosure is gated by half', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('online tenant: renders BOTH the booking-engine and the Razorpay payment credit', async () => {
    tenantCtxMock.getTenantContext.mockReturnValue(
      customDomainTenant({ paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' }),
    );

    await renderFooter();

    const disclosure = screen.getByTestId('mor-disclosure');
    expect(disclosure.textContent).toContain('Booking engine by');
    expect(disclosure.textContent).toContain('Atlas PMS');
    expect(disclosure.textContent).toContain('Razorpay');
  });

  it('no-provider tenant: keeps the Atlas PMS credit, drops the Razorpay payment credit', async () => {
    tenantCtxMock.getTenantContext.mockReturnValue(
      customDomainTenant({ paymentProvider: undefined, bookingMode: 'WHATSAPP' }),
    );

    await renderFooter();

    const disclosure = screen.getByTestId('mor-disclosure');
    // TASK-4161 compliance copy survives — this half is not payment-rail dependent.
    expect(disclosure.textContent).toContain('Booking engine by');
    expect(disclosure.textContent).toContain('Atlas PMS');
    expect(disclosure.textContent).toContain('Sunrise Villas Hospitality Pvt Ltd');
    // The payment-rail half must be gone.
    expect(disclosure.textContent).not.toContain('Razorpay');
    expect(disclosure.textContent).not.toContain('Payments secured by');
  });

  it('TASK-7822: footer logo reserves a 96×96 box (width/height attributes)', async () => {
    tenantCtxMock.getTenantContext.mockReturnValue(
      customDomainTenant({ paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' }),
    );

    await renderFooter();

    const logo = screen.getByTestId('footer-brand-logo');
    expect(logo).toHaveAttribute('width', '96');
    expect(logo).toHaveAttribute('height', '96');
  });

  it('no-provider tenant: no Razorpay copy anywhere in the footer', async () => {
    tenantCtxMock.getTenantContext.mockReturnValue(
      customDomainTenant({ paymentProvider: undefined, bookingMode: 'WHATSAPP' }),
    );

    const { container } = await renderFooter();

    expect(container.textContent).not.toMatch(/razorpay/i);
  });

  it('TASK-10300106: UPI_QR-only tenant drops the Razorpay payment credit from MOR disclosure', async () => {
    tenantCtxMock.getTenantContext.mockReturnValue(
      customDomainTenant({ paymentProvider: 'UPI_QR', bookingMode: 'ONLINE' }),
    );

    const { container } = await renderFooter();

    const disclosure = screen.getByTestId('mor-disclosure');
    expect(disclosure.textContent).toContain('Atlas PMS');
    expect(container.textContent).not.toMatch(/razorpay/i);
  });

  it('TASK-10298995: footer legal disclaimer and terms/privacy/contact links point to valid routes', async () => {
    tenantCtxMock.getTenantContext.mockReturnValue(
      customDomainTenant({ paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' }),
    );

    await renderFooter();

    const disclaimer = screen.getByTestId('footer-legal-disclaimer');
    expect(disclaimer).toBeInTheDocument();
    expect(disclaimer).toHaveTextContent(/Terms & Conditions/);
    expect(disclaimer).toHaveTextContent(/Privacy Policy/);

    const termsLinks = screen.getAllByRole('link', { name: /Terms/i });
    expect(termsLinks.some((l) => l.getAttribute('href') === '/terms')).toBe(true);

    const privacyLinks = screen.getAllByRole('link', { name: /Privacy/i });
    expect(privacyLinks.some((l) => l.getAttribute('href') === '/privacy')).toBe(true);

    const contactLinks = screen.getAllByRole('link', { name: /Contact/i });
    expect(contactLinks.some((l) => l.getAttribute('href') === '/contact')).toBe(true);
  });

  it('TASK-10299142: marketplace footer Stays link targets the grid anchor and keeps the active search dates', async () => {
    tenantCtxMock.getTenantContext.mockReturnValue(
      customDomainTenant({ paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' }),
    );
    const { default: Footer } = await import('./Footer');
    render(
      <MemoryRouter initialEntries={['/search?brand=atlastays&checkIn=2026-11-05&checkOut=2026-11-07&guests=2']}>
        <Footer />
      </MemoryRouter>,
    );
    const stays = screen.getAllByRole('link', { name: /^Stays$/i });
    expect(stays.length).toBeGreaterThan(0);
    for (const link of stays) {
      expect(link.getAttribute('href')).toBe(
        '/?brand=atlastays&checkIn=2026-11-05&checkOut=2026-11-07&guests=2#our-homes',
      );
    }
  });

  it('TASK-10299142: tenant storefront footer Stays link is unchanged', async () => {
    tenantCtxMock.getTenantContext.mockReturnValue(
      customDomainTenant({ paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' }),
    );
    await renderFooter();
    const stays = screen.getAllByRole('link', { name: /^Stays$/i });
    expect(stays.every((l) => l.getAttribute('href') === '/#our-homes')).toBe(true);
  });

  it('TASK-1040483: marketplace footer preserves brand=atlastays on every internal link (Sitemap, More, Help, bottom legal, disclaimer)', async () => {
    tenantCtxMock.getTenantContext.mockReturnValue(
      customDomainTenant({ paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' }),
    );
    const { default: Footer } = await import('./Footer');
    const { container } = render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <Footer />
      </MemoryRouter>,
    );

    const internalLinks = Array.from(container.querySelectorAll('a[href]')).filter((a) => {
      const href = a.getAttribute('href') ?? '';
      return href.startsWith('/');
    });
    expect(internalLinks.length).toBeGreaterThanOrEqual(15);

    const missingBrand = internalLinks
      .map((a) => a.getAttribute('href') ?? '')
      .filter((href) => !href.includes('brand=atlastays'));
    expect(missingBrand).toEqual([]);

    expect(screen.getByRole('link', { name: /^Sitemap$/i })).toHaveAttribute('href', '/sitemap?brand=atlastays');
    expect(screen.getByRole('link', { name: /^Gallery$/i })).toHaveAttribute('href', '/gallery?brand=atlastays');
    expect(screen.getByRole('link', { name: /^Amenities$/i })).toHaveAttribute('href', '/amenities?brand=atlastays');
    expect(screen.getByRole('link', { name: /^About Us$/i })).toHaveAttribute('href', '/about?brand=atlastays');
    expect(screen.getByRole('link', { name: /^Articles$/i })).toHaveAttribute('href', '/blog?brand=atlastays');
    expect(screen.getByRole('link', { name: /^Offers$/i })).toHaveAttribute('href', '/offers?brand=atlastays');
    expect(screen.getByRole('link', { name: /^FAQs$/i })).toHaveAttribute('href', '/faq?brand=atlastays');
    for (const link of screen.getAllByRole('link', { name: /Policies|Terms|Privacy|Contact/i })) {
      expect(link.getAttribute('href')).toContain('brand=atlastays');
    }
  });

  it('atlastays.com marketplace footer renders primary 7032431991 first and secondary 7032493290 second, while white-label footer keeps host phone only', async () => {
    tenantCtxMock.getTenantContext.mockReturnValue(
      customDomainTenant({
        isMarketplaceRoot: false,
        legalContactPack: {
          legalName: 'Sunrise Villas Hospitality Pvt Ltd',
          displayName: 'Sunrise Villas',
          contactEmail: 'grievance@sunrisevillas.com',
          contactPhone: '+919876543210',
          showAtlasFooterCredit: false,
          isCustomDomain: true,
        },
      }),
    );

    const { default: Footer } = await import('./Footer');
    const market = render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <Footer />
      </MemoryRouter>,
    );
    const marketText = market.container.textContent ?? '';
    expect(marketText).toContain('+91-7032431991');
    expect(marketText).toContain('+91-7032493290');
    expect(marketText.indexOf('7032431991')).toBeLessThan(marketText.indexOf('7032493290'));
    expect(market.container.innerHTML).toContain('tel:+917032431991');
    expect(market.container.innerHTML).toContain('tel:+917032493290');
    expect(market.container.innerHTML).not.toContain('9502244053');
    cleanup();

    const host = render(
      <MemoryRouter initialEntries={['/']}>
        <Footer />
      </MemoryRouter>,
    );
    expect(host.container.textContent).toContain('9876543210');
    expect(host.container.textContent).not.toContain('7032431991');
    expect(host.container.textContent).not.toContain('7032493290');
  });
});

describe('renderEmailWrappableAfterAt', () => {
  it('breaks only after the @ and keeps the address text intact', async () => {
    const { renderEmailWrappableAfterAt } = await import('./Footer');
    const { render } = await import('@testing-library/react');
    const { container } = render(<p>{renderEmailWrappableAfterAt('atlashomeskphb@gmail.com')}</p>);
    expect(container.textContent).toBe('atlashomeskphb@gmail.com');
    expect(container.querySelectorAll('wbr')).toHaveLength(1);
    expect(container.querySelector('p')!.innerHTML).toBe('atlashomeskphb@<wbr>gmail.com');
  });
});
