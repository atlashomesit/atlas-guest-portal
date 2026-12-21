import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import DpdpFiduciaryNotice from './DpdpFiduciaryNotice';
import CookieConsentBanner from '../CookieConsentBanner';
import { resetCookieConsent } from '../../utils/cookieConsent';

vi.mock('../../tenant/tenantContext', () => ({ getTenantContext: () => null }));
vi.mock('../../tenant/tenantOverrides', () => ({ getTenantOverrides: () => ({}) }));

afterEach(() => {
  window.history.replaceState({}, '', '/');
  resetCookieConsent();
});

describe('TASK-1040617 privacy links keep the marketplace context', () => {
  it('fiduciary notice keeps ?brand=atlastays', () => {
    window.history.replaceState({}, '', '/?brand=atlastays');
    render(<DpdpFiduciaryNotice hostName="Host" />);
    expect(screen.getByTestId('dpdp-fiduciary-notice-privacy-link').getAttribute('href')).toBe('/privacy?brand=atlastays');
  });
  it('fiduciary notice stays /privacy on a tenant site', () => {
    render(<DpdpFiduciaryNotice hostName="Host" />);
    expect(screen.getByTestId('dpdp-fiduciary-notice-privacy-link').getAttribute('href')).toBe('/privacy');
  });
  it('cookie banner keeps ?brand=atlastays', () => {
    render(<MemoryRouter initialEntries={['/?brand=atlastays']}><CookieConsentBanner /></MemoryRouter>);
    const link = screen.getAllByRole('link').find((a) => /privacy/i.test(a.textContent ?? ''));
    expect(link?.getAttribute('href')).toBe('/privacy?brand=atlastays');
  });
  it('cookie banner stays /privacy on a tenant site', () => {
    render(<MemoryRouter initialEntries={['/']}><CookieConsentBanner /></MemoryRouter>);
    const link = screen.getAllByRole('link').find((a) => /privacy/i.test(a.textContent ?? ''));
    expect(link?.getAttribute('href')).toBe('/privacy');
  });
});
