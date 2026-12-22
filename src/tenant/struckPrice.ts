import { isMarketplaceSite } from "./displayBrand";

/**
 * GUEST-200: a crossed-out price may be shown only when it was the lowest price of the last 30 days. We keep no
 * price history, so atlastays.com shows none. A host's own website is unchanged. No price changes either way.
 */
export function mayShowStruckPrice(): boolean {
  return !isMarketplaceSite();
}
