/**
 * @vitest-environment jsdom
 * @vitest-environment-options {"url":"https://atlastays.com/embed/demo"}
 */
/**
 * GUEST-199: a host's own-site widget is served from https://atlastays.com/embed/* (public/embed.js). It is the host's own
 * site: never "Message the host", online payment stays, and every API call says `X-Atlas-Surface: embed`.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { addDays, format } from 'date-fns';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getApiHeaders, getOrderRequestHeaders, isMarketplacePricingSurface } from '@/api/client';
import { isMessageHostOnly } from '@/tenant/messageHost';
import { getIstCalendarDate } from '@/utils/date';
import EmbedPage from './EmbedPage';
import { settle } from '../test/settle';

vi.mock('@/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getApiBaseUrl: () => 'https://api.example.test',
}));

const config = JSON.stringify({
  tenantId: 1, tenantSlug: 'test', tenantName: 'Test', isLiveEligible: true, publishedListingsCount: 1,
  listings: [{ id: 1, name: 'Studio', propertyId: 1, propertyName: 'Beach House', maxGuests: 4, baseNightlyRate: 5000 }],
});
const reply = (body: unknown, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const calls: Array<{ url: string; surface: string | undefined }> = [];

async function payNow(checkoutInfo: () => Response) {
  const checkIn = addDays(getIstCalendarDate(), 1);
  const checkOut = addDays(checkIn, 1);
  vi.stubGlobal('fetch', vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, surface: (init?.headers as Record<string, string> | undefined)?.['X-Atlas-Surface'] });
    if (url.includes('/checkout-info')) return checkoutInfo();
    if (url.includes('/availability-calendar')) return reply([{ date: format(checkIn, 'yyyy-MM-dd'), status: 'Available' }]);
    if (url.includes('/config')) return reply(config);
    if (url.includes('/api/Razorpay/order')) return reply({ code: 'PAYMENT_PROVIDER_NOT_CONFIGURED_TENANT' }, 422);
    return reply({ baseAmount: 5000, finalAmount: 5000, convenienceFeeAmount: 0, nights: 1 });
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
  fireEvent.change(document.getElementById('embed-guest-name')!, { target: { value: 'Guest Traveler' } });
  fireEvent.change(document.getElementById('embed-guest-email')!, { target: { value: 'g@example.com' } });
  fireEvent.change(document.getElementById('embed-guest-phone')!, { target: { value: '9876543210' } });
  document.querySelectorAll('input[type="checkbox"]').forEach((box) => fireEvent.click(box));
}

describe('GUEST-199: the /embed/* widget on atlastays.com is the host own site', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    calls.length = 0;
  });

  it('is not the marketplace surface, and every header set says embed', () => {
    expect(window.location.origin + window.location.pathname).toBe('https://atlastays.com/embed/demo');
    expect(isMarketplacePricingSurface()).toBe(false);
    expect(isMessageHostOnly(true)).toBe(false);
    expect(getApiHeaders()['X-Atlas-Surface']).toBe('embed');
    expect(getOrderRequestHeaders('k', 'test')['X-Atlas-Surface']).toBe('embed');
  });

  it('keeps online payment even if told messageHostOnly, and sends embed on config, quote, checkout-info and hold', async () => {
    await payNow(() => reply({ listingId: 1, hostWhatsAppDigits: '919876543210', onlinePaymentsAvailable: true, messageHostOnly: true }));
    expect(screen.queryByText('Message the host')).toBeNull();
    expect(screen.queryByTestId('embed-offline-section')).toBeNull();
    expect(screen.getByTestId('embed-trust-badges')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Pay & book' }));
    await settle();
    await settle();

    for (const part of ['/config', '/availability-calendar', '/checkout-info', '/api/Razorpay/order']) {
      expect(calls.some((c) => c.url.includes(part))).toBe(true);
    }
    expect(calls.filter((c) => c.surface !== 'embed')).toEqual([]);
  });

  it('a refused hold after checkout-info failed tells the guest in plain words', async () => {
    await payNow(() => reply({}, 500));
    fireEvent.click(screen.getByRole('button', { name: 'Pay & book' }));
    await settle();
    await settle();
    expect(screen.getByRole('alert')).toHaveTextContent('Please contact the host directly');
  });
});
