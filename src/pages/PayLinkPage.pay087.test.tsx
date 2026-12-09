/**
 * @vitest-environment jsdom
 * PAY-087: host branding on the pay page `/pay/:token`. A UPI host's guest gets the one-tap UPI intent + QR and "I have paid" (which only tells the host);
 * a Razorpay host's guest is sent to Razorpay checkout for the API's amount; a paid-up, unavailable or invalid link says so in words.
 */
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import PayLinkPage, { brandButtonStyle } from './PayLinkPage';
import { settle } from '../test/settle';

vi.mock('../components/SEO', () => ({ default: () => null }));
vi.mock('qrcode.react', () => ({ QRCodeSVG: () => <svg data-testid="qr-svg" /> }));

const SUMMARY = {
  bookingId: 77, propertyName: 'Hill Stay Villa', listingName: 'Garden Room', checkIn: '2026-11-10', checkOut: '2026-11-12', nights: 2,
  guestFirstName: 'Asha', hostName: 'Hill Stay', amountDueInr: 5000, currency: 'INR', mode: 'UPI_DEEPLINK', alreadyPaid: false,
  upiVpa: 'host@upi', payeeName: 'Hill Stay Homestay',
};
const UPI_ORDER = {
  mode: 'UPI_DEEPLINK', bookingId: 77, amountInr: 5000, paymentUrl: null,
  upiUri: 'upi://pay?pa=host%40upi&pn=Hill%20Stay&am=5000.00&cu=INR', upiVpa: 'host@upi', payeeName: 'Hill Stay Homestay',
  qrCodeUrl: 'data:image/svg+xml;base64,AAAA', txnRef: 'ATL-77-12345', bookingToken: 'tok123',
};

const json = (status: number, body: unknown) => Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) } as Response);

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname}{loc.search}</div>;
}

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/pay/the-token']}>
      <Routes>
        <Route path="/pay/:token" element={<PayLinkPage />} />
        <Route path="/booking/:bookingId" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const calls = () => fetchMock.mock.calls.map((c) => [String(c[0]), (c[1] as RequestInit | undefined)?.method ?? 'GET'] as const);

describe('PayLinkPage host branding (PAY-087)', () => {
  it('shows the host logo and paints the pay button in the host colour with readable text', async () => {
    fetchMock.mockImplementation(() => json(200, { ...SUMMARY, hostLogoUrl: 'https://cdn.example.com/logo.png', brandColor: '#fde047' }));
    renderPage();
    await settle();
    expect(screen.getByTestId('pay-link-host-logo')).toHaveAttribute('src', 'https://cdn.example.com/logo.png');
    expect(screen.getByTestId('pay-link-upi-start')).toHaveStyle({ backgroundColor: '#fde047', color: '#000000' });
  });

  it('keeps the default look when there is no branding, and ignores unsafe values', async () => {
    fetchMock.mockImplementation(() => json(200, { ...SUMMARY, hostLogoUrl: 'javascript:alert(1)', brandColor: 'red;x' }));
    renderPage();
    await settle();
    expect(screen.queryByTestId('pay-link-host-logo')).not.toBeInTheDocument();
    expect(screen.getByTestId('pay-link-upi-start').getAttribute('style')).toBeNull();
  });

  it('picks white text on a dark colour', () => {
    expect(brandButtonStyle('#123')).toEqual({ backgroundColor: '#123', color: '#ffffff' });
  });
});
