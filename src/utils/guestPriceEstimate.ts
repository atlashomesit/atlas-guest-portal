import { feePercent } from './paymentFeeCopy';
import { alignPromotionLabelPercent } from './directBookingPrice';
/** TASK-2903 / TASK-2870: shared GST + est-total for guest pricing surfaces. */

export const ACCOMMODATION_GST_THRESHOLD_INR = 7500;

/** TASK-5112 / TASK-7011: INR per-night threshold at/below which accommodation is GST-exempt
 * (nil-rated) — mirrors `GstInvoiceConstants.AccommodationExemptSlabThresholdInrPerNight`. */
export const ACCOMMODATION_GST_EXEMPT_THRESHOLD_INR = 1000;

/**
 * TASK-7011 (basis superseded by TASK-7543, 2026-08-07 founder ruling): the server's REAL
 * accommodation GST slab table — three bands, not two. Mirrors, band-for-band:
 *   `Atlas.Api/Constants/GstInvoiceConstants.cs` (`AccommodationExemptSlabThresholdInrPerNight` =
 *   ₹1,000, `AccommodationSlabThresholdInrPerNight` = ₹7,500, rates 0% / 5% / 18%) and
 *   `Atlas.Api/Services/GstInvoiceCalculation.cs#ResolveAccommodationGstRate`.
 * Boundary semantics match the server exactly: ≤₹1,000 → 0% (exempt), ₹1,000.01–₹7,500 → 5%,
 * >₹7,500 → 18%.
 *
 * TASK-7543: the BASIS this table is keyed from changed. Until 2026-08-07 the server picked its
 * band from the listing's pre-discount published/sticker rate; a founder ruling that day moved
 * checkout banding onto the CHARGED (post-discount) per-night value instead — see
 * `GstInvoiceCalculation.ResolveCheckoutAccommodationGstPercentForChargedBase`, called after every
 * discount so checkout and the invoice (already on the charged basis since TASK-7200) select the
 * SAME band from the SAME number. The input here must now be the CHARGED per-night rate a guest
 * actually pays — passing the published/sticker rate (the previous, TASK-7011-era convention) is
 * exactly the client/server disagreement TASK-7540 fixed; do not reintroduce it.
 *
 * TASK-8294: this is now the ONLY accommodation GST slab function in this file and every caller —
 * including `UnitBookingWidget`'s and `computeCheckoutTotal`'s client-side FALLBACK paths (used
 * only while a server quote is loading or unavailable) — must use it. A two-band sibling
 * (`accommodationGstSlabPercent`, no exempt tier) used to live here and was the still-open gap
 * those fallback paths hit: a sub-₹1,000/night stay would be quoted a "GST (5%)" line that legally
 * does not exist for that stay. It has been deleted rather than fixed-in-place, specifically
 * because two near-identically-named helpers where only one is correct is itself the hazard — do
 * not reintroduce a second slab helper; add new bands to this one.
 * KEEP THIS IN SYNC with `GstInvoiceCalculation.ResolveAccommodationGstRate` (TASK-101988) —
 * exempt band is strictly below ₹1,000 (< 1000). Exactly ₹1,000 is 5%.
 */
export function accommodationGstSlabPercentForChargedRate(chargedPerNight: number): number | null {
  if (!Number.isFinite(chargedPerNight) || chargedPerNight <= 0) return null;
  if (chargedPerNight < ACCOMMODATION_GST_EXEMPT_THRESHOLD_INR) return 0;
  return chargedPerNight <= ACCOMMODATION_GST_THRESHOLD_INR ? 5 : 18;
}

/** Additive GST on room fare (CPO-canonical formula). */
export function accommodationGstLineAmount(baseAmount: number, perNight: number): number {
  const pct = accommodationGstSlabPercentForChargedRate(perNight);
  if (pct == null || !Number.isFinite(baseAmount) || baseAmount <= 0) return 0;
  // TASK-8294: an exempt (0%) stay must show no GST line at all — the pre-existing ₹1 floor below
  // exists only so a genuinely-taxed line never rounds down to a misleading ₹0; it must not apply
  // when there is legally no tax to floor.
  if (pct === 0) return 0;
  return Math.max(1, Math.round((baseAmount * pct) / 100));
}

/**
 * TASK-4831: Checkout total for GuestDetailsPage.
 *
 * The two-step booking flow stores a server-authoritative `finalAmount` on the hold breakdown
 * (UnitBookingWidget → BookingContext.holdPriceBreakdown). `finalAmount` = base − discount + GST +
 * convenience fee for the base stay, computed by the same server path (PricingService →
 * RazorpayPaymentService) that builds the real Razorpay order amount.
 *
 * Historically GuestDetailsPage ignored `finalAmount` and re-derived the GST slab client-side from a
 * per-night rate. Near the ₹7,500/night slab boundary (long-stay / last-minute pricing) the client
 * slab decision disagreed with the server, so the /details total diverged from the listing widget and
 * from the Razorpay order — surfacing only as the jarring "total updated — tap Pay again" gate.
 *
 * This helper prefers the server `finalAmount` for the base-stay total and backs the GST line out of it
 * so the displayed line items (base − discount, GST, convenience fee) sum exactly to `finalAmount`. It
 * falls back to the client slab recompute only when no server `finalAmount` is available. Add-ons, promo,
 * and referral discounts are applied only at the final-charge step, so they are layered on top of the
 * base-stay total.
 */
export type CheckoutTotalInput = {
  baseAmount: number;
  globalDiscountAmount: number;
  convenienceFeeAmount: number;
  nights: number;
  /** Server-authoritative base-stay total from the hold breakdown; null/≤0 when unavailable. */
  serverFinalAmount: number | null;
  /** Explicit server-quoted accommodation GST amount (INR); 0 when GST does not apply. */
  serverGstAmount?: number | null;
  /** Explicit server-quoted accommodation GST slab percent (e.g. 5 or 18); 0/null when GST does not apply. */
  serverGstPercent?: number | null;
  /** Non-room server charges already inside serverFinalAmount so backed-out GST never absorbs them. */
  otherServerChargesAmount?: number;
  /** TASK-5185: tourism tax already inside serverFinalAmount — must not be folded into GST. */
  touristTaxAmount?: number;
  /** Client fallback gate: only estimate slab GST offline/without serverFinalAmount when explicitly true. */
  isGstRegistered?: boolean;
  addOnsTotal: number;
  /** GCP-066: the guest fee the server takes on the add-ons; see addOnGuestFee. */
  addOnFeeAmount?: number;
  promoDiscountAmount: number;
  referralDiscountAmount: number;
};

export type CheckoutTotalBreakdown = {
  discountedSubtotal: number;
  perNight: number;
  gstSlabPercent: number | null;
  gstLineAmount: number;
  touristTaxAmount: number;
  /** base − discount + GST + convenience fee + tourist tax (server `finalAmount` when available). */
  baseStayTotal: number;
  displayTotal: number;
};

/**
 * GCP-066: the fee on add-ons, worked out as the server does (RazorpayPaymentService.AddSelectedAddOnsAsync). The quote's fee
 * percent is 0 when the host does not pass the fee to guests.
 */
export function addOnGuestFee(addOnsTotal: number, convenienceFeePercent: number | null | undefined): number {
  const percent = feePercent(convenienceFeePercent) ?? 0;
  if (percent <= 0 || !(addOnsTotal > 0)) return 0;
  return Math.round(addOnsTotal * percent) / 100;
}

export function computeCheckoutTotal(input: CheckoutTotalInput): CheckoutTotalBreakdown {
  const {
    baseAmount,
    globalDiscountAmount,
    convenienceFeeAmount,
    nights,
    serverFinalAmount,
    serverGstAmount,
    serverGstPercent,
    otherServerChargesAmount = 0,
    touristTaxAmount: touristTaxInput = 0,
    isGstRegistered = false,
    addOnsTotal,
    addOnFeeAmount = 0,
    promoDiscountAmount,
    referralDiscountAmount,
  } = input;

  const safeNum = (v: number | null | undefined): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : 0;

  // TASK-4421: global discount applies before GST/fee; per-night uses the post-discount base.
  const discountedSubtotal = Math.max(0, safeNum(baseAmount) - safeNum(globalDiscountAmount));
  const perNight = Number.isFinite(nights) && nights > 0 ? Math.round(discountedSubtotal / nights) : 0;
  const touristTaxAmount = Math.max(0, Number.isFinite(Number(touristTaxInput)) ? Number(touristTaxInput) : 0);
  const safeFeeAmount = Math.max(0, safeNum(convenienceFeeAmount));
  const otherServerCharges = Math.max(0, safeNum(otherServerChargesAmount));

  const hasServerFinal =
    typeof serverFinalAmount === 'number' && Number.isFinite(serverFinalAmount) && serverFinalAmount > 0;
  const hasExplicitServerGst =
    typeof serverGstAmount === 'number' && Number.isFinite(serverGstAmount);

  let gstLineAmount = 0;
  let gstSlabPercent: number | null = null;

  if (hasExplicitServerGst) {
    if ((serverGstAmount as number) > 0) {
      gstLineAmount = Math.round((serverGstAmount as number) * 100) / 100;
      gstSlabPercent =
        typeof serverGstPercent === 'number' && Number.isFinite(serverGstPercent) && serverGstPercent > 0
          ? serverGstPercent
          : discountedSubtotal > 0
            ? Math.round((gstLineAmount / discountedSubtotal) * 100)
            : null;
    }
  } else if (hasServerFinal) {
    // Back out accommodation GST from authoritative serverFinalAmount when positive,
    // subtracting tourist tax and any itemized non-room charges so GST never absorbs them.
    // Only attribute a remainder to GST when it matches an actual Indian GST slab (5% / 18%)
    // or an explicit serverGstPercent — never steal unitemized weekend/rate variances (GUEST-049).
    const rawDerivedGst =
      (serverFinalAmount as number) - discountedSubtotal - safeFeeAmount - touristTaxAmount - otherServerCharges;
    const roundedDerivedGst = Math.round(rawDerivedGst * 100) / 100;
    const candidateSlabs =
      typeof serverGstPercent === 'number' && Number.isFinite(serverGstPercent) && serverGstPercent > 0
        ? [serverGstPercent]
        : [5, 18];
    const matchedSlab =
      discountedSubtotal > 0 && Math.round(roundedDerivedGst) >= 1
        ? candidateSlabs.find((pct) => {
            const expected = (discountedSubtotal * pct) / 100;
            const tolerance = Math.max(2, Math.round(discountedSubtotal * 0.002));
            return Math.abs(roundedDerivedGst - expected) <= tolerance;
          }) ?? null
        : null;
    if (matchedSlab != null) {
      gstLineAmount = roundedDerivedGst;
      gstSlabPercent = matchedSlab;
    }
  } else if (isGstRegistered === true) {
    // Offline fallback only when the host is explicitly GST-registered.
    const fallbackSlab = accommodationGstSlabPercentForChargedRate(perNight);
    if (fallbackSlab != null && fallbackSlab > 0 && discountedSubtotal > 0) {
      gstLineAmount = accommodationGstLineAmount(discountedSubtotal, perNight);
      gstSlabPercent = gstLineAmount > 0 ? fallbackSlab : null;
    }
  }

  const baseStayTotal = hasServerFinal
    ? (serverFinalAmount as number)
    : discountedSubtotal + gstLineAmount + safeFeeAmount + touristTaxAmount;

  const displayTotal = Math.max(
    1,
    baseStayTotal + safeNum(addOnsTotal) + safeNum(addOnFeeAmount) - safeNum(promoDiscountAmount) - safeNum(referralDiscountAmount),
  );

  return {
    discountedSubtotal,
    perNight,
    gstSlabPercent,
    gstLineAmount,
    touristTaxAmount,
    baseStayTotal,
    displayTotal,
  };
}

export function estimateStayNights(checkIn: Date | null, checkOut: Date | null): number {
  if (!checkIn || !checkOut || checkOut.getTime() <= checkIn.getTime()) return 1;
  const days = Math.round((checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, days);
}

/**
 * TASK-102037 (ADR-0107): single source of truth for the guest est-total number.
 * Zero GST added on top at checkout time.
 * Room fare × nights, plus the payment-processing fee.
 */
export function estTotal(
  perNight: number,
  nights: number,
  convenienceFeePercent: number,
): number {
  const safeRate = Number.isFinite(perNight) && perNight > 0 ? perNight : 0;
  const stayNights = Number.isFinite(nights) ? Math.max(1, nights) : 1;
  const safeFeePct = Number.isFinite(convenienceFeePercent) && convenienceFeePercent > 0 ? convenienceFeePercent : 0;
  const baseTotal = safeRate * stayNights;
  const convenienceFee = Math.round((baseTotal * safeFeePct) / 100);
  return Math.round(baseTotal + convenienceFee);
}

export function formatEstTotal(
  perNight: number,
  nights: number,
  formatCurrency: (amount: number, options?: { maximumFractionDigits?: number }) => string,
  convenienceFeePercent: number | null = null,
): string {
  if (feePercent(convenienceFeePercent) === null) return "Total confirmed after choosing dates.";
  const stayNights = Math.max(1, nights);
  const total = estTotal(perNight, stayNights, convenienceFeePercent!);
  const nightLabel = stayNights === 1 ? '1 night' : `${stayNights} nights`;
  const feeLabel = convenienceFeePercent! > 0 ? `${convenienceFeePercent}% payment processing ` : '';
  return `${formatCurrency(total, { maximumFractionDigits: 0 })} est. total ${feeLabel}(${nightLabel})`.trim();
}

/**
 * TASK-102392: plug row so the rendered breakdown lines sum EXACTLY to the
 * displayed Total.
 *
 * The base row shows the pre-discount `baseAmount` while `displayTotal` nets
 * the global discount (via `computeCheckoutTotal`, directly or inside the
 * server `finalAmount`). With no discount row, lines and Total disagree
 * whenever a discount applies (board case: lines sum 12,320 vs Total 12,000).
 *
 * Given the rendered additive rows (gross = base + cleaning + tourist tax +
 * convenience fee; net adjustments = add-ons − promo − referral), the missing
 * row is `gross + net − displayTotal`: positive means an unbilled discount,
 * negative means the Total carries something the rows do not. Rendered as a
 * signed row, lines always reconcile with the Total by construction.
 */
export function discountPlugRow(grossRows: number, netAdjustRows: number, displayTotal: number): number {
  return Math.round(grossRows + netAdjustRows - displayTotal);
}

/**
 * GUEST-049: Transparent checkout charge reconciliation so vague "Other charges"
 * never appears to guests while keeping visible line items 100% equal to `displayTotal`.
 */
export type CheckoutChargeReconciliationInput = {
  /** GUEST-192: the server's own discount in whole rupees (see directDiscountFigure); 0 when the host gave none. */
  genuineDiscountAmount?: number | null;
  baseAmount: number;
  cleaningFeeAmount: number;
  planFeeAmount?: number;
  breakfastExtraAmount?: number;
  /** HSL-119: itemized lower-bunk surcharge included in displayTotal. */
  lowerBunkSurchargeAmount?: number;
  petFeeAmount?: number;
  extraGuestFeeAmount?: number;
  /** GCP-032: part of baseAmount for guests beyond the number included; shown as its own row and taken out of the room row. */
  extraGuestPortion?: number;
  /** GCP-032: child charge inside displayTotal but outside baseAmount; its own row. */
  childChargeAmount?: number;
  weekendRateAdjustmentAmount?: number;
  touristTaxAmount: number;
  displayedFeeAmount?: number;
  addOnsTotal?: number;
  confirmedPromoDiscount?: number;
  referralDiscountAmount?: number;
  displayTotal: number;
  nights?: number;
  stayGuestCount?: number;
  /** GCP-090: number of guests covered by the base rate so extraGuestFeeRow counts only extra guests. */
  includedGuests?: number | null;
  hasWeekendNight?: boolean;
  appliedPromotionLabel?: string | null;
  serviceFeeAmount?: number;
  convenienceFeeAmount?: number;
  gstLineAmount?: number;
  promoDiscountAmount?: number;
  extraGuestCharge?: number;
  securityDepositAmount?: number;
  globalDiscountPercent?: number;
  globalDiscountAmount?: number;
};

export type CheckoutChargeReconciliationResult = {
  effectiveBaseAmount: number;
  effectivePerNight: number;
  petFeeRow: { label: string; amount: number } | null;
  extraGuestFeeRow: { label: string; amount: number } | null;
  weekendAdjustmentRow: { label: string; amount: number } | null;
  discountRow: { label: string; amount: number } | null;
  reconciledIntoBaseAmount: number;
  accommodationRowAmount: number;
  discountRowAmount: number;
  grossRowsTotal: number;
};

/** Returns true when [checkInIso, checkOutIso) includes a Friday (5) or Saturday (6) night. */
export function stayIncludesWeekendNight(
  checkInIso: string | null | undefined,
  checkOutIso: string | null | undefined,
): boolean {
  if (!checkInIso || !checkOutIso) return false;
  const start = new Date(checkInIso);
  const end = new Date(checkOutIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) {
    return false;
  }
  const cursor = new Date(start.getTime());
  let guard = 0;
  while (cursor.getTime() < end.getTime() && guard < 366) {
    // Shift by +05:30 so IST civil day-of-week is evaluated consistently across host timezones
    const istDay = new Date(cursor.getTime() + 330 * 60 * 1000).getUTCDay();
    if (istDay === 5 || istDay === 6) return true;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    guard += 1;
  }
  return false;
}

/** GUEST-192: the most a sum of separately rounded rows can differ from the server's total. */
export const ROUNDING_RESIDUAL_INR = 1;

export function resolveCheckoutChargeReconciliation(
  input: CheckoutChargeReconciliationInput,
): CheckoutChargeReconciliationResult {
  const base = Math.max(0, Math.round(Number(input.baseAmount) || 0));
  if (base <= 0) {
    return {
      effectiveBaseAmount: 0,
      effectivePerNight: 0,
      petFeeRow: null,
      extraGuestFeeRow: null,
      weekendAdjustmentRow: null,
      discountRow: null,
      reconciledIntoBaseAmount: 0,
      accommodationRowAmount: 0,
      discountRowAmount: 0,
      grossRowsTotal: 0,
    };
  }
  // MRP-098: the plan fee has its own row, like the cleaning fee.
  const cleaning =
    Math.max(0, Math.round(Number(input.cleaningFeeAmount) || 0)) +
    Math.max(0, Math.round(Number(input.planFeeAmount) || 0));
  const breakfastExtra = Math.max(0, Math.round(Number(input.breakfastExtraAmount) || 0));
  const lowerBunkSurcharge = Math.max(0, Math.round(Number(input.lowerBunkSurchargeAmount) || 0));
  const petFee = Math.max(0, Math.round(Number(input.petFeeAmount) || 0));
  const extraGuest = Math.max(0, Math.round(Number(input.extraGuestFeeAmount ?? input.extraGuestCharge) || 0));
  const extraPortion = Math.min(base, Math.max(0, Math.round(Number(input.extraGuestPortion) || 0)));
  const childCharge = Math.max(0, Math.round(Number(input.childChargeAmount) || 0));
  const explicitWeekend = Math.max(0, Math.round(Number(input.weekendRateAdjustmentAmount) || 0));
  const gst = Math.max(0, Math.round(Number(input.gstLineAmount) || 0));
  const touristTax = Math.max(0, Math.round(Number(input.touristTaxAmount) || 0));
  const fee = Math.max(0, Math.round(Number(input.displayedFeeAmount ?? input.serviceFeeAmount ?? input.convenienceFeeAmount) || 0));
  const confirmedPromo = Number(input.confirmedPromoDiscount ?? input.promoDiscountAmount) || 0;
  const netAdjust =
    (Number(input.addOnsTotal) || 0) -
    confirmedPromo -
    (Number(input.referralDiscountAmount) || 0);

  const petFeeRow =
    petFee > 0
      ? {
          label: 'Pet fee',
          amount: petFee,
        }
      : null;

  const extraGuestCount =
    input.includedGuests != null &&
    Number.isFinite(input.includedGuests) &&
    input.includedGuests > 0 &&
    input.stayGuestCount != null &&
    input.stayGuestCount > input.includedGuests
      ? input.stayGuestCount - input.includedGuests
      : null;
  const extraGuestFeeRow =
    extraGuest + extraPortion > 0
      ? {
          label:
            extraGuestCount != null
              ? `Extra guest fee (${extraGuestCount} ${extraGuestCount === 1 ? 'extra guest' : 'extra guests'})`
              : 'Extra guest fee',
          amount: extraGuest + extraPortion,
        }
      : null;

  const grossRows = base + cleaning + breakfastExtra + lowerBunkSurcharge + petFee + extraGuest + childCharge + explicitWeekend + gst + touristTax + fee;
  const plug = discountPlugRow(grossRows, netAdjust, Math.round(input.displayTotal));

  let effectiveBaseAmount = base;
  let weekendAdjustmentRow: { label: string; amount: number } | null =
    explicitWeekend > 0 ? { label: 'Weekend rate adjustment', amount: explicitWeekend } : null;
  let discountRow: { label: string; amount: number } | null = null;
  let reconciledIntoBaseAmount = 0;

  const genuine = Math.max(0, Math.round(Number(input.genuineDiscountAmount) || 0));
  const rounding = plug - genuine;
  if (rounding !== 0 && Math.abs(rounding) <= ROUNDING_RESIDUAL_INR && base > rounding) {
    // GUEST-192: rows rounded one by one can miss the server's total by a rupee. The accommodation row takes that rupee,
    // so the discount row shows the same figure as the listing page (none when the host gave none), rows still sum to
    // displayTotal, and the amount charged is untouched.
    effectiveBaseAmount = base - rounding;
    if (genuine > 0) {
      discountRow = { label: input.appliedPromotionLabel?.trim() || 'Discount', amount: genuine };
    }
  } else if (plug > 0) {
    const rawPromoLabel = input.appliedPromotionLabel?.trim();
    const promoLabel = rawPromoLabel
      ? alignPromotionLabelPercent(rawPromoLabel, base, Math.max(0, base - plug))
      : '';
    discountRow = {
      label: promoLabel || 'Discount',
      amount: plug,
    };
  } else if (plug < 0) {
    const positiveVariance = Math.abs(plug);
    if (input.hasWeekendNight && explicitWeekend === 0) {
      weekendAdjustmentRow = {
        label: 'Weekend rate adjustment',
        amount: positiveVariance,
      };
    } else {
      effectiveBaseAmount = base + positiveVariance;
      reconciledIntoBaseAmount = positiveVariance;
    }
  }

  // The extra-guest part has its own row, so the room row is the rest of baseAmount.
  effectiveBaseAmount -= extraPortion;

  const effectivePerNight =
    input.nights && input.nights > 0 ? Math.round(effectiveBaseAmount / input.nights) : 0;

  return {
    effectiveBaseAmount,
    effectivePerNight,
    petFeeRow,
    extraGuestFeeRow,
    weekendAdjustmentRow,
    discountRow,
    reconciledIntoBaseAmount,
    accommodationRowAmount: effectiveBaseAmount,
    discountRowAmount: discountRow?.amount ?? 0,
    grossRowsTotal: grossRows,
  };
}

/**
 * Single source of truth for the guest est-total number (room fare × nights + slab GST when
 * `isGstRegistered === true` + payment-processing fee on base only).
 * Defaults `isGstRegistered` to `false` so non-GST hosts are never over-quoted.
 */
export function estTotalInclGst(
  perNight: number,
  nights: number,
  convenienceFeePercent: number,
  isGstRegistered: boolean = false,
  chargedPerNight: number = perNight,
): number {
  const safeRate = Number.isFinite(perNight) && perNight > 0 ? perNight : 0;
  const stayNights = Number.isFinite(nights) ? Math.max(1, nights) : 1;
  const safeFeePct = Number.isFinite(convenienceFeePercent) && convenienceFeePercent > 0 ? convenienceFeePercent : 0;
  const baseTotal = safeRate * stayNights;
  const gstPct = isGstRegistered ? (accommodationGstSlabPercentForChargedRate(chargedPerNight) ?? 0) : 0;
  const gstAmount = gstPct > 0 ? Math.round((baseTotal * gstPct) / 100) : 0;
  // TASK-4913: payment-processing fee is computed on BASE accommodation only (not base + GST).
  const convenienceFee = Math.round((baseTotal * safeFeePct) / 100);
  return Math.round(baseTotal + gstAmount + convenienceFee);
}

export function formatEstTotalInclGst(
  perNight: number,
  nights: number,
  formatCurrency: (amount: number, options?: { maximumFractionDigits?: number }) => string,
  convenienceFeePercent: number | null = null,
  isGstRegistered: boolean = false,
  chargedPerNight: number = perNight,
): string {
  if (feePercent(convenienceFeePercent) === null) return "Total confirmed after choosing dates.";
  const stayNights = Number.isFinite(nights) ? Math.max(1, nights) : 1;
  const safeFeePct = Number.isFinite(convenienceFeePercent) && convenienceFeePercent! > 0 ? convenienceFeePercent! : 0;
  const gstPct = isGstRegistered ? (accommodationGstSlabPercentForChargedRate(chargedPerNight) ?? 0) : 0;
  const total = estTotalInclGst(perNight, stayNights, safeFeePct, isGstRegistered, chargedPerNight);
  const nightLabel = stayNights === 1 ? '1 night' : `${stayNights} nights`;
  const gstLabel = gstPct > 0 ? `incl. ${gstPct}% GST ${safeFeePct > 0 ? '+ ' : ''}` : '';
  const feeLabel = safeFeePct > 0 ? `${gstLabel}${safeFeePct}% payment processing ` : gstLabel;
  return `${formatCurrency(total, { maximumFractionDigits: 0 })} est. total ${feeLabel}(${nightLabel})`.trim();
}
