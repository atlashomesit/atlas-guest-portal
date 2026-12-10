import { describe, expect, it } from 'vitest';
import { dedupeLocationCity } from './mobileLayoutPolish';

describe('GUEST-149 393px layout helpers', () => {
  it('deduplicates repeated city segments in location pills', () => {
    expect(dedupeLocationCity('Udaipur, Rajasthan, Udaipur')).toBe('Udaipur, Rajasthan');
    expect(dedupeLocationCity('Jaipur, Rajasthan, Jaipur')).toBe('Jaipur, Rajasthan');
  });
});