/**
 * @vitest-environment jsdom
 *
 * R11-P35 Row 8 proving tests (atlas-guest-portal):
 * 1. EmbedPage respects dorm EffectiveMaxGuests (max(maxGuests, quantity)) AND maxAdults / maxChildren / infantsCountTowardGuestLimit.
 * 2. SearchPage excludes MaxGuests=4, MaxAdults=2 rooms on ?guests=3-only searches (while still allowing 2 adults + 2 children).
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { addDays, format } from 'date-fns';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getIstCalendarDate } from '@/utils/date';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import EmbedPage, { DateGuestPicker } from '../EmbedPage';
import SearchPage from '../SearchPage';
import type { PublicListing } from '@/api/listingClient';
import { settle } from '@/test/settle';

const searchRooms = [
  { id: 350101, propertyId: 1, name: 'Couple + Kids Room', maxGuests: 4, maxAdults: 2, maxChildren: 2, baseNightlyRate: 2500, propertyAddress: 'Goa', photoUrls: [], amenityCodes: [] },
  { id: 350102, propertyId: 1, name: 'Three Adult Suite', maxGuests: 4, maxAdults: 3, maxChildren: 2, baseNightlyRate: 3000, propertyAddress: 'Goa', photoUrls: [], amenityCodes: [] },
  { id: 350103, propertyId: 1, name: 'Open Capacity Villa', maxGuests: 4, maxAdults: null, maxChildren: null, baseNightlyRate: 3500, propertyAddress: 'Goa', photoUrls: [], amenityCodes: [] },
] as PublicListing[];

vi.mock('@/api/listingClient', () => ({ fetchPublicListings: () => Promise.resolve(searchRooms) }));
vi.mock('@/runtime-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/runtime-config')>();
  return { ...actual, getApiBaseUrl: () => 'https://api.example.test', getGlobalDiscountPercent: () => 0 };
});
vi.mock('@/api/client', () => ({
  buildApiUrl: (path: string) => `https://api.example.test${path}`,
  getApiHeaders: () => ({}),
  getOrderRequestHeaders: () => ({}),
}));
vi.mock('@/api/pricingClient', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api/pricingClient')>();
  return {
    ...actual,
    fetchGuestPriceBreakdown: async () => ({
      finalAmount: 5000,
      convenienceFeeAmount: 0,
      gstAmount: 0,
      gstPercent: 0,
      touristTaxAmount: 0,
    }),
    netChargeableRoomFare: () => 5000,
  };
});

function renderEmbed(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes><Route path="/embed/:embedKey" element={<EmbedPage />} /></Routes>
    </MemoryRouter>,
  );
}

describe('R11-P35 Row 8 EmbedPage & SearchPage capacity parity', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('EmbedPage expands dorm guest selector to EffectiveMaxGuests (8 beds) even when raw maxGuests is 1', async () => {
    const today = getIstCalendarDate();
    const checkIn = addDays(today, 2);
    const dormConfig = JSON.stringify({
      tenantId: 1,
      tenantSlug: 'hostel-demo',
      tenantName: 'Backpacker Den',
      isLiveEligible: true,
      publishedListingsCount: 1,
      listings: [
        {
          id: 501,
          name: '8-Bed Mixed Dorm',
          propertyId: 10,
          propertyName: 'Backpacker Den',
          maxGuests: 1,
          accommodationType: 'HostelDorm',
          quantity: 8,
          baseNightlyRate: 699,
        },
      ],
    });
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.includes('/availability-calendar')) {
        return new Response(JSON.stringify([{ date: format(checkIn, 'yyyy-MM-dd'), status: 'Available' }]), { status: 200 });
      }
      return new Response(dormConfig, { status: 200 });
    }));

    renderEmbed('/embed/hostel-key');
    await settle();

    const options = screen.getAllByRole('option');
    expect(options).toHaveLength(8);
    expect(screen.getByTestId('embed-guest-limit')).toHaveTextContent(/8/);
  });

  it('EmbedPage DateGuestPicker enforces maxAdults, maxChildren (including adults-only 0), and infantsCountTowardGuestLimit', async () => {
    const today = getIstCalendarDate();
    const checkIn = addDays(today, 2);
    const checkOut = addDays(today, 3);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(
      JSON.stringify([{ date: format(checkIn, 'yyyy-MM-dd'), status: 'Available' }]),
      { status: 200 },
    )));

    const onConfirm = vi.fn();
    render(
      <DateGuestPicker
        listing={{
          id: 502,
          name: 'Family Loft',
          propertyId: 10,
          propertyName: 'Goa Stay',
          maxGuests: 4,
          maxAdults: 2,
          maxChildren: 2,
          infantsCountTowardGuestLimit: true,
          baseNightlyRate: 4500,
          coverPhotoUrl: null,
          checkInTime: null,
          checkOutTime: null,
          timezoneId: null,
          securityDepositAmount: null,
        }}
        brand="#0f766e"
        onConfirm={onConfirm}
      />,
    );

    // Adults dropdown is capped at maxAdults=2 (never offering 3 or 4 adults)
    expect(screen.getAllByRole('option')).toHaveLength(2);
    expect(screen.getByTestId('embed-guest-limit')).toHaveTextContent(/max 2 adults/i);
    expect(screen.getByTestId('embed-guest-limit')).toHaveTextContent(/max 2 children/i);
    expect(screen.getByTestId('embed-guest-limit')).toHaveTextContent(/infants count toward limit/i);

    // Add 2 children => 2 adults + 2 children = 4 guests (at maxGuests=4)
    fireEvent.click(screen.getByTestId('embed-children-inc'));
    fireEvent.click(screen.getByTestId('embed-children-inc'));
    expect(screen.getByTestId('embed-children-count')).toHaveTextContent('2');
    expect(screen.getByTestId('embed-children-inc')).toBeDisabled();

    // Add 1 infant when infantsCountTowardGuestLimit=true => clamps total non-infants down to 3 so 3 + 1 infant <= 4
    fireEvent.click(screen.getByTestId('embed-infants-inc'));
    expect(screen.getByTestId('embed-infants-count')).toHaveTextContent('1');
    expect(screen.getByTestId('embed-children-count')).toHaveTextContent('1');

    fireEvent.change(screen.getByTestId('embed-checkin-date'), { target: { value: format(checkIn, 'yyyy-MM-dd') } });
    fireEvent.change(screen.getByTestId('embed-checkout-date'), { target: { value: format(checkOut, 'yyyy-MM-dd') } });
    await settle();

    fireEvent.click(screen.getByRole('button', { name: 'Check pricing' }));
    expect(onConfirm).toHaveBeenCalledWith(expect.any(Date), expect.any(Date), 3, {
      adults: 2,
      children: 1,
      infants: 1,
    });

    // Adults-only listing (maxChildren=0) hides children stepper and caps adults at maxAdults
    cleanup();
    render(
      <DateGuestPicker
        listing={{
          id: 503,
          name: 'Adults Only Cabin',
          propertyId: 10,
          propertyName: 'Goa Stay',
          maxGuests: 4,
          maxAdults: 2,
          maxChildren: 0,
          infantsCountTowardGuestLimit: false,
          baseNightlyRate: 4500,
          coverPhotoUrl: null,
          checkInTime: null,
          checkOutTime: null,
          timezoneId: null,
          securityDepositAmount: null,
        }}
        brand="#0f766e"
        onConfirm={vi.fn()}
      />,
    );
    expect(screen.getAllByRole('option')).toHaveLength(2);
    expect(screen.queryByTestId('embed-children-inc')).toBeNull();
    expect(screen.getByTestId('embed-guest-limit')).toHaveTextContent(/adults-only/i);
  });

  it('SearchPage excludes MaxGuests=4, MaxAdults=2 rooms on ?guests=3-only search, while still allowing ?guests=4&children=2', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));

    render(
      <CurrencyProvider>
        <MemoryRouter initialEntries={['/search?guests=3']}>
          <SearchPage />
        </MemoryRouter>
      </CurrencyProvider>,
    );
    await settle();
    await settle();

    expect(screen.queryByText(/Couple \+ Kids Room/i)).toBeNull();
    expect(screen.getByText(/Three Adult Suite/i)).toBeInTheDocument();
    expect(screen.getByText(/Open Capacity Villa/i)).toBeInTheDocument();

    cleanup();
    render(
      <CurrencyProvider>
        <MemoryRouter initialEntries={['/search?guests=4&children=2']}>
          <SearchPage />
        </MemoryRouter>
      </CurrencyProvider>,
    );
    await settle();
    await settle();

    expect(screen.getByText(/Couple \+ Kids Room/i)).toBeInTheDocument();
  });
});
