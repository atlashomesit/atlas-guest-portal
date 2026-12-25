/** GCP-027: an empty search for more guests than any room takes says what to do next. */
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CurrencyProvider } from '../contexts/CurrencyContext';
import SearchPage from './SearchPage';
import type { PublicListing } from '../api/listingClient';
import { settle } from '../test/settle';

const base = { baseNightlyRate: 600, propertyAddress: 'Goa', photoUrls: [], amenityCodes: [] };
const rooms = [
  { ...base, id: 100871, propertyId: 1, name: 'Room One', maxGuests: 4 },
  { ...base, id: 100872, propertyId: 1, name: 'Room Two', maxGuests: 3 },
  { ...base, id: 100873, propertyId: 2, name: 'Cottage', maxGuests: 2 },
] as PublicListing[];

vi.mock('../api/listingClient', () => ({ fetchPublicListings: () => Promise.resolve(rooms) }));
vi.mock('../runtime-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../runtime-config')>();
  return { ...actual, getApiBaseUrl: () => 'https://api.example.com', getGlobalDiscountPercent: () => 0 };
});
vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));

async function search(query: string) {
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

describe('GCP-027 empty search for a big party', () => {
  it('shows no size line on a 1-guest empty search', async () => {
    await search('?guests=1&longStay=true');
    expect(screen.getByTestId('search-empty-state')).toBeInTheDocument();
    expect(screen.queryByTestId('search-party-too-big')).toBeNull();
  });

  it('says to book two rooms when two rooms of one property add up to the party', async () => {
    await search('?guests=7');
    expect(screen.getByTestId('search-party-too-big')).toHaveTextContent('No single room here takes 7 guests. Book two rooms');
  });

  it('does not offer two rooms when no property has two rooms that add up', async () => {
    await search('?guests=8');
    const line = screen.getByTestId('search-party-too-big');
    expect(line).toHaveTextContent('No single room here takes 8 guests.');
    expect(line).not.toHaveTextContent('two rooms');
  });
});
