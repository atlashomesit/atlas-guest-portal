/** HSL-083: dorm bunk amenity chips and card pills on the storefront search. */
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { vi } from 'vitest';

import { CurrencyProvider } from '../contexts/CurrencyContext';
import SearchPage from '../pages/SearchPage';
import type { PublicListing } from '../api/listingClient';
import { settle } from '../test/settle';

const base = { maxGuests: 6, baseNightlyRate: 600, propertyAddress: 'Goa', photoUrls: [], accommodationType: 'HostelDorm' };
const curtained = { ...base, id: 100871, name: 'Curtain Dorm', amenityCodes: ['privacy_curtain', 'under_bed_locker'] } as PublicListing;
const plain = { ...base, id: 100872, name: 'Plain Dorm', amenityCodes: ['wifi'] } as PublicListing;

vi.mock('../api/listingClient', () => ({
  fetchPublicListings: () => Promise.resolve([curtained, plain]),
}));

vi.mock('../runtime-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../runtime-config')>();
  return { ...actual, getApiBaseUrl: () => 'https://api.example.com', getGlobalDiscountPercent: () => 0 };
});

vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));

describe('SearchPage dorm bunk amenities (HSL-083)', () => {
  it('shows declared pills only and the chip filters to dorms that declare it', async () => {
    render(
      <CurrencyProvider>
        <MemoryRouter initialEntries={['/search']}>
          <SearchPage />
        </MemoryRouter>
      </CurrencyProvider>,
    );
    await settle();
    expect(screen.getAllByTestId('dorm-bunk-pills')).toHaveLength(1);
    expect(screen.getByTestId('dorm-bunk-pills')).toHaveTextContent('Privacy curtain');

    fireEvent.click(screen.getByTestId('search-filter-dorm-privacy_curtain'));
    await settle();
    expect(screen.getByText('Curtain Dorm')).toBeInTheDocument();
    expect(screen.queryByText('Plain Dorm')).not.toBeInTheDocument();
  });
});
