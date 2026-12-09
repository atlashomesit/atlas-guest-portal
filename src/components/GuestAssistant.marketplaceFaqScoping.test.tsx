import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settle } from '../test/settle';
import GuestAssistant from './GuestAssistant';

describe('GuestAssistant marketplace FAQ scoping (TASK-10298986 / GUEST-132)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('passes target tenantSlug via X-Tenant-Slug and tenantId via query param without CORS-blocking X-Tenant-Id header', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => [
        { q: 'What is check-in time?', a: 'Check-in is at 2:00 PM.' },
      ],
    });
    vi.stubGlobal('fetch', fetchSpy);

    render(
      <GuestAssistant
        listingId={42}
        tenantSlug="host-grove"
        tenantId={99}
      />
    );

    await settle();
    expect(fetchSpy).toHaveBeenCalled();

    const [calledUrl, calledOptions] = fetchSpy.mock.calls[0];
    expect(calledUrl).toContain('/api/public/listings/42/faq?tenantId=99');
    expect(calledOptions.headers['X-Tenant-Slug']).toBe('host-grove');
    // GUEST-132: X-Tenant-Id is omitted from CORS preflight headers; tenantId is passed via ?tenantId= and X-Tenant-Slug.
    expect(calledOptions.headers['X-Tenant-Id']).toBeUndefined();

    // Trigger button should be rendered because FAQs are present, and accessible name includes visible "FAQs" text (WCAG 2.5.3)
    const trigger = screen.getByRole('button', { name: /View frequently asked questions/i });
    expect(trigger).toBeDefined();
    expect(trigger.getAttribute('aria-label')?.toLowerCase()).toContain('faqs');
  });

  it('GUEST-132: AI fallback POST /api/public/chat omits X-Tenant-Id header and includes tenantId in JSON body', async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => [{ q: 'Check-in time?', a: '2 PM' }],
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ reply: 'Pets are welcome.' }),
      });
    vi.stubGlobal('fetch', fetchSpy);

    render(<GuestAssistant listingId={42} tenantSlug="host-grove" tenantId={99} />);
    await settle();

    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    fireEvent.change(screen.getByLabelText('Search FAQs'), { target: { value: 'pets allowed' } });
    fireEvent.click(screen.getByTestId('webchat-send-btn'));
    await settle();

    // OMNI-083: exactly the FAQ read, the message, and one read of the thread that the new chat id starts.
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    const [chatUrl, chatOptions] = fetchSpy.mock.calls[1];
    expect(chatUrl).toContain('/api/public/chat');
    expect(chatOptions.headers['X-Tenant-Slug']).toBe('host-grove');
    expect(chatOptions.headers['X-Tenant-Id']).toBeUndefined();
    expect(JSON.parse(chatOptions.body)).toMatchObject({
      message: 'pets allowed',
      listingId: 42,
      tenantId: 99,
    });
  });

  it('handles 404 response on marketplace gracefully without showing fatal error banner', async () => {
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ message: 'Not found' }),
    });
    vi.stubGlobal('fetch', fetchSpy);

    render(
      <GuestAssistant
        listingId={42}
        tenantSlug="host-grove"
        tenantId={99}
      />
    );

    await settle();
    expect(fetchSpy).toHaveBeenCalled();

    // OMNI-083: no FAQs (404) is not an error; the button stays so the visitor can still message the host
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    expect(screen.queryByText(/we couldn't load answers/i)).toBeNull();
    expect(screen.getByLabelText('Your message')).toBeDefined();
  });

  it('GUEST-132: handles network/CORS rejection cleanly without console.error spam', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const fetchSpy = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchSpy);

    render(<GuestAssistant listingId={42} tenantSlug="atlas" tenantId={1} />);
    await settle();

    expect(fetchSpy).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('guest-faq-trigger'));
    expect(screen.queryByText(/we couldn't load answers/i)).toBeNull();
    expect(errorSpy).not.toHaveBeenCalled();
  });
});
