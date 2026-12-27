import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import AirbnbSearchBar from '../components/marketplace/airbnbSearch/AirbnbSearchBar';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k: string) => k }),
}));

afterEach(() => cleanup());

describe('Mobile UX 30-Day Sprint Wave 5 — Guest Portal /search ergonomics', () => {
  it('renders >=44px mobile destination input and compact mobile trigger pill when compactMobile is set', () => {
    render(
      <MemoryRouter initialEntries={['/search']}>
        <AirbnbSearchBar compactMobile />
      </MemoryRouter>,
    );

    const pill = screen.getByTestId('airbnb-search-mobile-pill');
    expect(pill).toBeTruthy();

    const destInput = screen.getByTestId('airbnb-search-destination');
    expect(destInput.className).toContain('min-h-11');
  });
});
