import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PHONE_QUERY, useIsPhone } from './useIsPhone';

describe('useIsPhone', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each([true, false])('follows the phone media query (%s)', (matches) => {
    const matchMedia = vi.fn(() => ({ matches, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    vi.stubGlobal('matchMedia', matchMedia);
    expect(renderHook(() => useIsPhone()).result.current).toBe(matches);
    expect(matchMedia).toHaveBeenCalledWith(PHONE_QUERY);
  });
});
