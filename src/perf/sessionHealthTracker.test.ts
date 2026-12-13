import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  SessionHealthTracker,
  computeCrashFreeRatePct,
  fingerprintGuestError,
  reportGuestPortalCrash,
  reportGuestSessionStartOnce,
} from './sessionHealthTracker';

describe('PERF-062 & PERF-156 sessionHealthTracker', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('tracks crash-free sessions and computes release crash-free rate', () => {
    const s1 = new SessionHealthTracker('2026.11.27', 'sess-1');
    const s2 = new SessionHealthTracker('2026.11.27', 'sess-2');
    s2.recordUnhandledError('TypeError: Cannot read properties of undefined');

    expect(s1.getSnapshot().crashFree).toBe(true);
    expect(s2.getSnapshot().crashFree).toBe(false);
    expect(computeCrashFreeRatePct([s1.getSnapshot(), s2.getSnapshot()])).toBe(50);
  });

  it('PERF-156: emits anonymous guest session-start and crash beacons with sessionKey, crashed, and scrubbed routePath', () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204 });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    expect(reportGuestSessionStartOnce('https://api.atlaspms.in/', 'sha-g1', '/rooms/villa-1?guestEmail=a@b.com')).toBe(true);
    expect(reportGuestSessionStartOnce('https://api.atlaspms.in/', 'sha-g1', '/rooms/villa-1')).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const [startUrl, startInit] = fetchMock.mock.calls[0];
    expect(startUrl).toBe('https://api.atlaspms.in/api/public/session-health');
    const startBody = JSON.parse(String(startInit.body));
    expect(startBody).toMatchObject({
      portal: 'guest',
      buildSha: 'sha-g1',
      crashed: false,
      routePath: '/rooms/villa-1',
    });
    expect(typeof startBody.sessionKey).toBe('string');
    expect(startBody.sessionKey.length).toBeGreaterThan(5);

    expect(
      reportGuestPortalCrash(
        'https://api.atlaspms.in',
        new TypeError('Failed for user@example.com phone 9876543210'),
        'sha-g1',
        '/checkout?token=secret',
      ),
    ).toBe(true);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [, crashInit] = fetchMock.mock.calls[1];
    const crashBody = JSON.parse(String(crashInit.body));
    expect(crashBody).toMatchObject({
      portal: 'guest',
      buildSha: 'sha-g1',
      sessionKey: startBody.sessionKey,
      crashed: true,
      routePath: '/checkout',
    });
    expect(crashBody.errorFingerprint).not.toContain('user@example.com');
    expect(crashBody.errorFingerprint).not.toContain('9876543210');
    expect(fingerprintGuestError(new Error('Bearer eyJ123.abc.xyz'))).not.toContain('eyJ123');
  });
});
