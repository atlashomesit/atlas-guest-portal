import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  getAvailableLanguages,
  loadLocale,
  setLanguage,
  translate,
  formatLocaleDate,
  formatLocaleCurrency,
  formatLocaleNumber,
} from './i18n';
import Reserve from '@/pages/Reserve';
import YourBookingPage from '@/pages/YourBookingPage';
import BookingProgressSteps from '@/components/booking/BookingProgressSteps';
import BunkPreferenceSelector from '@/components/booking/BunkPreferenceSelector';
import { SelfCheckoutCard } from '@/components/booking/SelfCheckoutCard';
import { StayServiceRequestsCard } from '@/components/booking/StayServiceRequestsCard';
import StayModifyCard from '@/components/booking/StayModifyCard';
import StaffTipCard from '@/components/booking/StaffTipCard';
import { BookingProvider } from '@/contexts/BookingContext';
import { settle } from '@/test/settle';

vi.mock('@/utils/analytics', () => ({
  trackEvent: vi.fn(),
  getAnalyticsContext: () => ({}),
}));

vi.mock('@/tenant/tenantResolver', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/tenant/tenantResolver')>();
  return {
    ...actual,
    getTenantBrandName: () => 'Atlas Homes',
    isMarketplaceMode: () => false,
  };
});

vi.mock('@/runtime-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/runtime-config')>();
  return {
    ...actual,
    getApiBaseUrl: () => 'https://api.test',
    hasRuntimeConfig: () => true,
  };
});

function switchLocale(lang: 'en' | 'hi' | 'te' | 'ta' | 'kn') {
  act(() => {
    setLanguage(lang);
  });
}

describe('GUEST-134 end-to-end booking flow locale switching', () => {
  beforeAll(async () => {
    await Promise.all((['hi', 'te', 'ta', 'kn'] as const).map((lang) => loadLocale(lang)));
  });

  beforeEach(() => {
    localStorage.clear();
    setLanguage('en');
  });

  afterEach(() => {
    act(() => {
      setLanguage('en');
    });
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('switches Reserve page live from English to Hindi and Telugu with native script and locale formatting', () => {
    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: '/reserve',
            state: {
              propertyName: 'Penthouse 501',
              listingId: 501,
              checkIn: '2026-06-10',
              checkOut: '2026-06-13',
              guests: 2,
              price: 9000,
              currency: 'INR',
            },
          },
        ]}
      >
        <BookingProvider>
          <Reserve />
        </BookingProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText('Finalize your stay')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue to booking' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back to previous page' })).toBeInTheDocument();

    switchLocale('hi');
    expect(screen.getByText(translate('reserve.finalizeStay', 'hi'))).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: translate('reserve.continueToBooking', 'hi') }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Finalize your stay')).not.toBeInTheDocument();

    switchLocale('te');
    expect(screen.getByText(translate('reserve.finalizeStay', 'te'))).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: translate('reserve.continueToBooking', 'te') }),
    ).toBeInTheDocument();
    expect(screen.queryByText(translate('reserve.finalizeStay', 'hi'))).not.toBeInTheDocument();
  });

  it('switches YourBookingPage live from English to Hindi and Tamil on invalid-token state', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ message: 'Not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <MemoryRouter initialEntries={['/my-booking?token=expired-token-123']}>
        <Routes>
          <Route path="/my-booking" element={<YourBookingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByText('This link is not valid any more')).toBeInTheDocument();

    switchLocale('hi');
    expect(screen.getByText(translate('yourBooking.invalidTitle', 'hi'))).toBeInTheDocument();
    expect(screen.queryByText('This link is not valid any more')).not.toBeInTheDocument();

    switchLocale('ta');
    expect(screen.getByText(translate('yourBooking.invalidTitle', 'ta'))).toBeInTheDocument();
  });

  it('switches core booking and in-stay cards reactively between English, Hindi, and Kannada', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/modify-stay')) {
        return new Response(
          JSON.stringify({
            allowed: true,
            cutoffHours: 24,
            checkinDate: '2026-06-10',
            checkoutDate: '2026-06-13',
            guests: 2,
            maxGuests: 4,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ items: [], tips: [], tipEnabled: true }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    render(
      <MemoryRouter>
        <div>
          <BookingProgressSteps currentStep={2} />
          <BunkPreferenceSelector
            value="any"
            onChange={() => {}}
            lowerBunkFee={150}
            currency="INR"
          />
          <SelfCheckoutCard
            bookingId={42}
            token="tok-42"
            status="Confirmed"
            checkoutDateIso="2026-06-13"
            now={new Date('2026-06-13T06:00:00Z')}
            currency="INR"
            balanceDue={0}
          />
          <StayServiceRequestsCard bookingId={42} token="tok-42" />
          <StayModifyCard
            bookingId={42}
            token="tok-42"
            currency="INR"
            onChanged={() => {}}
          />
          <StaffTipCard bookingId={42} token="tok-42" tipEnabled />
        </div>
      </MemoryRouter>,
    );

    await settle();

    // Baseline English
    expect(screen.getByText('Bunk position preference')).toBeInTheDocument();
    expect(screen.getByText('Heading out today?')).toBeInTheDocument();
    expect(screen.getByText('Need something during your stay?')).toBeInTheDocument();
    expect(screen.getByText(translate('stayModify.trigger', 'en'))).toBeInTheDocument();
    expect(screen.getByText('Thank the stay team with a tip')).toBeInTheDocument();

    // Switch to Hindi
    switchLocale('hi');
    expect(screen.getByText(translate('bunkPreference.legend', 'hi'))).toBeInTheDocument();
    expect(screen.getByText(translate('selfCheckout.title', 'hi'))).toBeInTheDocument();
    expect(screen.getByText(translate('serviceRequests.title', 'hi'))).toBeInTheDocument();
    expect(screen.getByText(translate('stayModify.trigger', 'hi'))).toBeInTheDocument();
    expect(screen.getByText(translate('staffTip.title', 'hi'))).toBeInTheDocument();
    expect(screen.queryByText('Heading out today?')).not.toBeInTheDocument();

    // Switch to Kannada
    switchLocale('kn');
    expect(screen.getByText(translate('bunkPreference.legend', 'kn'))).toBeInTheDocument();
    expect(screen.getByText(translate('selfCheckout.title', 'kn'))).toBeInTheDocument();
    expect(screen.getByText(translate('stayModify.trigger', 'kn'))).toBeInTheDocument();
  });

  it('keeps incomplete foreign stub locales out of getAvailableLanguages() and formats dates/numbers/currency by locale', () => {
    const offered = getAvailableLanguages();
    expect(offered).toContain('en');
    expect(offered).toContain('hi');
    expect(offered).toContain('te');
    for (const stub of ['es', 'fr', 'de', 'ar', 'ja', 'zh', 'pt', 'ko', 'it', 'ru'] as const) {
      expect(offered).not.toContain(stub);
      // Even if explicitly queried, stub locale falls back cleanly to English — never raw key IDs.
      expect(translate('reserve.finalizeStay', stub)).toBe('Finalize your stay');
    }

    // Locale-aware formatting helpers
    expect(formatLocaleCurrency(12500, 'INR', 'en')).toContain('12,500');
    expect(formatLocaleNumber(12500, undefined, 'en')).toBe('12,500');
    expect(
      formatLocaleDate('2026-06-10', { day: 'numeric', month: 'short', year: 'numeric' }, 'en'),
    ).toMatch(/10.*Jun.*2026|Jun.*10.*2026/);
    expect(
      formatLocaleDate('2026-06-10', { day: 'numeric', month: 'short', year: 'numeric' }, 'hi'),
    ).toBeTruthy();
  });
});
