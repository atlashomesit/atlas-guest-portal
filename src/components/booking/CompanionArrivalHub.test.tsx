import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { CompanionArrivalHub } from './CompanionArrivalHub';

vi.mock('@/components/messaging/GuestMessageThread', () => ({
  default: ({ bookingId, token }: { bookingId: number; token?: string | null }) => (
    <div data-testid="mock-guest-message-thread">
      Chat for #{bookingId} ({token})
    </div>
  ),
}));

describe('GUEST-106: CompanionArrivalHub', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('calls companion-summary with ct token and renders arrival details + host chat', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        bookingId: 77,
        companionName: 'Priya',
        listingName: 'Garden Suite',
        propertyName: 'Atlas Villa',
        propertyAddress: '12 Palm Grove, Goa',
        checkinDate: '2026-12-01',
        checkoutDate: '2026-12-04',
        bookingStatus: 'Confirmed',
        wifiName: 'Atlas-5G',
        wifiCode: 'SUNSHINE26',
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    render(<CompanionArrivalHub bookingId={77} companionToken="ct-abc" />);

    await waitFor(() => {
      expect(screen.getByTestId('companion-arrival-hub')).toBeTruthy();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining('/api/public/bookings/77/companion-summary?ct=ct-abc'),
      expect.any(Object),
    );
    expect(screen.getByText(/Priya/)).toBeTruthy();
    expect(screen.getByText(/Garden Suite/)).toBeTruthy();
    expect(screen.getByText(/12 Palm Grove, Goa/)).toBeTruthy();
    expect(screen.getByText(/Atlas-5G/)).toBeTruthy();
    expect(screen.getByText(/SUNSHINE26/)).toBeTruthy();
    expect(screen.getByTestId('mock-guest-message-thread').textContent).toContain('Chat for #77 (ct-abc)');
  });

  it('shows revoked notice when companion-summary returns 403', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 403,
        json: async () => ({ error: 'COMPANION_LINK_REVOKED' }),
      }),
    );

    render(<CompanionArrivalHub bookingId={77} companionToken="revoked-tok" />);

    await waitFor(() => {
      expect(screen.getByTestId('companion-hub-revoked')).toBeTruthy();
    });
  });
});
