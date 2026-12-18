/** @vitest-environment jsdom */
/**
 * Verifies the warm small family-run homestay policy notice renders on GuestDetailsPage
 * right above the consent/pay section, remains non-blocking, and preserves existing consent behavior.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { BookingProvider } from '@/contexts/BookingContext';
import GuestDetailsPage from './GuestDetailsPage';
import { settle } from '../../test/settle';

vi.mock('@/lib/events', () => ({ track: vi.fn() }));
window.HTMLElement.prototype.scrollIntoView = vi.fn();

const CHECKOUT_HOLD_KEY = 'atlas_guest_checkout_hold';

beforeEach(() => {
  window.sessionStorage.clear();
  window.sessionStorage.setItem(
    CHECKOUT_HOLD_KEY,
    JSON.stringify({
      holdId: 84,
      holdExpiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      holdPropertySlug: 'cedar-homestay',
      holdUnitSlug: 'cedar-suite',
      holdListingName: 'Cedar Suite',
      checkIn: '2026-12-22',
      checkOut: '2026-12-24',
      guests: 2,
    }),
  );
});

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

async function renderCheckoutPage() {
  render(
    <MemoryRouter initialEntries={['/homes/cedar-homestay/cedar-suite/checkout']}>
      <BookingProvider>
        <GuestDetailsPage />
      </BookingProvider>
    </MemoryRouter>,
  );
  await settle();
  expect(document.getElementById('gd-details-form')).toBeInTheDocument();
}

describe('GuestDetailsPage — family homestay policy notice', () => {
  test('renders warm expectation card right above the consent section without breaking consent toggle', async () => {
    await renderCheckoutPage();

    const notice = screen.getByTestId('checkout-family-homestay-policy-notice');
    const consentRow = screen.getByTestId('guest-booking-consent-row');
    expect(notice).toBeVisible();
    expect(notice).toHaveTextContent(/small family-run homestay/i);
    expect(notice).toHaveTextContent(/flight cancellations/i);
    expect(notice).toHaveTextContent(/another guest books those nights/i);
    expect(notice).toHaveTextContent(/travel insurance/i);

    // Notice appears before the consent row in DOM order.
    const rel = notice.compareDocumentPosition(consentRow);
    expect(Boolean(rel & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);

    // Existing required consent checkbox works unchanged.
    const consentCheckbox = screen.getByTestId('guest-booking-consent');
    expect(consentCheckbox).not.toBeChecked();
    fireEvent.click(consentCheckbox);
    expect(consentCheckbox).toBeChecked();
  });
});
