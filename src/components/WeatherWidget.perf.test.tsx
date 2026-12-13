import { settle } from '@/test/settle';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import WeatherWidget, { _clearWeatherForecastCacheForTests } from './WeatherWidget';

describe('PERF-008 WeatherWidget abort & TTL cache', () => {
  beforeEach(() => {
    _clearWeatherForecastCacheForTests();
    vi.restoreAllMocks();
  });

  it('aborts in-flight weather fetch on unmount', () => {
    let capturedSignal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((_url: string, init?: RequestInit) => {
        capturedSignal = init?.signal ?? undefined;
        return new Promise(() => {});
      }),
    );

    const { unmount } = render(
      <WeatherWidget lat={15.2993} lng={74.124} fromDate="2026-12-20" toDate="2026-12-22" />,
    );
    expect(capturedSignal).toBeInstanceOf(AbortSignal);
    expect(capturedSignal?.aborted).toBe(false);

    unmount();
    expect(capturedSignal?.aborted).toBe(true);
  });

  it('reuses cached forecast on remount without duplicate network requests', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        daily: {
          time: ['2026-12-20'],
          temperature_2m_max: [31],
          temperature_2m_min: [22],
          weathercode: [0],
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const first = render(
      <WeatherWidget lat={15.2993} lng={74.124} fromDate="2026-12-20" toDate="2026-12-22" />,
    );
    await settle(); expect(first.getByTestId('weather-widget')).toBeTruthy();
    first.unmount();

    const second = render(
      <WeatherWidget lat={15.2993} lng={74.124} fromDate="2026-12-20" toDate="2026-12-22" />,
    );
    await settle(); expect(second.getByTestId('weather-widget')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
