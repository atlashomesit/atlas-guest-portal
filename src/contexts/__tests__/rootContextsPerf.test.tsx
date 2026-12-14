import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { ListingPhotosProvider, useListingPhotosFromApi } from '../ListingPhotosContext';
import { GuestAuthProvider, useGuestAuth } from '../GuestAuthContext';

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: () => false,
  },
}));

describe('PERF-004 root context re-render hygiene', () => {
  it('ListingPhotosProvider skips updating context value when identical photo URLs are cached again', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <ListingPhotosProvider>{children}</ListingPhotosProvider>
    );
    const { result } = renderHook(() => useListingPhotosFromApi(), { wrapper });

    act(() => {
      result.current.setCachedPhotos(101, ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg']);
    });
    const afterFirstWrite = result.current;

    act(() => {
      result.current.setCachedPhotos(101, ['https://cdn.example.com/a.jpg', 'https://cdn.example.com/b.jpg']);
    });
    expect(result.current).toBe(afterFirstWrite);

    // Changing the URLs must still update the cache and context reference.
    act(() => {
      result.current.setCachedPhotos(101, ['https://cdn.example.com/c.jpg']);
    });
    expect(result.current).not.toBe(afterFirstWrite);
    expect(result.current.getUrlsForListingId(101)).toEqual(['https://cdn.example.com/c.jpg']);
  });

  it('GuestAuthProvider keeps context value reference stable across parent re-renders', () => {
    const wrapper = ({ children }: { children: React.ReactNode }) => (
      <GuestAuthProvider>{children}</GuestAuthProvider>
    );
    const { result, rerender } = renderHook(() => useGuestAuth(), { wrapper });
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
