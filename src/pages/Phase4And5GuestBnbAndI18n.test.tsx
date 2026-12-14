import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { settle } from '@/test/settle';
import GiftCertificatesPage from './GiftCertificatesPage';
import AboutPage from './AboutPage';
import { CustomWebsitePage } from './CustomWebsitePage';
import { resolveListing } from '@/utils/listingResolver';
import { GiftCertificateRedeemCard } from '@/components/booking/GiftCertificateRedeemCard';
import { WaitlistSignupForm } from '@/components/availability/WaitlistSignupForm';
import Slider from '@/components/homepage_components/slider/Slider';
import { _setTenantContextForTests as setTenantContext } from '@/tenant/tenantContext';
import {
  getAvailableLanguages,
  isLocaleFullyTranslated,
  formatLocaleDate,
  formatLocaleNumber,
  formatLocaleCurrency,
  loadLocale,
  setLanguage,
} from '@/i18n/i18n';

vi.mock('@/hooks/useTenantListings', () => ({
  useTenantListings: () => ({ properties: [], isLoading: false }),
}));

vi.mock('@/components/availability/SearchAvailabilityWidget', () => ({
  SearchAvailabilityWidget: () => <div data-testid="mock-search-widget" />,
}));

vi.mock('@/components/CookieConsentBanner', () => ({
  default: () => null,
}));

describe('Round 25 Phase 4 & 5 Guest Portal (BNB-085, BNB-087, BNB-091, BNB-092, GUEST-134)', () => {
  const originalFetch = global.fetch;

  beforeAll(async () => {
    await Promise.all(getAvailableLanguages().map((lang) => loadLocale(lang)));
  });

  beforeEach(() => {
    vi.restoreAllMocks();
    setTenantContext({
      name: 'Hillside B&B',
      slug: 'hillside-bnb',
      heroPhotoUrl: 'https://cdn.example.com/hillside-hero.jpg',
      websiteWelcomeHeadline: 'Wake up in the misty hills',
      websiteWelcomeSubline: 'Family-run B&B with estate coffee',
      aboutStory: 'Built by our grandparents in 1978.',
      hostName: 'Meera & Ravi',
      websiteAboutPhotoUrls: ['https://cdn.example.com/about-1.jpg'],
      websitePages: [{ slug: 'coffee-walk', title: 'Coffee Estate Walk', sortOrder: 1 }],
      websiteLanguages: { enabledLocales: ['en', 'hi'], autoTranslateEnabled: true },
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
    setTenantContext(null);
    setLanguage('en');
    delete (window as unknown as { Razorpay?: unknown }).Razorpay;
  });

  it('BNB-085: GiftCertificatesPage resolves host from tenant context, takes Razorpay payment, and verifies before showing code', async () => {
    let capturedRzpOpts: Record<string, unknown> | null = null;
    (window as unknown as { Razorpay: unknown }).Razorpay = class MockRazorpay {
      constructor(opts: Record<string, unknown>) {
        capturedRzpOpts = opts;
      }
      open() {
        const handler = capturedRzpOpts?.handler as (p: Record<string, string>) => Promise<void>;
        void handler({
          razorpay_order_id: 'order_gc_5000',
          razorpay_payment_id: 'pay_gc_5000',
          razorpay_signature: 'sig_valid_5000',
        });
      }
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/api/public/gift-certificates/config')) {
        expect(url).toContain('tenantSlug=hillside-bnb');
        return new Response(
          JSON.stringify({
            tenantSlug: 'hillside-bnb',
            tenantName: 'Hillside B&B',
            onlinePurchaseEnabled: true,
            allowedAmounts: [2500, 5000],
            currency: 'INR',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/public/gift-certificates/orders')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        expect(body.amount).toBe(5000);
        expect(body.tenantSlug).toBe('hillside-bnb');
        expect(body.recipientEmail).toBe('asha@example.com');
        return new Response(
          JSON.stringify({
            orderId: 'order_gc_5000',
            keyId: 'rzp_test_hillside',
            amountPaise: 500000,
            amountInr: 5000,
            currency: 'INR',
            tenantSlug: 'hillside-bnb',
            tenantName: 'Hillside B&B',
            merchantName: 'Hillside B&B',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/public/gift-certificates/verify')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        expect(body.razorpayPaymentId).toBe('pay_gc_5000');
        expect(body.razorpaySignature).toBe('sig_valid_5000');
        return new Response(
          JSON.stringify({
            code: 'GIFT-HILL5000',
            amount: 5000,
            remainingBalance: 5000,
            recipientName: 'Asha',
            recipientEmail: 'asha@example.com',
            buyerEmail: 'ravi@example.com',
            status: 'Active',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<GiftCertificatesPage />);

    await settle();
    expect(screen.queryByTestId('gift-certificates-unavailable')).toBeNull();

    // Select ₹5,000 from server allowedAmounts
    fireEvent.click(screen.getByTestId('gift-amount-5000'));
    fireEvent.change(screen.getByLabelText(/recipient name/i), { target: { value: 'Asha' } });
    fireEvent.change(screen.getByLabelText(/recipient email/i), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByLabelText(/your name/i), { target: { value: 'Ravi' } });
    fireEvent.change(screen.getByLabelText(/your email/i), { target: { value: 'ravi@example.com' } });
    fireEvent.change(screen.getByLabelText(/message/i), { target: { value: 'Enjoy the hills!' } });

    // Certificate code must not exist before payment verification
    expect(screen.queryByText('GIFT-HILL5000')).toBeNull();

    fireEvent.click(screen.getByTestId('gift-pay-btn'));
    await settle();

    expect(capturedRzpOpts).toMatchObject({
      key: 'rzp_test_hillside',
      order_id: 'order_gc_5000',
      amount: 500000,
    });
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/api/public/gift-certificates/orders'))).toBe(true);
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('/api/public/gift-certificates/verify'))).toBe(true);
    expect(screen.getByTestId('gift-certificate-confirmation')).toBeTruthy();
    expect(screen.getByText('GIFT-HILL5000')).toBeTruthy();
    expect(screen.getByText(/Emailed to asha@example\.com/i)).toBeTruthy();
  });

  it('BNB-085: GiftCertificateRedeemCard calls POST /api/public/gift-certificates/redeem with exact fields', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toContain('/api/public/gift-certificates/redeem');
      const body = JSON.parse(String(init?.body ?? '{}'));
      expect(body).toMatchObject({
        code: 'GIFT-HILL5000',
        bookingId: 99,
        guestEmail: 'asha@example.com',
        tenantSlug: 'hillside-bnb',
      });
      return new Response(
        JSON.stringify({
          redeemed: true,
          appliedAmount: 3000,
          remainingBalance: 2000,
          bookingBalanceDue: 1000,
          paymentStatus: 'Partial',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const onRedeemed = vi.fn();
    render(
      <GiftCertificateRedeemCard
        bookingId={99}
        guestEmail="asha@example.com"
        onRedeemed={onRedeemed}
      />,
    );

    fireEvent.change(screen.getByTestId('guest-gift-cert-code-input'), {
      target: { value: 'GIFT-HILL5000' },
    });
    fireEvent.click(screen.getByTestId('guest-gift-cert-apply-btn'));

    await settle();
    expect(onRedeemed).toHaveBeenCalledWith(
      expect.objectContaining({ appliedAmount: 3000, remainingBalance: 2000 }),
    );
  });

  it('BNB-087: Slider renders host-saved hero photo, welcome headline, and subline (and falls back only when blank)', () => {
    const { rerender } = render(
      <MemoryRouter>
        <Slider />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('hero-headline').textContent).toBe('Wake up in the misty hills');
    expect(screen.getByTestId('hero-subline').textContent).toBe('Family-run B&B with estate coffee');
    const img = document.querySelector('img.ahv2-hero-photo') as HTMLImageElement | null;
    expect(img?.getAttribute('src')).toBe('https://cdn.example.com/hillside-hero.jpg');

    setTenantContext({ name: 'Plain Stay', slug: 'plain-stay' });
    rerender(
      <MemoryRouter>
        <Slider />
      </MemoryRouter>,
    );
    expect(screen.getByTestId('hero-headline').textContent).toContain('Thoughtfully curated');
  });

  it('BNB-092: WaitlistSignupForm enforces consent, posts exact fields to /api/public/waitlist, and handles 409 dates-free honestly', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'DATES_FREE_NOW', message: 'Dates are open now!' }), {
          status: 409,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ id: 701, status: 'Waiting', source: 'website' }), {
          status: 201,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    global.fetch = fetchMock as unknown as typeof fetch;

    render(<WaitlistSignupForm checkinDate="2027-01-10" checkoutDate="2027-01-12" guestsCount={2} />);

    fireEvent.change(screen.getByLabelText(/Your name/i), { target: { value: 'Meera' } });
    fireEvent.change(screen.getByLabelText(/^Email$/i), { target: { value: 'meera@example.com' } });

    // Submit without consent -> blocked client-side (0 fetch calls)
    fireEvent.click(screen.getByTestId('waitlist-submit-btn'));
    expect(fetchMock).not.toHaveBeenCalled();

    // Tick consent -> 1st submit hits 409 -> shows dates-free message
    fireEvent.click(screen.getByTestId('waitlist-consent-checkbox'));
    fireEvent.click(screen.getByTestId('waitlist-submit-btn'));
    await settle();
    expect(screen.getByTestId('waitlist-dates-free')).toBeTruthy();

    // 2nd submit succeeds -> shows waiting list confirmation with exact payload fields
    fireEvent.click(screen.getByTestId('waitlist-submit-btn'));
    await settle();
    expect(screen.getByTestId('waitlist-signup-success')).toBeTruthy();
    const lastBody = JSON.parse(String((fetchMock.mock.calls[1][1] as RequestInit).body));
    expect(lastBody).toMatchObject({
      checkinDate: '2027-01-10',
      checkoutDate: '2027-01-12',
      guestName: 'Meera',
      guestEmail: 'meera@example.com',
      consentAccepted: true,
      tenantSlug: 'hillside-bnb',
    });
  });

  it('GUEST-134: picker hides incomplete English stubs and formats dates, numbers, and currency by locale', () => {
    const offered = getAvailableLanguages();
    for (const lang of offered) {
      expect(isLocaleFullyTranslated(lang)).toBe(true);
    }
    expect(offered).not.toContain('fr');
    expect(offered).not.toContain('de');
    expect(offered).not.toContain('es');

    expect(formatLocaleNumber(12500, undefined, 'en')).toContain('12,500');
    expect(formatLocaleCurrency(5000, 'INR', 'hi')).toContain('5,000');
    expect(formatLocaleDate('2027-01-15', undefined, 'en')).toBeTruthy();
  });

  it('BNB-110: resolveListing forwards ?locale=hi to listing detail fetches', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).toContain('/listings/42?locale=hi');
      return new Response(
        JSON.stringify({
          id: 42,
          propertyId: 7,
          name: 'देवदार सुइट',
          metaDescription: 'पहाड़ों का शांत दृश्य',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    const listing = await resolveListing('42', undefined, 'hillside-bnb', 'hi');
    expect(listing?.name).toBe('देवदार सुइट');
    expect(fetchMock).toHaveBeenCalled();
  });

  it('BNB-110: AboutPage fetches and displays translated headline and story when locale is hi, falling back on error', async () => {
    setLanguage('hi');
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/website-story')) {
        expect(url).toContain('locale=hi');
        expect(url).toContain('tenantSlug=hillside-bnb');
        return new Response(
          JSON.stringify({
            welcomeHeadline: 'धुंध भरी पहाड़ियों में जागें',
            welcomeSubline: 'परिवार द्वारा संचालित होमस्टे',
            aboutStory: '1978 में हमारे दादा-दादी द्वारा बनाया गया।',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('{}', { status: 404 });
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/about']}>
        <AboutPage />
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByText('1978 में हमारे दादा-दादी द्वारा बनाया गया।')).toBeTruthy();
  });

  it('BNB-110: CustomWebsitePage appends locale=hi to /api/public/website-pages and renders translated title and body', async () => {
    setLanguage('hi');
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      expect(url).toContain('/api/public/website-pages');
      expect(url).toContain('pageSlug=coffee-walk');
      expect(url).toContain('locale=hi');
      return new Response(
        JSON.stringify({
          id: 1,
          slug: 'coffee-walk',
          title: 'कॉफी एस्टेट वॉक',
          bodyMarkdown: 'सुबह 7 बजे बागान की सैर।',
          locale: 'hi',
          isAutoTranslated: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    global.fetch = fetchMock as unknown as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/pages/coffee-walk']}>
        <Routes>
          <Route path="/pages/:pageSlug" element={<CustomWebsitePage tenantSlug="hillside-bnb" />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByText('कॉफी एस्टेट वॉक')).toBeTruthy();
    expect(screen.getByText('सुबह 7 बजे बागान की सैर।')).toBeTruthy();
  });
});
