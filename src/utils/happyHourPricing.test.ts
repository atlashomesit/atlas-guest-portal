import { describe, it, expect } from 'vitest';
import { resolveActiveHappyHourPrice } from './happyHourPricing';

describe('POS-152 resolveActiveHappyHourPrice', () => {
  const windows = [
    {
      id: 'hh-1',
      label: 'Weekday Happy Hour 20% Off',
      daysOfWeek: [1, 2, 3, 4, 5],
      startMinuteOfDay: 16 * 60,
      endMinuteOfDay: 19 * 60,
      discountPct: 20,
    },
  ];

  it('applies happy hour discount during active weekday window', () => {
    const wednesday5pmIst = new Date('2026-12-02T17:00:00+05:30'); // Wed Dec 2 2026 17:00 IST
    const res = resolveActiveHappyHourPrice(500, windows, wednesday5pmIst);
    expect(res.finalPriceInr).toBe(400);
    expect(res.activeWindow?.id).toBe('hh-1');
  });

  it('keeps base price outside window', () => {
    const wednesday9pmIst = new Date('2026-12-02T21:00:00+05:30'); // Wed Dec 2 2026 21:00 IST
    const res = resolveActiveHappyHourPrice(500, windows, wednesday9pmIst);
    expect(res.finalPriceInr).toBe(500);
    expect(res.activeWindow).toBeNull();
  });

  it('DATA-010: evaluates happy hour in Asia/Kolkata IST and clamps discountPct / guards NaN', () => {
    // 2026-12-02T11:30:00Z is Wednesday 17:00 IST (inside 16:00-19:00 window)
    const utcInstant = new Date('2026-12-02T11:30:00Z');
    const res = resolveActiveHappyHourPrice(500, windows, utcInstant);
    expect(res.finalPriceInr).toBe(400);
    expect(res.activeWindow?.id).toBe('hh-1');

    // Out-of-range discountPct clamped to [0, 100]; NaN basePriceInr guarded to 0
    const badWindows = [
      { ...windows[0], id: 'neg', discountPct: -50 },
      { ...windows[0], id: 'over', discountPct: 150 },
    ];
    expect(resolveActiveHappyHourPrice(500, badWindows, utcInstant).finalPriceInr).toBe(0);
    expect(resolveActiveHappyHourPrice(Number.NaN, windows, utcInstant).finalPriceInr).toBe(0);
  });
});
