import { describe, expect, it } from 'vitest';
import {
  dedupeLocationCity,
  getHostAvatarInitial,
  MOBILE_393_CLASSNAMES,
} from './mobileLayoutPolish';
import { resolveNavTo } from '../config/navigation';
import { MAX_GUESTS } from '../components/marketplace/airbnbSearch/AirbnbSearchBar';

describe('GUEST-118 / TASK-1040433 / TASK-1040434 helpers', () => {
  it('deduplicates repeated city names in location pills', () => {
    expect(dedupeLocationCity('Munnar, Kerala, Munnar')).toBe('Munnar, Kerala');
    expect(dedupeLocationCity('Goa, goa')).toBe('Goa');
    expect(dedupeLocationCity('Hyderabad, Telangana')).toBe('Hyderabad, Telangana');
  });

  it('extracts host avatar initial from tenant brand name, never "L" from "Listed by"', () => {
    expect(getHostAvatarInitial('Listed by QA Fixture bnb')).toBe('Q');
    expect(getHostAvatarInitial('listed by Atlas Homes')).toBe('A');
    expect(getHostAvatarInitial('Sreekar')).toBe('S');
    expect(getHostAvatarInitial('')).toBe('H');
  });

  it('exports 393px mobile polish classnames', () => {
    expect(MOBILE_393_CLASSNAMES.pageContainer).toContain('overflow-x-hidden');
  });

  it('preserves ?brand=atlastays across all internal nav/footer links in marketplace mode', () => {
    const ctx = { marketplace: true, search: '?brand=atlastays' };
    expect(resolveNavTo({ label: 'Location', to: '/location' }, ctx)).toBe('/location?brand=atlastays');
    expect(resolveNavTo({ label: 'Help', to: '/contact' }, ctx)).toBe('/contact?brand=atlastays');
    expect(resolveNavTo({ label: 'Trips', to: '/search' }, ctx)).toBe('/search?brand=atlastays');
    expect(resolveNavTo({ label: 'Stays', to: '/#our-homes' }, ctx)).toBe('/?brand=atlastays#our-homes');
    expect(resolveNavTo({ label: 'Location', to: '/location' }, { marketplace: false, search: '' })).toBe('/location');
  });

  it('shares MAX_GUESTS = 100 across search bar and search filter', () => {
    expect(MAX_GUESTS).toBe(100);
  });
});
