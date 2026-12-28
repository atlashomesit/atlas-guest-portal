import { settle } from '@/test/settle';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import RepeatGuestPassPage from './RepeatGuestPassPage';
import YourBookingPage from './YourBookingPage';

vi.mock('@/tenant/tenantResolver', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/tenant/tenantResolver')>()),
  isMarketplaceMode: () => false,
  isMarketplaceHostname: () => false,
  getTenantSlug: () => 'misty-hills',
}));

vi.mock('@/tenant/tenantContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/tenant/tenantContext')>()),
  getTenantContext: () => ({
    slug: 'misty-hills',
    name: 'Misty Hills B&B',
  }),
}));

describe('BNB-122: RepeatGuestPassPage & YourBookingPage direct-pass opt-in', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders RepeatGuestPassPage with host brand, discount, code, and 1-tap Book Direct CTA', async () => {
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/public/repeat-pass/valid-tok-123')) {
        return new Response(
          JSON.stringify({
            hostBrand: 'Misty Hills B&B',
            propertyName: 'Misty Hills Villa',
            guestFirstName: 'Asha',
            discountLabel: '10% off your next direct stay',
            promoCode: 'BACK10ASHA',
            validUntilUtc: '2027-06-01T00:00:00Z',
            directBookingUrl: '/homes/misty-hills/77?promo=BACK10ASHA&guestName=Asha&guestPhone=%2B919876543210',
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ error: 'REPEAT_PASS_INVALID' }), { status: 404 });
    });

    render(
      <MemoryRouter initialEntries={['/repeat-pass/valid-tok-123']}>
        <Routes>
          <Route path="/repeat-pass/:token" element={<RepeatGuestPassPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
      expect(screen.getByTestId('repeat-pass-card')).toBeTruthy();
      expect(screen.getByText(/Misty Hills B&B/i)).toBeTruthy();
      expect(screen.getByText(/10% off your next direct stay/i)).toBeTruthy();
      expect(screen.getByText(/BACK10ASHA/i)).toBeTruthy();
    ;

    const cta = screen.getByTestId('repeat-pass-book-cta') as HTMLAnchorElement;
    expect(cta.textContent).toMatch(/Book Direct with Discount/i);
    expect(cta.getAttribute('href')).toContain('promo=BACK10ASHA');
  });

  it('renders clean invalid notice when /api/public/repeat-pass/:token returns 404', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ error: 'REPEAT_PASS_INVALID' }), { status: 404 }));

    render(
      <MemoryRouter initialEntries={['/repeat-pass/tampered-tok']}>
        <Routes>
          <Route path="/repeat-pass/:token" element={<RepeatGuestPassPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
      expect(screen.getByTestId('repeat-pass-invalid')).toBeTruthy();
    ;
  });

  it('rejects unsafe javascript: directBookingUrl as invalid (SEC-007)', async () => {
    fetchMock.mockResolvedValue(
      new Response(
        JSON.stringify({
          hostBrand: 'Misty Hills B&B',
          propertyName: 'Misty Hills Villa',
          discountLabel: '10% off',
          promoCode: 'BACK10',
          directBookingUrl: 'javascript:alert(1)',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/repeat-pass/unsafe-tok']}>
        <Routes>
          <Route path="/repeat-pass/:token" element={<RepeatGuestPassPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
      expect(screen.getByTestId('repeat-pass-invalid')).toBeTruthy();
    ;
    expect(screen.queryByTestId('repeat-pass-book-cta')).toBeNull();
  });

  it('shows unchecked-by-default direct-pass consent card on YourBookingPage and submits to /direct-pass-opt-in', async () => {
    let submittedPayload: Record<string, unknown> | null = null;
    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/public/your-booking/yb-tok-1')) {
        return new Response(
          JSON.stringify({
            guestFirstName: 'Kiran',
            homeName: 'Cedar Room',
            brand: 'Misty Hills B&B',
            checkInDate: '2026-12-20',
            checkInTime: '14:00',
            checkOutDate: '2026-12-22',
            checkOutTime: '11:00',
            nights: 2,
            reference: 'BK-901',
            status: 'confirmed',
            isCancelled: false,
            statusMessage: null,
            directionsUrl: null,
            receipt: {
              title: 'Payment receipt',
              note: 'Not a tax invoice.',
              currency: 'INR',
              total: 4000,
              amountReceived: 4000,
              balance: 0,
              paidThroughBookingSite: true,
              rows: [{ label: 'Total', value: '₹4,000' }],
              pdfPath: '/api/public/your-booking/yb-tok-1/receipt.pdf',
            },
            houseRules: null,
            otherRules: null,
            cancellationPolicy: {
              policyName: 'Flexible',
              headline: 'Free cancellation',
              detail: 'Cancel up to 48 hours before check-in.',
              refundFreeUntilUtc: null,
              timezoneId: 'Asia/Kolkata',
            },
            agreementLine: 'Agreed at booking.',
            supportPhone: null,
            guestHasDeliverablePhone: false,
            marketingWhatsAppOptIn: false,
            directRebookConsentGranted: false,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.includes('/api/public/your-booking/yb-tok-1/direct-pass-opt-in')) {
        submittedPayload = JSON.parse(String(init?.body ?? '{}'));
        return new Response(
          JSON.stringify({ saved: true, directRebookConsentGranted: true }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ canSubmit: false, submitted: false }), { status: 200 });
    });

    render(
      <MemoryRouter initialEntries={['/your-booking/yb-tok-1']}>
        <Routes>
          <Route path="/your-booking/:token" element={<YourBookingPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
    const checkbox = screen.getByTestId('your-booking-direct-pass-consent') as HTMLInputElement;
    // DPDP invariant: unchecked by default
    expect(checkbox.checked).toBe(false);

    fireEvent.change(screen.getByTestId('your-booking-direct-pass-phone'), { target: { value: '+919876543210' } });
    fireEvent.change(screen.getByTestId('your-booking-direct-pass-email'), { target: { value: 'kiran@example.com' } });
    fireEvent.click(checkbox);
    fireEvent.click(screen.getByTestId('your-booking-direct-pass-submit'));

    await settle();
      expect(submittedPayload).toEqual(
        expect.objectContaining({
          phone: '+919876543210',
          email: 'kiran@example.com',
          directRebookConsent: true,
        }),
      );
      expect(screen.getByTestId('your-booking-direct-pass-saved')).toBeTruthy();
    ;
  });
});
