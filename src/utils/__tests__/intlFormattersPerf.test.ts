import { describe, expect, it, vi } from 'vitest';
import { formatCurrency } from '../formatting';

describe('PERF-007 cached Intl formatters', () => {
  it('formatCurrency caches Intl.NumberFormat per locale/currency/fractionDigits', () => {
    const spy = vi.spyOn(Intl, 'NumberFormat');
    try {
      const a = formatCurrency(1500, { locale: 'en-IN', currency: 'INR', maximumFractionDigits: 2 });
      const b = formatCurrency(2500, { locale: 'en-IN', currency: 'INR', maximumFractionDigits: 2 });
      const c = formatCurrency(Number.NaN, { locale: 'en-IN', currency: 'INR', maximumFractionDigits: 2 });
      expect(a).toContain('1,500');
      expect(b).toContain('2,500');
      expect(c).toContain('0');
      expect(spy).toHaveBeenCalledTimes(1);
    } finally {
      spy.mockRestore();
    }
  });
});
