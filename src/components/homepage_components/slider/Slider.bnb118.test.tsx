import { settle } from '@/test/settle';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Slider from './Slider';

let mockLanguage = 'en';

vi.mock('../../../hooks/useTranslation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useTranslation')>();
  return {
    ...actual,
    useTranslation: () => ({ ...actual.useTranslation(), language: mockLanguage }),
  };
});
vi.mock('@/hooks/useTranslation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useTranslation')>();
  return {
    ...actual,
    useTranslation: () => ({ ...actual.useTranslation(), language: mockLanguage }),
  };
});

vi.mock('../../../tenant/tenantContext', () => ({
  getTenantContext: () => ({
    slug: 'misty-hills',
    name: 'Misty Hills B&B',
    websiteWelcomeHeadline: 'Misty mornings in Ooty',
    websiteWelcomeSubline: 'Family-run hillside guesthouse',
  }),
}));

vi.mock('../../../tenant/tenantResolver', () => ({
  getTenantSlug: () => 'misty-hills',
}));

vi.mock('../../../hooks/useTenantListings', () => ({
  useTenantListings: () => ({ properties: [] }),
}));

vi.mock('../../../hooks/useHostelSkipGuestCount', () => ({
  useHostelSkipGuestCount: () => false,
}));

vi.mock('../../availability/SearchAvailabilityWidget', () => ({
  SearchAvailabilityWidget: () => <div data-testid="mock-search-widget" />,
}));

describe('Slider hero localization (BNB-118)', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    mockLanguage = 'en';
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches /api/public/website-story?locale= when switching en -> hi and restores English cleanly on hi -> en', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          welcomeHeadline: 'ऊटी की धुंध भरी सुबहें',
          welcomeSubline: 'परिवार द्वारा संचालित पहाड़ी गेस्टहाउस',
          isAutoTranslated: true,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const { rerender } = render(
      <MemoryRouter>
        <Slider />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('hero-headline')).toHaveTextContent('Misty mornings in Ooty');
    expect(screen.getByTestId('hero-subline')).toHaveTextContent('Family-run hillside guesthouse');
    expect(fetchMock).not.toHaveBeenCalled();

    // Switch to Hindi
    mockLanguage = 'hi';
    rerender(
      <MemoryRouter>
        <Slider />
      </MemoryRouter>,
    );

    await settle();
      expect(screen.getByTestId('hero-headline')).toHaveTextContent('ऊटी की धुंध भरी सुबहें');
    ;
    expect(screen.getByTestId('hero-subline')).toHaveTextContent('परिवार द्वारा संचालित पहाड़ी गेस्टहाउस');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('/api/public/website-story?');
    expect(url).toContain('tenantSlug=misty-hills');
    expect(url).toContain('locale=hi');

    // Switch back to English -> restores original host copy without stale Hindi state
    mockLanguage = 'en';
    rerender(
      <MemoryRouter>
        <Slider />
      </MemoryRouter>,
    );

    await settle();
      expect(screen.getByTestId('hero-headline')).toHaveTextContent('Misty mornings in Ooty');
    ;
    expect(screen.getByTestId('hero-subline')).toHaveTextContent('Family-run hillside guesthouse');

    // Re-switch to Hindi -> served from in-memory cache (no second fetch)
    mockLanguage = 'hi';
    rerender(
      <MemoryRouter>
        <Slider />
      </MemoryRouter>,
    );

    await settle();
      expect(screen.getByTestId('hero-headline')).toHaveTextContent('ऊटी की धुंध भरी सुबहें');
    ;
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
