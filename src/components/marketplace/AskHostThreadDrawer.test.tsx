import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { settle } from '@/test/settle';
import { AskHostThreadDrawer } from './AskHostThreadDrawer';

describe('AskHostThreadDrawer (MKT-090)', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it('starts a pre-booking Q&A thread at /marketplace/inquiries with notifyConsent and allows follow-up replies', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            threadToken: 'tok-abc-123',
            messages: [
              { id: '1', sender: 'guest', body: 'Is inverter backup available?', createdAt: '2026-11-27T00:00:00Z' },
            ],
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            threadToken: 'tok-abc-123',
            messages: [
              { id: '1', sender: 'guest', body: 'Is inverter backup available?', createdAt: '2026-11-27T00:00:00Z' },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            threadToken: 'tok-abc-123',
            message: { id: '2', sender: 'guest', body: 'Also is parking covered?', createdAt: '2026-11-27T00:01:00Z' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const onClose = vi.fn();
    render(
      <AskHostThreadDrawer
        open={true}
        onClose={onClose}
        listingId={42}
        listingTitle="Sunset Villa Goa"
        hostName="Ravi"
        tenantSlug="goastays"
        checkIn="2026-12-12"
        checkOut="2026-12-14"
        guests={2}
      />,
    );

    expect(screen.getByText('Ask Ravi')).toBeTruthy();
    fireEvent.change(screen.getByTestId('ask-host-name'), { target: { value: 'Ananya' } });
    fireEvent.change(screen.getByTestId('ask-host-contact'), { target: { value: 'ananya@example.com' } });
    fireEvent.change(screen.getByTestId('ask-host-question'), { target: { value: 'Is inverter backup available?' } });
    fireEvent.click(screen.getByTestId('ask-host-submit'));

    await settle();
    expect(String(fetchSpy.mock.calls[0][0])).toContain('/marketplace/inquiries');
    const postBody = JSON.parse(String((fetchSpy.mock.calls[0][1] as RequestInit).body));
    expect(postBody.listingId).toBe(42);
    expect(postBody.question).toBe('Is inverter backup available?');
    expect(postBody.notifyConsent).toBe(true);

    expect(screen.getByTestId('ask-host-thread-messages')).toBeTruthy();
    expect(screen.getByText('Is inverter backup available?')).toBeTruthy();

    fireEvent.change(screen.getByTestId('ask-host-reply-input'), { target: { value: 'Also is parking covered?' } });
    fireEvent.click(screen.getByTestId('ask-host-reply-submit'));

    await settle();
    expect(screen.getByText('Also is parking covered?')).toBeTruthy();

    fireEvent.click(screen.getByTestId('ask-host-drawer-close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('shows an error and keeps the typed question instead of creating a fake local thread when the server fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'Rate limit exceeded' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    render(
      <AskHostThreadDrawer
        open={true}
        onClose={vi.fn()}
        listingId={42}
        listingTitle="Sunset Villa Goa"
        hostName="Ravi"
        tenantSlug="goastays"
      />,
    );

    fireEvent.change(screen.getByTestId('ask-host-name'), { target: { value: 'Ananya' } });
    fireEvent.change(screen.getByTestId('ask-host-contact'), { target: { value: 'ananya@example.com' } });
    fireEvent.change(screen.getByTestId('ask-host-question'), { target: { value: 'Do you allow pets?' } });
    fireEvent.click(screen.getByTestId('ask-host-submit'));

    await settle();
    expect(screen.getByTestId('ask-host-error')).toHaveTextContent('Rate limit exceeded');
    expect(screen.queryByTestId('ask-host-thread-messages')).toBeNull();
    expect((screen.getByTestId('ask-host-question') as HTMLTextAreaElement).value).toBe('Do you allow pets?');
  });

  it.each([
    [400, { error: 'Contact details are too long.' }, 'Contact details are too long.'],
    [400, { error: 'CONTACT_TOO_LONG' }, 'We could not send your question'],
    [500, { error: 'Object reference not set to an instance of an object.' }, 'We could not send your question'],
  ])('a refused question (%s %j) tells the guest why, or says it in our own words', async (status, body, shown) => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }),
    );
    render(
      <AskHostThreadDrawer open={true} onClose={vi.fn()} listingId={42} listingTitle="Sunset Villa Goa" hostName="Ravi" tenantSlug="goastays" />,
    );
    fireEvent.change(screen.getByTestId('ask-host-name'), { target: { value: 'Ananya' } });
    fireEvent.change(screen.getByTestId('ask-host-contact'), { target: { value: 'ananya@example.com' } });
    fireEvent.change(screen.getByTestId('ask-host-question'), { target: { value: 'Do you allow pets?' } });
    fireEvent.click(screen.getByTestId('ask-host-submit'));
    await settle();
    expect(screen.getByTestId('ask-host-error')).toHaveTextContent(shown);
  });
});
