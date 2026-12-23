import { alignPromotionLabelPercent } from "@/utils/directBookingPrice";
import { isMarketplaceSite } from "./displayBrand";

/**
 * GUEST-200: a crossed-out price may be shown only when it was the lowest price of the last 30 days. We keep no
 * price history, so atlastays.com shows none. A host's own website is unchanged. No price changes either way.
 */
export function mayShowStruckPrice(): boolean {
  return !isMarketplaceSite();
}

/**
 * A promotion badge whose "% off" is worked out against the crossed-out price. Where that price may not be shown,
 * the percentage goes with it; the promotion's name stays.
 */
export function promoBadgeLabel(label: string, struck: number, charged: number): string {
  if (mayShowStruckPrice()) return alignPromotionLabelPercent(label, struck, charged);
  // A name that starts with the percentage ("25% off weekend") loses it too.
  return alignPromotionLabelPercent(label, 0, charged).replace(/^\s*\d+(?:\.\d+)?\s*%\s*off\b[\s:–—-]*/i, "");
}
