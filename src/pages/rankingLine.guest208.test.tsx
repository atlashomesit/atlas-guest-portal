/** GUEST-208: the public ranking line says what the code does, and says so when paid placement is on. */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CurrencyProvider } from '../contexts/CurrencyContext';
import SearchPage from './SearchPage';
import en from '../i18n/locales/en.json';
import { settle } from '../test/settle';

vi.mock('../runtime-config', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../runtime-config')>()),
  getApiBaseUrl: () => 'https://api.example.com',
  getGlobalDiscountPercent: () => 0,
}));
vi.mock('@/components/SEO', () => ({ default: () => null }));
vi.mock('@/components/map/MultiPinMap', () => ({ default: () => null }));
vi.mock('@/components/ReviewSummary', () => ({ default: () => null }));
vi.mock('@/components/ui/OptimizedImage', () => ({ default: () => null }));
vi.mock('@/utils/marketplaceListingCover', () => ({ enrichMarketplaceCoverItems: async <T,>(items: T[]) => items }));

const serve = (paidPlacementOn: boolean) =>
  vi.stubGlobal('fetch', vi.fn(async (input: unknown) => {
    const url = String(input);
    const body = url.includes('/marketplace/listings')
      ? { items: [{ id: 1, tenantSlug: 'grove', title: 'Home', slug: '1', city: 'Goa', pricePerNight: 5000, maxGuests: 2 }], total: 1, paidPlacementOn }
      : url.includes('/marketplace/properties') ? [] : {};
    return { ok: true, status: 200, json: async () => body };
  }));

const show = async () => {
  render(
    <CurrencyProvider>
      <MemoryRouter initialEntries={['/search?brand=atlastays']}><SearchPage /></MemoryRouter>
    </CurrencyProvider>,
  );
  await settle();
  await settle();
  return screen.getByTestId('search-ranking-explained');
};

beforeEach(() => window.history.replaceState({}, '', '/?brand=atlastays'));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.sessionStorage.clear();
  window.history.replaceState({}, '', '/');
});

describe('GUEST-208: ranking line', () => {
  it('says paid placement lifts homes when the server says it is on', async () => {
    serve(true);
    expect(await show()).toHaveTextContent(en.marketplaceLegal.rankingPaid);
  });

  it('does not say it when paid placement is off', async () => {
    serve(false);
    expect(await show()).not.toHaveTextContent(en.marketplaceLegal.rankingPaid);
  });

  it('every language says how a home with fewer than three ratings is scored', () => {
    const dir = path.resolve(__dirname, '../i18n/locales');
    for (const f of readdirSync(dir).filter((n) => n.endsWith('.json'))) {
      const line: string = JSON.parse(readFileSync(path.join(dir, f), 'utf8')).marketplaceLegal.rankingBody;
      expect(line, f).toMatch(/4\D+5|5\D+4/);
    }
  });
});
