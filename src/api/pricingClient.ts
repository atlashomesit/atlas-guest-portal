import * as apiClient from '@/api/client';
import { buildApiUrl, getApiHeaders } from '@/api/client';

const getStorefrontPricingHeaders = (explicitTenant?: string | null): Record<string, string> => {
  try {
    if (typeof apiClient.getStorefrontPricingHeaders === 'function') {
      return apiClient.getStorefrontPricingHeaders(explicitTenant);
    }
  } catch {
    // Partial vi.mock('@/api/client') in unit tests may omit getStorefrontPricingHeaders.
  }
  return getApiHeaders(explicitTenant);
};
import { messageFromApiResponse } from '@/utils/serverErrorFromResponse';
import { getAgentCode } from '@/lib/agentCode';
import { PricingNotConfiguredError, pricingNotConfiguredMessage } from '@/utils/pricingNotConfigured';
import { filterPlansForCollection } from "../utils/curatedCollection";

export type PricingBreakdown = {
  baseAmount?: number;
  discountAmount?: number;
  convenienceFeeAmount?: number;
  finalAmount?: number;
  /** TASK-571 long-stay discount */
  losDiscountAmount?: number;
  /** TASK-571 long-stay discount percent actually applied */
  losDiscountPercent?: number;
  BaseAmount?: number;
  DiscountAmount?: number;
  ConvenienceFeeAmount?: number;
  FinalAmount?: number;
  LosDiscountAmount?: number;
  LosDiscountPercent?: number;
};

export type PricingBreakdownParams = {
  listingId: string | number;
  checkIn: string;
  checkOut: string;
};

/** Per-listing row from GET /pricing/daily-summary. */
export type DailyListingPricingDto = {
  listingId: number;
  listingName: string;
  baseAmount: number;
  discountAmount: number;
  convenienceFeePercent: number;
  finalAmount: number;
  globalDiscountPercent: number;
  originalNightlyRate?: number | null;
  discountedNightlyRate?: number | null;
  appliedPromotionLabel?: string | null;
};

/** Response from GET /pricing/daily-summary. */
export type DailyPricingSummaryDto = {
  date: string;
  listings: DailyListingPricingDto[];
};

/** Normalized breakdown for UI: actualPrice = baseAmount - discountAmount. */
export type TodayBreakdown = {
  baseAmount: number;
  actualPrice: number;
  globalDiscountPercent: number;
  /**
   * Founder ruling 2026-10-21: the all-in total for tonight (payment fee included) — the API builds the
   * daily-summary row from the checkout quote, so cards can show what the guest is actually charged.
   */
  finalAmount: number;
  /**
   * TASK-10298998: the payment-fee percent inside `finalAmount` (0 when none), so a no-gateway host's card can
   * take it back out — nothing on that site charges it.
   */
  convenienceFeePercent?: number;
  originalNightlyRate?: number | null;
  discountedNightlyRate?: number | null;
  appliedPromotionLabel?: string | null;
};

/** Per-day row from GET /pricing/breakdown (calendar view). */
export type CalendarPricingDayDto = {
  date: string;
  baseAmount: number;
  discountAmount: number;
  finalAmount: number;
  globalDiscountPercent?: number;
};

/** One listing's days from calendar breakdown. */
export type CalendarPricingListingDto = {
  listingId: number;
  listingName?: string;
  days: CalendarPricingDayDto[];
};

/** Response from GET /pricing/breakdown?startDate=&listingId=&months= */
export type CalendarPricingViewDto = {
  startDate?: string;
  endDate?: string;
  listings: CalendarPricingListingDto[];
};

const BREAKDOWN_ENDPOINT = '/api/pricing/breakdown';
const GUEST_BREAKDOWN_ENDPOINT = '/api/pricing/guest-breakdown';
const DAILY_SUMMARY_ENDPOINT = '/api/pricing/daily-summary';

/**
 * TASK-4331: GST slab/amount as computed server-side (PricingService.GetPublicBreakdownAsync),
 * i.e. post-LOS/last-minute/min-price-floor adjustment — the SAME basis the Razorpay order
 * amount is charged on (RazorpayPaymentService reads breakdown.GstAmount/GstPercent from this
 * same service call). Null fields mean the request failed or the stay has no nights/base.
 */
export type GuestGstBreakdown = {
  gstPercent: number | null;
  gstAmount: number | null;
  finalAmount: number | null;
};

/** MRP-108: Live verified connected-OTA comparison row returned only for connected OTAs with verified positive markups. */
export type ConnectedOtaComparisonDto = {
  channelName: string;
  otaTotalInr: number;
  directSavingsInr: number;
  savingsPercent: number;
};

/** TASK-4331 / TASK-7016: full server quote from GET /pricing/guest-breakdown — the charge engine
 * (PricingService.GetPublicBreakdownAsync), not the display-only calendar breakdown. */
export type GuestPriceBreakdown = {
  baseAmount: number;
  discountAmount: number;
  /** The tenant's direct-booking discount percent the quote applied (optional for older fixtures). */
  globalDiscountPercent?: number;
  losDiscountAmount: number;
  lastMinuteDiscountAmount: number;
  repeatGuestDiscountAmount: number;
  longStayDiscountAmount: number;
  convenienceFeeAmount: number;
  convenienceFeePercent: number;
  touristTaxAmount: number;
  gstPercent: number | null;
  gstAmount: number | null;
  finalAmount: number | null;
  /** HSL-010: HostelDorm stay price line from the server, e.g. "3 beds x Rs 799 x 2 nights". Absent for every other listing type. */
  priceLine?: string;
  /** GUEST-049 / CLU-016: Optional per-stay cleaning fee from PriceBreakdownDto. */
  cleaningFee?: number;
  /** MRP-098: Mandatory rate-plan fee line from PriceBreakdownDto. */
  ratePlanMandatoryFee?: number;
  ratePlanMandatoryFeeLabel?: string | null;
  /** TASK-10299273: Optional per-stay pet fee from PriceBreakdownDto when guest brings a pet. */
  petFee?: number;
  /** GCP-032: the part of baseAmount that is for guests beyond the number included; absent when none. */
  extraGuestPortion?: number;
  /** GCP-032: how many guests the room price covers, when it changes with the number of guests. */
  includedGuests?: number;
  /** GUEST-049: Optional weekend rate differential when itemized by the API. */
  weekendRateAdjustmentAmount?: number;
  /** DYN-005 / TASK-1040117: Original pre-promotion nightly rate from PriceBreakdownDto. */
  originalNightlyRate?: number | null;
  /** DYN-005 / TASK-1040117: Discounted post-promotion nightly rate from PriceBreakdownDto. */
  discountedNightlyRate?: number | null;
  /** DYN-005 / TASK-1040117: Genuine server promotion label (e.g. "Last-Minute Deal (10% off)"). */
  appliedPromotionLabel?: string | null;
  /** DYN-005 / TASK-1040117: Promotional discount amount & percent. */
  promotionDiscountAmount?: number;
  promotionDiscountPercent?: number;
  /** GUEST-192: the minimum-price floor cut the direct discount short. */
  directDiscountLimitedByFloor?: boolean;
  /** CFB-009 / BNB-009 / BNB-010: Per-person, per-night breakfast add-on rate when room is Room-Only (EP). */
  breakfastPricePerPerson?: number;
  /** CFB-009 / BNB-009 / BNB-010: True when the guest ticked "Add breakfast" on a Room-Only rate. */
  includeBreakfast?: boolean;
  /** CFB-009 / BNB-009 / BNB-010: Breakfast extra amount included in finalAmount (BreakfastPricePerPerson * guests * nights). */
  breakfastExtraAmount?: number;
  /** MRP-086: Child charge included in finalAmount (INR) and plain-language summary. */
  childChargeAmount?: number;
  childPricingSummary?: string;
  childPricingConfigured?: boolean;
  childAges?: number[];
  /** GUEST-076 / GUEST-077: server-computed RNPL & monthly instalment options. */
  paymentPlans?: PaymentPlanOptions | null;
  /** MRP-108: Verified live connected-OTA comparison rows (empty/omitted when no connected OTA has a positive markup). */
  connectedOtaComparisons?: ConnectedOtaComparisonDto[];
  /** MRP-123: Whether promo codes may be stacked on this quoted rate plan (default true). */
  allowPromoCodeStacking?: boolean;
  /** MRP-123: Plain-English checkout reason when promo codes are ineligible on this rate plan. */
  promoCodeIneligibleReason?: string | null;
  /** DYN-165: Tenant calendar pricing anchor mode ("NetDirectBase" | "LegacyOtaBase"). */
  pricingAnchorMode?: 'NetDirectBase' | 'LegacyOtaBase';
  /** DYN-165: Server-resolved storefront channel ("DirectSite" | "AtlastaysMarketplace"). */
  storefrontChannel?: 'DirectSite' | 'AtlastaysMarketplace';
  /** DYN-165: Underlying net direct room base before marketplace gross-up. */
  netDirectBaseAmount?: number;
  /** DYN-165: Platform commission percent applied (0% DirectSite, 10% AtlastaysMarketplace). */
  platformCommissionPercent?: number;
  /** DYN-165: Platform commission amount in INR. */
  platformCommissionAmount?: number;
  /** DYN-165: Gateway fee bearer ("Platform" | "Host" | "Guest"). */
  gatewayFeeBorneBy?: 'Platform' | 'Host' | 'Guest';
  /** DYN-165: Expected host net-in-hand amount in INR. */
  hostNetInHandAmount?: number;
  /** R12-B7 Row 8: Whether the quoted stay & party is bookable, plus server refusal reason/code when false. */
  isBookable?: boolean;
  restrictionReason?: string | null;
  capacityErrorCode?: string | null;
};

export type MonthlyInstalmentPreview = {
  monthNumber: number;
  periodStart: string;
  periodEnd: string;
  payableFromDate: string;
  dueDate: string;
  amount: number;
};

export type PaymentPlanOptions = {
  rnplEligible: boolean;
  reserveDepositPercent: number;
  depositAmountNow: number;
  remainingBalanceAmount: number;
  balanceDueAtUtc?: string | null;
  allowZeroDepositReserve: boolean;
  freeCancellationDeadlineUtc?: string | null;
  monthlyEligible: boolean;
  monthlyInstalments: MonthlyInstalmentPreview[];
};

/**
 * Room fare after all server-side rule adjustments, before GST/fees/tourist tax.
 *
 * TASK-8293 — the pre- vs post-`BaseAmount` asymmetry, which is the whole trap here:
 *
 *   PRE  (already netted INTO `baseAmount`, so NEVER subtract again):
 *     `losDiscountAmount`, `lastMinuteDiscountAmount`, `longStayDiscountAmount`,
 *     `repeatGuestDiscountAmount`.
 *     `PricingService` reassigns its running `baseAmount` as it applies each rule (LOS →
 *     last-minute → minimum-price floor → long-stay) and `BuildBreakdown` returns
 *     `BaseAmount = RoundCurrency(baseAmount)` — i.e. the POST-rule figure. These four
 *     `*DiscountAmount` fields are REPORTING METADATA describing what each rule took off;
 *     they are not amounts still owed to the guest.
 *
 *   POST (applied AFTER `BaseAmount` is fixed, so it MUST be subtracted here):
 *     `discountAmount` — the tenant GLOBAL discount.
 *     Same convention as every other PricingService DTO in this file:
 *     `CalendarPricingDayDto` (`finalAmount = base − discount`, see `fetchPricingBreakdown`)
 *     and `DailyListingPricingDto` (`actualPrice = base − discount`, see
 *     `getTodayBreakdownFromListing`). `computeCheckoutTotal`
 *     (src/utils/guestPriceEstimate.ts) states the same server contract for this exact
 *     endpoint's `finalAmount`: "base − discount + GST + convenience fee", and backs the GST
 *     line out of it on that basis.
 *
 * The previous implementation subtracted ALL FIVE. On any stay hitting the default long-stay
 * rule (`LongStayDiscounts.Default` = 10% at 7+ nights, applied with no host configuration at
 * all) that deducted the long-stay amount a second time, so the widget's accommodation line
 * came out below the server's own base and the rendered line items no longer summed to the
 * rendered Total — a silent, unexplained gap that reads to a guest as a hidden fee.
 *
 * The floored case is why "subtract the metadata" is wrong rather than merely redundant: when
 * the minimum-price floor clamps `baseAmount`, the rule discounts were only PARTLY realised,
 * so subtracting their full reported value understates the fare by more than was ever given.
 */
export function netChargeableRoomFare(b: GuestPriceBreakdown): number {
  return Math.max(0, b.baseAmount - b.discountAmount);
}

/**
 * MRP-123: Total long-stay savings already netted into server `baseAmount` (reporting metadata
 * only — never subtracted again from `baseAmount`).
 */
export function includedLongStaySavingsAmount(
  b: Pick<GuestPriceBreakdown, 'losDiscountAmount' | 'longStayDiscountAmount'>,
): number {
  return (
    Math.max(0, Math.round(b.losDiscountAmount || 0)) +
    Math.max(0, Math.round(b.longStayDiscountAmount || 0))
  );
}

/** MRP-121: Multi-step tiered cancellation penalty schedule item (up to 4 ordered tiers per rate plan). */
export type RatePlanCancellationTierDto = {
  daysBeforeCheckIn: number;
  refundPercent: number;
};

/**
 * MRP-002: Public rate plan DTO returned by GET /api/listings/{listingId}/rate-plans/public.
 */
export type PublicListingRatePlanDto = {
  id: number;
  listingId: number;
  name: string;
  /** MRP-120: Guest-facing public title (falls back to internal Name when blank), description, and up to 3 benefit highlights. */
  publicTitle?: string | null;
  publicDescription?: string | null;
  benefitHighlights?: string[];
  /** MRP-121: Multi-step tiered cancellation penalty schedule (ordered desc by daysBeforeCheckIn, up to 4 tiers). */
  cancellationTiers?: RatePlanCancellationTierDto[];
  cancellationTimelineSummary?: string | null;
  /** MRP-123: Per-plan stacking guards (promo codes, LOS, repeat-guest; default true). */
  allowPromoCodeStacking?: boolean;
  allowLosStacking?: boolean;
  allowRepeatGuestStacking?: boolean;
  isDefault: boolean;
  sortOrder: number;
  baseNightlyRate: number;
  effectiveNightlyRate: number;
  totalStayAmount: number | null;
  guests: number;
  cancellationPolicy: string | null;
  cancellationSummary: string | null;
  /**
   * TASK-1040050: the free-cancellation deadline the SERVER will stamp for this plan and these dates (the same resolver the hold uses at Pay), quoted before any hold exists, so every
   * pre-pay screen shows the same date. ISO instant; null without dates or from an API that predates the field.
   */
  refundFreeUntilUtc: string | null;
  mealPlanCode: string | null;
  mealPlanLabel: string | null;
  isDerived: boolean;
  /**
   * Founder ruling 2026-10-21: the checkout quote for this plan, dates and guest count (same engine as
   * GET /api/pricing/guest-breakdown). Null without dates or from an API that predates the field.
   */
  guestQuote: GuestPriceBreakdown | null;
  /** PRICE-016: true for an agent-only net rate the guest unlocked with the agent's link. */
  isAgentRate?: boolean;
  /** PRICE-016: the agent / company the unlocked rate belongs to. */
  agentName?: string | null;
  /** MRP-041: Stay package details when this rate plan is sold as a package on the website. */
  package?: RatePlanPackageDto | null;
  /** MRP-086: Child pricing breakdown returned when childAges are supplied. */
  childPricing?: {
    freeCount: number;
    payingCount: number;
    adultRatedCount: number;
    childChargeInr: number;
    summaryLine: string;
  } | null;
  /** MRP-106: Optional plan child age-band thresholds for widget hints. */
  childFreeMaxAge?: number | null;
  childPaidMaxAge?: number | null;
  childNightlyRate?: number | null;
  /** MRP-112 / MRP-114: Optional recommended badge & tax-inclusive display metadata. */
  isRecommended?: boolean;
  isTaxInclusive?: boolean;
  /** MRP-111 / MRP-090..091: Private promo visibility, unlock state, and blended-stay breakdown. */
  visibilityMode?: string | null;
  isPrivatePromoUnlocked?: boolean;
  allowMixedRateBlendedStay?: boolean;
  blendedNights?: Array<{
    date: string;
    rate: number;
    sourcePlanName: string;
    isPromoNight: boolean;
  }> | null;
};

export type RatePlanPackageInclusionDto = {
  addOnServiceId?: number | null;
  label: string;
  basis: string;
  quantity: number;
};

export type RatePlanPackageDto = {
  title: string;
  description?: string | null;
  photoId?: number | null;
  photoUrl?: string | null;
  stayFrom?: string | null;
  stayTo?: string | null;
  items: RatePlanPackageInclusionDto[];
};

function mapRatePlanPackageInclusion(raw: Record<string, unknown>): RatePlanPackageInclusionDto {
  const addOnRaw = raw.addOnServiceId ?? raw.AddOnServiceId;
  return {
    addOnServiceId:
      addOnRaw !== undefined && addOnRaw !== null && Number.isFinite(Number(addOnRaw))
        ? Number(addOnRaw)
        : null,
    label: String(raw.label ?? raw.Label ?? '').trim(),
    basis: String(raw.basis ?? raw.Basis ?? 'per_stay').trim() || 'per_stay',
    quantity: Math.max(0, Number(raw.quantity ?? raw.Quantity ?? 1) || 0),
  };
}

/** MRP-041: map stay-package details from a public rate-plan row (camelCase or PascalCase). */
export function mapRatePlanPackageDto(raw: unknown): RatePlanPackageDto | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Record<string, unknown>;
  const title = String(o.title ?? o.Title ?? '').trim();
  if (!title) return null;
  const itemsRaw = o.items ?? o.Items;
  const items = Array.isArray(itemsRaw)
    ? itemsRaw
        .filter((row): row is Record<string, unknown> => row != null && typeof row === 'object')
        .map((row) => mapRatePlanPackageInclusion(row))
        .filter((item) => item.label.length > 0)
    : [];
  const descriptionRaw = o.description ?? o.Description;
  const photoIdRaw = o.photoId ?? o.PhotoId;
  const photoUrlRaw = o.photoUrl ?? o.PhotoUrl;
  const stayFromRaw = o.stayFrom ?? o.StayFrom;
  const stayToRaw = o.stayTo ?? o.StayTo;
  return {
    title,
    description: typeof descriptionRaw === 'string' && descriptionRaw.trim() ? descriptionRaw.trim() : null,
    photoId:
      photoIdRaw !== undefined && photoIdRaw !== null && Number.isFinite(Number(photoIdRaw))
        ? Number(photoIdRaw)
        : null,
    photoUrl: typeof photoUrlRaw === 'string' && photoUrlRaw.trim() ? photoUrlRaw.trim() : null,
    stayFrom: typeof stayFromRaw === 'string' && stayFromRaw.trim() ? stayFromRaw.trim() : null,
    stayTo: typeof stayToRaw === 'string' && stayToRaw.trim() ? stayToRaw.trim() : null,
    items,
  };
}

/**
 * MRP-002: Fetch active public rate plans for a listing (and optional date range + guest count).
 */
export async function fetchPublicListingRatePlans(
  listingId: string | number,
  checkIn?: string | null,
  checkOut?: string | null,
  guests?: number | null,
  signal?: AbortSignal,
  tenantSlug?: string | null,
  childAges?: number[] | null,
  rateCode?: string | null,
  infants?: number | null,
): Promise<PublicListingRatePlanDto[]> {
  const url = new URL(buildApiUrl(`/api/listings/${Number(listingId)}/rate-plans/public`));
  if (checkIn) url.searchParams.set('checkIn', checkIn);
  if (checkOut) url.searchParams.set('checkOut', checkOut);
  if (guests != null && guests > 0) url.searchParams.set('guests', String(guests));
  if (Array.isArray(childAges) && childAges.length > 0) {
    for (const age of childAges) {
      if (Number.isFinite(age) && age >= 0 && age <= 17) {
        url.searchParams.append('childAges', String(Math.floor(age)));
      }
    }
  }
  if (infants != null && Number.isFinite(infants) && infants > 0) {
    url.searchParams.set('infants', String(Math.floor(infants)));
  }
  // MRP-111: Private promo access code unlocks PrivatePromo rate plans on ListingRatePlansController.ListPublic.
  const trimmedRateCode = rateCode?.trim();
  if (trimmedRateCode) url.searchParams.set('rateCode', trimmedRateCode);
  // PRICE-016: the agent's link code unlocks the agent-only rate; absent for every ordinary guest.
  const agentCode = getAgentCode();
  if (agentCode) url.searchParams.set('agentCode', agentCode);

  const response = await fetch(url.toString(), { signal, headers: getStorefrontPricingHeaders(tenantSlug) });
  if (!response.ok) {
    throw new Error(await messageFromApiResponse(response));
  }

  const raw = (await response.json()) as Array<Record<string, unknown>>;
  if (!Array.isArray(raw)) return [];

  const plans = raw.map((r): PublicListingRatePlanDto => {
    const totalStayRaw = r.totalStayRate ?? r.TotalStayRate ?? r.totalStayAmount ?? r.TotalStayAmount;
    const cancelPolicyRaw = r.cancellationPolicy ?? r.CancellationPolicy;
    const cancelSummaryRaw = r.cancellationSummary ?? r.CancellationSummary;
    const refundFreeUntilRaw = r.refundFreeUntilUtc ?? r.RefundFreeUntilUtc;
    const mealCodeRaw = r.mealPlanCode ?? r.MealPlanCode;
    const mealLabelRaw = r.mealPlanLabel ?? r.MealPlanLabel;
    return {
      id: Number(r.id ?? r.Id ?? 0),
      listingId: Number(r.listingId ?? r.ListingId ?? listingId),
      name: String(r.name ?? r.Name ?? 'Standard Rate'),
      publicTitle: (() => {
        const v = r.publicTitle ?? r.PublicTitle;
        return typeof v === 'string' && v.trim() ? v.trim() : null;
      })(),
      publicDescription: (() => {
        const v = r.publicDescription ?? r.PublicDescription;
        return typeof v === 'string' && v.trim() ? v.trim() : null;
      })(),
      benefitHighlights: (() => {
        const rawHighlights = r.benefitHighlights ?? r.BenefitHighlights;
        if (!Array.isArray(rawHighlights)) return [];
        return rawHighlights
          .filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
          .map((h) => h.trim())
          .slice(0, 3);
      })(),
      isDefault: Boolean(r.isDefault ?? r.IsDefault),
      sortOrder: Number(r.sortOrder ?? r.SortOrder ?? 0),
      baseNightlyRate: Number(r.baseNightlyRate ?? r.BaseNightlyRate ?? 0),
      effectiveNightlyRate: Number(r.effectiveNightlyRate ?? r.EffectiveNightlyRate ?? 0),
      totalStayAmount:
        totalStayRaw !== undefined && totalStayRaw !== null ? Number(totalStayRaw) : null,
      guests: Number(r.guests ?? r.Guests ?? 2),
      cancellationPolicy:
        typeof cancelPolicyRaw === 'string' && cancelPolicyRaw.trim() ? cancelPolicyRaw : null,
      cancellationSummary:
        typeof cancelSummaryRaw === 'string' && cancelSummaryRaw.trim() ? cancelSummaryRaw : null,
      cancellationTiers: (() => {
        const rawTiers = r.cancellationTiers ?? r.CancellationTiers;
        if (!Array.isArray(rawTiers)) return [];
        const byDays = new Map<number, number>();
        for (const item of rawTiers) {
          if (!item || typeof item !== 'object') continue;
          const row = item as Record<string, unknown>;
          const days = Number(row.daysBeforeCheckIn ?? row.DaysBeforeCheckIn);
          const pct = Number(row.refundPercent ?? row.RefundPercent);
          if (Number.isFinite(days) && days >= 0 && Number.isFinite(pct) && pct >= 0 && pct <= 100) {
            byDays.set(Math.floor(days), Math.round(pct * 100) / 100);
          }
        }
        return Array.from(byDays.entries())
          .sort((a, b) => b[0] - a[0])
          .slice(0, 4)
          .map(([daysBeforeCheckIn, refundPercent]) => ({ daysBeforeCheckIn, refundPercent }));
      })(),
      cancellationTimelineSummary: (() => {
        const v = r.cancellationTimelineSummary ?? r.CancellationTimelineSummary;
        return typeof v === 'string' && v.trim() ? v.trim() : null;
      })(),
      allowPromoCodeStacking: (r.allowPromoCodeStacking ?? r.AllowPromoCodeStacking) !== false,
      allowLosStacking: (r.allowLosStacking ?? r.AllowLosStacking) !== false,
      allowRepeatGuestStacking: (r.allowRepeatGuestStacking ?? r.AllowRepeatGuestStacking) !== false,
      refundFreeUntilUtc:
        typeof refundFreeUntilRaw === 'string' && refundFreeUntilRaw.trim() && !Number.isNaN(Date.parse(refundFreeUntilRaw)) ? refundFreeUntilRaw : null,
      mealPlanCode: typeof mealCodeRaw === 'string' && mealCodeRaw.trim() ? mealCodeRaw : null,
      mealPlanLabel: typeof mealLabelRaw === 'string' && mealLabelRaw.trim() ? mealLabelRaw : null,
      isDerived: Boolean(r.isDerived ?? r.IsDerived),
      isAgentRate: Boolean(r.isAgentRate ?? r.IsAgentRate),
      agentName: (() => {
        const n = r.agentName ?? r.AgentName;
        return typeof n === 'string' && n.trim() ? n.trim() : null;
      })(),
      guestQuote: (() => {
        const q = r.guestQuote ?? r.GuestQuote;
        return q && typeof q === 'object' ? mapGuestPriceBreakdown(q as Record<string, unknown>) : null;
      })(),
      package: mapRatePlanPackageDto(r.package ?? r.Package),
      childPricing: (() => {
        const cp = (r.childPricing ?? r.ChildPricing) as Record<string, unknown> | null | undefined;
        if (!cp || typeof cp !== 'object') return null;
        return {
          freeCount: Number(cp.freeCount ?? cp.FreeCount ?? cp.freeChildren ?? cp.FreeChildren ?? 0),
          payingCount: Number(cp.payingCount ?? cp.PayingCount ?? cp.payingChildren ?? cp.PayingChildren ?? 0),
          adultRatedCount: Number(cp.adultRatedCount ?? cp.AdultRatedCount ?? cp.adultRatedChildren ?? cp.AdultRatedChildren ?? 0),
          childChargeInr: Number(cp.childChargeInr ?? cp.ChildChargeInr ?? 0),
          summaryLine: String(cp.summaryLine ?? cp.SummaryLine ?? ''),
        };
      })(),
      childFreeMaxAge: (() => {
        const v = r.childFreeMaxAge ?? r.ChildFreeMaxAge;
        return v !== undefined && v !== null && Number.isFinite(Number(v)) ? Number(v) : null;
      })(),
      childPaidMaxAge: (() => {
        const v = r.childPaidMaxAge ?? r.ChildPaidMaxAge;
        return v !== undefined && v !== null && Number.isFinite(Number(v)) ? Number(v) : null;
      })(),
      childNightlyRate: (() => {
        const v = r.childNightlyRate ?? r.ChildNightlyRate;
        return v !== undefined && v !== null && Number.isFinite(Number(v)) ? Number(v) : null;
      })(),
      visibilityMode: (() => {
        const v = r.visibilityMode ?? r.VisibilityMode;
        return typeof v === 'string' && v.trim() ? v.trim() : null;
      })(),
      isRecommended: (() => {
        const v = r.isRecommended ?? r.IsRecommended;
        return typeof v === 'boolean' ? v : undefined;
      })(),
      isTaxInclusive: (() => {
        const v = r.isTaxInclusive ?? r.IsTaxInclusive;
        return typeof v === 'boolean' ? v : undefined;
      })(),
      isPrivatePromoUnlocked: Boolean(r.isPrivatePromoUnlocked ?? r.IsPrivatePromoUnlocked),
      allowMixedRateBlendedStay: Boolean(r.allowMixedRateBlendedStay ?? r.AllowMixedRateBlendedStay),
      blendedNights: (() => {
        const rawNights = r.blendedNights ?? r.BlendedNights;
        if (!Array.isArray(rawNights)) return null;
        const mapped = rawNights
          .filter((n): n is Record<string, unknown> => n != null && typeof n === 'object')
          .map((n) => ({
            date: String(n.date ?? n.Date ?? '').slice(0, 10),
            rate: Number(n.rate ?? n.Rate ?? 0),
            sourcePlanName: String(n.sourcePlanName ?? n.SourcePlanName ?? ''),
            isPromoNight: Boolean(n.isPromoNight ?? n.IsPromoNight),
          }))
          .filter((n) => n.date.length > 0 && Number.isFinite(n.rate));
        return mapped.length > 0 ? mapped : null;
      })(),
    };
  });
  // BNB-104: a curated link shows only its meal plans.
  return filterPlansForCollection(Number(listingId), plans);
}

/**
 * GET /pricing/guest-breakdown?listingId=&checkIn=&checkOut= — authoritative pre-checkout quote.
 * TASK-7016: widget totals must derive from this, not from GET /pricing/breakdown calendar rows.
 * MRP-002: optional `listingRatePlanId` selects a specific rate plan's pricing.
 * TASK-10298823: optional `tenantSlug` passes explicit listing owner tenant in headers.
 */
export async function fetchGuestPriceBreakdown(
  listingId: string | number,
  checkIn: string,
  checkOut: string,
  signal?: AbortSignal,
  listingRatePlanId?: number | null,
  guests?: number | null,
  tenantSlug?: string | null,
  includeBreakfast?: boolean | null,
  pets?: number | null,
  childAges?: number[] | null,
  options?: { bypassCache?: boolean; infants?: number | null; children?: number | null },
): Promise<GuestPriceBreakdown> {
  const url = new URL(buildApiUrl(GUEST_BREAKDOWN_ENDPOINT));
  url.searchParams.set('listingId', String(listingId));
  url.searchParams.set('checkIn', checkIn);
  url.searchParams.set('checkOut', checkOut);
  if (listingRatePlanId != null && Number.isFinite(listingRatePlanId) && listingRatePlanId > 0) {
    url.searchParams.set('listingRatePlanId', String(listingRatePlanId));
    // PRICE-016: an agent-only plan is priced only with the agent's code; the API ignores it for any other plan.
    const agentCode = getAgentCode();
    if (agentCode) url.searchParams.set('agentCode', agentCode);
  }
  if (guests != null && Number.isFinite(guests) && guests > 0) {
    url.searchParams.set('guests', String(Math.floor(guests)));
  }
  if (includeBreakfast === true) {
    url.searchParams.set('includeBreakfast', 'true');
  }
  if (pets != null && Number.isFinite(pets) && pets > 0) {
    url.searchParams.set('pets', String(Math.floor(pets)));
  }
  if (Array.isArray(childAges) && childAges.length > 0) {
    const validAges = childAges
      .filter((age) => Number.isFinite(age) && age >= 0 && age <= 17)
      .map((age) => Math.floor(age));
    if (validAges.length > 0) {
      url.searchParams.set('childAges', validAges.join(','));
    }
  }
  if (options?.infants != null && Number.isFinite(options.infants) && options.infants > 0) {
    url.searchParams.set('infants', String(Math.floor(options.infants)));
  }
  if (options?.children != null && Number.isFinite(options.children) && options.children > 0) {
    url.searchParams.set('children', String(Math.floor(options.children)));
  }

  const headers = getStorefrontPricingHeaders(tenantSlug);
  const cacheKey = `${url.toString()}|${JSON.stringify(headers)}`;
  const bypass = options?.bypassCache === true;
  if (!bypass) {
    const hit = guestBreakdownCache.get(cacheKey);
    if (hit && Date.now() - hit.at < GUEST_BREAKDOWN_CACHE_TTL_MS) {
      if (signal?.aborted) throw abortError();
      return structuredClone(hit.value);
    }
    guestBreakdownCache.delete(cacheKey);
  }
  let shared = bypass ? undefined : guestBreakdownInFlight.get(cacheKey);
  if (!shared) {
    shared = requestGuestBreakdown(url.toString(), headers).then(
      (value) => {
        guestBreakdownCache.set(cacheKey, { at: Date.now(), value });
        return value;
      },
    );
    const started = shared;
    guestBreakdownInFlight.set(cacheKey, started);
    const clear = () => {
      if (guestBreakdownInFlight.get(cacheKey) === started) guestBreakdownInFlight.delete(cacheKey);
    };
    started.then(clear, clear);
  }
  return forCaller(shared, signal).then((v) => structuredClone(v));
}

/**
 * GUEST-193: short-lived cache + in-flight sharing for the checkout quote. The network request is never aborted by a
 * caller that moved on (that used to surface as net::ERR_ABORTED and a second round trip): that caller simply stops
 * waiting, and the answer is cached for the next one. Only a real timeout ends the request.
 */
const GUEST_BREAKDOWN_CACHE_TTL_MS = 30_000;
/** A quote slower than this ends in an error the widget turns into "Try again", never an endless skeleton. */
export const GUEST_BREAKDOWN_TIMEOUT_MS = 12_000;
const guestBreakdownCache = new Map<string, { at: number; value: GuestPriceBreakdown }>();
const guestBreakdownInFlight = new Map<string, Promise<GuestPriceBreakdown>>();

export class GuestPriceBreakdownTimeoutError extends Error {
  constructor() {
    super('The price is taking too long to load. Please try again.');
    this.name = 'GuestPriceBreakdownTimeoutError';
  }
}

/** Test hook and explicit invalidation. */
export function clearGuestPriceBreakdownCache(): void {
  guestBreakdownCache.clear();
  guestBreakdownInFlight.clear();
}

function abortError(): Error {
  return new DOMException('The operation was aborted.', 'AbortError');
}

/** Lets one caller stop waiting (AbortError) without cancelling the shared request. */
function forCaller<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(abortError());
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (v) => {
        signal.removeEventListener('abort', onAbort);
        resolve(v);
      },
      (e) => {
        signal.removeEventListener('abort', onAbort);
        reject(e);
      },
    );
  });
}

async function requestGuestBreakdown(url: string, headers: Record<string, string>): Promise<GuestPriceBreakdown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GUEST_BREAKDOWN_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal, headers });
    if (!response.ok) {
      // 409 PRICING_NOT_CONFIGURED (founder-ruled 2026-11-03): the host has not set this room's pricing yet. Keep that on the error so a screen can
      // show the API's own words ("This room can't be booked online yet. Please contact the host.") instead of its generic "could not load pricing".
      const notConfigured = await pricingNotConfiguredMessageFrom(response);
      if (notConfigured) throw new PricingNotConfiguredError(notConfigured);
      throw new Error(await messageFromApiResponse(response));
    }
    const raw = (await response.json()) as Record<string, unknown>;
    return mapGuestPriceBreakdown(raw);
  } catch (e) {
    if (controller.signal.aborted) throw new GuestPriceBreakdownTimeoutError();
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** The PRICING_NOT_CONFIGURED sentence when this failed response is that 409, else null. Reads a clone, so the body stays readable. */
async function pricingNotConfiguredMessageFrom(response: Response): Promise<string | null> {
  if (response.status !== 409) return null;
  try {
    return pricingNotConfiguredMessage(response.status, await response.clone().json());
  } catch {
    return null;
  }
}

/** Maps a raw PriceBreakdownDto (camel or Pascal case) to {@link GuestPriceBreakdown}. */
export function mapGuestPriceBreakdown(raw: Record<string, unknown>): GuestPriceBreakdown {
  const num = (camel: string, pascal: string) => {
    const v = raw[camel] ?? raw[pascal];
    return v !== undefined && v !== null ? Number(v) : 0;
  };
  const gstPercent = raw.gstPercent ?? raw.GstPercent;
  const gstAmount = raw.gstAmount ?? raw.GstAmount;
  const finalAmount = raw.finalAmount ?? raw.FinalAmount;

  const priceLineRaw = raw.priceLine ?? raw.PriceLine;
  const priceLine = typeof priceLineRaw === 'string' && priceLineRaw.trim() !== '' ? priceLineRaw.trim() : undefined;

  const cleaningFee = num('cleaningFee', 'CleaningFee');
  const petFee = num('petFee', 'PetFee');
  // MRP-098: the rate plan's own mandatory fee.
  const ratePlanMandatoryFee = num('ratePlanMandatoryFee', 'RatePlanMandatoryFee');
  const planFeeLabelRaw = raw.ratePlanMandatoryFeeLabel ?? raw.RatePlanMandatoryFeeLabel;
  const extraGuestPortion = num('extraGuestPortion', 'ExtraGuestPortion');
  const includedGuests = num('includedGuests', 'IncludedGuests');
  const weekendRateAdjustmentAmount = num('weekendRateAdjustmentAmount', 'WeekendRateAdjustmentAmount');
  const breakfastPricePerPerson = num('breakfastPricePerPerson', 'BreakfastPricePerPerson');
  const breakfastExtraAmount = num('breakfastExtraAmount', 'BreakfastExtraAmount');
  const includeBreakfastRaw = raw.includeBreakfast ?? raw.IncludeBreakfast;
  const includeBreakfast = includeBreakfastRaw === true ? true : undefined;

  const origNightlyRaw = raw.originalNightlyRate ?? raw.OriginalNightlyRate;
  const originalNightlyRate =
    origNightlyRaw !== undefined && origNightlyRaw !== null && Number(origNightlyRaw) > 0
      ? Number(origNightlyRaw)
      : undefined;

  const discNightlyRaw = raw.discountedNightlyRate ?? raw.DiscountedNightlyRate;
  const discountedNightlyRate =
    discNightlyRaw !== undefined && discNightlyRaw !== null && Number(discNightlyRaw) > 0
      ? Number(discNightlyRaw)
      : undefined;

  const promoLabelRaw = raw.appliedPromotionLabel ?? raw.AppliedPromotionLabel;
  const appliedPromotionLabel =
    typeof promoLabelRaw === 'string' && promoLabelRaw.trim() !== '' ? promoLabelRaw.trim() : undefined;

  const promotionDiscountAmount = num('promotionDiscountAmount', 'PromotionDiscountAmount');
  const floorLimited = (raw.directDiscountLimitedByFloor ?? raw.DirectDiscountLimitedByFloor) === true;
  const promotionDiscountPercent = num('promotionDiscountPercent', 'PromotionDiscountPercent');

  const childChargeAmount = num('childChargeAmount', 'ChildChargeAmount');
  const childSummaryRaw = raw.childPricingSummary ?? raw.ChildPricingSummary;
  const childPricingSummary =
    typeof childSummaryRaw === 'string' && childSummaryRaw.trim() !== '' ? childSummaryRaw.trim() : undefined;
  const childConfiguredRaw = raw.childPricingConfigured ?? raw.ChildPricingConfigured;
  const childPricingConfigured = typeof childConfiguredRaw === 'boolean' ? childConfiguredRaw : undefined;
  const rawChildAges = raw.childAges ?? raw.ChildAges;
  const childAges = Array.isArray(rawChildAges)
    ? rawChildAges.map((x) => Number(x)).filter((n) => Number.isFinite(n) && n >= 0 && n <= 17)
    : undefined;

  const rawOtaComparisons = raw.connectedOtaComparisons ?? raw.ConnectedOtaComparisons;
  const connectedOtaComparisons: ConnectedOtaComparisonDto[] = Array.isArray(rawOtaComparisons)
    ? rawOtaComparisons
        .filter((x): x is Record<string, unknown> => x != null && typeof x === 'object')
        .map((x) => ({
          channelName: String(x.channelName ?? x.ChannelName ?? '').trim(),
          otaTotalInr: Number(x.otaTotalInr ?? x.OtaTotalInr ?? 0),
          directSavingsInr: Number(x.directSavingsInr ?? x.DirectSavingsInr ?? 0),
          savingsPercent: Number(x.savingsPercent ?? x.SavingsPercent ?? 0),
        }))
        .filter((x) => x.channelName.length > 0 && x.otaTotalInr > 0 && x.directSavingsInr > 0)
    : [];

  return {
    baseAmount: num('baseAmount', 'BaseAmount'),
    discountAmount: num('discountAmount', 'DiscountAmount'),
    globalDiscountPercent: num('globalDiscountPercent', 'GlobalDiscountPercent'),
    losDiscountAmount: num('losDiscountAmount', 'LosDiscountAmount'),
    lastMinuteDiscountAmount: num('lastMinuteDiscountAmount', 'LastMinuteDiscountAmount'),
    repeatGuestDiscountAmount: num('repeatGuestDiscountAmount', 'RepeatGuestDiscountAmount'),
    longStayDiscountAmount: num('longStayDiscountAmount', 'LongStayDiscountAmount'),
    convenienceFeeAmount: num('convenienceFeeAmount', 'ConvenienceFeeAmount'),
    convenienceFeePercent: num('convenienceFeePercent', 'ConvenienceFeePercent'),
    touristTaxAmount: num('touristTaxAmount', 'TouristTaxAmount'),
    gstPercent: gstPercent !== undefined && gstPercent !== null ? Number(gstPercent) : null,
    gstAmount: gstAmount !== undefined && gstAmount !== null ? Number(gstAmount) : null,
    finalAmount: finalAmount !== undefined && finalAmount !== null ? Number(finalAmount) : null,
    ...(priceLine ? { priceLine } : {}),
    ...(cleaningFee > 0 ? { cleaningFee } : {}),
    ...(petFee > 0 ? { petFee } : {}),
    ...(ratePlanMandatoryFee > 0
      ? { ratePlanMandatoryFee, ratePlanMandatoryFeeLabel: typeof planFeeLabelRaw === 'string' ? planFeeLabelRaw : null }
      : {}),
    ...(extraGuestPortion > 0 ? { extraGuestPortion } : {}),
    ...(includedGuests > 0 ? { includedGuests } : {}),
    ...(weekendRateAdjustmentAmount > 0 ? { weekendRateAdjustmentAmount } : {}),
    ...(breakfastPricePerPerson > 0 ? { breakfastPricePerPerson } : {}),
    ...(includeBreakfast ? { includeBreakfast } : {}),
    ...(breakfastExtraAmount > 0 ? { breakfastExtraAmount } : {}),
    ...(originalNightlyRate !== undefined ? { originalNightlyRate } : {}),
    ...(discountedNightlyRate !== undefined ? { discountedNightlyRate } : {}),
    ...(appliedPromotionLabel ? { appliedPromotionLabel } : {}),
    ...(promotionDiscountAmount > 0 ? { promotionDiscountAmount } : {}),
    ...(promotionDiscountPercent > 0 ? { promotionDiscountPercent } : {}),
    ...(floorLimited ? { directDiscountLimitedByFloor: true } : {}),
    ...(childChargeAmount > 0 ? { childChargeAmount } : {}),
    ...(childPricingSummary ? { childPricingSummary } : {}),
    ...(childPricingConfigured !== undefined ? { childPricingConfigured } : {}),
    ...(childAges && childAges.length > 0 ? { childAges } : {}),
    ...(connectedOtaComparisons.length > 0 ? { connectedOtaComparisons } : {}),
    ...(() => {
      const allowPromoRaw = raw.allowPromoCodeStacking ?? raw.AllowPromoCodeStacking;
      const reasonRaw = raw.promoCodeIneligibleReason ?? raw.PromoCodeIneligibleReason;
      return {
        ...(typeof allowPromoRaw === 'boolean' ? { allowPromoCodeStacking: allowPromoRaw } : {}),
        ...(typeof reasonRaw === 'string' && reasonRaw.trim() !== ''
          ? { promoCodeIneligibleReason: reasonRaw.trim() }
          : {}),
      };
    })(),
    ...(() => {
      const anchorRaw = raw.pricingAnchorMode ?? raw.PricingAnchorMode;
      const pricingAnchorMode =
        anchorRaw === 'NetDirectBase' || anchorRaw === 'LegacyOtaBase' ? anchorRaw : undefined;
      const channelRaw = raw.storefrontChannel ?? raw.StorefrontChannel;
      const storefrontChannel =
        channelRaw === 'DirectSite' || channelRaw === 'AtlastaysMarketplace' ? channelRaw : undefined;
      const bearerRaw = raw.gatewayFeeBorneBy ?? raw.GatewayFeeBorneBy;
      const gatewayFeeBorneBy =
        bearerRaw === 'Platform' || bearerRaw === 'Host' || bearerRaw === 'Guest' ? bearerRaw : undefined;
      const netDirectBaseAmount = num('netDirectBaseAmount', 'NetDirectBaseAmount');
      const platformCommissionPercent = num('platformCommissionPercent', 'PlatformCommissionPercent');
      const platformCommissionAmount = num('platformCommissionAmount', 'PlatformCommissionAmount');
      const hostNetInHandAmount = num('hostNetInHandAmount', 'HostNetInHandAmount');
      return {
        ...(pricingAnchorMode ? { pricingAnchorMode } : {}),
        ...(storefrontChannel ? { storefrontChannel } : {}),
        ...(netDirectBaseAmount > 0 ? { netDirectBaseAmount } : {}),
        ...(platformCommissionPercent > 0 ? { platformCommissionPercent } : {}),
        ...(platformCommissionAmount > 0 ? { platformCommissionAmount } : {}),
        ...(gatewayFeeBorneBy ? { gatewayFeeBorneBy } : {}),
        ...(hostNetInHandAmount > 0 ? { hostNetInHandAmount } : {}),
      };
    })(),
    ...(() => {
      const isBookableRaw = raw.isBookable ?? raw.IsBookable;
      const restrictionReasonRaw = raw.restrictionReason ?? raw.RestrictionReason;
      const capacityErrorCodeRaw = raw.capacityErrorCode ?? raw.CapacityErrorCode;
      return {
        ...(typeof isBookableRaw === 'boolean' ? { isBookable: isBookableRaw } : {}),
        ...(typeof restrictionReasonRaw === 'string' && restrictionReasonRaw.trim() !== ''
          ? { restrictionReason: restrictionReasonRaw.trim() }
          : {}),
        ...(typeof capacityErrorCodeRaw === 'string' && capacityErrorCodeRaw.trim() !== ''
          ? { capacityErrorCode: capacityErrorCodeRaw.trim() }
          : {}),
      };
    })(),
    paymentPlans: mapPaymentPlans(raw.paymentPlans ?? raw.PaymentPlans),
  };
}

function mapPaymentPlans(v: unknown): PaymentPlanOptions | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const rawInst = Array.isArray(r.monthlyInstalments ?? r.MonthlyInstalments)
    ? ((r.monthlyInstalments ?? r.MonthlyInstalments) as Array<Record<string, unknown>>)
    : [];
  return {
    rnplEligible: Boolean(r.rnplEligible ?? r.RnplEligible),
    reserveDepositPercent: Number(r.reserveDepositPercent ?? r.ReserveDepositPercent ?? 25),
    depositAmountNow: Number(r.depositAmountNow ?? r.DepositAmountNow ?? 0),
    remainingBalanceAmount: Number(r.remainingBalanceAmount ?? r.RemainingBalanceAmount ?? 0),
    balanceDueAtUtc: typeof (r.balanceDueAtUtc ?? r.BalanceDueAtUtc) === 'string'
      ? String(r.balanceDueAtUtc ?? r.BalanceDueAtUtc)
      : null,
    allowZeroDepositReserve: Boolean(r.allowZeroDepositReserve ?? r.AllowZeroDepositReserve),
    freeCancellationDeadlineUtc: typeof (r.freeCancellationDeadlineUtc ?? r.FreeCancellationDeadlineUtc) === 'string'
      ? String(r.freeCancellationDeadlineUtc ?? r.FreeCancellationDeadlineUtc)
      : null,
    monthlyEligible: Boolean(r.monthlyEligible ?? r.MonthlyEligible),
    monthlyInstalments: rawInst.map((i) => ({
      monthNumber: Number(i.monthNumber ?? i.MonthNumber ?? 1),
      periodStart: String(i.periodStart ?? i.PeriodStart ?? ''),
      periodEnd: String(i.periodEnd ?? i.PeriodEnd ?? ''),
      payableFromDate: String(i.payableFromDate ?? i.PayableFromDate ?? ''),
      dueDate: String(i.dueDate ?? i.DueDate ?? ''),
      amount: Number(i.amount ?? i.Amount ?? 0),
    })),
  };
}

/**
 * GET /pricing/guest-breakdown?listingId=&checkIn=&checkOut= — server-computed GST slab/amount
 * for a check-in/check-out range. TASK-4331: use this instead of re-deriving the 5%/18% slab
 * client-side from a pre-adjustment per-night rate, which can disagree with the server's
 * post-LOS/last-minute/min-floor basis near the ₹7,500 boundary.
 */
export async function fetchGuestGstBreakdown(
  listingId: string | number,
  checkIn: string,
  checkOut: string,
  signal?: AbortSignal,
  listingRatePlanId?: number | null,
  guestsOrTenantSlug?: number | string | null,
  tenantSlug?: string | null,
): Promise<GuestGstBreakdown> {
  const guests = typeof guestsOrTenantSlug === 'number' ? guestsOrTenantSlug : null;
  const effectiveTenant = typeof guestsOrTenantSlug === 'string' ? guestsOrTenantSlug : tenantSlug;
  const b = await fetchGuestPriceBreakdown(listingId, checkIn, checkOut, signal, listingRatePlanId, guests, effectiveTenant);
  return {
    gstPercent: b.gstPercent,
    gstAmount: b.gstAmount,
    finalAmount: b.finalAmount,
  };
}

export async function fetchPricingBreakdown(
  params: PricingBreakdownParams,
  signal?: AbortSignal,
  tenantSlug?: string | null,
): Promise<PricingBreakdown> {
  const url = new URL(buildApiUrl(BREAKDOWN_ENDPOINT));
  url.searchParams.set('listingId', String(params.listingId));
  url.searchParams.set('startDate', params.checkIn);
  url.searchParams.set('months', '1');

  const response = await fetch(url.toString(), { signal, headers: getStorefrontPricingHeaders(tenantSlug) });

  if (!response.ok) {
    throw new Error(await messageFromApiResponse(response));
  }

  const raw = (await response.json()) as {
    listings?: { listingId?: number; ListingId?: number; days?: Record<string, unknown>[]; Days?: Record<string, unknown>[] }[];
    Listings?: { listingId?: number; ListingId?: number; days?: Record<string, unknown>[]; Days?: Record<string, unknown>[] }[];
  };
  const listings = raw.listings ?? raw.Listings ?? [];
  const targetId = Number(params.listingId);

  for (const listing of listings) {
    const id = listing.listingId ?? listing.ListingId;
    if (id !== targetId) continue;
    const days = listing.days ?? listing.Days ?? [];

    let totalBase = 0;
    let totalDiscount = 0;
    let convenienceFeePercent = 0;

    for (const d of days) {
      const dayDate = String(d.date ?? d.Date ?? '').slice(0, 10);
      if (dayDate && params.checkOut) {
        if (dayDate < params.checkIn || dayDate >= params.checkOut) continue;
      }
      const base = Number(d.baseAmount ?? d.BaseAmount ?? 0);
      // TASK-4322: `discountAmount` here is the summed per-day tenant GLOBAL discount
      // (CalendarPricingDayDto has no LOS field at all — the calendar endpoint doesn't
      // expose genuine TASK-571 long-stay discounts). It must NOT be labeled/returned as
      // `losDiscountAmount` — doing so caused UnitBookingWidget to subtract this same
      // discount a second time (it's already netted into `actualPrice` below / in
      // fetchCalendarPricing), understating the displayed total vs. what the server charges.
      const discount = Number(d.discountAmount ?? d.DiscountAmount ?? 0);
      totalBase += base;
      totalDiscount += discount;
      if (convenienceFeePercent === 0) {
        const pct = d.convenienceFeePercent ?? d.ConvenienceFeePercent;
        if (pct !== undefined && pct !== null) convenienceFeePercent = Number(pct);
      }
    }

    return {
      baseAmount: totalBase,
      discountAmount: totalDiscount,
      convenienceFeeAmount: Math.round((totalBase * convenienceFeePercent) / 100),
      // TASK-4322: no genuine LOS field exists in this calendar DTO — never populate
      // losDiscountAmount/losDiscountPercent from the global discount. Leave at 0 until
      // TASK-571 wires a real per-day LOS field into CalendarPricingDayDto.
      losDiscountAmount: 0,
      losDiscountPercent: 0,
      finalAmount: totalBase - totalDiscount,
    };
  }

  return {};
}

/** Result of GET /pricing/breakdown calendar pricing: per-day prices and convenience fee percent from API (no default). */
export type CalendarPricingResult = {
  dateToPrice: Map<string, number>;
  convenienceFeePercent?: number;
};

const CALENDAR_PRICING_TTL_MS = 15_000;
const calendarPricingInFlight = new Map<string, Promise<CalendarPricingResult>>();
const calendarPricingCache = new Map<string, { data: CalendarPricingResult; ts: number }>();

/** Test-only helper to clear the calendar pricing dedup cache between unit tests. */
export function __resetCalendarPricingCacheForTest(): void {
  calendarPricingInFlight.clear();
  calendarPricingCache.clear();
}

/** GET /pricing/breakdown?startDate=YYYY-MM-DD&listingId=&months= — returns per-day pricing and convenienceFeePercent from API.
 * TASK-1040217: deduplicates concurrent in-flight and recent (15s TTL) identical calendar pricing requests. */
export async function fetchCalendarPricing(
  listingId: string | number,
  startDate: string,
  months: number = 2,
  signal?: AbortSignal,
  tenantSlug?: string | null,
): Promise<CalendarPricingResult> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const clampedMonths = Math.max(1, Math.min(12, months));
  const headers = getApiHeaders(tenantSlug);
  const resolvedTenant = tenantSlug?.trim() || (headers as Record<string, string>)['X-Tenant-Slug'] || '';
  const cacheKey = `${resolvedTenant}|${listingId}|${startDate}|${clampedMonths}`;

  const cached = calendarPricingCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < CALENDAR_PRICING_TTL_MS) {
    return cached.data;
  }

  const existing = calendarPricingInFlight.get(cacheKey);
  if (existing) {
    return existing;
  }

  const url = new URL(buildApiUrl(BREAKDOWN_ENDPOINT));
  url.searchParams.set('startDate', startDate);
  url.searchParams.set('listingId', String(listingId));
  url.searchParams.set('months', String(clampedMonths));

  const promise = (async () => {
    try {
      const response = await fetch(url.toString(), { headers });
      if (!response.ok) {
        throw new Error(await messageFromApiResponse(response));
      }

      const raw = (await response.json()) as {
        listings?: { listingId?: number; ListingId?: number; days?: Record<string, unknown>[]; Days?: Record<string, unknown>[] }[];
        Listings?: { listingId?: number; ListingId?: number; days?: Record<string, unknown>[]; Days?: Record<string, unknown>[] }[];
      };
      const listings = raw.listings ?? raw.Listings ?? [];
      const map = new Map<string, number>();
      let convenienceFeePercent: number | undefined;
      const targetId = Number(listingId);

      for (const listing of listings) {
        const id = listing.listingId ?? listing.ListingId;
        if (id !== targetId) continue;
        const days = listing.days ?? listing.Days ?? [];
        for (const d of days) {
          const dateStr = (d.date ?? d.Date) as string | undefined;
          if (!dateStr) continue;
          const base = Number(d.baseAmount ?? d.BaseAmount ?? 0);
          const discount = Number(d.discountAmount ?? d.DiscountAmount ?? 0);
          // Guard against NaN values (non-numeric data from server)
          if (isNaN(base) || isNaN(discount)) continue;
          const actualPrice = Math.max(0, base - discount);
          map.set(dateStr, actualPrice);
          if (convenienceFeePercent === undefined) {
            const pct = d.convenienceFeePercent ?? d.ConvenienceFeePercent;
            if (pct !== undefined && pct !== null) convenienceFeePercent = Number(pct);
          }
        }
        break;
      }
      const result: CalendarPricingResult = { dateToPrice: map, convenienceFeePercent };
      calendarPricingCache.set(cacheKey, { data: result, ts: Date.now() });
      return result;
    } finally {
      calendarPricingInFlight.delete(cacheKey);
    }
  })();

  calendarPricingInFlight.set(cacheKey, promise);
  return promise;
}

/** GET /pricing/daily-summary. Uses server's current date.
 * TASK-7823: pass listingId so a property page does not price the whole catalog. */
export async function fetchDailySummary(
  signal?: AbortSignal,
  listingId?: string | number,
  /** TASK-10298999: the listing owner's tenant — marketplace cards price homes of many hosts on one page. */
  tenantSlug?: string | null,
): Promise<DailyPricingSummaryDto> {
  const url = new URL(buildApiUrl(DAILY_SUMMARY_ENDPOINT));
  if (listingId != null && String(listingId).trim() !== '') {
    url.searchParams.set('listingId', String(listingId));
  }
  const response = await fetch(url.toString(), { signal, headers: getStorefrontPricingHeaders(tenantSlug) });

  if (!response.ok) {
    throw new Error(await messageFromApiResponse(response));
  }

  const raw = (await response.json()) as {
    Date?: string;
    date?: string;
    Listings?: Record<string, unknown>[];
    listings?: Record<string, unknown>[];
  };
  const rows = raw.Listings ?? raw.listings ?? [];
  const date = raw.Date ?? raw.date ?? '';
  const listings: DailyListingPricingDto[] = rows.map((l) => {
    const base = (l.baseAmount ?? l.BaseAmount) as number | undefined;
    const discount = (l.discountAmount ?? l.DiscountAmount) as number | undefined;
    const conv = (l.convenienceFeePercent ?? l.ConvenienceFeePercent) as number | undefined;
    const final = (l.finalAmount ?? l.FinalAmount) as number | undefined;
    const global = (l.globalDiscountPercent ?? l.GlobalDiscountPercent) as number | undefined;
    const origNightly = l.originalNightlyRate ?? l.OriginalNightlyRate;
    const discNightly = l.discountedNightlyRate ?? l.DiscountedNightlyRate;
    const promoLabel = l.appliedPromotionLabel ?? l.AppliedPromotionLabel;
    return {
      listingId: Number(l.listingId ?? l.ListingId),
      listingName: String(l.listingName ?? l.ListingName ?? ''),
      baseAmount: Number(base ?? 0),
      discountAmount: Number(discount ?? 0),
      convenienceFeePercent: Number(conv ?? 0),
      finalAmount: Number(final ?? 0),
      globalDiscountPercent: Number(global ?? 0),
      ...(origNightly !== undefined && origNightly !== null && Number(origNightly) > 0
        ? { originalNightlyRate: Number(origNightly) }
        : {}),
      ...(discNightly !== undefined && discNightly !== null && Number(discNightly) > 0
        ? { discountedNightlyRate: Number(discNightly) }
        : {}),
      ...(typeof promoLabel === 'string' && promoLabel.trim() !== ''
        ? { appliedPromotionLabel: promoLabel.trim() }
        : {}),
    };
  });
  return { date, listings };
}

export function getTodayBreakdownFromListing(listing: DailyListingPricingDto): TodayBreakdown {
  const baseAmount = Number(listing.baseAmount);
  const discountAmount = Number(listing.discountAmount ?? 0);
  const actualPrice = baseAmount - discountAmount;
  const finalAmount = Number(listing.finalAmount ?? 0);
  return {
    baseAmount,
    actualPrice,
    globalDiscountPercent: Number(listing.globalDiscountPercent ?? 0),
    finalAmount: finalAmount > 0 ? finalAmount : actualPrice,
    convenienceFeePercent: Math.max(0, Number(listing.convenienceFeePercent ?? 0) || 0),
    ...(listing.originalNightlyRate != null && listing.originalNightlyRate > 0
      ? { originalNightlyRate: listing.originalNightlyRate }
      : {}),
    ...(listing.discountedNightlyRate != null && listing.discountedNightlyRate > 0
      ? { discountedNightlyRate: listing.discountedNightlyRate }
      : {}),
    ...(listing.appliedPromotionLabel?.trim()
      ? { appliedPromotionLabel: listing.appliedPromotionLabel.trim() }
      : {}),
  };
}
