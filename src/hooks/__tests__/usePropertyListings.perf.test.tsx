import { settle } from '@/test/settle';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { usePropertyListings } from '../usePropertyListings';
import * as listingClient from '@/api/listingClient';

vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({ slug: 'test-tenant' }),
}));

vi.mock('@/tenant/tenantOverrides', () => ({
  getTenantOverrides: () => ({}),
  getTenantPublicListingIdAllowlist: () => new Set<number>(),
}));

describe('PERF-005 usePropertyListings abort & stale-response guard', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('passes an AbortSignal and aborts in-flight fetch on unmount', () => {
    let capturedSignal: AbortSignal | undefined;
    vi.spyOn(listingClient, 'fetchPublicListings').mockImplementation((signal) => {
      capturedSignal = signal;
      return new Promise(() => {});
    });

    const { unmount } = renderHook(() => usePropertyListings());
    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    expect(capturedSignal?.aborted).toBe(false);

    unmount();
    expect(capturedSignal?.aborted).toBe(true);
  });

  it('ignores a superseded response that resolves after a newer language change', async () => {
    let resolveFirst!: (value: listingClient.PublicListing[]) => void;
    let resolveSecond!: (value: listingClient.PublicListing[]) => void;
    const fetchSpy = vi
      .spyOn(listingClient, 'fetchPublicListings')
      .mockImplementationOnce(() => new Promise((r) => { resolveFirst = r; }))
      .mockImplementationOnce(() => new Promise((r) => { resolveSecond = r; }));

    const { result } = renderHook(() => usePropertyListings());
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    act(() => {
      window.dispatchEvent(new Event('i18n-language-changed'));
    });
    await settle(); expect(fetchSpy).toHaveBeenCalledTimes(2);

    // Newer response arrives first.
    await act(async () => {
      resolveSecond([{ id: 2, name: 'Fresh Listing', propertyName: 'Prop' } as listingClient.PublicListing]);
      await Promise.resolve();
    });
    await settle(); expect(result.current.homes.map((h) => h.title)).toEqual(['Fresh Listing']);

    // Older superseded response arrives late and must NOT overwrite newer data.
    await act(async () => {
      resolveFirst([{ id: 1, name: 'Stale Listing', propertyName: 'Prop' } as listingClient.PublicListing]);
      await Promise.resolve();
    });
    expect(result.current.homes.map((h) => h.title)).toEqual(['Fresh Listing']);
  });
});
