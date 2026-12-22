/** GUEST-199: with `messageHost` set (atlastays.com, host has not accepted) Reserve becomes "Message the host". */
import '@testing-library/jest-dom/vitest';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import axios from 'axios';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays, nextFriday } from 'date-fns';
import { toISODate } from '@/utils/dateRange';
import { getIstStartOfDay } from '@/utils/date';
import { settlePastQuoteRetry as settle } from '../../test/settle';
import UnitBookingWidget from './UnitBookingWidget';

beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { vi.useRealTimers(); });
window.HTMLElement.prototype.scrollIntoView = vi.fn();

const ctx = vi.hoisted(() => ({
  booking: { checkIn: null as string | null, checkOut: null as string | null, guests: 2 },
}));

vi.mock('@/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasRuntimeConfig: () => true,
}));
vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({ slug: 'atlas', name: 'Atlas', paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE', whatsappBookingPhone: '917000000000' }),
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
    dateToPrice: new Map(Array.from({ length: 60 }, (_, i) => [toISODate(addDays(new Date(), i)), 5000])),
    convenienceFeePercent: 3,
  }),
  fetchGuestGstBreakdown: async () => ({ gstPercent: 0, gstAmount: 0, finalAmount: 10000 }),
}));
vi.mock('@/api/listingClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchPublicListings: async () => [],
}));
vi.mock('@/contexts/BookingContext', () => ({ useBooking: () => ({ booking: ctx.booking, updateBooking: vi.fn() }) }));
vi.mock('@/contexts/ListingPhotosContext', () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => undefined }),
}));
vi.mock('@/hooks/useDailyPricingSummary', () => ({
  useDailyPricingSummary: () => ({
    data: null,
    loading: false,
    error: null,
    getListingPricing: () => ({ baseAmount: 5000, actualPrice: 5000, globalDiscountPercent: 0 }),
  }),
}));
vi.mock('@/components/FomoBar', () => ({ default: () => null }));
vi.mock('@/lib/events', () => ({ track: vi.fn() }));
vi.mock('./AtlasBookingCalendar', () => ({ AtlasBookingCalendar: () => null }));

async function renderWidget(messageHost: { whatsappDigits: string | null; phoneDigits: string | null } | null) {
  const friday = getIstStartOfDay(nextFriday(addDays(new Date(), 14)));
  ctx.booking.checkIn = toISODate(friday);
  ctx.booking.checkOut = toISODate(addDays(friday, 2));
  render(
    <MemoryRouter>
      <UnitBookingWidget listingId={7} propertyId={3} listingName="Estate" propertySlug="estate" unitSlug="e" messageHost={messageHost} />
    </MemoryRouter>,
  );
  await settle();
  await settle();
  return screen.getByTestId('guest-booking-submit');
}

const click = async (el: HTMLElement) => {
  await act(async () => { fireEvent.click(el); });
  await settle();
};

describe('GUEST-199: booking widget', () => {
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });

  it('"Message the host" links to the listing owner, with no order, fee line or gateway words', async () => {
    const post = vi.spyOn(axios, 'post');
    const button = await renderWidget({ whatsappDigits: '919876543210', phoneDigits: null });
    expect(button).toHaveTextContent('Message the host');
    await click(button);

    const cta = screen.getByTestId('reserve-whatsapp-handoff-cta') as HTMLAnchorElement;
    expect(cta).toHaveTextContent('Message the host');
    expect(cta.href).toContain('wa.me/919876543210');
    expect(screen.queryByTestId('bw-payment-trust-logos')).toBeNull();
    expect(document.body.textContent).not.toMatch(/razorpay|payment processing/i);
    expect(post).not.toHaveBeenCalled();
  });

  it('a host with a phone but no WhatsApp gets a call link', async () => {
    await click(await renderWidget({ whatsappDigits: null, phoneDigits: '919123456780' }));
    expect(screen.getByTestId('reserve-call-host-cta')).toHaveAttribute('href', 'tel:+919123456780');
    expect(screen.queryByTestId('reserve-whatsapp-handoff-cta')).toBeNull();
  });

  it('a host with no number: the button says no online bookings and is disabled', async () => {
    const button = await renderWidget({ whatsappDigits: null, phoneDigits: null });
    expect(button).toHaveTextContent('not taking online bookings');
    expect(button).toBeDisabled();
  });

  it('without the prop: "Reserve" and the gateway rail, as before', async () => {
    const button = await renderWidget(null);
    expect(button).toHaveTextContent('Reserve');
    expect(screen.getByTestId('bw-payment-trust-logos')).toBeInTheDocument();
  });
});
