import type { PaymentFeeDisplay } from "../utils/paymentFeeCopy";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { getIstCalendarDate } from '../utils/date';
import type { CancellationTier } from '@/utils/cancellationPolicy';
import type { DormGenderPolicy } from '@/utils/dormListing';
import type { PaymentPlanOptions, RatePlanCancellationTierDto } from '@/api/pricingClient';

/** Price breakdown forwarded from the widget to GuestDetailsPage (session-only, not persisted). */
export type BookingPriceBreakdown = {
  /** Fee wording from the hold response; independent of existing total calculation fallbacks. */
  paymentFeeDisplay?: PaymentFeeDisplay;
  baseAmount: number;
  discountAmount: number;
  convenienceFeeAmount: number;
  /** GUEST-187: Server-quoted payment processing fee percentage (0..100 scale, e.g. 3 for 3%). */
  convenienceFeePercent?: number;
  /** Server-quoted accommodation GST percentage (e.g. 5 or 18; 0/null when GST does not apply). */
  gstPercent?: number | null;
  /** Server-quoted exclusive accommodation GST amount in INR (0 when GST does not apply). */
  gstAmount?: number;
  finalAmount: number;
  nights: number;
  currency: string;
  /** TASK-5185: tourism tax included in finalAmount; render as its own line, not as GST. */
  touristTaxAmount?: number;
  /** GUEST-049 / CLU-016: itemized cleaning fee included in finalAmount. */
  cleaningFee?: number;
  ratePlanMandatoryFee?: number;
  ratePlanMandatoryFeeLabel?: string | null;
  /** TASK-10299273: itemized pet fee included in finalAmount when guest brings a pet. */
  petFee?: number;
  /** GCP-032: the part of baseAmount that is for guests beyond the number included. */
  extraGuestPortion?: number;
  /** GCP-090: number of guests included in the base rate before extra-guest charges apply. */
  includedGuests?: number;
  /** GUEST-049: itemized weekend rate differential included in finalAmount. */
  weekendRateAdjustmentAmount?: number;
  /** DYN-005 / TASK-1040117: genuine pre-promotion nightly rate from server PriceBreakdownDto. */
  originalNightlyRate?: number | null;
  /** DYN-005 / TASK-1040117: genuine post-promotion nightly rate from server PriceBreakdownDto. */
  discountedNightlyRate?: number | null;
  /** DYN-005 / TASK-1040117: genuine server promotion label (e.g. "Last-Minute Deal (10% off)"). */
  appliedPromotionLabel?: string | null;
  /** CFB-009 / BNB-009 / BNB-010: Per-person, per-night breakfast rate when Room-Only. */
  breakfastPricePerPerson?: number;
  /** CFB-009 / BNB-009 / BNB-010: True when guest opted in to breakfast add-on on Room-Only rate. */
  includeBreakfast?: boolean;
  /** CFB-009 / BNB-009 / BNB-010: Total breakfast extra amount included in finalAmount. */
  breakfastExtraAmount?: number;
  /** HSL-119: Itemized lower-bunk surcharge included in finalAmount (matches RazorpayPaymentService.lowerBunkSurchargeInr). */
  lowerBunkSurchargeInr?: number;
  /** CLU-157: day-event surcharge included in finalAmount. */
  dayEventSurchargeInr?: number;
  /** MRP-086: Child charge included in finalAmount and plain summary. */
  childChargeAmount?: number;
  childPricingSummary?: string;
  childPricingConfigured?: boolean;
  /** GUEST-076 / GUEST-077: server-computed RNPL & monthly instalment options. */
  paymentPlans?: PaymentPlanOptions | null;
  /** MRP-123: Per-plan promo code stacking eligibility and checkout reason when blocked. */
  allowPromoCodeStacking?: boolean;
  promoCodeIneligibleReason?: string | null;
  /** DYN-165: Server-resolved pricing anchor mode and storefront channel. */
  pricingAnchorMode?: 'NetDirectBase' | 'LegacyOtaBase';
  storefrontChannel?: 'DirectSite' | 'AtlastaysMarketplace';
};

type BookingState = {
  propertyId: string | number | null;
  propertyName: string | null;
  checkIn: string | null;
  checkOut: string | null;
  guests: number;
  /** Guest mix for search/availability widgets (TASK-3938). */
  adults?: number;
  children?: number;
  /** MRP-064 / MRP-071: Per-child ages (0-17) for child-tier rate plan pricing. */
  childAges?: number[];
  infants?: number;
  pets?: number;
  /** Canonical `/homes/{propertySlug}/{listingId}` for returning from /reserve to pay (TASK-258). */
  listingDetailPath: string | null;
  /** While Razorpay checkout is open for a hold booking; used by AvailabilityCalendar (payment-in-progress UX). */
  paymentHoldBookingId: number | null;
  paymentHoldToken: string | null;
  /** ISO8601 UTC instant when the server-side hold window ends (aligned with `/bookings/{id}/payment-status`). */
  holdExpiresAt: string | null;

  // TASK-2612: Two-step booking flow — set at Reserve, read at GuestDetailsPage.
  /** BookingId of the PaymentPending hold created by init-hold mode. */
  holdId: number | null;
  /**
   * TASK-4354: ownership token for the hold — the `prepToken` returned by init-hold. Echoed back on
   * the final-charge order call so the server can prove this client owns the hold. Session-only.
   */
  holdToken: string | null;
  /** Route slug of the property being booked — used to navigate back if hold expires. */
  holdPropertySlug: string | null;
  /** Route slug of the listing unit being booked. */
  holdUnitSlug: string | null;
  /** TASK-102017: Tenant slug owning the payment hold — carried from storefront to checkout. */
  holdTenantSlug: string | null;
  /** Price breakdown forwarded from the widget (session-only; not persisted to localStorage). */
  holdPriceBreakdown: BookingPriceBreakdown | null;
  /** ListingId for the hold — needed for add-on service loading on GuestDetailsPage. */
  holdListingId: number | null;
  /** Human-readable listing/unit name forwarded from the widget (session-only; not persisted). */
  holdListingName: string | null;
  /** Listing cover/gallery photo URL forwarded from the widget to Checkout summary cards (session-only). */
  holdListingCoverPhotoUrl?: string | null;
  /** TASK-5179: resolved cancellation policy forwarded from UnitBookingWidget (session-only). */
  holdCancellationTier: CancellationTier | null;
  holdCancellationWindowHours: number | null;
  /** TASK-1040050: the free-cancellation deadline the server quoted for the selected rate plan (ISO instant), forwarded so checkout shows the same date as the booking box (session-only). */
  holdRefundFreeUntilUtc?: string | null;
  /** MRP-121: multi-step tiered cancellation schedule for the selected rate plan (session-only). */
  holdCancellationTiers?: RatePlanCancellationTierDto[] | null;
  holdGraceHours: number | null;
  /** HSL-011: the dorm's gender rule (from the listing API) forwarded from UnitBookingWidget; null for a non-dorm or a mixed-unstated listing (session-only). */
  holdDormGenderPolicy?: DormGenderPolicy | null;
  /** HSL-034: the dorm's minimum age rule (from the listing API) forwarded from UnitBookingWidget; null when unstated. */
  holdDormMinAge?: number | null;
  /** HSL-109: whether host enabled guest bunk selection and optional per-bed per-night lower-bunk surcharge (INR). */
  holdAllowGuestBunkSelection?: boolean | null;
  holdLowerBunkSurchargePerNight?: number | null;
  /** NEW-GCP-114: per-room max adults & max children forwarded to checkout recap (session-only). */
  holdMaxAdults?: number | null;
  holdMaxChildren?: number | null;
  /** GCP-079 (F4): whether infants count toward this room's maximum guest limit (session-only). */
  holdInfantsCountTowardGuestLimit?: boolean | null;
  /** NEW-GCP-117: baby cot availability & guest checkout request state (session-only). */
  holdCotAvailable?: boolean | null;
  holdCotOptionalFeeInr?: number | null;
  cotRequested?: boolean;
  /** HSL-063: guest bunk position preference ('any' | 'lower' | 'upper') for hostel dorm bookings. */
  bunkPreference?: 'any' | 'lower' | 'upper';
  /** HSL-117: selected dorm gender kind ('Mixed' | 'FemaleOnly') on flexible dorms (session-only). */
  dormGenderKind?: 'Mixed' | 'FemaleOnly' | null;
  /** CLU-157: the day event the guest planned (session-only). The server works out the amount; this one is for display. */
  dayEventListingId?: number | null;
  dayEventVisitors?: number | null;
  dayEventTermsAccepted?: boolean;
  dayEventSurchargeInr?: number | null;
  /** BNB-105: the named room the guest picked on a listing that allows it (session-only). */
  assignedUnitLabel?: string | null;
  /** TASK-1039977 / PAY-006: Refundable security deposit configured on the listing (session-only). */
  holdSecurityDepositAmount?: number | null;
  /** MRP-002: Selected rate plan ID and display name forwarded from UnitBookingWidget (session-only). */
  listingRatePlanId?: number | null;
  ratePlanName?: string | null;
  /** TASK-1039948: Selected rate plan meal plan and cancellation policy for direct booking pricing tier display. */
  ratePlanMealPlan?: string | null;
  ratePlanCancellationPolicy?: string | null;
  /** MRP-041: Selected rate plan stay package snapshot (session-only). */
  holdPackage?: {
    title: string;
    description?: string | null;
    items: Array<{
      addOnServiceId?: number | null;
      label: string;
      basis: string;
      quantity: number;
    }>;
  } | null;
  /** TASK-1040087: Marketplace booking origin channel ('marketplace') forwarded from UnitBookingWidget. */
  holdBookingChannel?: 'marketplace' | 'ai_receptionist' | 'instagram_link' | null;
  /** CLU-038: Multi-room group checkout state (session-only). */
  holdGroupReference?: string | null;
  holdMultiRoomSelections?: Array<{
    listingId: number;
    listingName: string;
    guests: number;
    finalAmount: number;
    includeBreakfast?: boolean;
    hasPets?: boolean;
    listingRatePlanId?: number | null;
    bunkPreference?: 'Lower' | 'Upper' | 'Any';
    dormGenderKind?: 'Mixed' | 'FemaleOnly';
    childAges?: number[];
    children?: number;
  }> | null;
};

type BookingContextValue = {
  booking: BookingState;
  updateBooking: (updates: Partial<BookingState>) => void;
  setProperty: (propertyId: string | number | null, propertyName?: string | null) => void;

  setDates: (checkIn: string | null, checkOut: string | null) => void;
  setGuests: (guests: number) => void;
  /** MRP-106: sync per-child ages (0-17) from UnitBookingWidget into booking context. */
  setChildAges: (childAges: number[]) => void;
  pendingScrollTarget: string | null;
  setPendingScrollTarget: (target: string | null) => void;
};

const STORAGE_KEY = 'atlasHeroSearch';

const defaultState: BookingState = {
  propertyId: null,
  propertyName: null,
  checkIn: null,
  checkOut: null,
  guests: 2,
  listingDetailPath: null,
  paymentHoldBookingId: null,
  paymentHoldToken: null,
  holdExpiresAt: null,
  holdId: null,
  holdToken: null,
  holdPropertySlug: null,
  holdUnitSlug: null,
  holdTenantSlug: null,
  holdPriceBreakdown: null,
  holdListingId: null,
  holdListingName: null,
  holdListingCoverPhotoUrl: null,
  holdCancellationTier: null,
  holdCancellationWindowHours: null,
  holdRefundFreeUntilUtc: null,
  holdCancellationTiers: null,
  holdGraceHours: null,
  holdSecurityDepositAmount: null,
  listingRatePlanId: null,
  ratePlanName: null,
  ratePlanMealPlan: null,
  ratePlanCancellationPolicy: null,
  holdPackage: null,
  holdBookingChannel: null,
};

// eslint-disable-next-line react-refresh/only-export-components -- context co-located with provider
export const BookingContext = createContext<BookingContextValue | undefined>(undefined);

/**
 * TASK-10299460: before the fix, SearchAvailabilityWidget wrote its untouched today -> tomorrow
 * default range into this context on mount, and it was persisted here. A guest who never chose
 * those nights then saw every home that is booked tonight open as "Dates unavailable".
 *
 * Saved state written by the fixed code carries `datesChosen` (dates are only ever written by a
 * guest action now). Saved state WITHOUT the marker predates the fix; its dates are kept unless
 * they look like that default: a single night starting today or earlier (a past check-in is of
 * no use to anyone). A legacy range that is multi-night or starts in the future is a real search
 * and still restores.
 */
const isLikelyUnchosenLegacyRange = (checkIn: string | null | undefined, checkOut: string | null | undefined): boolean => {
  if (!checkIn || !checkOut) return false;
  const start = new Date(checkIn);
  const end = new Date(checkOut);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return false;
  const startDay = getIstCalendarDate(start);
  const endDay = getIstCalendarDate(end);
  const today = getIstCalendarDate();
  const nights = Math.round((endDay.getTime() - startDay.getTime()) / 86_400_000);
  return nights === 1 && startDay.getTime() <= today.getTime();
};

const loadState = (): BookingState => {
  if (typeof window === 'undefined') return defaultState;

  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (!saved) return defaultState;

    const parsed = JSON.parse(saved) as Partial<BookingState> & { datesChosen?: boolean };

    const dropLegacyDates =
      typeof parsed.datesChosen !== 'boolean' && isLikelyUnchosenLegacyRange(parsed.checkIn, parsed.checkOut);

    return {
      propertyId: parsed.propertyId ?? null,
      propertyName: parsed.propertyName ?? null,
      checkIn: dropLegacyDates ? null : parsed.checkIn ?? null,
      checkOut: dropLegacyDates ? null : parsed.checkOut ?? null,
      guests: typeof parsed.guests === 'number' && parsed.guests > 0 ? parsed.guests : defaultState.guests,
      listingDetailPath:
        typeof parsed.listingDetailPath === 'string' && parsed.listingDetailPath.trim()
          ? parsed.listingDetailPath.trim()
          : null,
      // Hold state is session-only — never hydrate from localStorage
      paymentHoldBookingId: null,
      paymentHoldToken: null,
      holdExpiresAt: null,
      holdId: null,
      holdToken: null,
      holdPropertySlug: null,
      holdUnitSlug: null,
      holdTenantSlug: null,
      holdPriceBreakdown: null,
      holdListingId: null,
      holdListingName: null,
      holdListingCoverPhotoUrl: null,
      holdCancellationTier: null,
      holdCancellationWindowHours: null,
      holdRefundFreeUntilUtc: null,
      holdCancellationTiers: null,
      holdGraceHours: null,
      holdSecurityDepositAmount: null,
      listingRatePlanId: null,
      ratePlanName: null,
      ratePlanMealPlan: null,
      ratePlanCancellationPolicy: null,
      holdBookingChannel: null,
      holdGroupReference: null,
      holdMultiRoomSelections: null,
    };
  } catch (error) {
    console.warn('[BookingContext] Failed to load persisted booking state', error);
    return defaultState;
  }
};

function persistedSlice(b: BookingState) {
  return {
    propertyId: b.propertyId,
    propertyName: b.propertyName,
    checkIn: b.checkIn,
    checkOut: b.checkOut,
    guests: b.guests,
    listingDetailPath: b.listingDetailPath,
    // TASK-10299460: dates in this context are only ever written by a guest action (picking a
    // date, Check availability, a URL/prefill carrying dates); this marks the slice as written
    // by the fixed code so loadState does not second-guess its dates.
    datesChosen: Boolean(b.checkIn || b.checkOut),
  };
}

export const BookingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [booking, setBooking] = useState<BookingState>(loadState);
  const [pendingScrollTarget, setPendingScrollTarget] = useState<string | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(persistedSlice(booking)));
    } catch (error) {
      console.warn('[BookingContext] Failed to persist booking state', error);
    }
  }, [booking]);

  const updateBooking = useCallback((updates: Partial<BookingState>) => {
    setBooking((prev) => ({
      ...prev,
      ...updates,
      guests: typeof updates.guests === 'number' ? Math.max(1, updates.guests) : prev.guests,
    }));
  }, []);

  const setProperty = useCallback(
    (propertyId: string | number | null, propertyName?: string | null) =>
      updateBooking({ propertyId, propertyName: propertyName ?? null }),
    [updateBooking],
  );
  const setDates = useCallback(
    (checkIn: string | null, checkOut: string | null) => updateBooking({ checkIn, checkOut }),
    [updateBooking],
  );
  const setGuests = useCallback((guests: number) => updateBooking({ guests }), [updateBooking]);
  const setChildAges = useCallback(
    (childAges: number[]) => {
      const normalized = childAges
        .map((a) => Math.floor(Number(a)))
        .filter((a) => Number.isFinite(a) && a >= 0 && a <= 17);
      updateBooking({ childAges: normalized, children: normalized.length });
    },
    [updateBooking],
  );

  const value = useMemo<BookingContextValue>(
    () => ({
      booking,
      pendingScrollTarget,
      setPendingScrollTarget,
      updateBooking,
      setProperty,
      setDates,
      setGuests,
      setChildAges,
    }),
    [booking, pendingScrollTarget, updateBooking, setProperty, setDates, setGuests, setChildAges],
  );

  return <BookingContext.Provider value={value}>{children}</BookingContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components -- hook co-located with context
export const useBooking = () => {
  const context = useContext(BookingContext);

  if (!context) {
    throw new Error('useBooking must be used within a BookingProvider');
  }

  return context;
};
