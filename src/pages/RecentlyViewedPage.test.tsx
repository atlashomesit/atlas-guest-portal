import { settle } from '@/test/settle';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import RecentlyViewedPage from './RecentlyViewedPage';

const mockItems = [
  {
    listingId: 101,
    path: '/homes/goa/villa-101',
    name: 'Sub-Rupee Villa',
    location: 'Goa',
    pricePerNight: 4500,
    viewedAtUtc: '2026-12-10T22:00:00Z',
  },
  {
    listingId: 102,
    path: '/homes/goa/villa-102',
    name: 'Bad Date Villa',
    location: 'Goa',
    pricePerNight: 5000,
    viewedAtUtc: 'not-a-date',
  },
];

vi.mock('../utils/guestHistory', () => ({
  getRecentlyViewed: () => mockItems,
  clearRecentlyViewed: vi.fn(),
  isFavorite: () => false,
  toggleFavorite: vi.fn(),
}));

vi.mock('../api/listingClient', () => ({
  fetchPublicListings: vi.fn().mockResolvedValue([
    { id: 101, baseNightlyRate: 4500.4, isGstRegistered: false },
    { id: 102, baseNightlyRate: 4200, isGstRegistered: false },
  ]),
}));

vi.mock('../hooks/useTenantProcessingFee', () => ({
  useTenantProcessingFee: () => 0,
}));

vi.mock('../contexts/CurrencyContext', () => ({
  useCurrency: () => ({ format: (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}` }),
}));

vi.mock('../components/SEO', () => ({
  default: () => null,
}));

describe('RecentlyViewedPage (DATA-009)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('hides zero-rupee price deltas, renders IST viewed date, and omits Invalid Date', async () => {
    render(
      <MemoryRouter>
        <RecentlyViewedPage />
      </MemoryRouter>,
    );

    await settle();
      expect(screen.getByTestId('recently-viewed-price-was-102')).toBeTruthy();
    ;

    // Sub-rupee delta (4500.4 vs 4500) must not render "Was ₹4,500 · ↑ ₹0 higher"
    expect(screen.queryByTestId('recently-viewed-price-was-101')).toBeNull();
    // Genuine lower price (4200 vs 5000) renders
    expect(screen.getByTestId('recently-viewed-price-was-102').textContent).toContain('₹800 lower');
    // 2026-12-10T22:00:00Z is 2026-12-11 03:30 IST
    expect(screen.getByText(/Viewed 11 Dec 2026/)).toBeTruthy();
    // Bad date must not render "Invalid Date"
    expect(document.body.textContent).not.toContain('Invalid Date');
  });
});
