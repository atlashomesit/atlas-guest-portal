import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Reserve from './Reserve';
import { BookingContext } from '../contexts/BookingContext';
import { getSupportedLanguages, loadLocale, setLanguage, translate, type Language } from '../i18n';

vi.mock('../api/marketplaceFunnel', () => ({
  recordMarketplaceFunnelEvent: vi.fn().mockResolvedValue(undefined),
}));

const STORAGE_KEY = 'atlas_language';
let savedLanguage: string | null = null;

beforeAll(async () => {
  await Promise.all(getSupportedLanguages().map((lang) => loadLocale(lang)));
});

beforeEach(() => {
  savedLanguage = localStorage.getItem(STORAGE_KEY);
});

afterEach(() => {
  if (savedLanguage === null) {
    localStorage.removeItem(STORAGE_KEY);
  } else {
    localStorage.setItem(STORAGE_KEY, savedLanguage);
  }
});

function renderReserve() {
  const booking = {
    propertyId: 101,
    propertyName: 'Villa Sunrise',
    checkIn: '2026-12-10',
    checkOut: '2026-12-12',
    guests: 2,
    listingDetailPath: '/homes/villa-sunrise/101',
    paymentHoldBookingId: null,
    paymentHoldToken: null,
    holdExpiresAt: null,
    holdId: null,
    holdToken: null,
    holdPropertySlug: null,
    holdUnitSlug: null,
    holdTenantSlug: null,
    holdPriceBreakdown: null,
    holdListingId: null,
    holdListingName: null,
    holdCancellationTier: null,
    holdCancellationWindowHours: null,
    holdGraceHours: null,
  };

  return render(
    <MemoryRouter>
      <BookingContext.Provider
        value={{
          booking,
          updateBooking: vi.fn(),
          setProperty: vi.fn(),
          setDates: vi.fn(),
          setGuests: vi.fn(),
          pendingScrollTarget: null,
          setPendingScrollTarget: vi.fn(),
        }}
      >
        <Reserve />
      </BookingContext.Provider>
    </MemoryRouter>,
  );
}

describe('GUEST-110: Reserve page i18n wiring across all 8 Indian languages', () => {
  it.each(getSupportedLanguages())('translates Reserve labels for %s', (lang: Language) => {
    setLanguage(lang);
    renderReserve();
    expect(screen.getByText(translate('bookingWidget.reserve'))).toBeInTheDocument();
    expect(screen.getByText(translate('searchPage.guests'))).toBeInTheDocument();
    expect(screen.getByText(translate('searchPage.checkIn'))).toBeInTheDocument();
    expect(screen.getByText(translate('searchPage.checkOut'))).toBeInTheDocument();
  });

  it('re-renders Reserve immediately when i18n-language-changed event fires', () => {
    setLanguage('en');
    renderReserve();
    expect(screen.getByText('Check-in')).toBeInTheDocument();

    act(() => {
      setLanguage('hi');
      window.dispatchEvent(new CustomEvent('i18n-language-changed', { detail: { language: 'hi' } }));
    });

    expect(screen.getByText('चेक-इन')).toBeInTheDocument();
  });
});
