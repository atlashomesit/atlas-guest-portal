import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { GuestPortalWave20Section } from '../components/booking/GuestPortalWave20Cards';
import { settle } from './settle';

describe('XHigh Review HIGH #1 — atlas-guest-portal component wiring', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('mounts RatePlanBadgesWave9 in UnitBookingWidget, GuestPortalWave20Section in BookingConfirmationPage, and QrQuickServiceBar in QrMenuPage', () => {
    const root = resolve(__dirname, '..');
    const widgetSrc = readFileSync(resolve(root, 'components/availability/UnitBookingWidget.tsx'), 'utf8');
    const confirmSrc = readFileSync(resolve(root, 'pages/BookingConfirmationPage.tsx'), 'utf8');
    const qrMenuSrc = readFileSync(resolve(root, 'pages/QrMenuPage.tsx'), 'utf8');

    expect(widgetSrc).toContain("import RatePlanBadgesWave9 from './RatePlanBadgesWave9'");
    expect(widgetSrc).toContain('<RatePlanBadgesWave9');

    expect(confirmSrc).toContain('GuestPortalWave20Section');
    expect(confirmSrc).toContain('../components/booking/GuestPortalWave20Cards');
    expect(confirmSrc).toContain('<GuestPortalWave20Section');

    expect(qrMenuSrc).toContain('import QrQuickServiceBar from "../components/pos/QrQuickServiceBar"');
    expect(qrMenuSrc).toContain('<QrQuickServiceBar');
  });

  it('GuestPortalWave20Section stays collapsed until opened, passes booking token on actions, and handles fetch errors gracefully', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ unlocked: true, message: 'Unlocked' }),
    } as Response);

    render(
      <GuestPortalWave20Section
        bookingRef="ATL-77"
        bookingToken="tok-secret-123"
        hasSmartLock
        isActiveStay
        isRegistrationSigned
      />,
    );

    // Zero API calls on mount
    expect(fetchSpy).not.toHaveBeenCalled();

    // RemoteUnlockCard is visible for active smart-lock stay
    fireEvent.click(screen.getByText('Unlock door'));
    await settle();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/api/public/bookings/ATL-77/smart-lock/unlock?t=tok-secret-123');
    const init = fetchSpy.mock.calls[0][1] as RequestInit;
    expect((init.headers as Record<string, string>)['X-Booking-Token']).toBe('tok-secret-123');

    // Expand stay tools disclosure
    const toggle = screen.getByTestId('toggle-guest-wave20-tools');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(toggle);
    expect(toggle.getAttribute('aria-expanded')).toBe('true');

    expect(screen.getByText(/Arrival condition photos/)).toBeTruthy();
    expect(screen.getByText(/Download signed registration & agreement PDF/)).toBeTruthy();

    // Graceful failure handling (zero unhandled promise rejections)
    fetchSpy.mockRejectedValueOnce(new Error('offline'));
    fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'guest@example.com' } });
    fireEvent.click(screen.getByText('Save email'));
    await settle();
    expect(screen.getByText(/Could not save right now/i)).toBeTruthy();
  });
});
