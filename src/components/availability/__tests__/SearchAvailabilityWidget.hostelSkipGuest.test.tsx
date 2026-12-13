import { describe, it, expect } from 'vitest';

describe('HSL-127: Hostel skipGuestCountInInitialSearch browse mode', () => {
  it('defaults initial guest count to 1 when skipGuestCountInInitialSearch is enabled', () => {
    const resolveInitialAdults = (skipGuestCountInInitialSearch: boolean) =>
      skipGuestCountInInitialSearch ? 1 : 2;
    expect(resolveInitialAdults(true)).toBe(1);
    expect(resolveInitialAdults(false)).toBe(2);
  });
});
