import { afterEach, describe, expect, it, vi } from 'vitest';

import { isBrowsingAtlastays } from './atlastaysBrowsing';

const at = (path: string, referrerPath?: string) => {
  window.history.replaceState(null, '', path);
  const referrer = referrerPath ? new URL(referrerPath, window.location.origin).href : '';
  vi.spyOn(document, 'referrer', 'get').mockReturnValue(referrer);
  return isBrowsingAtlastays();
};

describe('isBrowsingAtlastays', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState(null, '', '/');
  });

  it('is true from a browsing page, loaded directly or as the referrer', () => {
    expect(at('/')).toBe(true);
    expect(at('/search?city=Goa')).toBe(true);
    expect(at('/homestays-in-goa')).toBe(true);
    expect(at('/homes/x/4?tenant=atlas', '/search?city=Goa')).toBe(true);
  });

  it('is false for a link a host shared, including a short link and a link with an outside referrer', () => {
    expect(at('/homes/x/4?tenant=atlas')).toBe(false);
    expect(at('/?tenant=atlas')).toBe(false);
    expect(at('/101')).toBe(false);
    expect(at('/homes/x/4?tenant=atlas', 'https://l.instagram.com/')).toBe(false);
    expect(at('/homes/x/5?tenant=atlas', '/homes/x/4?tenant=atlas')).toBe(false);
  });
});
