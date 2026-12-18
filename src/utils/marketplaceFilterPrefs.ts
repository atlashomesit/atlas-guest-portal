/**
 * MKT-142 (CHK-MKT-077): Safe, zero-PII localStorage preference tracker for
 * "Recommended for you" filter shortcuts inside the marketplace filter drawer.
 * Only closed-allowlist filter IDs, usage counts, and timestamps are ever stored.
 */

export const MARKETPLACE_FILTER_PREFS_STORAGE_KEY = 'atlas_marketplace_filter_prefs_v1';
const MAX_RECOMMENDED_SHORTCUTS = 6;

export type MarketplaceFilterPrefId =
  | 'pet_friendly'
  | 'breakfast'
  | 'pool'
  | 'free_cancellation'
  | 'wifi'
  | 'ac'
  | 'parking'
  | 'kitchen'
  | 'workation'
  | 'instant_book'
  | 'self_checkin'
  | 'eco_certified'
  | 'gst_invoice'
  | 'couples_welcome'
  | 'family_friendly';

export type MarketplaceFilterPrefDef =
  | { id: MarketplaceFilterPrefId; i18nKey: string; icon: string; kind: 'amenity'; amenityLabel: string }
  | { id: MarketplaceFilterPrefId; i18nKey: string; icon: string; kind: 'mealPlan'; mealPlan: 'breakfast' }
  | {
      id: MarketplaceFilterPrefId;
      i18nKey: string;
      icon: string;
      kind: 'boolean';
      key:
        | 'freeCancellation'
        | 'workation'
        | 'instantBook'
        | 'selfCheckIn'
        | 'ecoCertified'
        | 'gstInvoiceAssured'
        | 'couplesWelcome';
    };

export const MARKETPLACE_FILTER_PREF_DEFS: Record<MarketplaceFilterPrefId, MarketplaceFilterPrefDef> = {
  pet_friendly: { id: 'pet_friendly', i18nKey: 'marketplace.prefPetFriendly', icon: '🐾', kind: 'amenity', amenityLabel: 'Pet Friendly' },
  breakfast: { id: 'breakfast', i18nKey: 'marketplace.prefBreakfast', icon: '☕', kind: 'mealPlan', mealPlan: 'breakfast' },
  pool: { id: 'pool', i18nKey: 'marketplace.prefPool', icon: '🏊', kind: 'amenity', amenityLabel: 'Pool' },
  free_cancellation: { id: 'free_cancellation', i18nKey: 'marketplace.prefFreeCancellation', icon: '✓', kind: 'boolean', key: 'freeCancellation' },
  wifi: { id: 'wifi', i18nKey: 'marketplace.prefWifi', icon: '📶', kind: 'amenity', amenityLabel: 'Wi-Fi' },
  ac: { id: 'ac', i18nKey: 'marketplace.prefAc', icon: '❄️', kind: 'amenity', amenityLabel: 'AC' },
  parking: { id: 'parking', i18nKey: 'marketplace.prefParking', icon: '🅿️', kind: 'amenity', amenityLabel: 'Parking' },
  kitchen: { id: 'kitchen', i18nKey: 'marketplace.prefKitchen', icon: '🍳', kind: 'amenity', amenityLabel: 'Kitchen' },
  workation: { id: 'workation', i18nKey: 'marketplace.prefWorkation', icon: '💻', kind: 'boolean', key: 'workation' },
  instant_book: { id: 'instant_book', i18nKey: 'marketplace.prefInstantBook', icon: '⚡', kind: 'boolean', key: 'instantBook' },
  self_checkin: { id: 'self_checkin', i18nKey: 'marketplace.prefSelfCheckIn', icon: '🔑', kind: 'boolean', key: 'selfCheckIn' },
  eco_certified: { id: 'eco_certified', i18nKey: 'marketplace.prefEcoCertified', icon: '🌿', kind: 'boolean', key: 'ecoCertified' },
  gst_invoice: { id: 'gst_invoice', i18nKey: 'marketplace.prefGstInvoice', icon: '🧾', kind: 'boolean', key: 'gstInvoiceAssured' },
  couples_welcome: { id: 'couples_welcome', i18nKey: 'marketplace.prefCouplesWelcome', icon: '♥', kind: 'boolean', key: 'couplesWelcome' },
  family_friendly: { id: 'family_friendly', i18nKey: 'marketplace.prefFamilyFriendly', icon: '👶', kind: 'amenity', amenityLabel: 'Family friendly' },
};

const VALID_PREF_IDS = new Set<string>(Object.keys(MARKETPLACE_FILTER_PREF_DEFS));

export interface FilterPrefEntry {
  id: MarketplaceFilterPrefId;
  count: number;
  lastUsedAt: number;
}

export function resolvePrefIdForAmenityLabel(label: string): MarketplaceFilterPrefId | null {
  const norm = label.trim().toLowerCase();
  if (norm === 'pet friendly' || norm === 'pet-friendly' || norm === 'pets') return 'pet_friendly';
  if (norm === 'pool' || norm === 'swimming pool') return 'pool';
  if (norm === 'wi-fi' || norm === 'wifi') return 'wifi';
  if (norm === 'ac' || norm === 'air conditioning') return 'ac';
  if (norm === 'parking' || norm === 'free parking') return 'parking';
  if (norm === 'kitchen') return 'kitchen';
  if (norm === 'family friendly' || norm === 'family-friendly') return 'family_friendly';
  return null;
}

function sortAndCap(entries: FilterPrefEntry[]): FilterPrefEntry[] {
  return [...entries]
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : b.lastUsedAt - a.lastUsedAt))
    .slice(0, MAX_RECOMMENDED_SHORTCUTS);
}

export function loadRecentFilterPrefs(): FilterPrefEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(MARKETPLACE_FILTER_PREFS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const map = new Map<MarketplaceFilterPrefId, FilterPrefEntry>();
    for (const row of parsed) {
      if (!row || typeof row !== 'object') continue;
      const id = String((row as { id?: unknown }).id ?? '');
      if (!VALID_PREF_IDS.has(id)) continue;
      const count = Number((row as { count?: unknown }).count);
      const lastUsedAt = Number((row as { lastUsedAt?: unknown }).lastUsedAt);
      if (!Number.isFinite(count) || count <= 0) continue;
      const typedId = id as MarketplaceFilterPrefId;
      map.set(typedId, {
        id: typedId,
        count: Math.min(999, Math.floor(count)),
        lastUsedAt: Number.isFinite(lastUsedAt) && lastUsedAt > 0 ? Math.floor(lastUsedAt) : 0,
      });
    }
    return sortAndCap(Array.from(map.values()));
  } catch {
    return [];
  }
}

export function recordFilterPref(id: MarketplaceFilterPrefId, nowMs: number = Date.now()): FilterPrefEntry[] {
  if (!VALID_PREF_IDS.has(id)) return loadRecentFilterPrefs();
  const current = loadRecentFilterPrefs();
  const existing = current.find((e) => e.id === id);
  const updated: FilterPrefEntry[] = existing
    ? current.map((e) => (e.id === id ? { id, count: Math.min(999, e.count + 1), lastUsedAt: nowMs } : e))
    : [...current, { id, count: 1, lastUsedAt: nowMs }];
  const capped = sortAndCap(updated);
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      // Strictly write only { id, count, lastUsedAt } — zero PII ever stored.
      window.localStorage.setItem(MARKETPLACE_FILTER_PREFS_STORAGE_KEY, JSON.stringify(capped));
    } catch {
      /* ignore private mode / quota errors */
    }
  }
  return capped;
}

export function clearRecentFilterPrefs(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(MARKETPLACE_FILTER_PREFS_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
