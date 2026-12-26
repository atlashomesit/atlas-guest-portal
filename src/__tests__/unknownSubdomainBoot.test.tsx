/**
 * @vitest-environment jsdom
 * @vitest-environment-options {"url":"https://aesthetichomestay.atlastays.com/"}
 */
// Boots the real src/main.tsx on a misspelled tenant subdomain, with the runtime config production served there
// (tenantKey "atlas"). App is stubbed: whether it renders is what decides if another tenant's rooms can appear.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';

vi.mock('../App.tsx', () => ({ default: () => <div data-testid="app-stub" /> }));
vi.mock('../components/TenantJsonLd', () => ({ default: () => null }));

const json = (status: number, body: unknown) =>
  ({ ok: status < 400, status, json: async () => body, clone: () => json(status, body) }) as unknown as Response;

async function boot(fromDomainStatus: number, fromDomainBody: unknown): Promise<string[]> {
  const requested: string[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      requested.push(url);
      if (url.includes('atlas-runtime-config.json')) {
        return json(200, { apiBaseUrl: 'https://api.example', environment: 'prod', tenantKey: 'atlas' });
      }
      if (url.includes('/tenants/from-domain')) return json(fromDomainStatus, fromDomainBody);
      if (url.includes('/tenants/atlas/public')) return json(200, { name: 'Atlas Homes', slug: 'atlas' });
      return json(404, {});
    }),
  );
  document.body.innerHTML = '<div id="root"></div>';
  vi.resetModules();
  await import('../main');
  return requested;
}

describe('boot on <label>.atlastays.com', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  it('shows the not-found page and never asks for the platform tenant when no tenant owns the host', async () => {
    const requested = await boot(404, { error: 'Tenant not found for domain.' });

    // wall-clock: boots the real main.tsx, whose dynamic import and awaits are not work a test can drain
    await waitFor(() => expect(screen.getByTestId('unknown-subdomain')).toBeTruthy(), { timeout: 20000 });
    expect(screen.queryByTestId('app-stub')).toBeNull();
    expect(requested.some((u) => u.includes('/tenants/atlas'))).toBe(false);
    expect(requested.some((u) => u.includes('/listings'))).toBe(false);
  });

  it('still falls back to tenantKey on a transient lookup error', async () => {
    const requested = await boot(503, {});

    // wall-clock: boots the real main.tsx, whose dynamic import and awaits are not work a test can drain
    await waitFor(() => expect(screen.getByTestId('app-stub')).toBeTruthy(), { timeout: 20000 });
    expect(screen.queryByTestId('unknown-subdomain')).toBeNull();
    expect(requested.some((u) => u.includes('/tenants/atlas/public'))).toBe(true);
  });
});
