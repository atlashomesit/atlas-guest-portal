import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import GuestReadyHostBadge from './GuestReadyHostBadge';
import MarketplaceHostIdentity from './MarketplaceHostIdentity';
import ListingCard from '@/components/apartments/ListingCard';
import { CurrencyProvider } from '@/contexts/CurrencyContext';
import { BookingProvider } from '@/contexts/BookingContext';
import { settle } from '@/test/settle';

describe('HENG-015 GuestReadyHostBadge (Row 12)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders nothing when not earned', () => {
    const { container } = render(<GuestReadyHostBadge earned={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders a white-label-safe Guest-Ready Host badge with zero Atlas branding and opens details dialog', () => {
    render(
      <GuestReadyHostBadge
        earned
        badge={{
          code: 'guest_ready_host',
          label: 'Guest-Ready Host',
          description: 'Verified property setup, online checkout ready, and active host communication.',
        }}
      />,
    );

    const button = screen.getByTestId('guest-ready-host-badge');
    expect(button).toHaveTextContent('Guest-Ready Host');
    expect(button.textContent).not.toMatch(/atlas/i);

    fireEvent.click(button);
    const dialog = screen.getByTestId('guest-ready-host-details-modal');
    expect(dialog).toBeInTheDocument();
    expect(dialog.textContent).toContain('Verified property setup, online checkout ready, and active host communication.');
    expect(dialog.textContent).not.toMatch(/atlas/i);

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('guest-ready-host-details-modal')).not.toBeInTheDocument();
  });

  it('renders GuestReadyHostBadge on MarketplaceHostIdentity when public marketplace payload earns it', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue({
      ok: true,
      json: async () => ({
        listingId: 42,
        hostIdentityVerified: false,
        topHost: false,
        topHostStats: null,
        isLocationVerified: false,
        isGuestReadyHost: true,
        engagementBadge: {
          code: 'guest_ready_host',
          label: 'Guest-Ready Host',
          description: 'Verified property setup, online checkout ready, and active host communication.',
        },
      }),
    } as Response);

    render(
      <MemoryRouter>
        <MarketplaceHostIdentity listingId={42} marketplace hostSlug="palm-villa" />
      </MemoryRouter>,
    );

    await settle();
    const badge = screen.getByTestId('guest-ready-host-badge');
    expect(badge).toHaveTextContent('Guest-Ready Host');
    expect(badge.textContent).not.toMatch(/atlas/i);
  });

  it('renders GuestReadyHostBadge on direct storefront ListingCard when isGuestReadyHost is true', () => {
    render(
      <MemoryRouter>
        <CurrencyProvider>
          <BookingProvider>
            <ListingCard
              id="101"
              name="Palm Suite"
              location="Goa"
              image="/test.jpg"
              price={4500}
              rating={4.8}
              reviews={12}
              reviewCount={12}
              propertyType="Villa"
              guests={4}
              petFriendly={false}
              isGuestReadyHost
              engagementBadge={{
                code: 'guest_ready_host',
                label: 'Guest-Ready Host',
                description: 'Verified property setup, online checkout ready, and active host communication.',
              }}
            />
          </BookingProvider>
        </CurrencyProvider>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('guest-ready-host-badge')).toHaveTextContent('Guest-Ready Host');
  });
});
