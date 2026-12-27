/** HENG-012-FIX: Guest-Ready Host badge on direct storefront SearchPage cards with zero Atlas branding. */
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { CurrencyProvider } from '../contexts/CurrencyContext';
import SearchPage from '../pages/SearchPage';
import type { PublicListing } from '../api/listingClient';
import { settle } from '../test/settle';

const readyBadge = {
  code: 'guest_ready_host',
  label: 'Guest-Ready Host',
  description: 'Verified property setup, online checkout ready, and active host communication.',
};

const readyListing: PublicListing = {
  id: 801,
  maxGuests: 4,
  propertyName: 'Palm Coast Villa',
  propertyAddress: 'Goa',
  name: 'Garden-view room',
  displayName: 'Garden-view room',
  baseNightlyRate: 4500,
  photoUrls: [],
  coverPhotoUrl: null,
  isGuestReadyHost: true,
  engagementBadge: readyBadge,
};

const plainListing: PublicListing = {
  id: 802,
  maxGuests: 2,
  propertyName: 'Palm Coast Villa',
  propertyAddress: 'Goa',
  name: 'Courtyard studio',
  displayName: 'Courtyard studio',
  baseNightlyRate: 3000,
  photoUrls: [],
  coverPhotoUrl: null,
  isGuestReadyHost: false,
  engagementBadge: null,
};

vi.mock('../api/listingClient', () => ({
  fetchPublicListings: () => Promise.resolve([readyListing, plainListing]),
}));

vi.mock('../runtime-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../runtime-config')>();
  return { ...actual, getApiBaseUrl: () => 'https://api.example.com', getGlobalDiscountPercent: () => 0 };
});

vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));

describe('SearchPage Guest-Ready Host badge (HENG-012-FIX)', () => {
  it('renders GuestReadyHostBadge only for qualifying listings with zero Atlas branding', async () => {
    render(
      <CurrencyProvider>
        <MemoryRouter initialEntries={['/search']}>
          <SearchPage />
        </MemoryRouter>
      </CurrencyProvider>,
    );

    await settle();
    const badges = screen.getAllByTestId('guest-ready-host-badge');
    expect(badges).toHaveLength(1);
    expect(badges[0]).toHaveTextContent('Guest-Ready Host');
    expect(badges[0].textContent).not.toMatch(/atlas/i);
  });
});
