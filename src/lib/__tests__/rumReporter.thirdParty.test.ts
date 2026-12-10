import { describe, expect, it, vi } from 'vitest';
import { collectThirdPartyScripts } from '../rumReporter';

describe('PERF-149 third-party scripts', () => {
  it('keeps other origins only, without query strings', () => {
    const entry = (name: string) => ({ name, initiatorType: 'script', transferSize: 10, duration: 5.4 });
    const spy = vi.spyOn(performance, 'getEntriesByType').mockReturnValue([
      entry('https://stay.example/app.js'),
      entry('https://api.atlaspms.in/x.js'),
      entry('https://checkout.razorpay.com/v1/checkout.js?key=secret'),
    ] as unknown as PerformanceEntryList);
    expect(collectThirdPartyScripts('stay.example')).toEqual([{ url: 'https://checkout.razorpay.com/v1/checkout.js', transferSize: 10, durationMs: 5 }]);
    spy.mockRestore();
  });
});
