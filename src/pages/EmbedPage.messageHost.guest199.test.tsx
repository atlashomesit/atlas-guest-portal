/** @vitest-environment jsdom */
/** GUEST-199: the embed form on atlastays.com offers "Message the host" and claims no payment; on a host site it is unchanged. */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { addDays, format } from 'date-fns';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getIstCalendarDate } from '@/utils/date';
import EmbedPage from './EmbedPage';
import { settle } from '../test/settle';

vi.mock('@/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getApiBaseUrl: () => 'https://api.example.test',
}));
vi.mock('@/api/pricingClient', () => ({
  fetchGuestPriceBreakdown: async () => ({ finalAmount: 5000, convenienceFeeAmount: 0, gstAmount: 0, gstPercent: 0, touristTaxAmount: 0 }),
  netChargeableRoomFare: () => 5000,
}));

const config = JSON.stringify({
  tenantId: 1, tenantSlug: 'test', tenantName: 'Test', isLiveEligible: true, publishedListingsCount: 1,
  listings: [{ id: 1, name: 'Studio', propertyId: 1, propertyName: 'Beach House', maxGuests: 4, baseNightlyRate: 5000 }],
});

async function openGuestStep() {
  const checkIn = addDays(getIstCalendarDate(), 1);
  const checkOut = addDays(checkIn, 1);
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    if (url.includes('/checkout-info')) {
      return new Response(JSON.stringify({ listingId: 1, hostWhatsAppDigits: '919876543210', onlinePaymentsAvailable: false, messageHostOnly: true }), { status: 200 });
    }
    if (url.includes('/availability-calendar')) {
      return new Response(JSON.stringify([{ date: format(checkIn, 'yyyy-MM-dd'), status: 'Available' }]), { status: 200 });
    }
    return new Response(config, { status: 200 });
  }));
  render(
    <MemoryRouter initialEntries={['/embed/demo']}>
      <Routes><Route path="/embed/:embedKey" element={<EmbedPage />} /></Routes>
    </MemoryRouter>,
  );
  await settle();
  fireEvent.change(screen.getByLabelText('Check-in'), { target: { value: format(checkIn, 'yyyy-MM-dd') } });
  fireEvent.change(screen.getByLabelText('Check-out'), { target: { value: format(checkOut, 'yyyy-MM-dd') } });
  await settle();
  fireEvent.click(screen.getByRole('button', { name: 'Check pricing' }));
  await settle();
  await settle();
}

describe('GUEST-199: embed page', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.sessionStorage.clear();
    window.history.replaceState({}, '', '/');
  });

  it('atlastays.com: "Message the host", no pay button, no gateway or instant-booking badges', async () => {
    window.history.replaceState({}, '', '/?brand=atlastays');
    await openGuestStep();
    expect(screen.getByTestId('embed-whatsapp-cta')).toHaveTextContent('Message the host');
    expect(screen.queryByRole('button', { name: 'Pay & book' })).toBeNull();
    expect(screen.queryByTestId('embed-trust-badges')).toBeNull();
  });

  it("a host's own website keeps its own wording and badges", async () => {
    await openGuestStep();
    expect(screen.getByTestId('embed-whatsapp-cta')).not.toHaveTextContent('Message the host');
    expect(screen.getByTestId('embed-trust-badges')).toBeInTheDocument();
  });
});
