/**
 * @vitest-environment jsdom
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settle } from '@/test/settle';
import GuestAssistant from '../GuestAssistant';

describe('AGT-077: website chat shows free rooms as cards', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
  });

  it('renders one card per room with the server total and its own booking link', async () => {
    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('/faq')) {
        return new Response(JSON.stringify([{ q: 'Check-in time?', a: '2:00 PM' }]), { status: 200 });
      }
      if (url.includes('/api/public/chat/session/')) {
        return new Response(JSON.stringify({ messages: [] }), { status: 200 });
      }
      if (url.includes('/api/public/chat') && init?.method === 'POST') {
        return new Response(
          JSON.stringify({
            reply:
              'Available for 3 nights (15 Dec–18 Dec): Cottage A at ₹12,000 for 2 guests. Book directly here: https://lazy-leaf.atlaspms.in/homes/lazy-leaf/11?checkIn=2026-12-15&checkOut=2026-12-18&guests=2',
            source: 'live_quote', rooms: [{ name: 'Cottage A', bedSetup: 'queen bed', maxGuests: 2, amenity: 'Wifi', total: 12000, currency: 'INR', bookingLink: 'https://x.test/a' }, { name: 'Cottage B', maxGuests: 3, total: 13000, currency: 'INR', bookingLink: 'https://x.test/b' }],
            sessionId: 'web:sess-agt1114',
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 404 });
    });

    render(<GuestAssistant listingId={11} tenantSlug="lazy-leaf" tenantId={1} />);
    await settle();

    const trigger = screen.getByTestId('guest-faq-trigger');
    fireEvent.click(trigger);
    await settle();

    const searchInput = screen.getByLabelText('Search FAQs');
    fireEvent.change(searchInput, { target: { value: 'Price for 3 nights from 15 Dec to 18 Dec for 2 guests?' } });

    const sendBtn = screen.getByTestId('webchat-send-btn');
    fireEvent.click(sendBtn);
    await settle();

    expect(screen.getAllByTestId('webchat-room-card')).toHaveLength(2);
    const [first] = screen.getAllByTestId('webchat-room-card');
    expect(first).toHaveTextContent('queen bed · Sleeps 2 · Wifi');
    expect(first).toHaveTextContent('₹12,000 total');
    expect(first.querySelector('a')).toHaveAttribute('href', 'https://x.test/a');
    expect(fetchMock).toHaveBeenCalled();
  });
});
