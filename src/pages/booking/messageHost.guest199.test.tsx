/**
 * GUEST-199: on atlastays.com, a listing whose host has not accepted the terms shows "Message the host" and never offers
 * online payment. A host's own website is never affected. The real api/client and tenant resolver decide which site this is.
 */
import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import axios, { AxiosError } from 'axios';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BookingProvider } from '@/contexts/BookingContext';
import { istInstantFromCalendarDate } from '@/utils/date';
import { useMessageHost } from '@/tenant/messageHost';
import GuestDetailsPage from './GuestDetailsPage';
import ListingCard from '@/components/apartments/ListingCard';
import { settle } from '../../test/settle';

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const ctx = vi.hoisted(() => ({
  infos: [] as Array<Record<string, unknown>>,
  calls: 0,
}));

vi.mock('@/lib/events', () => ({
  track: vi.fn(),
  TerminalCheckoutOutcomeEvents: {
    PaymentModalDismissed: 'payment_modal_dismissed',
    PaymentFailed: 'payment_failed',
    HoldExpiredDuringPayment: 'hold_expired_during_payment',
    ChargedUnconfirmed: 'charged_unconfirmed',
    PaymentConfirmed: 'payment_confirmed',
  },
}));
// On atlastays.com the site tenant is the platform, which is online-payable and has its own number.
vi.mock('@/tenant/tenantContext', async (importOriginal) => ({ ...(await importOriginal<typeof import("@/tenant/tenantContext")>()),
  getTenantContext: () => ({
    slug: 'atlas',
    name: 'Atlas',
    paymentProvider: 'RAZORPAY',
    bookingMode: 'ONLINE',
    whatsappBookingPhone: '917000000000',
  }),
}));
vi.mock('@/api/checkoutInfoClient', () => ({
  fetchListingCheckoutInfo: vi.fn(async () => ctx.infos[Math.min(ctx.calls++, ctx.infos.length - 1)]),
}));

const payable = {
  listingId: 676,
  hostName: 'Grove & Co',
  hasHouseRules: false,
  houseRulesText: null,
  houseRulesPdfUrl: null,
  houseRulesStructuredJson: null,
  hostWhatsAppDigits: '919876543210',
  hostPhoneDigits: '919123456780',
  bookingMode: 'ONLINE',
  onlinePaymentsAvailable: true,
};
const notAccepted = { ...payable, bookingMode: 'WHATSAPP', onlinePaymentsAvailable: false, messageHostOnly: true };

const onAtlastays = () => window.history.replaceState({}, '', '/?brand=atlastays');
const onHostSite = () => window.history.replaceState({}, '', '/');

async function renderPage() {
  window.sessionStorage.setItem(
    'atlas_guest_checkout_hold',
    JSON.stringify({
      savedAt: Date.now(),
      holdListingId: 676,
      holdPropertySlug: 'grove-co',
      holdUnitSlug: 'estate',
      holdTenantSlug: 'grove-and-co',
      holdListingName: 'The Estate by Grove & Co.',
      holdPriceBreakdown: { baseAmount: 12000, discountAmount: 0, convenienceFeeAmount: 0, finalAmount: 12000, nights: 2, currency: 'INR' },
      checkIn: istInstantFromCalendarDate(new Date(2027, 9, 20)).toISOString(),
      checkOut: istInstantFromCalendarDate(new Date(2027, 9, 22)).toISOString(),
      guests: 2,
    }),
  );
  render(
    <MemoryRouter initialEntries={['/book/grove-co/estate/details?tenant=grove-and-co']}>
      <BookingProvider>
        <GuestDetailsPage />
      </BookingProvider>
    </MemoryRouter>,
  );
  await settle();
  await settle();
}

beforeEach(() => {
  window.sessionStorage.clear();
  ctx.calls = 0;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.sessionStorage.clear();
  onHostSite();
});

describe('GUEST-199: checkout details page', () => {
  it('atlastays.com: "Message the host" to the host number, no pay button, no gateway words', async () => {
    onAtlastays();
    ctx.infos = [notAccepted];
    await renderPage();

    for (const id of ['guest-booking-whatsapp-cta', 'guest-booking-whatsapp-cta-mobile']) {
      const cta = screen.getByTestId(id) as HTMLAnchorElement;
      expect(cta).toHaveTextContent('Message the host');
      expect(cta.href).toContain('wa.me/919876543210');
    }
    expect(screen.queryByTestId('guest-booking-submit')).toBeNull();
    expect(screen.queryByTestId('guest-booking-submit-mobile')).toBeNull();
    expect(screen.queryByTestId('checkout-payment-processing-row')).toBeNull();
    expect(document.body.textContent).not.toMatch(/razorpay/i);
  });

  it('atlastays.com, host with no number at all: says so, and offers no Atlas mailbox as the host', async () => {
    onAtlastays();
    ctx.infos = [{ ...notAccepted, bookingMode: null, hostWhatsAppDigits: null, hostPhoneDigits: null }];
    await renderPage();

    expect(screen.getByTestId('guest-booking-message-host-unreachable')).toHaveTextContent('not taking online bookings');
    expect(screen.getByTestId('guest-booking-message-host-unreachable-mobile')).toBeDisabled();
    expect(screen.queryByTestId('guest-booking-request-cta')).toBeNull();
    expect(screen.queryByTestId('guest-booking-submit')).toBeNull();
  });

  it('atlastays.com with the flag missing: the pay button is there, as before', async () => {
    onAtlastays();
    ctx.infos = [payable];
    await renderPage();
    expect(screen.getByTestId('guest-booking-submit')).toBeInTheDocument();
  });

  it("the host's own website ignores the flag: the pay button is there", async () => {
    onHostSite();
    ctx.infos = [{ ...payable, messageHostOnly: true }];
    await renderPage();
    expect(screen.getByTestId('guest-booking-submit')).toBeInTheDocument();
    expect(screen.queryByText('Message the host')).toBeNull();
  });

  it('page already open when the switch changed: the refused Pay turns into "Message the host"', async () => {
    onAtlastays();
    ctx.infos = [payable, notAccepted];
    vi.spyOn(axios, 'post').mockRejectedValue(
      new AxiosError('refused', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 422,
        statusText: 'Unprocessable Entity',
        data: { code: 'PAYMENT_PROVIDER_NOT_CONFIGURED_TENANT' },
        headers: {},
        config: {} as never,
      }),
    );
    await renderPage();

    fireEvent.change(screen.getByTestId('guest-booking-name'), { target: { value: 'Guest Traveler' } });
    fireEvent.change(screen.getByTestId('guest-booking-phone'), { target: { value: '9876543210' } });
    fireEvent.change(screen.getByTestId('guest-booking-email'), { target: { value: 'guest@example.com' } });
    fireEvent.click(screen.getByTestId('guest-booking-consent'));
    await act(async () => {
      fireEvent.click(screen.getByTestId('guest-booking-submit'));
    });
    await settle();
    await settle();

    expect(screen.queryByTestId('guest-booking-submit')).toBeNull();
    expect(screen.getByTestId('guest-booking-whatsapp-cta')).toHaveTextContent('Message the host');
  });
});

describe('GUEST-199: useMessageHost (property pages)', () => {
  const info = async (flag: boolean) => {
    ctx.infos = [flag ? notAccepted : payable];
    const hook = renderHook(() => useMessageHost(676, 'grove-and-co'));
    await settle();
    return hook.result.current;
  };

  it("atlastays.com with the flag gives the host's own numbers", async () => {
    onAtlastays();
    expect(await info(true)).toEqual({ whatsappDigits: '919876543210', phoneDigits: '919123456780' });
  });

  it('atlastays.com without the flag gives nothing', async () => {
    onAtlastays();
    expect(await info(false)).toBeNull();
  });

  it("the host's own website asks nothing and gets nothing", async () => {
    onHostSite();
    expect(await info(true)).toBeNull();
    expect(ctx.calls).toBe(0);
  });
});

describe('GUEST-199: listing card', () => {
  const card = () =>
    render(
      <MemoryRouter>
        <BookingProvider>
          <ListingCard {...cardProps} marketplace messageHostOnly />
        </BookingProvider>
      </MemoryRouter>,
    );
  const cardProps = { id: 676, name: 'Estate Villa', location: 'Coorg', image: '', price: 5000, rating: 0, reviews: 0, guests: 4 };

  it('atlastays.com makes no payment claim; a host website keeps its own', () => {
    onAtlastays();
    card();
    expect(document.body.textContent).not.toMatch(/razorpay/i);
    cleanup();
    window.sessionStorage.clear(); // the ?brand marker is remembered for the tab
    onHostSite();
    card();
    expect(document.body.textContent).toMatch(/razorpay/i);
  });
});
