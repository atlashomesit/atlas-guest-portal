import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LinkInBioPage, isSafeHttpsUrl, type LinkInBioConfig } from '../LinkInBioPage';

describe('MKTG-132 LinkInBioPage external links & keepalive click tracking', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('opens external WhatsApp and Google Maps links in a new tab with rel=noopener noreferrer while keeping direct booking links same-tab and recording keepalive clicks', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 200 }));

    const config: LinkInBioConfig = {
      tenantSlug: 'coorghills',
      brandName: 'Coorg Hills Estate',
      links: [
        {
          key: 'book_direct',
          label: 'Book Direct (Best Price)',
          url: 'https://stay.coorghills.in/?utm_source=link_in_bio&utm_medium=social&utm_campaign=bio_book_direct',
        },
        {
          key: 'offers',
          label: 'Special Direct Offers',
          url: 'https://stay.coorghills.in/offers?utm_source=link_in_bio&utm_medium=social&utm_campaign=bio_offers',
        },
        {
          key: 'whatsapp',
          label: 'Chat on WhatsApp',
          url: 'https://wa.me/919876543210?text=Hi%20Coorg%20Hills%20Estate',
        },
        {
          key: 'directions',
          label: 'Directions & Map',
          url: 'https://www.google.com/maps/search/?api=1&query=12.4244,75.7382',
        },
      ],
    };

    render(<LinkInBioPage tenantSlug="coorghills" apiBase="https://api.atlas.test" initialConfig={config} />);

    const bookDirect = screen.getByTestId('link-bio-btn-book_direct');
    const offers = screen.getByTestId('link-bio-btn-offers');
    const whatsapp = screen.getByTestId('link-bio-btn-whatsapp');
    const directions = screen.getByTestId('link-bio-btn-directions');

    expect(bookDirect).not.toHaveAttribute('target');
    expect(offers).not.toHaveAttribute('target');

    expect(whatsapp).toHaveAttribute('target', '_blank');
    expect(whatsapp).toHaveAttribute('rel', 'noopener noreferrer');
    expect(directions).toHaveAttribute('target', '_blank');
    expect(directions).toHaveAttribute('rel', 'noopener noreferrer');

    fireEvent.click(whatsapp);

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.atlas.test/api/marketing/public/link-in-bio/coorghills/click',
      expect.objectContaining({
        method: 'POST',
        keepalive: true,
        body: JSON.stringify({ buttonKey: 'whatsapp' }),
      }),
    );
  });

  it('refuses to render javascript:, data:, or non-https links as href attributes', () => {
    expect(isSafeHttpsUrl('https://stay.coorghills.in/offers')).toBe(true);
    expect(isSafeHttpsUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeHttpsUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeHttpsUrl('http://insecure.example.com')).toBe(false);
    expect(isSafeHttpsUrl('https://user:pass@evil.example.com')).toBe(false);

    const maliciousConfig: LinkInBioConfig = {
      tenantSlug: 'coorghills',
      brandName: 'Coorg Hills Estate',
      links: [
        { key: 'book_direct', label: 'Safe Direct Link', url: 'https://stay.coorghills.in/' },
        { key: 'offers', label: 'XSS Link', url: 'javascript:alert(document.cookie)' },
        { key: 'whatsapp', label: 'Data Link', url: 'data:text/html;base64,PHNjcmlwdD4=' },
        { key: 'directions', label: 'HTTP Link', url: 'http://maps.google.com/?q=Goa' },
      ],
    };

    render(<LinkInBioPage tenantSlug="coorghills" apiBase="https://api.atlas.test" initialConfig={maliciousConfig} />);

    expect(screen.getByTestId('link-bio-btn-book_direct')).toHaveAttribute('href', 'https://stay.coorghills.in/');
    expect(screen.queryByTestId('link-bio-btn-offers')).toBeNull();
    expect(screen.queryByTestId('link-bio-btn-whatsapp')).toBeNull();
    expect(screen.queryByTestId('link-bio-btn-directions')).toBeNull();
  });
});
