import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import UnknownSubdomainScreen from './UnknownSubdomainScreen';
import {
  _resetTenantContextForTests,
  resolveFromDomain,
  UnknownSubdomainError,
} from '../tenant/tenantContext';
import { _resetTenantResolutionForTests, isAtlastaysTenantSubdomain } from '../tenant/tenantResolver';

const UNKNOWN_BODY = { error: 'Tenant not found for domain.' };

const answer = (status: number, body: unknown) =>
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue({ ok: false, status, json: async () => body }),
  );

describe('UnknownSubdomainScreen', () => {
  it('is a neutral not-found page with no links or images, and retitles the tab', () => {
    const { container } = render(<UnknownSubdomainScreen />);
    expect(screen.getByTestId('unknown-subdomain')).toBeTruthy();
    expect(screen.getByRole('heading').textContent).toBe('Page not found');
    expect(container.querySelector('a, img')).toBeNull();
    expect(container.textContent).not.toMatch(/atlas/i);
    expect(document.title).toBe('Page not found');
  });
});

describe('resolveFromDomain on a host no tenant owns', () => {
  beforeEach(() => {
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
  });
  afterEach(() => vi.unstubAllGlobals());

  it.each(['aesthetichomestay.atlastays.com', 'www.aesthetichomestay.atlastays.com', 'AestheticHomestay.atlastays.com'])(
    'throws UnknownSubdomainError for %s, so boot cannot fall back to tenantKey',
    async (host) => {
      answer(404, UNKNOWN_BODY);
      await expect(resolveFromDomain('https://api.example', host)).rejects.toBeInstanceOf(UnknownSubdomainError);
    },
  );

  it.each([
    'atlastays.com',
    'www.atlastays.com',
    'dev.atlastays.com',
    'qa.atlastays.com',
    'stay.example.com',
    'notatlastays.com',
    'localhost',
  ])('keeps the null fallback for %s', async (host) => {
    answer(404, UNKNOWN_BODY);
    await expect(resolveFromDomain('https://api.example', host)).resolves.toBeNull();
  });

  it.each([
    [500, { error: 'boom' }],
    [503, UNKNOWN_BODY],
    [429, {}],
    [404, {}],
  ])('keeps the null fallback on a %s that is not the definitive answer', async (status, body) => {
    answer(status, body);
    await expect(resolveFromDomain('https://api.example', 'hillside.atlastays.com')).resolves.toBeNull();
  });

  it('keeps the null fallback on a network error or a non-JSON 404', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(resolveFromDomain('https://api.example', 'hillside.atlastays.com')).resolves.toBeNull();

    _resetTenantContextForTests();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 404, json: async () => { throw new SyntaxError('html'); } }),
    );
    await expect(resolveFromDomain('https://api.example', 'hillside.atlastays.com')).resolves.toBeNull();
  });

  it('classifies only non-marketplace atlastays.com subdomains as tenant sites', () => {
    expect(isAtlastaysTenantSubdomain('hillside.atlastays.com')).toBe(true);
    expect(isAtlastaysTenantSubdomain('www.atlastays.com')).toBe(false);
    expect(isAtlastaysTenantSubdomain('atlastays.com')).toBe(false);
  });
});
