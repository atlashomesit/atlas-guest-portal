import { describe, expect, it } from 'vitest';
import type { PublicListing } from '@/api/listingClient';
import { deriveCorporateRateSummary } from './corporateStays';

function listing(overrides: Partial<PublicListing>): PublicListing {
  return {
    id: 1,
    propertyId: 1,
    name: 'Room',
    maxGuests: 2,
    baseNightlyRate: 2500,
    ...overrides,
  };
}

describe('deriveCorporateRateSummary — quantity-aware dorm exclusion', () => {
  it('excludes legacy Hostel (quantity > 1) dorm beds from standard corporate rate pool while keeping Hostel private rooms (quantity = 1)', () => {
    const summary = deriveCorporateRateSummary([
      listing({ id: 1, name: 'Legacy 6-Bed Dorm', accommodationType: 'Hostel', quantity: 6, baseNightlyRate: 499 }),
      listing({ id: 2, name: 'HostelDorm 8-Bed', accommodationType: 'HostelDorm', quantity: 8, baseNightlyRate: 399 }),
      listing({ id: 3, name: 'Whole-Dorm Private Room', accommodationType: 'Hostel', quantity: 1, baseNightlyRate: 2400 }),
    ]);

    expect(summary.baseNightlyRate).toBe(2400);
  });
});
