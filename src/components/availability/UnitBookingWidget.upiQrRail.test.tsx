/**
 * TASK-10300106 (P0): Render regression tests verifying that a UPI_QR-only ONLINE host
 * NEVER renders "Secured by Razorpay", Visa/RuPay logos, or a "1% payment processing" row
 * in UnitBookingWidget — and instead shows an honest UPI-only trust line with ₹0 gateway fee.
 */
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays, nextFriday } from 'date-fns';
import { toISODate } from '@/utils/dateRange';
import { getIstStartOfDay } from '@/utils/date';
import { settle } from '../../test/settle';
import UnitBookingWidget from './UnitBookingWidget';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const state = vi.hoisted(() => ({
  tenant: {
    slug: 'destinyleisure',
    name: 'Destiny Leisure',
    paymentProvider: 'UPI_QR' as string | undefined,
    bookingMode: 'ONLINE' as const,
  },
  booking: { checkIn: null as string | null, checkOut: null as string | null, guests: 2 },
}));

vi.mock('@/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasRuntimeConfig: () => true,
}));
vi.mock('@/tenant/tenantContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/tenant/tenantContext')>()),
  getTenantContext: () => state.tenant,
}));
vi.mock('@/api/client', () => ({
  buildApiUrl: (path: string) => `http://localhost:5120${path}`,
  getApiHeaders: () => ({}),
  getOrderRequestHeaders: () => ({}),
}));
vi.mock('@/api/availabilityCalendarClient', () => ({
  dedupedAvailabilityCalendarFetch: async () => new Response('[]', { status: 200 }),
}));
vi.mock('@/api/pricingClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchCalendarPricing: async () => ({
    dateToPrice: new Map(Array.from({ length: 60 }, (_, i) => [toISODate(addDays(new Date(), i)), 25000])),
    convenienceFeePercent: 1,
  }),
  fetchGuestPriceBreakdown: async () => ({
    baseAmount: 25000,
    discountAmount: 0,
    losDiscountAmount: 0,
    lastMinuteDiscountAmount: 0,
    repeatGuestDiscountAmount: 0,
    longStayDiscountAmount: 0,
    convenienceFeeAmount: 250,
    convenienceFeePercent: 1,
    touristTaxAmount: 0,
    gstPercent: 0,
    gstAmount: 0,
    finalAmount: 25250,
  }),
}));
vi.mock('@/api/listingClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchPublicListings: async () => [],
}));
vi.mock('@/contexts/BookingContext', () => ({
  useBooking: () => ({ booking: state.booking, updateBooking: vi.fn() }),
}));
vi.mock('@/contexts/ListingPhotosContext', () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => undefined }),
}));
vi.mock('@/hooks/useDailyPricingSummary', () => ({
  useDailyPricingSummary: () => ({
    data: null,
    loading: false,
    error: null,
    getListingPricing: () => ({ baseAmount: 25000, actualPrice: 25000, globalDiscountPercent: 0, convenienceFeePercent: 1 }),
  }),
}));
vi.mock('@/components/FomoBar', () => ({ default: () => null }));
vi.mock('@/lib/events', () => ({ track: vi.fn() }));
vi.mock('./AtlasBookingCalendar', () => ({ AtlasBookingCalendar: () => null }));

describe('TASK-10300106: UnitBookingWidget UPI_QR vs Razorpay rail honesty', () => {
  beforeEach(() => {
    const friday = getIstStartOfDay(nextFriday(addDays(new Date(), 10)));
    state.booking.checkIn = toISODate(friday);
    state.booking.checkOut = toISODate(addDays(friday, 1));
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('UPI_QR ONLINE host renders ZERO Razorpay, ZERO visa.svg/rupay.svg, ZERO payment processing fee, and shows UPI-only trust line', async () => {
    state.tenant = {
      slug: 'destinyleisure',
      name: 'Destiny Leisure',
      paymentProvider: 'UPI_QR',
      bookingMode: 'ONLINE',
    };

    const { container } = render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={101}
          propertyId={55}
          listingName="Lake Villa"
          propertySlug="lake-villa"
          unitSlug="villa"
        />
      </MemoryRouter>,
    );
    await settle();
    await settle();

    // Must NOT render Razorpay / Visa / RuPay pay rail
    expect(screen.queryByTestId('bw-payment-trust-logos')).toBeNull();
    expect(container.querySelector('img[src="/icons/visa.svg"]')).toBeNull();
    expect(container.querySelector('img[src="/icons/rupay.svg"]')).toBeNull();
    expect(container.textContent).not.toMatch(/razorpay/i);
    expect(container.textContent).not.toMatch(/payment processing/i);
    expect(container.textContent).not.toMatch(/1%\s*payment/i);
    expect(screen.queryByTestId('bw-bd-service-fee-row')).toBeNull();

    // Must render honest UPI-only trust strip with UPI icon and ₹0 gateway fee
    const upiTrust = screen.getByTestId('bw-payment-trust-upi-only');
    expect(upiTrust).toBeInTheDocument();
    expect(upiTrust.querySelector('img[src="/icons/upi.svg"]')).not.toBeNull();
    expect(upiTrust.textContent).toMatch(/UPI QR/i);
    expect(upiTrust.textContent).toMatch(/₹0/);
  });

  it('RAZORPAY ONLINE host keeps Visa, RuPay, Secured by Razorpay logos and processing fee row', async () => {
    state.tenant = {
      slug: 'atlas',
      name: 'Atlas Homes',
      paymentProvider: 'RAZORPAY',
      bookingMode: 'ONLINE',
    };

    const { container } = render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={101}
          propertyId={55}
          listingName="Lake Villa"
          propertySlug="lake-villa"
          unitSlug="villa"
        />
      </MemoryRouter>,
    );
    await settle();
    await settle();

    const rzpTrust = screen.getByTestId('bw-payment-trust-logos');
    expect(rzpTrust).toBeInTheDocument();
    expect(container.querySelector('img[src="/icons/visa.svg"]')).not.toBeNull();
    expect(container.querySelector('img[src="/icons/rupay.svg"]')).not.toBeNull();
    expect(rzpTrust.textContent).toMatch(/Secured by Razorpay/i);
    expect(screen.queryByTestId('bw-payment-trust-upi-only')).toBeNull();
    expect(screen.getByTestId('bw-bd-service-fee-row')).toBeInTheDocument();
  });
});
