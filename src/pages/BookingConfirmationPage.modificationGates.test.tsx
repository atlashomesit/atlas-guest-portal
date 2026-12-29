/**
 * TASK-10300105 & TASK-10300108: Guest Stay Page self-service modification, instant reschedule,
 * and cancellation request gates.
 *
 * Matrix verified:
 *   { Confirmed, CheckedIn, CheckedOut, Cancelled } x { Direct, OTA }
 *   x { server capability flags false, NonRefundable, Flexible }
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import BookingConfirmationPage from './BookingConfirmationPage';
import { settle } from '../test/settle';

vi.mock('../lib/events', () => ({ track: vi.fn() }));
vi.mock('../components/SEO', () => ({ default: () => null }));
vi.mock('../components/WeatherWidget', () => ({ default: () => null }));
vi.mock('../config/contact', () => ({
  getContactEmail: () => '',
  getContactPhone: () => '',
  hasHostContact: () => false,
}));

const baseSummary = {
  bookingId: 9401,
  listingId: 9400,
  guestId: 9402,
  guestName: 'Meera Nair',
  guestPhone: '9876543210',
  propertyName: 'Cedar Grove Villa',
  listingName: 'Cedar Suite',
  checkinDate: 'Mon, 28 Sep 2026',
  checkoutDate: 'Wed, 30 Sep 2026',
  checkinDateIso: '2026-09-28',
  checkoutDateIso: '2026-09-30',
  nights: 2,
  status: 'Confirmed',
  propertyAddress: '14 Cedar Road',
  propertyPhone: '+919999999999',
  checkinInstructions: 'Front desk',
  currency: 'INR',
  totalAmount: 9500,
  wifiVisible: true,
  bookingSource: 'Direct',
  isOtaBooking: false,
  cancellationPolicy: 'Flexible',
  onlinePaymentEnabled: true,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

async function renderBooking(overrides: Record<string, unknown> = {}) {
  window.sessionStorage.setItem('booking_9401_payment_status', 'success');
  vi.mocked(global.fetch).mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes('/api/guest/bookings/9401/summary')) {
      return jsonResponse({ ...baseSummary, ...overrides });
    }
    if (url.includes('/bookings/9401/payment-status')) {
      return jsonResponse({ status: 'Paid' });
    }
    if (url.includes('/modification-requests')) {
      return jsonResponse([]);
    }
    if (url.includes('/modify-stay')) {
      return jsonResponse({
        allowed: true,
        cutoffHours: 24,
        checkinDate: '2026-09-28',
        checkoutDate: '2026-09-30',
        guests: 2,
        maxGuests: 4,
      });
    }
    if (url.includes('/messages')) {
      return jsonResponse({ messages: [] });
    }
    return jsonResponse([]);
  });

  const view = render(
    <MemoryRouter initialEntries={['/booking/9401?t=stay-gate-token']}>
      <Routes>
        <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
      </Routes>
    </MemoryRouter>,
  );
  await settle();
  await settle();
  screen.getByTestId('booking-confirmation-page');
  return view;
}

describe('TASK-10300105 & TASK-10300108: Guest Stay Page modification / reschedule / cancellation gates', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    vi.stubGlobal('fetch', vi.fn());
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
  });

  test('Direct Confirmed Flexible stay renders Modify dates, #booking-change-request, InstantRescheduleCard, and Request cancellation', async () => {
    const { container } = await renderBooking({
      status: 'Confirmed',
      isOtaBooking: false,
      bookingSource: 'Direct',
      cancellationPolicy: 'Flexible',
    });

    expect(screen.getByTestId('modify-dates-link')).toBeInTheDocument();
    expect(container.querySelector('#booking-change-request')).not.toBeNull();
    expect(screen.getByTestId('instant-reschedule-card')).toBeInTheDocument();
    expect(screen.getByTestId('request-cancellation-btn')).toBeInTheDocument();
  });

  test.each([
    ['CheckedIn', false, 'Direct'],
    ['Checked_In', false, 'Direct'],
    ['CheckedOut', false, 'Direct'],
    ['Checked_Out', false, 'Direct'],
    ['Cancelled', false, 'Direct'],
    ['NoShow', false, 'Direct'],
    ['Confirmed', true, 'Airbnb'],
    ['Confirmed', false, 'Booking.com'],
    ['CheckedIn', true, 'Airbnb'],
    ['CheckedOut', true, 'Booking.com'],
    ['Cancelled', true, 'Agoda'],
  ] as const)(
    'status=%s isOta=%s source=%s hides ALL modification, reschedule, and cancellation controls',
    async (status, isOtaBooking, bookingSource) => {
      const { container } = await renderBooking({
        status,
        isOtaBooking,
        bookingSource,
        cancellationPolicy: 'Flexible',
        // Even if server flags are omitted or true, non-Confirmed / OTA stays stay gated off
        canRequestModification: true,
        canInstantReschedule: true,
        canRequestCancellation: true,
      });

      expect(screen.queryByTestId('modify-dates-link')).not.toBeInTheDocument();
      expect(container.querySelector('#booking-change-request')).toBeNull();
      expect(screen.queryByTestId('instant-reschedule-card')).not.toBeInTheDocument();
      expect(screen.queryByTestId('request-cancellation-btn')).not.toBeInTheDocument();
    },
  );

  test('server capability flags set to false hide all controls even on a Direct Confirmed Flexible stay', async () => {
    const { container } = await renderBooking({
      status: 'Confirmed',
      isOtaBooking: false,
      bookingSource: 'Direct',
      cancellationPolicy: 'Flexible',
      canRequestModification: false,
      canInstantReschedule: false,
      canRequestCancellation: false,
    });

    expect(screen.queryByTestId('modify-dates-link')).not.toBeInTheDocument();
    expect(container.querySelector('#booking-change-request')).toBeNull();
    expect(screen.queryByTestId('instant-reschedule-card')).not.toBeInTheDocument();
    expect(screen.queryByTestId('request-cancellation-btn')).not.toBeInTheDocument();
  });

  test('NonRefundable Direct Confirmed stay hides Request cancellation and InstantRescheduleCard', async () => {
    const { container } = await renderBooking({
      status: 'Confirmed',
      isOtaBooking: false,
      bookingSource: 'Direct',
      cancellationPolicy: 'NonRefundable',
    });

    expect(screen.queryByTestId('request-cancellation-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('instant-reschedule-card')).not.toBeInTheDocument();
    // Standard modification request stays available when server has not disabled it
    expect(screen.getByTestId('modify-dates-link')).toBeInTheDocument();
    expect(container.querySelector('#booking-change-request')).not.toBeNull();
  });

  test('Strict Direct Confirmed stay hides InstantRescheduleCard unless server explicitly sets canInstantReschedule=true', async () => {
    await renderBooking({
      status: 'Confirmed',
      isOtaBooking: false,
      bookingSource: 'Direct',
      cancellationPolicy: 'Strict',
    });

    expect(screen.queryByTestId('instant-reschedule-card')).not.toBeInTheDocument();
    expect(screen.getByTestId('request-cancellation-btn')).toBeInTheDocument();

    cleanup();
    await renderBooking({
      status: 'Confirmed',
      isOtaBooking: false,
      bookingSource: 'Direct',
      cancellationPolicy: 'Strict',
      canInstantReschedule: true,
    });

    expect(screen.getByTestId('instant-reschedule-card')).toBeInTheDocument();
  });
});
