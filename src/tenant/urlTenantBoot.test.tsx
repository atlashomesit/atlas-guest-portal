import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { loadUrlTenantChrome } from './urlTenantBoot';
import TenantLookupRetryScreen from '../components/TenantLookupRetryScreen';
import PropertyMobileStickyBar from '../components/property/PropertyMobileStickyBar';

describe('GUEST-196 ?tenant= lookup never falls back to another host', () => {
  it('is true when the lookup answers', async () => {
    expect(await loadUrlTenantChrome('qa-fixture-vacation', async () => ({}), 50)).toBe(true);
  });
  it('is false when the lookup is slower than the bound (no host fallback)', async () => {
    vi.useFakeTimers();
    const p = loadUrlTenantChrome('qa-fixture-vacation', () => new Promise(() => {}), 8000);
    await vi.advanceTimersByTimeAsync(8001);
    expect(await p).toBe(false);
    vi.useRealTimers();
  });
  it('is false when the lookup fails', async () => {
    expect(await loadUrlTenantChrome('nope', async () => { throw new Error('404'); }, 50)).toBe(false);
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
  it('sticky bar names the pending price instead of an unlabeled shimmer', () => {
    render(
      <PropertyMobileStickyBar bookable nightlyFallback={0} nightlyIsSynthetic={false} nightlyPending summary={null} onReserveClick={() => {}} />,
    );
    expect(screen.getByTestId('mobile-sticky-price-skeleton').textContent).toMatch(/Calculating/);
    expect(screen.getByTestId('mobile-sticky-price-skeleton').textContent).toMatch(/Select dates/i);
  });
});
