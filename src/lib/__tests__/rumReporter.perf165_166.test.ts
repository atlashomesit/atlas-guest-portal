import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  collectSlowestResources,
  detectDeviceClass,
  detectNetworkType,
  initGuestRumReporter,
  sendGuestWebVitals,
} from '../rumReporter';

describe('PERF-165 & PERF-166: Guest RUM slowestResources/transferSize and deviceClass/networkType', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('PERF-165: collectSlowestResources captures transferSize and strips query strings', () => {
    vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      {
        name: 'https://stay.atlaspms.in/assets/hero.webp?sig=abc',
        initiatorType: 'img',
        duration: 380.6,
        transferSize: 524288,
      },
      {
        name: 'https://stay.atlaspms.in/assets/bundle.js?v=1',
        initiatorType: 'script',
        duration: 190.1,
        transferSize: 98304,
      },
    ] as unknown as PerformanceEntryList);

    const slowest = collectSlowestResources(5);
    expect(slowest).toEqual([
      {
        name: 'https://stay.atlaspms.in/assets/hero.webp',
        initiatorType: 'img',
        durationMs: 381,
        transferSize: 524288,
      },
      {
        name: 'https://stay.atlaspms.in/assets/bundle.js',
        initiatorType: 'script',
        durationMs: 190,
        transferSize: 98304,
      },
    ]);
  });

  it('PERF-166: detectDeviceClass and detectNetworkType prioritize wifi over 4g effectiveType', () => {
    expect(detectDeviceClass(393)).toBe('mobile');
    expect(detectDeviceClass(768)).toBe('tablet');
    expect(detectDeviceClass(1440)).toBe('desktop');

    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { type: 'wifi', effectiveType: '4g' },
    });
    expect(detectNetworkType()).toBe('wifi');

    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { type: 'cellular', effectiveType: '3g' },
    });
    expect(detectNetworkType()).toBe('3g');
  });

  it('PERF-165 & PERF-166: initGuestRumReporter flushes slowestResources with transferSize, deviceClass, and networkType', () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchSpy);

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 393 });
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { type: 'wifi', effectiveType: '4g' },
    });

    vi.spyOn(performance, 'getEntriesByType').mockImplementation((type: string) => {
      if (type === 'navigation') {
        return [{ responseStart: 185 }] as unknown as PerformanceEntryList;
      }
      if (type === 'resource') {
        return [
          {
            name: 'https://stay.atlaspms.in/photos/villa.jpg?token=123',
            initiatorType: 'img',
            duration: 410,
            transferSize: 307200,
          },
        ] as unknown as PerformanceEntryList;
      }
      return [] as unknown as PerformanceEntryList;
    });

    class FakePerfObserver {
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal('PerformanceObserver', FakePerfObserver);

    const stop = initGuestRumReporter(() => 'https://api.atlaspms.in', 'sha-guest-166', () => 'palm-villa');
    window.dispatchEvent(new Event('pagehide'));
    stop();

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchSpy.mock.calls[0][1].body as string);
    expect(body.portal).toBe('guest');
    expect(body.deviceClass).toBe('mobile');
    expect(body.networkType).toBe('wifi');
    expect(body.slowestResources).toEqual([
      {
        name: 'https://stay.atlaspms.in/photos/villa.jpg',
        initiatorType: 'img',
        durationMs: 410,
        transferSize: 307200,
      },
    ]);
  });

  it('PERF-166: sendGuestWebVitals populates deviceClass and networkType when omitted on wire', () => {
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchSpy);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
    Object.defineProperty(navigator, 'connection', {
      configurable: true,
      value: { type: 'wifi', effectiveType: '4g' },
    });

    sendGuestWebVitals('https://api.atlaspms.in', {
      portal: 'guest',
      routePath: '/rooms/1',
      lcpMs: 1200,
    });

    const body = JSON.parse(fetchSpy.mock.calls[0][1].body as string);
    expect(body.deviceClass).toBe('desktop');
    expect(body.networkType).toBe('wifi');
  });
});
