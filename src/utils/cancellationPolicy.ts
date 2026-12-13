import { DateTime } from 'luxon';
import { REFUND_APPROVAL_WINDOW } from '@/config/refundPolicyTimelines';

/**
 * TASK-4334: Single source of truth for the free-cancellation window per listing
 * cancellation tier. These hour counts mirror the copy already shown in
 * `Homepage_PropertyDetails.tsx` (`getPpCancellationInfo`/`cancellationTierLabel`):
 * Flexible = 48h, Moderate = 5 days, Strict = 7 days before check-in.
 *
 * Evidence (2026-07-02): atlas-api has NO server-side global or per-tenant constant for
 * this window — `Listing.CancellationTier` (atlas-api/Atlas.Api/Models/Listing.cs) is the
 * only per-listing policy signal exposed to the guest portal today, via
 * `PublicListingDto.cancellationTier`. The actual fee/refund math
 * (`Atlas.Api/Services/Bookings/CancellationRefundCalculator.cs`) uses a per-booking
 * `RefundFreeUntilUtc` timestamp that is set explicitly by the caller (admin/import), not
 * derived from a fixed hour count — so there is no richer source of truth to read from.
 * If server-side per-tenant overrides of these hour counts are ever introduced, update
 * BOTH this map and `cancellationTierLabel`/`getPpCancellationInfo` in
 * `Homepage_PropertyDetails.tsx` together, or better, have both read from here.
 */
export type CancellationTier = 'Flexible' | 'Moderate' | 'Strict';

export const FREE_CANCELLATION_WINDOW_HOURS: Record<CancellationTier, number> = {
  Flexible: 48,
  Moderate: 5 * 24,
  Strict: 7 * 24,
};

/**
 * TASK-4356 (founder decision, 2026-07-02): a listing with NO explicit cancellationTier gets a
 * 7-day (168h) free-cancellation window by default — mirrors the server default in
 * `Atlas.Api/Services/Bookings/CancellationPolicyWindow.cs`. Hosts change this per listing in
 * AtlasPMS ("Cancellation policy" cards on the listing edit page).
 */
export const DEFAULT_FREE_CANCELLATION_WINDOW_HOURS = 168;

/**
 * TASK-4405 (founder ruling, 2026-07-16): platform default for the universal "book with confidence"
 * post-booking free-cancellation grace window — mirrors `CancellationPolicyWindow.PlatformDefaultGraceHours`
 * / `Cancellation:UniversalGraceHoursDefault` in atlas-api. Marketing-copy-only constant for surfaces with
 * no listing/booking context (e.g. the homepage hero trust strip) — any surface that HAS a listing or
 * booking in scope must use the server-resolved `PublicListing.graceHours` instead of this constant.
 */
export const PLATFORM_DEFAULT_GRACE_HOURS = 24;

/**
 * TASK-7539: the founder-approved refund fee table per cancellation tier.
 * These percentages mirror the server's refund logic in
 * `atlas-api/Atlas.Api/Services/Bookings/CancellationRefundCalculator.cs`.
 * Flexible hosts charge NO FEE, so guests always get 100% refund.
 * Moderate hosts charge 50% fee if cancelled after the free window.
 * Strict hosts charge 100% fee (full retention) if cancelled after the free window.
 */
export const LATE_CANCELLATION_FEE_PERCENT: Record<CancellationTier, number> = {
  Flexible: 0,
  Moderate: 50,
  Strict: 100,
};

/** @deprecated Only used by the local fallback map when no server-sourced tier/hours are available. */
export const DEFAULT_CANCELLATION_TIER: CancellationTier = 'Flexible';

function isCancellationTier(value: unknown): value is CancellationTier {
  return value === 'Flexible' || value === 'Moderate' || value === 'Strict';
}

/**
 * TASK-7819: resolve a listing's tier the way the SERVER resolves it, so guest-facing copy can
 * never disagree with the refund the engine computes.
 *
 * `CancellationRefundCalculator.Compute` opens with
 * `var tierName = (tier ?? CancellationTier.Flexible).ToString();` — an absent or unrecognized
 * tier is Flexible, and Flexible's late fee is 0, so the engine returns a FULL refund whenever
 * the guest cancels. Any surface that treats "untiered" as its own, stricter policy is stating
 * something the server does not do.
 */
export function resolveEffectiveCancellationTier(
  tier: CancellationTier | string | null | undefined,
): CancellationTier {
  return isCancellationTier(tier) ? tier : DEFAULT_CANCELLATION_TIER;
}

/**
 * The window as a guest reads it, the same sentence shape the server writes (`CancellationPolicyWindow.DescribeWindow`): whole days from three days up ("5 days", "7 days"),
 * hours below that ("48 hours").
 */
export function describeWindowHours(hours: number): string {
  if (hours >= 72 && hours % 24 === 0) return `${hours / 24} days`;
  return hours === 1 ? '1 hour' : `${hours} hours`;
}

/**
 * TASK-1040050 (money wording, decided as CPO, the safest form): single source of truth for the guest-facing cancellation rule of a LISTING, so the listing page, the rate card, the
 * booking box and the checkout all say one thing. It leads with what is certain, the free-cancellation window (the same hours the server stamps as the deadline:
 * `RefundDeadlineResolver`, Flexible 48 h, Moderate 5 days, Strict 7 days, and 7 days when the listing names no tier), and what comes after it never promises a refund amount:
 * Strict is non-refundable (its late fee is 100%); Moderate says a late-cancellation fee applies (the fee is a server setting, `Booking:LateCancellationFeePercent`, so the words do not repeat a
 * percentage), and Flexible or untiered (fee 0%) say nothing after the date. "Full refund any time before check-in" is gone: it was true only while that setting is 0 and
 * contradicted the rate card's "free cancellation up to 7 days". Promising less than the server pays is safe; promising more is not.
 *
 * Both call sites (property-details card and trust-strip) render from this function, so they cannot diverge (fixes TASK-7539 Defect 3).
 */
export function describeCancellationPolicy(
  tier: CancellationTier | string | null | undefined,
): { headline: string; afterWindowCopy: string } {
  // The window follows the NAMED tier; a listing with no tier gets the server's default window (7 days), exactly what RefundDeadlineResolver stamps.
  const hours = isCancellationTier(tier) ? FREE_CANCELLATION_WINDOW_HOURS[tier] : DEFAULT_FREE_CANCELLATION_WINDOW_HOURS;
  const headline = `Free cancellation up to ${describeWindowHours(hours)} before check-in`;
  return {
    headline,
    afterWindowCopy:
      tier === 'Strict'
        ? 'After that, the booking is non-refundable.'
        : tier === 'Moderate'
          ? 'After that, a late-cancellation fee applies.'
          // Flexible and an untiered listing have a 0% fee: the server pays in full at any time, so nothing is said after the date (it must neither deny nor promise a refund).
          : '',
  };
}

/**
 * GUEST-059: what the SELECTED rate plan itself says about cancelling, so the listing-level
 * cancellation block, the trust row and the booking box all read from the same words the guest
 * sees on the rate option. The plan's own summary (written from the plan's real window by the
 * API) wins over the generic tier prose, which only describes the listing default and would
 * otherwise tell a guest on a non-refundable rate that they get a full refund any time.
 * Returns null when the plan carries nothing — callers then fall back to the listing tier.
 */
export interface RatePlanCancellationCopy {
  headline: string;
  nonRefundable: boolean;
}

export function describeRatePlanCancellation(
  policy: string | null | undefined,
  summary: string | null | undefined,
): RatePlanCancellationCopy | null {
  const p = (policy ?? '').trim();
  const sum = (summary ?? '').trim();
  if (/^non[-_ ]?refundable$/i.test(p)) {
    return { headline: sum || 'Non-refundable rate', nonRefundable: true };
  }
  if (sum) return { headline: sum, nonRefundable: /^non[-_ ]?refundable/i.test(sum) };
  return null;
}

/**
 * GUEST-059: lay the selected rate plan's wording over the listing-level cancellation block.
 * Nothing is invented: the headline is the plan's own summary; a non-refundable plan says so and
 * drops the refund timeline (there is no refund to walk through); any other plan keeps the refund
 * steps and only the "how money comes back" sentence, never a tier window that could disagree
 * with the plan's own days. With no plan wording the block is returned untouched.
 */
export function withRatePlanCancellation<T extends { headline: string; description: string; steps: unknown[] }>(
  base: T,
  plan: RatePlanCancellationCopy | null | undefined,
  hasOnlinePayment: boolean,
): T {
  if (!plan) return base;
  if (plan.nonRefundable) {
    return {
      ...base,
      headline: plan.headline,
      description: 'This rate is not refundable. Choose another rate, if one is offered, to cancel with a refund.',
      steps: [],
    };
  }
  return {
    ...base,
    headline: plan.headline,
    description: hasOnlinePayment
      ? 'Money returns to the exact UPI or card you paid with. No phone calls needed.'
      : 'Your host arranges the refund directly with you.',
  };
}

export interface CancellationRefundTier {
  cutoffLabel: string;
  refundPercent: number;
  refundLabel: string;
  description: string;
  isFreeCancellation?: boolean;
  isNonRefundable?: boolean;
}

/**
 * TASK-10298996: Structured, unambiguous refund tiers matching backend policy definitions:
 * - Flexible: Free cancellation up to 48 hours before check-in; Non-refundable within 48h
 * - Moderate: Free cancellation up to 5 days (120h); 50% refund after 5-day window; Non-refundable after check-in
 * - Strict: Free cancellation up to 7 days (168h); Non-refundable within 7 days of check-in
 */
export function getCancellationRefundTiers(
  tier: CancellationTier | string | null | undefined,
  windowHoursOverride?: number | null,
): CancellationRefundTier[] {
  const effectiveTier = resolveEffectiveCancellationTier(tier);
  const hours =
    typeof windowHoursOverride === 'number' && Number.isFinite(windowHoursOverride) && windowHoursOverride > 0
      ? windowHoursOverride
      : FREE_CANCELLATION_WINDOW_HOURS[effectiveTier];

  if (effectiveTier === 'Flexible') {
    return [
      {
        cutoffLabel: `Up to ${hours} hours before check-in`,
        refundPercent: 100,
        refundLabel: '100% refund',
        description: `Free cancellation up to ${hours} hours before check-in.`,
        isFreeCancellation: true,
      },
      {
        cutoffLabel: `Within ${hours} hours of check-in`,
        refundPercent: 0,
        refundLabel: 'Non-refundable',
        description: `Non-refundable within ${hours}h of check-in.`,
        isNonRefundable: true,
      },
    ];
  }

  if (effectiveTier === 'Moderate') {
    const days = Math.round(hours / 24);
    return [
      {
        cutoffLabel: `Up to ${days} days before check-in`,
        refundPercent: 100,
        refundLabel: '100% refund',
        description: `Free cancellation up to ${days} days before check-in.`,
        isFreeCancellation: true,
      },
      {
        cutoffLabel: `Between ${days} days and check-in`,
        refundPercent: 50,
        refundLabel: '50% partial refund',
        description: `Partial refund (50%) for cancellations after the ${days}-day window.`,
      },
      {
        cutoffLabel: 'After check-in',
        refundPercent: 0,
        refundLabel: 'Non-refundable',
        description: 'Non-refundable after check-in.',
        isNonRefundable: true,
      },
    ];
  }

  // Strict
  const days = Math.round(hours / 24);
  return [
    {
      cutoffLabel: `Up to ${days} days before check-in`,
      refundPercent: 100,
      refundLabel: '100% refund',
      description: `Free cancellation up to ${days} days before check-in.`,
      isFreeCancellation: true,
    },
    {
      cutoffLabel: `Within ${days} days of check-in`,
      refundPercent: 0,
      refundLabel: 'Non-refundable',
      description: `Non-refundable within ${days} days of check-in.`,
      isNonRefundable: true,
    },
  ];
}

/**
 * Computes the absolute free-cancellation deadline (as a JS Date) for a given check-in date.
 * `checkInDate` should be the IST calendar date the guest selected (time-of-day is ignored —
 * check-in is treated as IST midnight, consistent with `getIstStartOfDay` used elsewhere).
 *
 * `windowHoursOverride` should be `PublicListing.cancellationWindowHours` (server-computed,
 * always populated, defaults to 168 when the listing has no tier) — pass it whenever available so
 * the guest-visible deadline can never drift from what the server actually stamps on the booking.
 * When absent (e.g. an older cached listing payload), falls back to the local tier→hours map, and
 * to `DEFAULT_FREE_CANCELLATION_WINDOW_HOURS` when the tier itself is unrecognized.
 */
export function computeCancellationDeadline(
  checkInDate: Date,
  tier: CancellationTier | string | null | undefined,
  windowHoursOverride?: number | null,
): Date {
  const windowHours =
    typeof windowHoursOverride === 'number' && Number.isFinite(windowHoursOverride) && windowHoursOverride > 0
      ? windowHoursOverride
      : isCancellationTier(tier)
        ? FREE_CANCELLATION_WINDOW_HOURS[tier]
        : DEFAULT_FREE_CANCELLATION_WINDOW_HOURS;
  const checkInIst = DateTime.fromJSDate(checkInDate).setZone('Asia/Kolkata').startOf('day');
  return checkInIst.minus({ hours: windowHours }).toJSDate();
}

/**
 * Formats a cancellation deadline for guest display, e.g. "6:00 PM, 12 Jul".
 * Always rendered in IST (Asia/Kolkata) — the timezone every Atlas listing operates in today.
 */
export function formatCancellationDeadline(deadline: Date): string {
  return DateTime.fromJSDate(deadline)
    .setZone('Asia/Kolkata')
    .toFormat("h:mm a, d LLL");
}

/**
 * TASK-7012: the grace hours that ACTUALLY apply to this booking, or null when none do — the single
 * source of truth for "may we disclose the grace window to this guest?".
 *
 * Mirrors the server's void carve-out in
 * `CancellationPolicyWindow.ComputeEffectiveFreeCancellationDeadlineUtc` (founder ruling 2026-07-16):
 * the grace candidate is VOIDED when check-in falls inside the grace window measured from booking
 * time (`checkInLocalMidnight - graceHours < bookingCreatedAt`). A voided window is one the server
 * will NOT honour on cancellation, so no surface may advertise it — disclosing "free cancellation for
 * N hours after you book" in that case is a direct over-promise against
 * `CancellationRefundCalculator`.
 *
 * Returns null both when grace is voided and when no grace is configured (flag-off parity: the server
 * omits `graceHours` when `Cancellation:UniversalGraceEnabled` is off), because callers must stay
 * silent in both cases.
 */
export function resolveApplicableGraceHours(
  checkInDate: Date,
  bookingCreatedAt: Date,
  graceHours: number | null | undefined,
): number | null {
  if (typeof graceHours !== 'number' || !Number.isFinite(graceHours) || graceHours <= 0) return null;
  const checkInIstMidnight = DateTime.fromJSDate(checkInDate).setZone('Asia/Kolkata').startOf('day');
  const graceVoided =
    checkInIstMidnight.minus({ hours: graceHours }) < DateTime.fromJSDate(bookingCreatedAt);
  return graceVoided ? null : graceHours;
}

/**
 * TASK-4405: the effective free-cancellation deadline including the universal "book with confidence"
 * post-booking grace window — mirrors `CancellationPolicyWindow.ComputeEffectiveFreeCancellationDeadlineUtc`
 * in atlas-api (later-of the tier deadline and the possibly-voided grace deadline). `graceHours` MUST come
 * from the server-resolved `PublicListing.graceHours` (booking/listing payload) — never hardcode 24
 * client-side, and never show a grace-window disclosure when `graceHours` is null/undefined (flag-off
 * parity: the server omits the field when `Cancellation:UniversalGraceEnabled` is off).
 */
export function computeEffectiveCancellationDeadline(
  checkInDate: Date,
  tier: CancellationTier | string | null | undefined,
  windowHoursOverride: number | null | undefined,
  bookingCreatedAt: Date,
  graceHours: number | null | undefined,
): Date {
  const tierDeadline = computeCancellationDeadline(checkInDate, tier, windowHoursOverride);

  const applicableGraceHours = resolveApplicableGraceHours(checkInDate, bookingCreatedAt, graceHours);
  if (applicableGraceHours == null) {
    return tierDeadline;
  }

  const graceDeadline = DateTime.fromJSDate(bookingCreatedAt)
    .plus({ hours: applicableGraceHours })
    .toJSDate();
  return graceDeadline.getTime() > tierDeadline.getTime() ? graceDeadline : tierDeadline;
}

/** TASK-7012: true when the computed free-cancellation deadline is still in the future. */
export function isFreeCancellationDeadlineActive(deadline: Date, now: Date = new Date()): boolean {
  return deadline.getTime() > now.getTime();
}

/** TASK-7012: guest-facing trust-strip / pay-microcopy for free cancellation. */
export type FreeCancellationTrustCopy = {
  /** Full trust-strip sentence, or null when the grace-window strip alone covers the case. */
  trustMessage: string | null;
  /** Formatted deadline when still active — for hold payload / microcopy suffix. */
  deadlineFormatted: string | null;
  /**
   * TASK-7012: grace hours safe to DISCLOSE for this selection — null when the server would void the
   * grace window (or none is configured). Surfaces must gate their grace-window copy on this, never on
   * the raw listing `graceHours`: a listing-level grace value says the feature is on, not that this
   * guest's dates qualify for it.
   */
  applicableGraceHours: number | null;
};

/**
 * TASK-7012: never render "Free cancellation until \<past date\>" as a benefit. When the deadline has
 * already passed at booking time, replace it with accurate policy copy rather than a lapsed promise.
 *
 * The one case where `trustMessage` is null is a still-active grace window with a lapsed tier deadline:
 * there the caller's grace-window strip carries the (true) claim, so a second sentence would be
 * redundant. When grace is VOIDED we fall through to the standard-policy sentence instead — the guest
 * has no free cancellation left, and `applicableGraceHours` is null so the caller's grace strip stays
 * hidden too.
 */
/**
 * TASK-7432 / DESIGN-028: homepage hero has no listing/check-in context, so it cannot invent
 * free-cancel hour badges. Defer free-cancel detail to /policies; the hero may still assert the
 * unconditional refund-*processing* commitment (see `resolveHeroRefundProcessingChip`).
 */
export function resolveHomepageCancellationChip(input: {
  tier: CancellationTier | string | null | undefined;
}): string | null {
  const tier = (input.tier ?? '').toString().trim();
  if (!tier) return null;
  // Single statement — never pair contradictory hour windows on the hero.
  return 'See cancellation policy';
}

/**
 * DESIGN-028: unconditional processing promise for pre-listing surfaces (hero).
 * Numbers come from `refundPolicyTimelines` — never invent free-cancel windows here.
 */
export function resolveHeroRefundProcessingChip(): string {
  // Keep short for a single-row 375px chip strip.
  return `Refunds approved ${REFUND_APPROVAL_WINDOW}`;
}

/**
 * DESIGN-028: listing/search card chip when a listing (and thus an effective tier) is in scope.
 * Uses the same tier prose as the listing-detail trust band — never invents hour windows.
 */
export function resolveListingCardCancellationChip(
  tier: CancellationTier | string | null | undefined,
): string {
  return describeCancellationPolicy(tier).headline;
}

/** TASK-1040050: the server's quoted deadline as a Date, or null when absent or unreadable. */
export function parseServerDeadline(value: Date | string | null | undefined): Date | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function resolveFreeCancellationTrustCopy(input: {
  checkInDate: Date;
  tier: CancellationTier | string | null | undefined;
  windowHoursOverride?: number | null;
  bookingCreatedAt?: Date;
  graceHours?: number | null;
  /** GUEST-059: the selected rate plan's own cancellation summary; wins over tier prose in the fallback line. */
  planSummary?: string | null;
  /**
   * TASK-1040050: the free-cancellation deadline the SERVER quoted for this plan and these dates (rate-plans/public refundFreeUntilUtc, the resolver the hold uses at Pay). When present it IS the
   * deadline, on every screen; the browser's own tier arithmetic is only the fallback for an API that does not send it.
   */
  serverDeadlineUtc?: Date | string | null;
  now?: Date;
}): FreeCancellationTrustCopy {
  const now = input.now ?? new Date();
  const bookingCreatedAt = input.bookingCreatedAt ?? now;
  const applicableGraceHours = resolveApplicableGraceHours(
    input.checkInDate,
    bookingCreatedAt,
    input.graceHours,
  );
  const serverDeadline = parseServerDeadline(input.serverDeadlineUtc);
  const deadline =
    serverDeadline ??
    computeEffectiveCancellationDeadline(
      input.checkInDate,
      input.tier,
      input.windowHoursOverride,
      bookingCreatedAt,
      applicableGraceHours,
    );

  if (isFreeCancellationDeadlineActive(deadline, now)) {
    const formatted = formatCancellationDeadline(deadline);
    return {
      trustMessage: `Free cancellation until ${formatted}`,
      deadlineFormatted: formatted,
      applicableGraceHours,
    };
  }

  if (applicableGraceHours != null) {
    return { trustMessage: null, deadlineFormatted: null, applicableGraceHours };
  }

  const planSummary = (input.planSummary ?? '').trim();
  if (planSummary) {
    return { trustMessage: planSummary, deadlineFormatted: null, applicableGraceHours: null };
  }

  // GUEST-037: name the listing's actual policy instead of a vague "standard policy" line, so this
  // strip can never disagree with the policy card on the same page.
  // TASK-1040050: the free window has already passed for these dates, so the line must not read as a free-cancellation promise; it names the policy and what the server does inside it.
  const effectiveTier = resolveEffectiveCancellationTier(input.tier);
  const hours =
    typeof input.windowHoursOverride === 'number' && Number.isFinite(input.windowHoursOverride) && input.windowHoursOverride > 0
      ? input.windowHoursOverride
      : isCancellationTier(input.tier)
        ? FREE_CANCELLATION_WINDOW_HOURS[input.tier]
        : DEFAULT_FREE_CANCELLATION_WINDOW_HOURS;
  const inside = `this stay is inside the ${describeWindowHours(hours)} before check-in`;
  const consequence =
    effectiveTier === 'Strict' ? ', so the booking is non-refundable.' : effectiveTier === 'Moderate' ? ', so a late-cancellation fee applies.' : '.';
  return {
    trustMessage: `${effectiveTier} policy: ${inside}${consequence}`,
    deadlineFormatted: null,
    applicableGraceHours: null,
  };
}
