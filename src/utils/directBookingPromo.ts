/**
 * Shared copy and URLs for direct-booking value props (TASK-1293, TASK-1944, TASK-1945).
 */
import { getEffectiveDiscountPercent } from "./pricing";
import {
  getTenantOverrides,
  shouldHideAtlasBranding,
  type TenantOverrides,
} from "../tenant/tenantOverrides";
import type { TenantInfo } from "../tenant/tenantContext";
import { hasDirectUpiQrRail, hasRazorpayRail } from "../tenant/paymentRail";

/** Marketing deep-link for Airbnb 2026 terms context (TASK-1941 / TASK-1944). */
export const PMS_AIRBNB_2026_TERMS_URL = "https://atlaspms.in/airbnb-2026-tnc";

export type DirectBookingPromoResolved = {
  show: boolean;
  effectiveDiscountPercent: number;
  headline: string;
  sub: string;
  /** One-line strip for hero (below search). */
  savingsStripLine: string;
};

export function resolveDirectBookingPromo(
  tenant: TenantInfo | null | undefined,
  overrides: TenantOverrides,
  processingFeePercent?: number | null,
): DirectBookingPromoResolved {
  const hideAtlasBranding = shouldHideAtlasBranding(tenant, overrides);
  const effectiveDiscountPercent = getEffectiveDiscountPercent();
  const isMarketplaceRoot = tenant?.isMarketplaceRoot === true;
  const offline =
    tenant?.bookingMode === "MANUAL" ||
    tenant?.bookingMode === "WHATSAPP" ||
    tenant?.paymentProvider === "MANUAL" ||
    hasDirectUpiQrRail(tenant ?? null);
  const resolvedFee =
    processingFeePercent !== undefined ? processingFeePercent : offline ? 0 : null;
  // TASK-1040653: never emit unmeasured comparative "best rates" claims without a live OTA price
  // reading; use factual non-comparative direct-pricing copy when add-on fee is known to be 0.
  const showTransparentDirectPricing = resolvedFee === 0 && !isMarketplaceRoot;
  const show =
    overrides.directBookingPromo?.enabled === true ||
    (!hideAtlasBranding && overrides.directBookingPromo?.enabled !== false);
  const headline =
    overrides.directBookingPromo?.headline?.trim() ||
    (effectiveDiscountPercent > 0
      ? `Book direct — save up to ${Math.round(effectiveDiscountPercent)}% vs typical booking sites`
      : showTransparentDirectPricing
        ? "Book direct — transparent direct pricing on our official site"
        : "Book direct with the host");
  // TASK-101158 / TASK-10300106: never claim Razorpay or card checkout on UPI_QR-only or offline hosts.
  const sub =
    overrides.directBookingPromo?.subline?.trim() ||
    (hasRazorpayRail(tenant ?? null)
      ? "Pay with UPI or cards via Razorpay. Your price is guaranteed at checkout."
      : hasDirectUpiQrRail(tenant ?? null)
        ? "Pay directly via UPI QR with zero gateway fee. Your price is guaranteed at checkout."
        : "Your price is guaranteed at checkout — no hidden OTA markups.");
  // GUEST-037: no fixed savings percentage here. The only saving shown on a page is one computed
  // from the real quote (struck rate vs total); the homepage hero just states the price promise.
  const savingsStripLine = "Book direct: the price you see is the price you pay.";
  return { show, effectiveDiscountPercent, headline, sub, savingsStripLine };
}

/** Convenience: tenant slug → overrides → resolved promo. */
export function resolveDirectBookingPromoForTenant(
  tenant: TenantInfo | null | undefined,
  processingFeePercent?: number | null,
): DirectBookingPromoResolved {
  const overrides = getTenantOverrides(tenant?.slug);
  return resolveDirectBookingPromo(tenant, overrides, processingFeePercent);
}
