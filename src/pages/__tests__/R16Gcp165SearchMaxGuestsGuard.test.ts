/**
 * @vitest-environment jsdom
 *
 * R16-Portals-G8 / GCP-165:
 * 1. Behavioral proofs:
 *    - `/search?guests=25` filters OUT a MaxGuests=20 room and MATCHES a MaxGuests=30 villa and a 25-bed HostelDorm.
 *    - `/search?guests=25&flex=plus_minus_3` forwards `guests=25` (never downgraded to 20) to `/api/availability/flexible`
 *      and filters out MaxGuests=20 flex matches while retaining MaxGuests=30.
 *    - `/search?guests=120` never clamps down to 100, excluding even a MaxGuests=100 listing.
 *    - `AirbnbSearchBar` exports `MAX_GUESTS === 100` and hydrates `/?guests=25` without clamping to 20.
 * 2. Permanent repo-wide static ratchet guards across `atlas-guest-portal/src/**`:
 *    - ZERO `MAX_GUESTS = 20` or `MAX_GUESTS_FILTER = 20` constants.
 *    - ZERO raw `'hosteldorm'` string comparisons outside `src/utils/dormListing.ts`.
 */
import '@testing-library/jest-dom/vitest';
import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { CurrencyProvider } from '@/contexts/CurrencyContext';
import AirbnbSearchBar, { MAX_GUESTS } from '@/components/marketplace/airbnbSearch/AirbnbSearchBar';
import type { PublicListing } from '@/api/listingClient';
import { settle } from '@/test/settle';
import SearchPage from '../SearchPage';

const fixtures = [
  {
    id: 165001,
    propertyId: 1,
    name: 'Twenty Guest Villa',
    maxGuests: 20,
    effectiveMaxGuests: 20,
    baseNightlyRate: 12000,
    propertyAddress: 'Goa',
    photoUrls: [],
    amenityCodes: [],
  },
  {
    id: 165002,
    propertyId: 1,
    name: 'Thirty Guest Estate',
    maxGuests: 30,
    effectiveMaxGuests: 30,
    baseNightlyRate: 25000,
    propertyAddress: 'Goa',
    photoUrls: [],
    amenityCodes: [],
  },
  {
    id: 165003,
    propertyId: 1,
    name: 'Twenty-Five Bed Hostel Dorm',
    maxGuests: 1,
    effectiveMaxGuests: 25,
    accommodationType: 'HostelDorm',
    quantity: 25,
    baseNightlyRate: 699,
    propertyAddress: 'Goa',
    photoUrls: [],
    amenityCodes: [],
  },
  {
    id: 165004,
    propertyId: 1,
    name: 'Hundred Guest Retreat',
    maxGuests: 100,
    effectiveMaxGuests: 100,
    baseNightlyRate: 85000,
    propertyAddress: 'Goa',
    photoUrls: [],
    amenityCodes: [],
  },
] as PublicListing[];

vi.mock('@/api/listingClient', () => ({
  fetchPublicListings: () => Promise.resolve(fixtures),
  prefetchListingDetails: () => undefined,
}));
vi.mock('@/runtime-config', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/runtime-config')>();
  return { ...actual, getApiBaseUrl: () => 'https://api.example.test', getGlobalDiscountPercent: () => 0 };
});
vi.mock('@/api/client', () => ({
  buildApiUrl: (p: string) => `https://api.example.test${p}`,
  getApiHeaders: () => ({}),
  getOrderRequestHeaders: () => ({}),
}));

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__' || entry.name === 'test' || entry.name === 'node_modules') continue;
      walkSourceFiles(full, out);
    } else if (entry.isFile()) {
      if (!/\.(ts|tsx|js|jsx)$/.test(entry.name)) continue;
      if (/\.(test|spec)\.(ts|tsx|js|jsx)$/.test(entry.name)) continue;
      out.push(full);
    }
  }
  return out;
}

function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/[^\n]*/g, '$1');
}

describe('GCP-165 Search max guests ceiling & static ratchet guards (atlas-guest-portal)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('matches canonical ceiling 100 on AirbnbSearchBar and hydrates ?guests=25 without clamping to 20', async () => {
    expect(MAX_GUESTS).toBe(100);
    render(
      React.createElement(
        MemoryRouter,
        { initialEntries: ['/?city=Goa&guests=25'] },
        React.createElement(AirbnbSearchBar),
      ),
    );
    await settle();
    expect(screen.getByText('25 guests')).toBeInTheDocument();
  });

  it('/search?guests=25 excludes MaxGuests=20 room and matches MaxGuests=30 villa and 25-bed dorm', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));

    render(
      React.createElement(
        CurrencyProvider,
        null,
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/search?guests=25'] },
          React.createElement(SearchPage),
        ),
      ),
    );
    await settle();
    await settle();

    expect(screen.queryByText(/Twenty Guest Villa/i)).toBeNull();
    expect(screen.getByText(/Thirty Guest Estate/i)).toBeInTheDocument();
    expect(screen.getByText(/Twenty-Five Bed Hostel Dorm/i)).toBeInTheDocument();
    expect(screen.getByText(/Hundred Guest Retreat/i)).toBeInTheDocument();

    const guestInput = document.getElementById('filter-guests') as HTMLInputElement | null;
    expect(guestInput).not.toBeNull();
    expect(guestInput?.max).toBe('100');
    expect(guestInput?.value).toBe('25');
  });

  it('/search?guests=25&flex=plus_minus_3 forwards guests=25 to /api/availability/flexible and filters out MaxGuests=20 flex matches', async () => {
    const requestedUrls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = typeof input === 'string' ? input : input.toString();
        requestedUrls.push(url);
        if (url.includes('/api/availability/flexible')) {
          return new Response(
            JSON.stringify({
              matches: [
                { listingId: 165001, checkIn: '2027-02-10', checkOut: '2027-02-12', allInTotal: 24000, currency: 'INR' },
                { listingId: 165002, checkIn: '2027-02-10', checkOut: '2027-02-12', allInTotal: 50000, currency: 'INR' },
              ],
            }),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify([]), { status: 200, headers: { 'Content-Type': 'application/json' } });
      }),
    );

    render(
      React.createElement(
        CurrencyProvider,
        null,
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/search?guests=25&checkIn=2027-02-10&checkOut=2027-02-12&flex=plus_minus_3'] },
          React.createElement(SearchPage),
        ),
      ),
    );
    await settle();
    await settle();

    const flexUrl = requestedUrls.find((u) => u.includes('/api/availability/flexible'));
    expect(flexUrl).toBeDefined();
    const flexParams = new URL(flexUrl!).searchParams;
    expect(flexParams.get('guests')).toBe('25');

    expect(screen.queryByTestId('flex-match-pill-165001')).toBeNull();
    expect(screen.getByTestId('flex-match-pill-165002')).toBeInTheDocument();
  });

  it('/search?guests=120 does not silently clamp down to 100 and excludes even a MaxGuests=100 retreat', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));

    render(
      React.createElement(
        CurrencyProvider,
        null,
        React.createElement(
          MemoryRouter,
          { initialEntries: ['/search?guests=120'] },
          React.createElement(SearchPage),
        ),
      ),
    );
    await settle();
    await settle();

    expect(screen.queryByTestId('guest-search-results')).toBeNull();
    expect(screen.getByTestId('search-empty-state')).toBeInTheDocument();
    expect(screen.getByTestId('search-party-too-big')).toHaveTextContent(/120/);
  });

  it('STATIC RATCHET: zero MAX_GUESTS = 20 or MAX_GUESTS_FILTER = 20 constants across atlas-guest-portal/src/**', () => {
    const srcRoot = path.resolve(__dirname, '..', '..');
    const files = walkSourceFiles(srcRoot);
    const violations: string[] = [];
    const maxGuests20Re = /\bMAX_GUESTS(?:_FILTER)?\s*(?::\s*number\s*)?=\s*20\b/g;

    for (const file of files) {
      const code = stripComments(fs.readFileSync(file, 'utf8'));
      const rel = path.relative(srcRoot, file).replace(/\\/g, '/');
      if (maxGuests20Re.test(code)) {
        violations.push(rel);
      }
      maxGuests20Re.lastIndex = 0;
    }

    expect(violations).toEqual([]);
  });

  it('STATIC RATCHET: zero raw "hosteldorm" string comparisons outside src/utils/dormListing.ts', () => {
    const srcRoot = path.resolve(__dirname, '..', '..');
    const files = walkSourceFiles(srcRoot);
    const violations: string[] = [];
    const rawHostelDormCompareRe =
      /(?:===|!==|==|!=|\.(?:includes|startsWith|endsWith|localeCompare)\s*\()\s*['"`]\s*hosteldorm\s*['"`]|['"`]\s*hosteldorm\s*['"`]\s*(?:===|!==|==|!=)/gi;

    for (const file of files) {
      const rel = path.relative(srcRoot, file).replace(/\\/g, '/');
      if (rel === 'utils/dormListing.ts') continue;
      const code = stripComments(fs.readFileSync(file, 'utf8'));
      if (rawHostelDormCompareRe.test(code)) {
        violations.push(rel);
      }
      rawHostelDormCompareRe.lastIndex = 0;
    }

    expect(violations).toEqual([]);
  });
});
