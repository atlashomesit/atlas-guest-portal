import { describe, expect, it } from 'vitest';
import {
  doesRangeIntersectBlocked,
  expandBookingsToBlockedSet,
  parseISODate,
} from '../dateRange';
import { formatIsoDateInTimezone } from '../dateHelpers';
import type { BookingDTO } from '@/types/booking';

describe('dateRange & dateHelpers integrity (DATA-004)', () => {
  it('parseISODate handles both bare YYYY-MM-DD and full ISO datetime strings', () => {
    const bare = parseISODate('2026-08-20');
    const full = parseISODate('2026-08-20T00:00:00Z');
    expect(Number.isFinite(bare.getTime())).toBe(true);
    expect(Number.isFinite(full.getTime())).toBe(true);
    expect(full.toISOString()).toBe('2026-08-20T00:00:00.000Z');
  });

  it('expandBookingsToBlockedSet expands full ISO datetime booking dates across New Year', () => {
    const bookings = [
      {
        checkInDate: '2026-12-30T00:00:00Z',
        checkOutDate: '2027-01-02T00:00:00Z',
      },
    ] as BookingDTO[];

    const blocked = expandBookingsToBlockedSet(bookings);
    expect(Array.from(blocked).sort()).toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
    expect(doesRangeIntersectBlocked('2026-12-31T00:00:00Z', '2027-01-03T00:00:00Z', blocked)).toBe(true);
    expect(doesRangeIntersectBlocked('2027-01-02', '2027-01-04', blocked)).toBe(false);
  });

  it('expandBookingsToBlockedSet safely skips invalid dates', () => {
    const bookings = [{ checkInDate: 'not-a-date', checkOutDate: '2026-08-22' }] as BookingDTO[];
    expect(expandBookingsToBlockedSet(bookings).size).toBe(0);
  });

  it('formatIsoDateInTimezone preserves civil date in west-of-UTC zones and accepts full ISO input', () => {
    expect(formatIsoDateInTimezone('2026-07-15', 'EEE d MMM', 'Asia/Kolkata')).toBe('Wed 15 Jul');
    expect(formatIsoDateInTimezone('2026-07-15', 'EEE d MMM', 'America/New_York')).toBe('Wed 15 Jul');
    expect(formatIsoDateInTimezone('2026-07-15T00:00:00Z', 'EEE d MMM', 'America/Los_Angeles')).toBe('Wed 15 Jul');
  });
});
