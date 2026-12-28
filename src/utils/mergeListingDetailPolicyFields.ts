export interface ListingDetailPolicyFields {
  houseRulesText?: string | null;
  houseRulesStructured?: string | null;
  houseRulesPdfUrl?: string | null;
  cancellationTier?: 'Flexible' | 'Moderate' | 'Strict' | null;
  googleMapsUrl?: string | null;
  securityDepositAmount?: number | null;
}

const VALID_TIERS = new Set(['Flexible', 'Moderate', 'Strict']);

/**
 * Extracts house-rules, cancellation-policy, map-link, and deposit fields from a fresh
 * `GET /listings/{id}` payload so listing detail pages never stay stuck on stale
 * `useTenantListings()` cache values after a host edit.
 */
export function extractListingDetailPolicyUpdates(
  detail: Record<string, unknown>,
  prev: ListingDetailPolicyFields,
): Partial<ListingDetailPolicyFields> {
  const updates: Partial<ListingDetailPolicyFields> = {};

  if ('houseRulesText' in detail || 'HouseRulesText' in detail) {
    const raw = detail.houseRulesText ?? detail.HouseRulesText;
    const next = typeof raw === 'string' && raw.trim() ? raw.trim() : null;
    if (next !== (prev.houseRulesText ?? null)) {
      updates.houseRulesText = next;
    }
  }

  if ('houseRulesStructured' in detail || 'HouseRulesStructured' in detail) {
    const raw = detail.houseRulesStructured ?? detail.HouseRulesStructured;
    const next = typeof raw === 'string' && raw.trim() ? raw.trim() : null;
    if (next !== (prev.houseRulesStructured ?? null)) {
      updates.houseRulesStructured = next;
    }
  }

  if ('houseRulesPdfUrl' in detail || 'HouseRulesPdfUrl' in detail) {
    const raw = detail.houseRulesPdfUrl ?? detail.HouseRulesPdfUrl;
    const next = typeof raw === 'string' && raw.trim() ? raw.trim() : null;
    if (next !== (prev.houseRulesPdfUrl ?? null)) {
      updates.houseRulesPdfUrl = next;
    }
  }

  if ('cancellationTier' in detail || 'CancellationTier' in detail) {
    const raw = detail.cancellationTier ?? detail.CancellationTier;
    const next =
      typeof raw === 'string' && VALID_TIERS.has(raw.trim())
        ? (raw.trim() as 'Flexible' | 'Moderate' | 'Strict')
        : null;
    if (next !== (prev.cancellationTier ?? null)) {
      updates.cancellationTier = next;
    }
  }

  if ('googleMapsUrl' in detail || 'GoogleMapsUrl' in detail) {
    const raw = detail.googleMapsUrl ?? detail.GoogleMapsUrl;
    const next = typeof raw === 'string' && raw.trim() ? raw.trim() : null;
    if (next !== (prev.googleMapsUrl ?? null)) {
      updates.googleMapsUrl = next;
    }
  }

  if ('securityDepositAmount' in detail || 'SecurityDepositAmount' in detail) {
    const raw = detail.securityDepositAmount ?? detail.SecurityDepositAmount;
    const num = raw != null && raw !== '' ? Number(raw) : NaN;
    const next = Number.isFinite(num) && num > 0 ? num : null;
    if (next !== (prev.securityDepositAmount ?? null)) {
      updates.securityDepositAmount = next;
    }
  }

  return updates;
}
