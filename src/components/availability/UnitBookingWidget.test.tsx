import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import axios, { AxiosError } from 'axios';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { addDays, nextFriday } from 'date-fns';
import {
  getOrderCreationGuestErrorMessage,
  PROVIDER_NOT_CONFIGURED_WHATSAPP_HINT,
} from './unitBookingPaymentOrderErrors';
import { toISODate } from '@/utils/dateRange';
import { getIstStartOfDay } from '@/utils/date';
import { settlePastQuoteRetry as settle } from '../../test/settle';

// No price quote answers in this file, so the widget asks once more after 1.5 s before it falls back: pass that on a fake clock.
beforeEach(() => { vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { vi.useRealTimers(); });

// ---- TASK-4303 render-test mocks (hoisted; only the render suite below imports the widget) ----
const task4303 = vi.hoisted(() => ({
  fetchCalendarPricing: vi.fn(),
  fetchGuestGstBreakdown: vi.fn(),
  fetchPublicListingRatePlans: vi.fn<() => Promise<unknown[]>>(async () => []),
  booking: { checkIn: null as string | null, checkOut: null as null | string, guests: 2 },
}));

// TASK-4830: a configurable availability-fetch mock so the failure suite below can make the
// availability GET reject/404 and assert Reserve fail-closes. Defaults to an empty 200 body
// (all dates available) so the existing TASK-4303 render suite is unaffected.
const availabilityOk = () =>
  new Response(JSON.stringify([]), { status: 200, headers: { 'content-type': 'application/json' } });
const availabilityMock = vi.hoisted(() => ({ fetch: vi.fn() }));

vi.mock('@/runtime-config', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  hasRuntimeConfig: () => true,
}));
// TASK-7428: default to an online Razorpay tenant so existing fee/total suites keep asserting
// the processing-fee row; the null-provider suite below overrides this.
const tenantCtxMock = vi.hoisted(() => ({
  getTenantContext: vi.fn(() => ({
    slug: 'atlas',
    name: 'Atlastays',
    paymentProvider: 'RAZORPAY',
    bookingMode: 'ONLINE' as const,
  })),
}));
vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: (...args: unknown[]) => tenantCtxMock.getTenantContext(...args),
}));
vi.mock('@/api/client', () => ({
  buildApiUrl: (path: string) => `http://localhost:5120${path}`,
  getApiHeaders: () => ({}),
  getOrderRequestHeaders: () => ({}),
}));
vi.mock('@/api/availabilityCalendarClient', () => ({
  dedupedAvailabilityCalendarFetch: (...args: unknown[]) => availabilityMock.fetch(...args),
}));
// Default: availability GET succeeds with an empty (all-available) calendar.
availabilityMock.fetch.mockImplementation(availabilityOk);
vi.mock('@/api/pricingClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchCalendarPricing: task4303.fetchCalendarPricing,
  fetchGuestGstBreakdown: task4303.fetchGuestGstBreakdown,
  fetchPublicListingRatePlans: (...args: unknown[]) => task4303.fetchPublicListingRatePlans(...(args as [])),
}));
vi.mock('@/api/listingClient', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  fetchPublicListings: async () => [],
}));
vi.mock('@/contexts/BookingContext', () => ({
  useBooking: () => ({ booking: task4303.booking, updateBooking: vi.fn() }),
}));
vi.mock('@/contexts/ListingPhotosContext', () => ({
  useListingPhotosFromApi: () => ({ getUrlsForListingId: () => undefined }),
}));
vi.mock('@/hooks/useDailyPricingSummary', () => ({
  useDailyPricingSummary: () => ({
    data: null,
    loading: false,
    error: null,
    // Base card rate ₹6,000 — the stale provisional source TASK-4303 must never render as a total.
    getListingPricing: () => ({ baseAmount: 6000, actualPrice: 6000, globalDiscountPercent: 0 }),
  }),
}));
vi.mock('@/components/FomoBar', () => ({ default: () => null }));
vi.mock('@/lib/events', () => ({ track: vi.fn() }));
vi.mock('./AtlasBookingCalendar', () => ({
  AtlasBookingCalendar: ({ open }: { open: boolean }) =>
    open ? <div data-testid="atlas-booking-calendar-open" /> : null,
}));

describe('UnitBookingWidget - TASK-2460: order API errors surface body.message', () => {
  it('422 PAYMENT_PROVIDER_NOT_CONFIGURED_TENANT includes API message and WhatsApp hint', () => {
    const apiMessage = 'Online payment is not configured for this property.';
    const err = new AxiosError('Request failed', 'ERR_BAD_REQUEST', undefined, undefined, {
      status: 422,
      statusText: 'Unprocessable Entity',
      data: {
        code: 'PAYMENT_PROVIDER_NOT_CONFIGURED_TENANT',
        message: apiMessage,
      },
      headers: {},
      config: {} as never,
    });
    const text = getOrderCreationGuestErrorMessage(err, 'fallback');
    expect(text).toContain(apiMessage);
    expect(text).toContain(PROVIDER_NOT_CONFIGURED_WHATSAPP_HINT);
  });
});

describe('UnitBookingWidget - TASK-2612: Button text is "Reserve" (two-step flow)', () => {
  it('button text contains "Reserve" and not "Book Now" after TASK-2612 two-step flow', () => {
    const filePath = resolve(__dirname, './UnitBookingWidget.tsx');
    const content = readFileSync(filePath, 'utf-8');
    const enLocale = JSON.parse(
      readFileSync(resolve(__dirname, '../../i18n/locales/en.json'), 'utf-8'),
    ) as { bookingWidget: { reserve: string } };

    // TASK-2612 / GUEST-134: Reserve button — widget only does init-hold, form is on GuestDetailsPage
    expect(content).toContain("t('bookingWidget.reserve')");
    expect(enLocale.bookingWidget.reserve).toBe('Reserve');
    expect(content).not.toContain("'Book Now'");

    // Verify the button has disabled conditions including date checks
    expect(content).toContain('!dateRange.startDate');
    expect(content).toContain('!dateRange.endDate');
  });
});

describe('UnitBookingWidget - TASK-2623: .bw-* design header, price labels, trust strip', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');
  let content: string;

  it('reads widget source', () => {
    content = readFileSync(filePath, 'utf-8');
    expect(content).toBeTruthy();
  });

  it('has v2 headline block with per-night price display and "/ night" copy (listing-detail-v2 redesign)', () => {
    // v2 redesign (2026-05-21): lv-booking-headline replaces bw-head/bw-price-block.
    // bw-* layout classes removed; lv-* design tokens now drive the headline.
    content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('lv-booking-headline');
    expect(content).toContain('lv-booking-total');
    expect(content).toContain('/ night');
  });

  it('renders AtlasBookingCalendar (not a legacy plain calendar)', () => {
    content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('AtlasBookingCalendar');
    // Legacy react-date-range should not be used directly
    expect(content).not.toContain('react-date-range');
  });

  it('has reviewRating and reviewCount props for bw-rating block', () => {
    content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('reviewRating');
    expect(content).toContain('reviewCount');
    expect(content).toContain('bw-rating');
    // Rating block only shown when reviewCount > 0
    expect(content).toContain('reviewCount > 0');
  });

  it('price breakdown uses "× N nights" subtotal label (not "Room fare")', () => {
    content = readFileSync(filePath, 'utf-8');
    // New label should contain × N nights
    expect(content).toContain('× ${priceDetails.nights}');
    // Legacy "Room fare" label should be gone
    expect(content).not.toContain('>Room fare<');
  });

  it('GST row is standardized to "GST (N%)" with no redundant "on accommodation" sublabel (TASK-4097)', () => {
    content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('data-testid="bw-bd-gst-row"');
    expect(content).toContain('GST ({gstSlabPercent}%)');
    expect(content).not.toContain('on accommodation');
  });

  it('payment-processing label replaces older "Service fee" / "Convenience fee" wording (TASK-2633)', () => {
    content = readFileSync(filePath, 'utf-8');
    // Honest label — "Payment processing" makes clear the 3% is a Razorpay pass-through, not an Atlas markup.
    expect(content).toContain('Payment processing');
    // Older labels must not appear as the primary user-visible label.
    expect(content).not.toContain('>Convenience fee');
    expect(content).not.toContain('Service fee');
  });

  it('has "You won\'t be charged yet" microcopy after Reserve', () => {
    content = readFileSync(filePath, 'utf-8');
    expect(content).toContain("bw-charge-note");
    expect(content).toContain("won");
    expect(content).toContain("charged yet");
  });

  it('has a computed-deadline trust strip (TASK-4334 — no hardcoded "48 hours")', () => {
    content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('bw-trust');
    expect(content).toContain('Select check-in dates to see your free cancellation deadline');
    // TASK-7012: the deadline sentence is built by the shared policy helper (which applies the
    // server's grace-void rule), not assembled here — so assert delegation, not a local template.
    expect(content).toContain('resolveFreeCancellationTrustCopy');
    expect(content).toContain('freeCancellationCopy?.trustMessage');
    // The old hardcoded claim must not reappear as a static string, and no window may be
    // recomputed inline from an hour literal.
    expect(content).not.toContain('Free cancellation until 48 hours before check-in');
    expect(content).not.toMatch(/48 \* 60 \* 60 \* 1000/);
    expect(content).not.toMatch(/(?:Free cancellation|cancellation deadline)[^\n]*\b48\b/);
  });

  it('gates the grace-window strip on the void-aware resolved hours, not the raw listing value (TASK-7012)', () => {
    content = readFileSync(filePath, 'utf-8');
    // The server VOIDS the universal grace window when check-in falls inside it from booking time.
    // Rendering the strip off `resolvedGraceHours` advertises a refund the API will not issue.
    expect(content).toContain('disclosableGraceHours');
    expect(content).toContain('applicableGraceHours');
    // DESIGN-030 (326df4d6) added a `!datesUnavailable &&` guard ahead of the ternary (never
    // advertise a refund promise for dates that cannot be booked at all) — match the still-required
    // disclosableGraceHours ternary regardless of that leading guard.
    expect(content).toContain('disclosableGraceHours ? (');
    expect(content).not.toMatch(/\{resolvedGraceHours \?\s*\(/);
  });

  it('passes holdListingName to updateBooking in handleReserve', () => {
    content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('holdListingName');
    expect(content).toContain('listingName ?? null');
  });
});

describe('UnitBookingWidget - TASK-2630: URL date hydration and picker interaction', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');
  let content: string;

  it('hydrates dateRange from BookingContext on mount', () => {
    content = readFileSync(filePath, 'utf-8');
    // Check hydration effect exists and reads from booking context
    expect(content).toContain('booking.checkIn');
    expect(content).toContain('booking.checkOut');
    expect(content).toContain('setDateRange');
    // Hydration converts the ISO-instant URL params to CALENDAR-basis Dates at the boundary,
    // so a URL-hydrated range keys and gates identically to a calendar-picked one in every
    // guest timezone (getIstStartOfDay here would re-introduce the east-of-IST off-by-one).
    expect(content).toContain('getIstCalendarDate(new Date(ci))');
    expect(content).toContain('getIstCalendarDate(new Date(co))');
  });

  it('passes dateRange value to AtlasBookingCalendar as controlled value prop', () => {
    content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('value={dateRange}');
    expect(content).toContain('<AtlasBookingCalendar');
  });

  it('date row button has onClick handler that opens the calendar', () => {
    content = readFileSync(filePath, 'utf-8');
    // Button with id="unit-booking-dates" should have onClick that calls setOpenCalendar(true)
    expect(content).toContain('id="unit-booking-dates"');
    expect(content).toContain('setOpenCalendar(true)');
  });

  it('includes data-testid="price-line-base" on the base rate row for trip-wire testing', () => {
    content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('price-line-base');
  });
});

describe('UnitBookingWidget - TASK-4285: past-dated check-in from URL params is rejected', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');
  let content: string;

  it('URL-param hydration guards against a past-dated check-in with an explicit error', () => {
    content = readFileSync(filePath, 'utf-8');
    // The hydration effect must compare the incoming check-in against today and, when it is in
    // the past, surface the guest-facing error instead of silently accepting the range.
    expect(content).toContain('start.getTime() < today.getTime()');
    expect(content).toContain("t('r5.unit.checkInPast')");
  });

  it('invalidIstStayRange treats a past-dated check-in as invalid (disables Reserve + hides price)', () => {
    content = readFileSync(filePath, 'utf-8');
    // invalidIstStayRange is used both to disable the Reserve button and to hide the price
    // breakdown, so flagging a past check-in there covers the whole AC2 surface.
    expect(content).toContain('if (s < today.getTime()) return true;');
  });

  it('handleReserve refuses to create a hold for a past-dated check-in (defense-in-depth)', () => {
    content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('checkinIst.getTime() < today.getTime()');
  });
});

describe('UnitBookingWidget - TASK-2870: accommodation GST uses shared three-band helpers (not retired 12% slab)', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');

  it('uses shared guestPriceEstimate GST helpers (not retired 12% slab)', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('accommodationGstSlabPercentForChargedRate');
    expect(content).toContain('accommodationGstLineAmount');
    expect(content).not.toMatch(/<= 7500 \? 5 : 12/);
    expect(content).not.toContain('else 12%');
  });
});

describe('UnitBookingWidget - TASK-4322: global discount applied exactly once, no fake LOS row', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');

  it('no longer subtracts a second "losApplied"/losDiscountAmount from the taxable base', () => {
    const content = readFileSync(filePath, 'utf-8');
    // breakdownPrice (from selectedRangeTotalFromCalendar / effectiveDailyPricing.actualPrice)
    // is already discount-net server-side — taxableBase must equal it directly, not
    // breakdownPrice minus a second "losApplied" derived from the global discount.
    expect(content).not.toContain('losApplied');
    expect(content).not.toContain('losDiscountAmount');
    expect(content).not.toContain('losDiscountPercent');
    expect(content).toContain('const taxableBase = Math.max(0, breakdownPrice);');
  });

  it('no longer renders a "Long-stay discount" row (calendar DTO has no genuine LOS field)', () => {
    const content = readFileSync(filePath, 'utf-8');
    // The removed JSX row rendered the literal label text as a span child — assert that
    // specific rendered-text pattern is gone (code comments referencing the old row/task
    // for context are fine and expected to remain).
    expect(content).not.toMatch(/>\s*Long-stay discount/);
    // Leaves a pointer back to TASK-571 for when real LOS data becomes available.
    expect(content).toContain('TASK-571');
  });

  it('no longer imports/calls fetchPricingBreakdown (was only used to (mis)populate LOS state)', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).not.toContain('fetchPricingBreakdown');
  });
});

describe('UnitBookingWidget - TASK-4331: GST slab sourced from server, not a pre-adjustment client basis', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');

  it('fetches the server GST breakdown for the selected range', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('fetchGuestGstBreakdown');
    expect(content).toContain('serverGstPercent');
    expect(content).toContain('serverGstAmount');
    expect(content).toContain('serverFinalAmount');
  });

  it('gstSlabPercent and gstLineAmount prefer server GST values and gate client fallback on effectiveIsGstRegistered', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('serverGstMatchesSelection');
    expect(content).toContain('effectiveIsGstRegistered');
    expect(content).toContain('accommodationGstSlabPercentForChargedRate(perNightForDisplay)');
    expect(content).toContain('accommodationGstLineAmount(taxableBase, perNightForDisplay)');
  });

  it('finalTotal prefers server FinalAmount when it matches the current selection (TASK-5184)', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).toMatch(
      /const finalTotal =\s*\n\s*(?:showRazorpayPaymentRail|showOnlinePaymentProcessing) &&\s*\n\s*serverGstMatchesSelection &&\s*\n\s*typeof (?:effectiveServerFinalAmount|serverFinalAmount) === 'number' &&\s*\n\s*(?:effectiveServerFinalAmount|serverFinalAmount) > 0/,
    );
  });
});

describe('UnitBookingWidget - TASK-4326: checkout-day off-by-one on back-to-back stays', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');

  it('disabledDay reuses doesRangeIntersectBlocked instead of only exempting startDate+1', () => {
    const content = readFileSync(filePath, 'utf-8');
    // Old rule: `const nextDay = addDays(dateRange.startDate, 1); if (normalized.getTime() === nextDay.getTime())`
    // — only ever exempted a 1-night stay. Must be gone from disabledDay.
    const disabledDaySection = content.slice(
      content.indexOf('const disabledDay = useCallback'),
      // TASK-7491: dependency array grew a `dateBookabilityMap` entry (no-usable-rate gate).
      content.indexOf('}, [blockedSet, dateStatusMap, dateBookabilityMap, today, dateRange.startDate]);'),
    );
    expect(disabledDaySection).toContain('doesRangeIntersectBlocked');
    expect(disabledDaySection).not.toContain('const nextDay = addDays(dateRange.startDate, 1)');
  });

  it('still disables a blocked/hold date entirely when no startDate is selected (check-in gating unchanged)', () => {
    const content = readFileSync(filePath, 'utf-8');
    const disabledDaySection = content.slice(
      content.indexOf('const disabledDay = useCallback'),
      // TASK-7491: dependency array grew a `dateBookabilityMap` entry (no-usable-rate gate).
      content.indexOf('}, [blockedSet, dateStatusMap, dateBookabilityMap, today, dateRange.startDate]);'),
    );
    // The checkout exemption is gated behind `dateRange.startDate &&` — without a startDate
    // selected, a blocked/hold candidate must fall through to `return true`.
    expect(disabledDaySection).toContain('if (dateRange.startDate &&');
  });
});

describe('UnitBookingWidget - TASK-4327: calendar reopen must not silently re-price a far-out selected range', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');

  it('merges fetched calendar pricing months instead of replacing the map wholesale', () => {
    const content = readFileSync(filePath, 'utf-8');
    // Old bug: a bare `setCalendarDailyPrices(result.dateToPrice)` replace wiped out any
    // previously-fetched far-out months on every effect re-fire. Assert the live call sites
    // merge via functional update; a code comment documenting the old bug may still mention
    // the literal old call, so match the specific `.then((result) => {` call-site pattern
    // rather than a bare substring check across the whole file.
    expect(content).toContain('setCalendarDailyPrices((prev) => new Map([...prev, ...result.dateToPrice]))');
    expect(content).not.toMatch(/\.then\(\(result\) => \{\s*\n\s*setCalendarDailyPrices\(result\.dateToPrice\)/);
  });

  it('does not clear calendarDailyPrices to an empty Map on a fetch failure', () => {
    const content = readFileSync(filePath, 'utf-8');
    // Old bug: `.catch(() => { setCalendarDailyPrices(new Map()); ... })` blanked the whole
    // map on any transient failure, including for months already successfully fetched.
    expect(content).not.toContain('setCalendarDailyPrices(new Map())');
  });

  it('fetches the selected range\'s own month(s) when the calendar opens, independent of shownMonthIso', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('selectedMonthIso === shownMonthIso');
    expect(content).toMatch(/useEffect\(\(\) => \{\s*\n\s*if \(!openCalendar\) return;/);
  });
});

describe('UnitBookingWidget - TASK-4293: Reserve button disabled when the selected check-in is unavailable', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');

  it('derives checkinUnavailable from the same Blocked/Hold/blockedSet check handleReserve uses', () => {
    const content = readFileSync(filePath, 'utf-8');
    const memoSection = content.slice(
      content.indexOf('const checkinUnavailable = useMemo('),
      // TASK-7491: dependency array grew a `dateBookabilityMap` entry (no-usable-rate gate).
      content.indexOf('}, [dateRange.startDate, dateStatusMap, blockedSet, dateBookabilityMap]);'),
    );
    expect(memoSection).toBeTruthy();
    // Mirrors handleReserve's guard exactly so the button state can never disagree with the submit path.
    expect(memoSection).toContain("checkinStatus === 'Blocked' || checkinStatus === 'Hold' || blockedSet.has(checkinISO)");
    // Only needs a startDate — must NOT require endDate (blank dates stay clickable per TASK-4277).
    expect(memoSection).toContain('if (!dateRange.startDate) return false;');
  });

  it('wires checkinUnavailable into the Reserve button disabled condition (via datesUnavailable)', () => {
    const content = readFileSync(filePath, 'utf-8');
    // DESIGN-030 (326df4d6): the disabled condition now ORs a single consolidated
    // `datesUnavailable` flag instead of referencing `checkinUnavailable` directly — assert the
    // consolidated flag's own definition still folds in checkinUnavailable, AND that it is wired
    // into the button, so the two can never fall out of sync.
    const nightsTakenDef = content.slice(
      content.indexOf('const nightsGenuinelyTaken ='),
      content.indexOf('const nightsGenuinelyTaken =') + 120,
    );
    expect(nightsTakenDef).toContain('checkinUnavailable');
    const datesUnavailableDef = content.slice(
      content.indexOf('const datesUnavailable ='),
      content.indexOf('const datesUnavailable =') + 200,
    );
    expect(datesUnavailableDef).toContain('nightsGenuinelyTaken');
    const buttonSection = content.slice(
      content.indexOf('data-testid="guest-booking-submit"') - 900,
      content.indexOf('data-testid="guest-booking-submit"'),
    );
    expect(buttonSection).toContain('datesUnavailable');
  });

  it('datesUnavailable reflects a real availability conflict, never any dateError (TASK-4277)', () => {
    const content = readFileSync(filePath, 'utf-8');
    const datesUnavailableDef = content.slice(
      content.indexOf('const datesUnavailable ='),
      content.indexOf('const datesUnavailable =') + 200,
    );
    // DESIGN-030 (326df4d6) shipped `Boolean(dateError) || checkinUnavailable || availabilityFailed`.
    // `dateError` also carries ORDINARY validation copy, so every one of those messages disabled the
    // Reserve CTA, relabelled it "Unavailable", and attached a tooltip contradicting the inline text
    // — with only a calendar click able to revive it. Never re-introduce the dateError term here.
    expect(datesUnavailableDef).not.toContain('dateError');
    const nightsTakenDef = content.slice(
      content.indexOf('const nightsGenuinelyTaken ='),
      content.indexOf('const nightsGenuinelyTaken =') + 120,
    );
    expect(nightsTakenDef).toContain('availabilityConflict');
    expect(datesUnavailableDef).toContain('nightsGenuinelyTaken');
    // …and the conflict flag is written ONLY by the dedicated setter, at sites that actually
    // evaluated availability. Every other writer goes through setDateError, which clears it.
    expect(content).toContain('const setDateConflictError = useCallback(');
    const conflictWrites = content.match(/setDateConflictError\(/g) ?? [];
    // Exactly 4 call sites (the `= useCallback(` definition does not match this pattern): URL
    // hydrate, post-fetch re-validate, handleRangeChange, handleReserve. All four carry the same
    // "overlap an existing booking or hold" copy.
    expect(conflictWrites.length).toBe(4);
    for (const site of content.match(/setDateConflictError\('([^']*)'\)/g) ?? []) {
      expect(site).toContain('overlap an existing booking or hold');
    }
  });

  it('surfaces the unavailability reason proactively (disabled button cannot fire the click-time formError)', () => {
    const content = readFileSync(filePath, 'utf-8');
    // DESIGN-030 (326df4d6) consolidated the overlap-dateError and checkin-unavailable alerts into
    // one <p> (never stack two conflict messages), so data-testid is now assigned via a ternary
    // rather than a literal attribute, and the copy reads "These dates aren't available..." instead
    // of the old "Check-in date is not available..." — assert the checkin-unavailable arm of that
    // ternary is still gated on checkinUnavailable and still carries a proactive message.
    const alertSection = content.slice(
      content.indexOf('id={dateErrorId}') - 200,
      content.indexOf('id={dateErrorId}') + 450,
    );
    const alertStateDef = content.slice(
      content.indexOf('const dateAlertState ='),
      content.indexOf('const dateAlertState =') + 260,
    );
    expect(alertStateDef).toContain('resolveUpgradeWaterfallDateAlert');
    expect(alertStateDef).toContain('checkinUnavailable');
    expect(alertSection).toContain('"guest-booking-checkin-unavailable"');
    expect(alertSection).toContain('dateAlertState.isCheckinUnavailableAlert');
    expect(alertSection).toContain('dateAlertState.message');
  });

  it('keeps the check-in-unavailable state discoverable even when the overlap copy wins the ternary', () => {
    const content = readFileSync(filePath, 'utf-8');
    // The DESIGN-030 consolidation made `data-testid` conditional: whenever a dateError is ALSO
    // present (e.g. the URL-hydration overlap message), the testid renders as
    // guest-booking-date-error and `guest-booking-checkin-unavailable` never appears in the DOM at
    // all — silently dropping TASK-4293's "the reason is discoverable without a click" criterion,
    // which on origin/main was carried by an UNCONDITIONAL testid on its own <p>.
    // The consolidated message stays (one alert, overlap copy wins); the FACT is re-exposed by a
    // marker attribute that does not depend on which arm of the ternary rendered.
    const alertSection = content.slice(
      content.indexOf('id={dateErrorId}'),
      content.indexOf('id={dateErrorId}') + 450,
    );
    expect(alertSection).toContain("data-checkin-unavailable={dateAlertState.isCheckinUnavailableAlert ? 'true' : undefined}");
  });

  it('re-hydrates URL dates after listingId resolves (listingId is a hydration dep)', () => {
    // PropertyDetails mounts with listingId=undefined then flips to the real id; the
    // listingId effect clears hasHydratedFromContextRef — listingId must be on the
    // hydration deps so ?checkIn=&checkOut= Blocked/Hold dates are re-applied (TASK-4293).
    const content = readFileSync(filePath, 'utf-8');
    const hydrateIdx = content.indexOf('Hydrate widget from booking context');
    expect(hydrateIdx).toBeGreaterThan(-1);
    const hydrateBlock = content.slice(hydrateIdx, hydrateIdx + 4500);
    expect(hydrateBlock).toMatch(/\}, \[booking\.checkIn, booking\.checkOut, today, listingId/);
  });

  it('does not silently auto-fill dateRange when today is Blocked/Hold (TASK-2629 cancellation-deadline)', () => {
    // Hosted-dev used to auto-select the next available night on load whenever today was
    // blocked, which pre-filled the trust strip with "Free cancellation until …" instead of
    // the fallback "Select check-in dates…" (guest-booking-cancellation-deadline:50).
    const content = readFileSync(filePath, 'utf-8');
    expect(content).not.toMatch(/Auto-select next available date if today is blocked/);
    expect(content).not.toContain('hasAutoAdjustedRef');
  });
});

describe('UnitBookingWidget - TASK-4303: no provisional total before per-date pricing resolves (source)', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');

  it('derives rangePricingPending from per-night coverage and gates headline + breakdown behind it', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('const rangePricingPending =');
    expect(content).toContain('selectedRangeNightsPriced');
    // Headline and breakdown must render a skeleton — not the base-rate provisional — while pending.
    expect(content).toContain('data-testid="bw-price-pending"');
    expect(content).toContain('data-testid="bw-breakdown-pending"');
    // DESIGN-030 (326df4d6) added a `!datesUnavailable &&` guard alongside `!rangePricingPending`
    // on the settled breakdown (an unavailable range shows the "Dates unavailable" headline
    // instead, never the real purchase breakdown) — the rangePricingPending gate is unchanged.
    // TASK-1040051 added `pricingRefusedMessage == null` (a stay the server refused to price shows its sentence, never a breakdown).
    expect(content).toContain('hasSelectedRange && !invalidIstStayRange && !datesUnavailable && !rangePricingPending && pricingRefusedMessage == null && (');
  });

  it('only a terminal (non-abort) pricing fetch failure degrades to the fallback estimate', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('calendarPricingFailed');
    expect(content).toContain("!== 'AbortError'");
  });

  it('Reserve is disabled while pricing is pending so the TASK-4286 client fallback cannot carry ₹0 fee forward', () => {
    const content = readFileSync(filePath, 'utf-8');
    const buttonSection = content.slice(
      content.indexOf('data-testid="guest-booking-submit"') - 1400,
      content.indexOf('data-testid="guest-booking-submit"'),
    );
    expect(buttonSection).toContain('disabled={reserveDisabled}');
    const disabledExpression = content.slice(content.indexOf('  const reserveDisabled ='), content.indexOf('  const canReviewBooking ='));
    expect(disabledExpression).toContain('rangePricingPending ||');
  });
});

describe('UnitBookingWidget - TASK-4303: first rendered Total equals the settled Total (render)', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    task4303.booking.checkIn = null;
    task4303.booking.checkOut = null;
  });

  it('shows a skeleton (no Total) while pricing resolves, then the settled weekend total on first paint', async () => {
    // Weekend range at least a week out: Fri check-in → Sun check-out (2 weekend nights).
    const friday = getIstStartOfDay(nextFriday(addDays(new Date(), 7)));
    const sunday = addDays(friday, 2);
    const nightIsos = [toISODate(friday), toISODate(addDays(friday, 1))];
    task4303.booking.checkIn = toISODate(friday);
    task4303.booking.checkOut = toISODate(sunday);

    // Deferred per-date pricing: weekend uplift ₹6,500/night + 3% processing fee.
    let resolvePricing!: (r: { dateToPrice: Map<string, number>; convenienceFeePercent?: number }) => void;
    const pricingPromise = new Promise<{ dateToPrice: Map<string, number>; convenienceFeePercent?: number }>(
      (res) => { resolvePricing = res; },
    );
    task4303.fetchCalendarPricing.mockImplementation(() => pricingPromise);
    // Server GST for the range: 5% of ₹13,000 = ₹650.
    task4303.fetchGuestGstBreakdown.mockResolvedValue({ gstPercent: 5, gstAmount: 650, finalAmount: 14040 });

    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
        />
      </MemoryRouter>,
    );

    // While per-date pricing is unresolved: skeletons, and NO Total row / provisional numbers.
    await settle();
    screen.getByTestId('bw-price-pending');
    expect(screen.getByTestId('bw-breakdown-pending')).toBeInTheDocument();
    expect(screen.queryByText('Total')).toBeNull();
    // The stale provisional numbers from the base rate (₹6,000 × 2 → ₹12,000 / ₹12,600) must never render.
    expect(screen.queryByText(/12,000/)).toBeNull();
    expect(screen.queryByText(/12,600/)).toBeNull();
    // Reserve is disabled while the quote is unresolved.
    expect(screen.getByTestId('guest-booking-submit')).toBeDisabled();

    await act(async () => {
      resolvePricing({ dateToPrice: new Map(nightIsos.map((iso) => [iso, 6500])), convenienceFeePercent: 3 });
      await pricingPromise;
    });

    // Settled: base ₹6,500 × 2 = ₹13,000; GST = ₹0 (ADR-0107); fee 3% × ₹13,000 = ₹390 (base only,
    // TASK-4913 founder-ruled 2026-07-17 option c); Total ₹13,390.
    await settle();
    const totalLabel = screen.getByText('Total');
    const totalValue = totalLabel.parentElement?.querySelector('.lv-num')?.textContent ?? '';
    expect(totalValue.replace(/[^0-9]/g, '')).toBe('13390');
    // Headline total matches the breakdown total — the FIRST total ever rendered IS the settled one
    // (the queryByText('Total') assertion above proved nothing rendered earlier).
    expect(screen.getByTestId('bw-per-night-price').textContent?.replace(/[^0-9]/g, '')).toBe('13390');
    // Processing fee shows the real 3% amount, never a ₹0 placeholder.
    const feeRow = screen.getByTestId('bw-bd-service-fee-row');
    expect(feeRow.querySelector('.lv-num')?.textContent?.replace(/[^0-9]/g, '')).toBe('390');
    // Skeletons are gone.
    expect(screen.queryByTestId('bw-price-pending')).toBeNull();
    expect(screen.queryByTestId('bw-breakdown-pending')).toBeNull();
    expect(screen.getByTestId('guest-booking-submit')).toBeEnabled();
  });
});

describe('UnitBookingWidget - TASK-4830: availability fetch failure fail-closes Reserve (source)', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');

  it('tracks a terminal availability-fetch failure in an availabilityFailed flag', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('const [availabilityFailed, setAvailabilityFailed] = useState(false);');
    // Success path clears it; the catch sets it — but never for an AbortError (StrictMode/unmount).
    expect(content).toContain('setAvailabilityFailed(false)');
    expect(content).toContain('setAvailabilityFailed(true)');
    expect(content).toContain("error.name === 'AbortError'");
  });

  it('fail-closes the Reserve button on availability failure (a terminal error, not TASK-4277 loading)', () => {
    const content = readFileSync(filePath, 'utf-8');
    // DESIGN-030 (326df4d6): same consolidation as TASK-4293 above — the disabled condition ORs
    // `datesUnavailable`, which folds in `availabilityFailed` (asserted via its own definition),
    // rather than referencing `availabilityFailed` directly at the button.
    const datesUnavailableDef = content.slice(
      content.indexOf('const datesUnavailable ='),
      content.indexOf('const datesUnavailable =') + 200,
    );
    expect(datesUnavailableDef).toContain('availabilityFailed');
    const buttonSection = content.slice(
      content.indexOf('data-testid="guest-booking-submit"') - 1800,
      content.indexOf('data-testid="guest-booking-submit"'),
    );
    expect(buttonSection).toContain('datesUnavailable');
  });

  it('offers a retry that clears the dedup key and re-issues the availability GET', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('data-testid="guest-booking-availability-error"');
    expect(content).toContain('data-testid="guest-booking-availability-retry"');
    expect(content).toContain('const handleAvailabilityRetry = useCallback(');
    const retrySection = content.slice(
      content.indexOf('const handleAvailabilityRetry = useCallback('),
      content.indexOf('const handleAvailabilityRetry = useCallback(') + 260,
    );
    expect(retrySection).toContain('lastAvailabilityKeyRef.current = null;');
    expect(retrySection).toContain('setAvailabilityRefreshNonce((n) => n + 1);');
  });

  it('handleReserve refuses to create a hold while availability is unconfirmed (defense-in-depth)', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).toMatch(/if \(availabilityFailed\) \{\s*\n\s*setFormError\(/);
  });
});

describe('UnitBookingWidget - TASK-4830: availability fetch failure fail-closes Reserve (render)', () => {
  beforeEach(() => {
    // Pricing effects must resolve (not throw) so the render focuses on availability behaviour.
    task4303.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map(), convenienceFeePercent: 3 });
    task4303.fetchGuestGstBreakdown.mockResolvedValue({ gstPercent: 5, gstAmount: 0, finalAmount: 0 });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    availabilityMock.fetch.mockReset();
    availabilityMock.fetch.mockImplementation(availabilityOk);
    task4303.booking.checkIn = null;
    task4303.booking.checkOut = null;
  });

  const renderWidget = async () => {
    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    return render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
        />
      </MemoryRouter>,
    );
  };

  it('disables Reserve and shows an error + retry when the availability GET returns 404', async () => {
    // 404 exercises the `!response.ok` throw path (a resolved-but-not-ok Response).
    availabilityMock.fetch.mockReset();
    availabilityMock.fetch.mockResolvedValue(new Response('Not found', { status: 404 }));

    await renderWidget();

    // Fail-closed: error surfaced, retry offered, Reserve disabled and labelled "Unavailable".
    await settle();
    screen.getByTestId('guest-booking-availability-error');
    expect(screen.getByTestId('guest-booking-availability-retry')).toBeInTheDocument();
    const reserve = screen.getByTestId('guest-booking-submit');
    expect(reserve).toBeDisabled();
    expect(reserve.textContent).toContain('Unavailable');
  });

  it('re-enables Reserve after a successful retry (network failure → retry → 200 all-available)', async () => {
    availabilityMock.fetch.mockReset();
    // First GET fails at the network layer (CORS / Failed to fetch); the retry then succeeds.
    availabilityMock.fetch
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockImplementation(availabilityOk);

    await renderWidget();

    await settle();
    const retry = screen.getByTestId('guest-booking-availability-retry');
    expect(screen.getByTestId('guest-booking-submit')).toBeDisabled();

    await act(async () => {
      fireEvent.click(retry);
    });

    // After a successful retry the error clears and — with no blocking date selection — Reserve
    // is enabled again (blank dates stay clickable per TASK-4277; availabilityFailed was the only gate).
    await settle();
    expect(screen.queryByTestId('guest-booking-availability-error')).toBeNull();
    expect(screen.getByTestId('guest-booking-submit')).toBeEnabled();
  });
});

describe('UnitBookingWidget - TASK-4628: E13 overlap-block message must fire on remote dev, not just locally', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');

  const overlapHelper = () => {
    const content = readFileSync(filePath, 'utf-8');
    const start = content.indexOf('const checkInteriorNightOverlap =');
    expect(start, 'checkInteriorNightOverlap helper must exist').toBeGreaterThan(-1);
    // Slice to the end of the helper (its closing `};` before handleRangeChange).
    const end = content.indexOf('const handleRangeChange =', start);
    return content.slice(start, end);
  };

  it('re-normalizes the iteration cursor to calendar start-of-day each step', () => {
    const section = overlapHelper();
    // The timezone-safe increment. A bare `addDays(cursor, 1)` leaves the cursor un-normalized,
    // which can drift the iterated ISO off the civil day across a DST boundary — the exact
    // local-vs-remote-dev divergence in TASK-4628. The widget now works on the CALENDAR basis
    // (utils/date.ts), so the normalizer is startOfCalendarDay, not getIstStartOfDay: applying
    // an instant→IST conversion to a calendar cell is what shipped the east-of-IST gate bug.
    expect(section).toContain('cursor = startOfCalendarDay(addDays(cursor, 1))');
    // The un-normalized form must NOT be the increment (only the guarded, normalized form).
    expect(section).not.toMatch(/cursor = addDays\(cursor, 1\);/);
  });

  it('checks both blockedSet and dateStatusMap Blocked/Hold — same sources the calendar renders .bc-unavail from', () => {
    const section = overlapHelper();
    expect(section).toContain("blockedSet.has(dayISO) || status === 'Blocked' || status === 'Hold'");
  });

  it('sanity: the normalized iterator visits every IST night in a multi-night range exactly once', () => {
    // Mirrors the helper's contract so the pattern the source-assert guards is proven correct,
    // independent of the runtime timezone (the same math checkInteriorNightOverlap relies on).
    const visit = (startDate: Date, endDate: Date): string[] => {
      const startIST = getIstStartOfDay(startDate);
      const endIST = getIstStartOfDay(endDate);
      const isos: string[] = [];
      let cursor = startIST;
      while (cursor.getTime() < endIST.getTime()) {
        isos.push(toISODate(cursor));
        cursor = getIstStartOfDay(addDays(cursor, 1));
      }
      return isos;
    };
    // 3-night range straddling a month boundary — the case the re-normalization protects.
    const nights = visit(new Date('2026-03-30T00:00:00Z'), new Date('2026-04-02T00:00:00Z'));
    expect(nights.length).toBeGreaterThanOrEqual(3);
    // No duplicates and strictly increasing — a drifting cursor would repeat or skip a day.
    expect(new Set(nights).size).toBe(nights.length);
    const sorted = [...nights].sort();
    expect(nights).toEqual(sorted);
  });
});

describe('UnitBookingWidget - TASK-4725: "Extra guest fee" row deleted (server never charges it)', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');

  it('no longer renders the phantom "Extra guest fee" breakdown row (source)', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).not.toContain('Extra guest fee');
    expect(content).not.toMatch(/priceDetails\.extraGuestsFee > 0 &&/);
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    task4303.booking.checkIn = null;
    task4303.booking.checkOut = null;
    task4303.booking.guests = 2;
  });

  it('does not render "Extra guest fee" for a 3-guest booking even though the client-side fee would be > 0 (render)', async () => {
    // "Atlas 501 PH" infers unitType "1bhk" (name has no "penthouse" substring), whose
    // configured extraGuestFeeByUnitType is ₹500/night — guaranteed > 0 for 3 guests
    // (includedGuestsByUnitType["1bhk"] = 2), which is exactly the condition that used
    // to gate the deleted row on.
    const friday = getIstStartOfDay(nextFriday(addDays(new Date(), 7)));
    const sunday = addDays(friday, 2);
    task4303.booking.checkIn = toISODate(friday);
    task4303.booking.checkOut = toISODate(sunday);
    task4303.booking.guests = 3;

    task4303.fetchCalendarPricing.mockResolvedValue({
      dateToPrice: new Map([[toISODate(friday), 3500], [toISODate(addDays(friday, 1)), 3500]]),
      convenienceFeePercent: 3,
    });
    task4303.fetchGuestGstBreakdown.mockResolvedValue({ gstPercent: 5, gstAmount: 350, finalAmount: 7581 });

    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
        />
      </MemoryRouter>,
    );

    await settle();
    screen.getByText('Total');
    expect(screen.queryByText('Extra guest fee')).toBeNull();
  });
});

describe('UnitBookingWidget - TASK-4726: URL-hydrated interior-night overlap disables Reserve even when the availability GET resolves after mount', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    availabilityMock.fetch.mockReset();
    availabilityMock.fetch.mockImplementation(availabilityOk);
    task4303.booking.checkIn = null;
    task4303.booking.checkOut = null;
  });

  it('disables Reserve / shows a date error once availability data (loaded AFTER mount) reveals an interior booked night', async () => {
    // 3-night URL-hydrated range; only the MIDDLE night is booked — both edges are open, which
    // is exactly the shape TASK-4726 targets (distinct from a blocked check-in/check-out edge).
    const rangeStart = getIstStartOfDay(addDays(new Date(), 14));
    const middleNight = addDays(rangeStart, 1);
    const rangeEnd = addDays(rangeStart, 3);
    task4303.booking.checkIn = toISODate(rangeStart);
    task4303.booking.checkOut = toISODate(rangeEnd);

    // Every night of the range is REAL-priced so `selectedRangeNightsPriced`/`rangePricingPending`
    // never gate Reserve — isolating the assertion to the interior-night-overlap check itself,
    // not an unrelated pricing-pending disablement.
    const dateToPrice = new Map<string, number>([
      [toISODate(rangeStart), 5000],
      [toISODate(middleNight), 5000],
      [toISODate(addDays(rangeStart, 2)), 5000],
    ]);
    task4303.fetchCalendarPricing.mockResolvedValue({ dateToPrice, convenienceFeePercent: 3 });
    task4303.fetchGuestGstBreakdown.mockResolvedValue({ gstPercent: 5, gstAmount: 750, finalAmount: 15750 });

    // Defer the availability-calendar GET so the URL-hydration effect runs first (mount) against
    // empty blockedSet/dateStatusMap — reproducing the real page-load race — then resolve it with
    // the interior night marked Booked, simulating the fetch settling after mount.
    let resolveAvailability!: (r: Response) => void;
    const availabilityPromise = new Promise<Response>((res) => { resolveAvailability = res; });
    availabilityMock.fetch.mockReset();
    availabilityMock.fetch.mockImplementation(() => availabilityPromise);

    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
        />
      </MemoryRouter>,
    );

    // Before availability resolves: pricing has already settled for the full range, so Reserve
    // would be ENABLED here if not for the (still in-flight) availability check — proving that
    // once it later reveals the interior conflict, the disablement is genuinely attributable to
    // the interior-night-overlap logic and not some other unrelated gate.
    await settle();
    expect(screen.getByTestId('guest-booking-submit')).toBeEnabled();

    await act(async () => {
      resolveAvailability(
        new Response(
          JSON.stringify([{ date: toISODate(middleNight), status: 'Booked' }]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      );
      await availabilityPromise;
    });

    // The regression: without the fix, the URL-hydration effect never re-runs after blockedSet/
    // dateStatusMap populate, so neither the date-error nor the disabled Reserve ever appear.
    await settle();
    const dateError = screen.queryByTestId('guest-booking-date-error');
    const reserve = screen.getByTestId('guest-booking-submit');
    expect(Boolean(dateError) || reserve.hasAttribute('disabled')).toBe(true);
  });
});

describe('UnitBookingWidget - TASK-4911: Reserve CTA surfaces inline validation instead of silently no-op-ing on incomplete dates', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    availabilityMock.fetch.mockReset();
    availabilityMock.fetch.mockImplementation(availabilityOk);
    task4303.booking.checkIn = null;
    task4303.booking.checkOut = null;
  });

  const renderWidget = async () => {
    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    return render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
        />
      </MemoryRouter>,
    );
  };

  it('clicking Reserve with no dates selected shows "Add a check-in date to continue." and does not start checkout', async () => {
    const postSpy = vi.spyOn(axios, 'post').mockResolvedValue({ data: {} });

    await renderWidget();

    const reserve = screen.getByTestId('guest-booking-submit');
    expect(reserve).toBeEnabled(); // TASK-4277: blank dates must not html-disable the CTA

    await act(async () => {
      fireEvent.click(reserve);
    });

    await settle();
    const error = screen.getByTestId('guest-booking-date-error');
    expect(error.textContent).toContain('Add a check-in date to continue.');
    expect(error).toHaveAttribute('role', 'alert');

    // DESIGN-030 regression guard: showing this validation message must NOT turn the CTA into a
    // dead "Unavailable" button. Only a calendar click cleared dateError, so the guest was stranded
    // with an inline "Add a check-in date" instruction next to a disabled button whose tooltip said
    // the dates aren't available — two contradicting claims and no way forward.
    expect(reserve).toBeEnabled();
    expect(reserve.textContent).toContain('Reserve');
    expect(reserve).not.toHaveAttribute('title');

    // Silence, not just a blocked submit, was the bug — assert the checkout call never fired.
    expect(postSpy).not.toHaveBeenCalled();
    // Focus moves to the missing (check-in) field instead of leaving the guest stranded.
    expect(document.activeElement).toBe(document.getElementById('unit-booking-dates'));
  });

  it('clicking Reserve with only check-in selected shows "Add a check-out date to continue.", focuses check-out, and does not start checkout', async () => {
    const postSpy = vi.spyOn(axios, 'post').mockResolvedValue({ data: {} });

    await renderWidget();

    // AtlasBookingCalendar is mocked out for this render suite; the widget also listens for the
    // atlas:set-checkin window event (used by the bottom AvailabilityCalendar, TASK-2630) — the
    // only available hook here to land the widget in a check-in-only state for this assertion.
    const checkin = addDays(getIstStartOfDay(new Date()), 5);
    await act(async () => {
      window.dispatchEvent(new CustomEvent('atlas:set-checkin', { detail: toISODate(checkin) }));
    });

    const reserve = screen.getByTestId('guest-booking-submit');
    expect(reserve).toBeEnabled();

    await act(async () => {
      fireEvent.click(reserve);
    });

    await settle();
    const error = screen.getByTestId('guest-booking-date-error');
    expect(error.textContent).toContain('Add a check-out date to continue.');
    expect(error).toHaveAttribute('role', 'alert');

    // Same DESIGN-030 regression guard as the check-in case: a missing check-out is ordinary
    // validation, not unavailability — the CTA stays clickable so the guest can retry.
    expect(reserve).toBeEnabled();
    expect(reserve.textContent).toContain('Reserve');

    expect(postSpy).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(screen.getByTestId('unit-booking-checkout-cell'));
  });

  it('opens the range picker when a check-in is selected from the property availability grid', async () => {
    await renderWidget();

    expect(screen.queryByTestId('atlas-booking-calendar-open')).toBeNull();

    const checkin = addDays(getIstStartOfDay(new Date()), 5);
    await act(async () => {
      window.dispatchEvent(new CustomEvent('atlas:set-checkin', { detail: toISODate(checkin) }));
    });

    expect(screen.getByTestId('atlas-booking-calendar-open')).toBeInTheDocument();
    expect(screen.getByTestId('unit-booking-checkout-cell')).toHaveTextContent('Add date');
  });

  it('does not smooth-scroll background page on mobile bottom-sheet viewports when atlas:set-checkin fires, and uses instant scroll on desktop', async () => {
    const origMatchMedia = window.matchMedia;
    const scrollSpy = vi.fn();
    const origScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollSpy;

    try {
      // Mobile bottom-sheet viewport (<=760px): calendar opens as fixed sheet without scrolling background away
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes('max-width: 760px'),
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })) as unknown as typeof window.matchMedia;

      await renderWidget();
      const checkin = addDays(getIstStartOfDay(new Date()), 5);
      await act(async () => {
        window.dispatchEvent(new CustomEvent('atlas:set-checkin', { detail: toISODate(checkin) }));
      });
      expect(screen.getByTestId('atlas-booking-calendar-open')).toBeInTheDocument();
      expect(scrollSpy).not.toHaveBeenCalled();

      // Desktop popover viewport (>760px): scrolls anchor into view instantaneously without smooth-scroll tail
      cleanup();
      scrollSpy.mockClear();
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })) as unknown as typeof window.matchMedia;

      await renderWidget();
      await act(async () => {
        window.dispatchEvent(new CustomEvent('atlas:set-checkin', { detail: toISODate(checkin) }));
      });
      expect(screen.getByTestId('atlas-booking-calendar-open')).toBeInTheDocument();
      expect(scrollSpy).toHaveBeenCalledWith({ block: 'nearest', behavior: 'instant' });
    } finally {
      window.matchMedia = origMatchMedia;
      Element.prototype.scrollIntoView = origScrollIntoView;
    }
  });

  it('the check-in and check-out date cells are aria-described-by the inline error once shown', async () => {
    await renderWidget();

    const reserve = screen.getByTestId('guest-booking-submit');
    await act(async () => {
      fireEvent.click(reserve);
    });

    await settle();
    const error = screen.getByTestId('guest-booking-date-error');
    const errorId = error.getAttribute('id');
    expect(errorId).toBeTruthy();
    expect(document.getElementById('unit-booking-dates')).toHaveAttribute('aria-describedby', errorId);
    expect(screen.getByTestId('unit-booking-checkout-cell')).toHaveAttribute('aria-describedby', errorId);
  });
});

describe('UnitBookingWidget - TASK-4910: no misleading GST-less total in incomplete date selection', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    availabilityMock.fetch.mockReset();
    availabilityMock.fetch.mockImplementation(availabilityOk);
    task4303.booking.checkIn = null;
    task4303.booking.checkOut = null;
  });

  const renderWidget = async () => {
    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    return render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
        />
      </MemoryRouter>,
    );
  };

  it('check-in-only selection renders NO Total and no partial breakdown rows — only "Select dates to see total price"', async () => {
    task4303.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map(), convenienceFeePercent: 3 });
    task4303.fetchGuestGstBreakdown.mockResolvedValue({ gstPercent: 5, gstAmount: 0, finalAmount: 0 });

    await renderWidget();

    // Land the widget in a check-in-only state (same technique as the TASK-4911 suite above —
    // AtlasBookingCalendar is mocked out, so the atlas:set-checkin window event is the only
    // available hook to select a check-in without a check-out).
    const checkin = addDays(getIstStartOfDay(new Date()), 5);
    await act(async () => {
      window.dispatchEvent(new CustomEvent('atlas:set-checkin', { detail: toISODate(checkin) }));
    });

    // The card must still say "Select dates to see total price" ...
    await settle();
    expect(screen.getByText('Select dates to see total price')).toBeInTheDocument();
    // ... and must NEVER show a concrete "Total" row, or any of the partial breakdown rows
    // (Accommodation + Payment processing summing to a total that silently omitted GST) that
    // the TASK-4910 repro captured alongside that same message.
    expect(screen.queryByText('Total')).toBeNull();
    expect(screen.queryByTestId('bw-bd-service-fee-row')).toBeNull();
    expect(screen.queryByTestId('bw-bd-gst-row')).toBeNull();
    expect(screen.queryByTestId('price-line-base')).toBeNull();
    expect(screen.queryByTestId('bw-bd-accommodation-subtotal')).toBeNull();
    expect(screen.queryByTestId('bw-breakdown-pending')).toBeNull();
    expect(screen.queryByTestId('bw-price-pending')).toBeNull();
  });

  it('a complete date range renders the breakdown with zero GST added on top once selection is valid (TASK-102037)', async () => {
    // 1 night ₹6,000; processing fee 3% × 6,000 = ₹180; Total ₹6,180 (zero GST on top per TASK-102030 / TASK-102037).
    const checkin = addDays(getIstStartOfDay(new Date()), 5);
    const checkout = addDays(checkin, 1);
    const nightIso = toISODate(checkin);
    task4303.booking.checkIn = toISODate(checkin);
    task4303.booking.checkOut = toISODate(checkout);
    task4303.fetchCalendarPricing.mockResolvedValue({
      dateToPrice: new Map([[nightIso, 6000]]),
      convenienceFeePercent: 3,
    });
    task4303.fetchGuestGstBreakdown.mockResolvedValue({ gstPercent: 0, gstAmount: 0, finalAmount: 6180 });

    await renderWidget();

    await settle();
    const totalLabel = screen.getByText('Total');
    const totalValue = totalLabel.parentElement?.querySelector('.lv-num')?.textContent ?? '';
    expect(totalValue.replace(/[^0-9]/g, '')).toBe('6180');

    expect(screen.queryByTestId('bw-bd-gst-row')).toBeNull();

    const feeRow = screen.getByTestId('bw-bd-service-fee-row');
    expect(feeRow.querySelector('.lv-num')?.textContent?.replace(/[^0-9]/g, '')).toBe('180');
  });
});

describe('UnitBookingWidget - TASK-7428: hide payment processing when no online provider', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    tenantCtxMock.getTenantContext.mockReset();
    tenantCtxMock.getTenantContext.mockReturnValue({
      slug: 'atlas',
      name: 'Atlastays',
      paymentProvider: 'RAZORPAY',
      bookingMode: 'ONLINE' as const,
    });
    availabilityMock.fetch.mockReset();
    availabilityMock.fetch.mockImplementation(availabilityOk);
    task4303.booking.checkIn = null;
    task4303.booking.checkOut = null;
  });

  it('paymentProvider null → no processing fee row, no Razorpay rail, total excludes fee', async () => {
    tenantCtxMock.getTenantContext.mockReturnValue({
      slug: 'sunrise',
      name: 'Sunrise Villas',
      paymentProvider: null,
      bookingMode: 'WHATSAPP' as const,
    });

    const checkin = addDays(getIstStartOfDay(new Date()), 5);
    const checkout = addDays(checkin, 1);
    const nightIso = toISODate(checkin);
    task4303.booking.checkIn = toISODate(checkin);
    task4303.booking.checkOut = toISODate(checkout);
    task4303.fetchCalendarPricing.mockResolvedValue({
      dateToPrice: new Map([[nightIso, 6000]]),
      convenienceFeePercent: 3,
    });
    task4303.fetchGuestGstBreakdown.mockResolvedValue({ gstPercent: 5, gstAmount: 300, finalAmount: 6480 });

    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Sunrise Villa"
          propertySlug="sunrise-villa"
          unitSlug="villa"
        />
      </MemoryRouter>,
    );

    await settle();
    const totalLabel = screen.getByText('Total');
    const totalValue = totalLabel.parentElement?.querySelector('.lv-num')?.textContent ?? '';
    // Base ₹6,000 + GST ₹0 = ₹6,000 — no 3% processing fee.
    expect(totalValue.replace(/[^0-9]/g, '')).toBe('6000');
    expect(screen.queryByTestId('bw-bd-service-fee-row')).toBeNull();
    expect(screen.queryByTestId('bw-payment-trust-logos')).toBeNull();
    expect(screen.queryByText(/Secured by Razorpay/i)).toBeNull();
    expect(screen.queryByText(/Payment processing/i)).toBeNull();
  });

  it('bookingMode MANUAL (pay-on-arrival) → no gateway, so no processing fee row', async () => {
    tenantCtxMock.getTenantContext.mockReturnValue({
      slug: 'sunrise',
      name: 'Sunrise Villas',
      paymentProvider: 'MANUAL',
      bookingMode: 'MANUAL' as const,
    });

    const checkin = addDays(getIstStartOfDay(new Date()), 5);
    const checkout = addDays(checkin, 1);
    const nightIso = toISODate(checkin);
    task4303.booking.checkIn = toISODate(checkin);
    task4303.booking.checkOut = toISODate(checkout);
    task4303.fetchCalendarPricing.mockResolvedValue({
      dateToPrice: new Map([[nightIso, 6000]]),
      convenienceFeePercent: 3,
    });
    task4303.fetchGuestGstBreakdown.mockResolvedValue({ gstPercent: 5, gstAmount: 300, finalAmount: 6480 });

    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Sunrise Villa"
          propertySlug="sunrise-villa"
          unitSlug="villa"
        />
      </MemoryRouter>,
    );

    await settle();
    const totalLabel = screen.getByText('Total');
    const totalValue = totalLabel.parentElement?.querySelector('.lv-num')?.textContent ?? '';
    expect(totalValue.replace(/[^0-9]/g, '')).toBe('6000');
    expect(screen.queryByTestId('bw-bd-service-fee-row')).toBeNull();
    expect(screen.queryByTestId('bw-payment-trust-logos')).toBeNull();
  });

  it('MKT-011: tenantContext prop with bookingMode WHATSAPP overrides global ONLINE context', async () => {
    // Global context is ONLINE (e.g. apex marketplace host atlas)
    tenantCtxMock.getTenantContext.mockReturnValue({
      slug: 'atlas',
      name: 'Atlas Homes',
      paymentProvider: 'RAZORPAY',
      bookingMode: 'ONLINE' as const,
    });

    const checkin = addDays(getIstStartOfDay(new Date()), 5);
    const checkout = addDays(checkin, 1);
    const nightIso = toISODate(checkin);
    task4303.booking.checkIn = toISODate(checkin);
    task4303.booking.checkOut = toISODate(checkout);
    task4303.fetchCalendarPricing.mockResolvedValue({
      dateToPrice: new Map([[nightIso, 6000]]),
      convenienceFeePercent: 3,
    });
    task4303.fetchGuestGstBreakdown.mockResolvedValue({ gstPercent: 5, gstAmount: 300, finalAmount: 6480 });

    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Comfort Cove"
          propertySlug="comfort-cove"
          unitSlug="cove"
          tenantContext={{
            slug: 'mitali-saikia',
            name: 'Mitali Saikia',
            bookingMode: 'WHATSAPP',
            whatsappBookingPhone: '919435508028',
          }}
        />
      </MemoryRouter>,
    );

    await settle();
    const totalLabel = screen.getByText('Total');
    const totalValue = totalLabel.parentElement?.querySelector('.lv-num')?.textContent ?? '';
    // Base ₹6,000 + GST ₹0 = ₹6,000 — no 3% processing fee
    expect(totalValue.replace(/[^0-9]/g, '')).toBe('6000');
    expect(screen.queryByTestId('bw-bd-service-fee-row')).toBeNull();
    expect(screen.queryByTestId('bw-payment-trust-logos')).toBeNull();
    expect(screen.queryByText(/Payment processing/i)).toBeNull();
  });

  // Delegation ratchet (not a copy of the predicate): the widget must keep asking the shared
  // `hasOnlinePaymentRail` gate rather than re-deriving its own tenant-payment condition, and must
  // keep both the fee row and the pay rail behind it. Asserting the predicate's text here would
  // red-line any future centralising refactor of the gate itself.
  it('source: delegates online vs Razorpay/UPI rails to tenant/paymentRail', () => {
    const content = readFileSync(resolve(__dirname, './UnitBookingWidget.tsx'), 'utf-8');
    expect(content).toContain("from '@/tenant/paymentRail'");
    expect(content).toContain('const showOnlinePaymentProcessing = hasOnlinePaymentRail(');
    expect(content).toContain('const showRazorpayPaymentRail = hasRazorpayRail(');
    expect(content).toContain('const showDirectUpiQrRail = hasDirectUpiQrRail(');
    expect(content).toContain('{showRazorpayPaymentRail && (');
    // The fee must never be re-derived from a locally reinvented tenant-payment condition.
    expect(content).not.toContain("bookingMode !== 'WHATSAPP'");
  });
});

/**
 * TASK-7012 (render): the guest-visible cancellation copy must match the policy the API will
 * actually honour. `CancellationPolicyWindow` VOIDS the universal grace window when check-in falls
 * inside it from booking time, so a listing with graceHours set is NOT a guarantee this guest's
 * dates qualify. These assert the rendered DOM, not the source text.
 */
describe('UnitBookingWidget - TASK-7012: rendered cancellation copy matches the honoured policy', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    availabilityMock.fetch.mockReset();
    availabilityMock.fetch.mockImplementation(availabilityOk);
    task4303.booking.checkIn = null;
    task4303.booking.checkOut = null;
  });

  // Policy passed as props so the widget short-circuits its listing fetch (TASK-5205).
  const renderWidget = async () => {
    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    return render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
          minStayNights={1}
          cancellationTier="Strict"
          cancellationWindowHours={168}
          graceHours={24}
        />
      </MemoryRouter>,
    );
  };

  const setCheckin = async (daysOut: number) => {
    const checkin = addDays(getIstStartOfDay(new Date()), daysOut);
    await act(async () => {
      window.dispatchEvent(new CustomEvent('atlas:set-checkin', { detail: toISODate(checkin) }));
    });
  };

  it('before any date is picked: prompts for dates and may show the generic grace disclosure', async () => {
    await renderWidget();
    await settle();
    const strip = screen.getByTestId('bw-trust-strip-text');
    expect(strip.textContent).toContain('Select check-in dates');
    // Nothing to void against yet, so the listing-level disclosure is legitimate here.
    expect(screen.getByTestId('bw-grace-window-strip-text').textContent)
      .toContain('Free cancellation for 24 hours after you book');
  });

  it('far-out check-in: shows the computed deadline AND the grace disclosure (both true)', async () => {
    await renderWidget();
    await setCheckin(40);

    await settle();
    const strip = screen.getByTestId('bw-trust-strip-text');
    // Strict = 168h before check-in, so ~33 days out — a real date, never "48 hours".
    expect(strip.textContent).toMatch(/^Free cancellation until \d{1,2}:\d{2} (?:AM|PM), \d{1,2} \w{3}$/);
    expect(strip.textContent).not.toContain('48');
    expect(screen.getByTestId('bw-grace-window-strip')).toBeInTheDocument();
  });

  it('same-day check-in (grace VOIDED, tier deadline lapsed): states the standard policy and hides the grace strip', async () => {
    await renderWidget();
    await setCheckin(0);

    await settle();
    const strip = screen.getByTestId('bw-trust-strip-text');
    // The refund the server would actually issue here is nil — the copy must not promise otherwise.
    expect(strip.textContent).toBe(
      'Strict policy: this stay is inside the 7 days before check-in, so the booking is non-refundable.',
    );
    expect(strip.textContent).not.toMatch(/standard cancellation/i);
    expect(strip.textContent).not.toMatch(/free cancellation/i);
    // The grace window is voided for these dates, so advertising it would over-promise the refund.
    expect(screen.queryByTestId('bw-grace-window-strip')).toBeNull();
  });

  it('GUEST-037: no "illustrative" OTA savings line is rendered next to the quote', async () => {
    await renderWidget();
    await setCheckin(40);
    await settle();
    expect(screen.queryByTestId('bw-direct-savings-line')).toBeNull();
    expect(document.body.textContent).not.toMatch(/illustrative|vs typical booking sites/i);
  });

  it('never renders an empty trust strip (a bare check icon with blank text)', async () => {
    await renderWidget();
    for (const daysOut of [0, 1, 40]) {
      await setCheckin(daysOut);
      const strip = screen.queryByTestId('bw-trust-strip-text');
      if (strip) {
        expect(strip.textContent?.trim(), `daysOut=${daysOut}`).not.toBe('');
      }
    }
  });
});

describe('UnitBookingWidget - TASK-102023: split pricing failure flags', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    task4303.booking.checkIn = null;
    task4303.booking.checkOut = null;
  });

  it('selected-range fetch failure is preserved even if shown-month fetch resolves after it', async () => {
    const nextYear = new Date().getFullYear() + 1;
    task4303.booking.checkIn = `${nextYear}-03-10`;
    task4303.booking.checkOut = `${nextYear}-03-12`;

    let resolveShownMonth!: (r: { dateToPrice: Map<string, number>; convenienceFeePercent?: number }) => void;
    const shownMonthPromise = new Promise<{ dateToPrice: Map<string, number>; convenienceFeePercent?: number }>(
      (res) => { resolveShownMonth = res; },
    );

    task4303.fetchCalendarPricing.mockImplementation((_listingId: number, monthIso: string) => {
      if (monthIso.startsWith(`${nextYear}-03`)) {
        return Promise.reject(new Error('Network error on selected range'));
      }
      return shownMonthPromise;
    });

    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
        />
      </MemoryRouter>,
    );

    // Wait for the selected-range fetch to fail and render error affordance
    await settle();
    expect(screen.getByTestId('bw-pricing-error')).toBeInTheDocument();

    // Now resolve the shown-month fetch
    await act(async () => {
      resolveShownMonth({ dateToPrice: new Map(), convenienceFeePercent: 3 });
      await shownMonthPromise;
    });

    // Verify widget does not return to pending skeleton, and error/retry affordance remains
    expect(screen.queryByTestId('bw-price-pending')).toBeNull();
    expect(screen.queryByTestId('bw-breakdown-pending')).toBeNull();
    expect(screen.getByTestId('bw-pricing-error')).toBeInTheDocument();
  });
});

describe('UnitBookingWidget - TASK-102485: failed parent listing lookup fail-closes (source)', () => {
  const filePath = resolve(__dirname, './UnitBookingWidget.tsx');

  it('accepts a lookupFailed prop that distinguishes failed lookup from still-resolving', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).toContain('lookupFailed?: boolean;');
    expect(content).toContain('const listingLookupFailed = lookupFailed && listingId == null;');
  });

  it('folds the failed lookup into the fail-closed Reserve posture', () => {
    const content = readFileSync(filePath, 'utf-8');
    const datesUnavailableDef = content.slice(
      content.indexOf('const datesUnavailable ='),
      content.indexOf('const datesUnavailable =') + 200,
    );
    expect(datesUnavailableDef).toContain('listingLookupFailed');
  });

  it('handleReserve refuses to create a hold when the listing lookup failed', () => {
    const content = readFileSync(filePath, 'utf-8');
    expect(content).toMatch(/if \(listingLookupFailed\) \{\s*\n\s*setFormError\(/);
  });
});

describe('UnitBookingWidget - TASK-102485: failed parent listing lookup fail-closes (render)', () => {
  beforeEach(() => {
    task4303.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map(), convenienceFeePercent: 3 });
    task4303.fetchGuestGstBreakdown.mockResolvedValue({ gstPercent: 5, gstAmount: 0, finalAmount: 0 });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    availabilityMock.fetch.mockReset();
    availabilityMock.fetch.mockImplementation(availabilityOk);
    task4303.booking.checkIn = null;
    task4303.booking.checkOut = null;
  });

  const renderWidgetLookup = async (lookupFailed?: boolean) => {
    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    return render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={undefined}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
          lookupFailed={lookupFailed}
        />
      </MemoryRouter>,
    );
  };

  it('fail-closes Reserve with error + retry when lookupFailed and no listingId', async () => {
    await renderWidgetLookup(true);

    await settle();
    screen.getByTestId('guest-booking-availability-error');
    expect(screen.getByTestId('guest-booking-availability-retry')).toBeInTheDocument();
    const reserve = screen.getByTestId('guest-booking-submit');
    expect(reserve).toBeDisabled();
    expect(reserve.textContent).toContain('Unavailable');
    // No availability GET could have run — there is no listing id to fetch for.
    expect(availabilityMock.fetch).not.toHaveBeenCalled();
  });

  it('stays interactive (no error) while the lookup is still resolving', async () => {
    await renderWidgetLookup(undefined);

    // Resolving ≠ failed: the widget must not show the failure UI …
    await settle();
    expect(screen.getByTestId('guest-booking-form')).toBeInTheDocument();
    expect(screen.queryByTestId('guest-booking-availability-error')).toBeNull();
    // … and Reserve stays clickable for blank dates (TASK-4277).
    expect(screen.getByTestId('guest-booking-submit')).toBeEnabled();
  });
});

describe('UnitBookingWidget - availability legend layout (render)', () => {
  beforeEach(() => {
    task4303.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map(), convenienceFeePercent: 3 });
    task4303.fetchGuestGstBreakdown.mockResolvedValue({ gstPercent: 0, gstAmount: 0, finalAmount: 0 });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  // Founder ruling 2026-10-21: no "Turnover" in front of guests — a turnover night is just an available night.
  it('lists Available → Not available in plain words, each label separate from its description, below an unbroken dates + guests card', async () => {
    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');
    const { container } = render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
        />
      </MemoryRouter>,
    );

    await settle();
    const legend = screen.getByTestId('bw-availability-legend');
    const items = Array.from(legend.querySelectorAll('li'));
    expect(items.map((li) => li.querySelector('.bw-legend-label')?.textContent?.trim())).toEqual([
      'Available',
      'Not available',
    ]);
    expect(items.map((li) => li.querySelector('.bw-legend-desc')?.textContent?.trim())).toEqual([
      'Open for booking',
      'Already booked or closed',
    ]);
    // Same swatches as the calendar popover's own legend, so the colours match the day cells.
    expect(items.map((li) => li.querySelector('.bc-sw')?.className)).toEqual([
      'bc-sw bc-sw-available',
      'bc-sw bc-sw-unavail',
    ]);

    // The guests cell has no top border, so the dates + guests card only reads as one card when
    // nothing renders between the two halves; the legend sits below it.
    const datePair = container.querySelector('.lv-date-pair');
    const guests = container.querySelector('.lv-guest-cell');
    expect(datePair?.nextElementSibling).toBe(guests);
    expect(guests!.compareDocumentPosition(legend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('UnitBookingWidget - TASK-1039690: per-date minStayArrival parity with server', () => {
  beforeEach(() => {
    task4303.fetchCalendarPricing.mockResolvedValue({ dateToPrice: new Map(), convenienceFeePercent: 3 });
    task4303.fetchGuestGstBreakdown.mockResolvedValue({ gstPercent: 0, gstAmount: 0, finalAmount: 0 });
  });

  afterEach(() => {
    task4303.booking.checkIn = null;
    task4303.booking.checkOut = null;
    availabilityMock.fetch.mockImplementation(availabilityOk);
    cleanup();
    vi.clearAllMocks();
  });

  it('allows a 1-night stay on a gap date with minStayArrival=1 while still enforcing minStayNights=2 on normal dates', async () => {
    const todayIst = getIstStartOfDay();
    const gapDate = addDays(todayIst, 5);
    const gapDateOut = addDays(todayIst, 6);
    const normalDate = addDays(todayIst, 8);
    const normalDateOut = addDays(todayIst, 9);
    const gapIso = toISODate(gapDate);
    const normalIso = toISODate(normalDate);

    availabilityMock.fetch.mockImplementation(() =>
      Promise.resolve(
        new Response(
          JSON.stringify([
            { date: gapIso, status: 'available', minStayArrival: 1 },
            { date: normalIso, status: 'available', minStayArrival: null },
          ]),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
      ),
    );

    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');

    // 1. Hydrate a 1-night stay on the gap date (minStayArrival = 1)
    task4303.booking.checkIn = gapIso;
    task4303.booking.checkOut = toISODate(gapDateOut);

    const { unmount } = render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
          minStayNights={2}
        />
      </MemoryRouter>,
    );

    await settle();
    expect(screen.queryByText(/Minimum stay is 2 nights/i)).toBeNull();
    expect(screen.queryByTestId('min-stay-badge')).toBeNull();
    unmount();

    // 2. Hydrate a 1-night stay on a normal date (no override -> minStayNights = 2 applies)
    task4303.booking.checkIn = normalIso;
    task4303.booking.checkOut = toISODate(normalDateOut);

    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={7}
          propertyId={3}
          listingName="Atlas 501 PH"
          propertySlug="atlas501-ph"
          unitSlug="ph"
          minStayNights={2}
        />
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByText(/Minimum stay is 2 nights/i)).toBeInTheDocument();
    expect(screen.getByTestId('min-stay-badge')).toHaveTextContent('Minimum 2 nights');
  });
});

describe('UnitBookingWidget - TASK-10299208: rate plan badge honesty (single-plan vs multi-plan)', () => {
  beforeEach(() => {
    const todayIst = getIstStartOfDay();
    const checkIn = toISODate(addDays(todayIst, 5));
    const checkOut = toISODate(addDays(todayIst, 6));
    task4303.booking.checkIn = checkIn;
    task4303.booking.checkOut = checkOut;
    task4303.fetchCalendarPricing.mockResolvedValue({
      dateToPrice: new Map([[checkIn, 4500]]),
      convenienceFeePercent: 3,
    });
    task4303.fetchGuestGstBreakdown.mockResolvedValue({
      baseAmount: 4500,
      discountAmount: 0,
      convenienceFeeAmount: 135,
      finalAmount: 4635,
      nights: 1,
    });
  });

  afterEach(() => {
    task4303.booking.checkIn = null;
    task4303.booking.checkOut = null;
    task4303.fetchPublicListingRatePlans.mockResolvedValue([]);
    availabilityMock.fetch.mockImplementation(availabilityOk);
    cleanup();
    vi.clearAllMocks();
  });

  it('shows no plan badge on a single-plan listing even when the plan is named "Atlas101 . Double" or "Standard Rate"', async () => {
    task4303.fetchPublicListingRatePlans.mockResolvedValue([
      {
        id: 101,
        listingId: 1,
        name: 'Atlas101 . Double',
        isDefault: true,
        sortOrder: 0,
        baseNightlyRate: 4500,
        effectiveNightlyRate: 4500,
        totalStayAmount: 4500,
        guests: 2,
        cancellationPolicy: 'Flexible',
        cancellationSummary: 'Free cancellation up to 24 hours before check-in',
        mealPlanCode: 'EP',
        mealPlanLabel: 'Room Only',
        isDerived: false,
      },
    ]);

    const onStickySummaryChange = vi.fn();
    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');

    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={1}
          propertyId={1}
          listingName="Atlas101"
          propertySlug="atlas101"
          unitSlug="1"
          onStickySummaryChange={onStickySummaryChange}
        />
      </MemoryRouter>,
    );

    await settle();

    expect(screen.queryByTestId('selected-rate-plan-badge')).toBeNull();
    expect(screen.queryByTestId('pricing-tier-display')).toBeNull();
    expect(screen.queryByText(/Atlas101\s*\.\s*Double/i)).toBeNull();

    const lastSticky = onStickySummaryChange.mock.calls.at(-1)?.[0];
    expect(lastSticky?.ratePlanLabel).toBeNull();
    expect(lastSticky?.mealPlanCode).toBeNull();
  });

  it('shows plain meal words and cancellation policy on a multi-plan listing, never the internal plan name', async () => {
    task4303.fetchPublicListingRatePlans.mockResolvedValue([
      {
        id: 201,
        listingId: 3,
        name: 'Atlas201 . Double',
        isDefault: true,
        sortOrder: 0,
        baseNightlyRate: 4500,
        effectiveNightlyRate: 4500,
        totalStayAmount: 4500,
        guests: 2,
        cancellationPolicy: 'Flexible',
        cancellationSummary: 'Free cancellation up to 24 hours before check-in',
        mealPlanCode: 'EP',
        mealPlanLabel: 'Room Only',
        isDerived: false,
      },
      {
        id: 202,
        listingId: 3,
        name: 'Standard Rate',
        isDefault: false,
        sortOrder: 1,
        baseNightlyRate: 5100,
        effectiveNightlyRate: 5100,
        totalStayAmount: 5100,
        guests: 2,
        cancellationPolicy: 'NonRefundable',
        cancellationSummary: 'Non-refundable',
        mealPlanCode: 'CP',
        mealPlanLabel: 'Breakfast Included',
        isDerived: true,
      },
    ]);

    const onStickySummaryChange = vi.fn();
    const { default: UnitBookingWidget } = await import('./UnitBookingWidget');

    render(
      <MemoryRouter>
        <UnitBookingWidget
          listingId={3}
          propertyId={1}
          listingName="Atlas201"
          propertySlug="atlas201"
          unitSlug="3"
          onStickySummaryChange={onStickySummaryChange}
        />
      </MemoryRouter>,
    );

    await settle();

    // Multi-plan selector renders plain meal words, never "Atlas201 . Double" or "Standard Rate"
    expect(screen.getByTestId('bw-rate-plan-selector')).toBeInTheDocument();
    expect(screen.queryByTestId('selected-rate-plan-badge')).toBeNull();
    expect(screen.queryByText(/Atlas201\s*\.\s*Double/i)).toBeNull();
    expect(screen.queryByText(/Standard Rate/i)).toBeNull();
    expect(screen.getByTestId('rate-plan-meal-badge')).toHaveTextContent('Room only, no meals');

    const lastSticky = onStickySummaryChange.mock.calls.at(-1)?.[0];
    expect(lastSticky?.ratePlanLabel).toBe('Room only, no meals');
    expect(lastSticky?.mealPlanCode).toBeNull();
  });
});


