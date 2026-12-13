import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LinkInBioPage, GuestChatFeedbackButtons } from '../pages/LinkInBioPage';

describe('Wave 19 Guest Portal (AGT-084 & MKTG-119)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders LinkInBioPage links and tracks button clicks (MKTG-119)', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true }),
    } as Response);

    render(
      <LinkInBioPage
        tenantSlug="atlas-homes"
        initialConfig={{
          tenantSlug: 'atlas-homes',
          brandName: 'Atlas Homes',
          links: [
            { key: 'book_direct', label: 'Book Direct', url: 'https://atlas-homes.atlastays.com' },
            { key: 'whatsapp', label: 'Chat on WhatsApp', url: 'https://atlas-homes.atlastays.com/#contact' },
          ],
        }}
      />
    );

    expect(screen.getByText('Atlas Homes')).toBeTruthy();
    const bookLink = screen.getByText('Book Direct');
    fireEvent.click(bookLink);
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/marketing/public/link-in-bio/atlas-homes/click',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('submits thumbs-down feedback on AI chat replies (AGT-084)', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, routedToCorrections: true }),
    } as Response);

    render(
      <GuestChatFeedbackButtons
        tenantSlug="atlas-homes"
        sessionId="sess-1"
        messageId="msg-42"
      />
    );

    fireEvent.click(screen.getByLabelText('Unhelpful reply'));
    expect(fetchSpy).toHaveBeenCalledWith(
      '/api/public/guest-chat/feedback',
      expect.objectContaining({ method: 'POST' })
    );
  });
});
