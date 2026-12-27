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

  // GUEST-214 added the last sentence.
  // Ruled 25 Dec: ratings move a home far less than a recent stay does, and the line must say it in that order.
  const RULED = 'This is a mix, not a strict order. Whether the listing has a price, a photo and an address counts most; then how recently a stay began. Guest ratings of four stars and up make only a small difference (lower ones are not counted, and a home with fewer than three is scored as 4 out of 5). Hosts who have completed more of their Atlas setup, use Atlas more and get bookings online directly also get a small lift. For one or two guests, large group homes come after the rest. Reviews we cannot match to one room do not affect the order.';
  const RECENCY_THEN_RATINGS: Record<string, [string, string]> = {
    ar: ['حداثة', 'تقييمات'], bn: ['সম্প্রতি', 'রেটিং'], de: ['wie kürzlich', 'Gästebewertungen'],
    en: ['recently a stay began', 'Guest ratings'], es: ['reciente', 'valoraciones'], fr: ['récent', 'notes'],
    hi: ['हाल', 'रेटिंग'], it: ['recente', 'voti'], ja: ['直近', '評価'], kn: ['ಇತ್ತೀಚೆಗೆ', 'ರೇಟಿಂಗ್'],
    ko: ['최근', '평점'], ml: ['അടുത്തിടെ', 'റേറ്റിംഗ'], mr: ['अलीकडे', 'रेटिंग'], pt: ['recente', 'classificações'],
    ru: ['недавно', 'Оценки'], ta: ['சமீபத்தில்', 'மதிப்பீடு'], te: ['ఇటీవల', 'రేటింగ్'], zh: ['最近', '评分'],
  };

  it('says the ruled English', () => {
    expect(en.marketplaceLegal.rankingBody).toBe(RULED);
  });

  it('every language names how recent a stay is before guest ratings', () => {
    const dir = path.resolve(__dirname, '../i18n/locales');
    const files = readdirSync(dir).filter((n) => n.endsWith('.json'));
    expect(files).toHaveLength(Object.keys(RECENCY_THEN_RATINGS).length);
    for (const f of files) {
      const line: string = JSON.parse(readFileSync(path.join(dir, f), 'utf8')).marketplaceLegal.rankingBody;
      const [recency, ratings] = RECENCY_THEN_RATINGS[f.replace('.json', '')];
      expect(line, f).toContain(recency);
      expect(line, f).toContain(ratings);
      expect(line.indexOf(recency), f).toBeLessThan(line.indexOf(ratings));
    }
  });
});
