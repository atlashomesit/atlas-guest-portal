import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { loadUrlTenantChrome, URL_TENANT_LOOKUP_TIMEOUT_MS } from './urlTenantBoot';
import TenantLookupRetryScreen from '../components/TenantLookupRetryScreen';
import PropertyMobileStickyBar from '../components/property/PropertyMobileStickyBar';

describe('GUEST-196 ?tenant= lookup never falls back to another host', () => {
  it('is true when the lookup answers', async () => {
    expect(await loadUrlTenantChrome('qa-fixture-vacation', async () => ({}), 50)).toBe('ok');
  });
  it('is false when the lookup is slower than the bound (no host fallback)', async () => {
    vi.useFakeTimers();
    const p = loadUrlTenantChrome('qa-fixture-vacation', () => new Promise(() => {}), 8000);
    await vi.advanceTimersByTimeAsync(8001);
    expect(await p).toBe('failed');
    vi.useRealTimers();
  });
  it('is false when the lookup fails', async () => {
    expect(await loadUrlTenantChrome('nope', async () => { throw new Error('boom'); }, 50)).toBe('failed');
    expect(await loadUrlTenantChrome('nope', async () => { throw new Error('Tenant "nope" not found.'); }, 50)).toBe('not-found');
  });
  it('retry screen shows no brand, listing or photo and offers a retry', () => {
    const onRetry = vi.fn();
    render(<TenantLookupRetryScreen onRetry={onRetry} />);
    const text = document.body.textContent ?? '';
    expect(text).not.toMatch(/Atlas|Penthouse|homes/i);
    screen.getByTestId('tenant-lookup-retry-button').click();
    expect(onRetry).toHaveBeenCalled();
    expect(document.querySelector('img')).toBeNull();
  });
  it('a 404 slug gets a plain not-found page with a way out, not a Try again dead end', () => {
    render(<TenantLookupRetryScreen notFound />);
    expect(screen.getByText('Page not found')).toBeTruthy();
    expect(screen.queryByTestId('tenant-lookup-retry-button')).toBeNull();
    expect(screen.getByTestId('tenant-lookup-home-link').getAttribute('href')).not.toMatch(/tenant=/);
  });
  it('sticky bar names the pending price instead of an unlabeled shimmer', () => {
    render(
      <PropertyMobileStickyBar bookable nightlyFallback={0} nightlyIsSynthetic={false} nightlyPending summary={null} onReserveClick={() => {}} />,
    );
    expect(screen.getByTestId('mobile-sticky-price-skeleton').textContent).toMatch(/Calculating/);
    expect(screen.getByTestId('mobile-sticky-price-skeleton').textContent).toMatch(/Select dates/i);
  });

  it('GUEST-219: default timeout tolerates a 10s cold start and still fails closed past 15s', async () => {
    expect(URL_TENANT_LOOKUP_TIMEOUT_MS).toBe(15_000);
    vi.useFakeTimers();
    try {
      const slowOk = loadUrlTenantChrome(
        'qa-fixture-vacation',
        () => new Promise((resolve) => setTimeout(() => resolve({ slug: 'qa-fixture-vacation' }), 10_000)),
      );
      await vi.advanceTimersByTimeAsync(10_001);
      expect(await slowOk).toBe('ok');

      const hung = loadUrlTenantChrome('qa-fixture-vacation', () => new Promise(() => {}));
      await vi.advanceTimersByTimeAsync(15_001);
      expect(await hung).toBe('failed');
    } finally {
      vi.useRealTimers();
    }
  });

  it('GUEST-219: retries once in-place on a transient error but never retries a 404 not-found', async () => {
    const transientValidate = vi
      .fn()
      .mockRejectedValueOnce(new Error('Failed to validate tenant "qa-fixture-vacation" (503).'))
      .mockResolvedValueOnce({ slug: 'qa-fixture-vacation' });
    expect(await loadUrlTenantChrome('qa-fixture-vacation', transientValidate, 500, 10)).toBe('ok');
    expect(transientValidate).toHaveBeenCalledTimes(2);

    const notFoundValidate = vi.fn().mockRejectedValue(new Error('Tenant "ghost-slug" not found.'));
    expect(await loadUrlTenantChrome('ghost-slug', notFoundValidate, 500, 10)).toBe('not-found');
    expect(notFoundValidate).toHaveBeenCalledTimes(1);
  });
});
