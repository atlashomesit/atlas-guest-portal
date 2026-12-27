/**
 * @vitest-environment jsdom
 *
 * NEW-GCP-114 (Row 11): SearchPage filters out listings where searched adults > maxAdults
 * or searched children > maxChildren (including maxChildren === 0 adults-only rooms).
 */
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CurrencyProvider } from '../contexts/CurrencyContext';
import SearchPage from './SearchPage';
import type { PublicListing } from '../api/listingClient';
import { settle } from '../test/settle';

const base = { baseNightlyRate: 2500, propertyAddress: 'Goa', photoUrls: [], amenityCodes: [] };
const rooms = [
  { ...base, id: 200101, propertyId: 1, name: 'Two Adult Max', maxGuests: 4, maxAdults: 2, maxChildren: 2 },
  { ...base, id: 200102, propertyId: 1, name: 'Adults Only Loft', maxGuests: 4, maxAdults: 4, maxChildren: 0 },
  { ...base, id: 200103, propertyId: 1, name: 'Family Villa', maxGuests: 4, maxAdults: 3, maxChildren: 2 },
  { ...base, id: 200104, propertyId: 1, name: 'Flexible Cottage', maxGuests: 4, maxAdults: null, maxChildren: null },
  { ...base, id: 200105, propertyId: 1, name: 'Strict Infant Suite', maxGuests: 2, maxAdults: null, maxChildren: null, infantsCountTowardGuestLimit: true },
  { ...base, id: 200106, propertyId: 1, name: 'Free Infant Suite', maxGuests: 2, maxAdults: null, maxChildren: null, infantsCountTowardGuestLimit: false },
] as PublicListing[];

vi.mock('../api/listingClient', () => ({ fetchPublicListings: () => Promise.resolve(rooms) }));
vi.mock('../runtime-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../runtime-config')>();
  return { ...actual, getApiBaseUrl: () => 'https://api.example.com', getGlobalDiscountPercent: () => 0 };
});
vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));

async function renderSearch(query: string) {
  render(
    <CurrencyProvider>
      <MemoryRouter initialEntries={[`/search${query}`]}>
        <SearchPage />
      </MemoryRouter>
    </CurrencyProvider>,
  );
  await settle();
  await settle();
}

afterEach(cleanup);

describe('NEW-GCP-114 SearchPage maxAdults & maxChildren filtering', () => {
  it('excludes rooms where adults > maxAdults or children > maxChildren (including adults-only rooms)', async () => {
    await renderSearch('?adults=3&children=1&guests=4');

    expect(screen.queryByText(/Two Adult Max/i)).toBeNull();
    expect(screen.queryByText(/Adults Only Loft/i)).toBeNull();
    expect(screen.getByText(/Family Villa/i)).toBeInTheDocument();
    expect(screen.getByText(/Flexible Cottage/i)).toBeInTheDocument();
  });

  it('allows adults-only rooms when children=0 and adults fits maxAdults', async () => {
    await renderSearch('?adults=4&children=0&guests=4');

    expect(screen.queryByText(/Two Adult Max/i)).toBeNull();
    expect(screen.queryByText(/Family Villa/i)).toBeNull();
    expect(screen.getByText(/Adults Only Loft/i)).toBeInTheDocument();
    expect(screen.getByText(/Flexible Cottage/i)).toBeInTheDocument();
  });

  it('R11-P26 Row 8: excludes rooms with infantsCountTowardGuestLimit when guests + infants > maxGuests', async () => {
    await renderSearch('?adults=2&guests=2&infants=1');

    expect(screen.queryByText(/Strict Infant Suite/i)).toBeNull();
    expect(screen.getByText(/Free Infant Suite/i)).toBeInTheDocument();
  });
});
