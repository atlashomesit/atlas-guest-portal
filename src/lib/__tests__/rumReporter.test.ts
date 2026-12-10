import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildGuestWebVitalPayload, sendGuestWebVitals } from '../rumReporter';

describe('guest rumReporter', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds guest portal payload and strips query string from routePath', () => {
    const payload = buildGuestWebVitalPayload(
      { lcpMs: 1420, inpMs: 85, cls: 0.04, ttfbMs: 210 },
      '/listings/42?checkin=2026-12-10',
      'abc1234',
    );
    expect(payload).toEqual({
      portal: 'guest',
      routePath: '/listings/42',
      buildSha: 'abc1234',
      lcpMs: 1420,
      inpMs: 85,
      cls: 0.04,
      ttfbMs: 210,
    });
  });

  it('posts guest web vitals to /api/public/web-vitals using fetch keepalive', () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchSpy);

    const payload = buildGuestWebVitalPayload({ lcpMs: 1100 }, '/');
    sendGuestWebVitals('https://api.atlaspms.in/', payload);

    expect(fetchSpy).toHaveBeenCalledWith(
      'https://api.atlaspms.in/api/public/web-vitals',
      expect.objectContaining({
        method: 'POST',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });
});
