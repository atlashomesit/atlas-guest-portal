import { amenityCodeMatchesCategory, normalizeAmenityToken } from './amenityCodes';

export type AmenityFilterPillItem = {
  label: string;
  icon: string;
  categoryKey?: string;
};

/** MKT-127: Full hospitality meal-plan & dietary server filter definitions. */
export type MealPlanFilterCode = 'cp' | 'map' | 'ap' | 'pure_veg' | 'in_villa_chef';

export interface MealPlanFilterOption {
  code: MealPlanFilterCode;
  icon: string;
  i18nKey: string;
}

export const MARKETPLACE_MEAL_PLAN_FILTERS: readonly MealPlanFilterOption[] = [
  { code: 'cp', icon: '☕', i18nKey: 'marketplace.mealPlanCp' },
  { code: 'map', icon: '🍽️', i18nKey: 'marketplace.mealPlanMap' },
  { code: 'ap', icon: '🍲', i18nKey: 'marketplace.mealPlanAp' },
  { code: 'pure_veg', icon: '🥬', i18nKey: 'marketplace.mealPlanPureVeg' },
  { code: 'in_villa_chef', icon: '👨‍🍳', i18nKey: 'marketplace.mealPlanInVillaChef' },
] as const;

export interface MarketplaceMealBadge {
  code: 'ap' | 'map' | 'cp' | 'breakfast_option' | 'pure_veg' | 'in_villa_chef';
  icon: string;
  i18nKey: string;
  testId: string;
}

/**
 * MKT-127: Derive distinct hospitality meal-plan & dietary badges for a marketplace card
 * instead of collapsing CP/MAP/AP into a single generic Breakfast badge.
 */
export function buildMarketplaceMealBadges(item: {
  mealPlanCodes?: string[];
  hasBreakfastIncluded?: boolean;
  hasBreakfastOptional?: boolean;
  hasHalfBoardMap?: boolean;
  hasAllMealsAp?: boolean;
  isPureVeg?: boolean;
  hasInVillaChef?: boolean;
  amenityCodes?: string[];
}): MarketplaceMealBadge[] {
  const badges: MarketplaceMealBadge[] = [];
  const upperCodes = new Set((item.mealPlanCodes ?? []).map((c) => c.trim().toUpperCase()));
  const lowerAmenities = new Set((item.amenityCodes ?? []).map((a) => a.trim().toLowerCase()));

  const hasAp = Boolean(item.hasAllMealsAp || upperCodes.has('AP') || lowerAmenities.has('meal_ap'));
  const hasMap = Boolean(item.hasHalfBoardMap || upperCodes.has('MAP') || lowerAmenities.has('meal_map'));
  const hasCp = Boolean(upperCodes.has('CP') || item.hasBreakfastIncluded);
  const hasPureVeg = Boolean(
    item.isPureVeg ||
      lowerAmenities.has('pure_veg') ||
      lowerAmenities.has('vegetarian_kitchen') ||
      lowerAmenities.has('veg_only'),
  );
  const hasChef = Boolean(
    item.hasInVillaChef ||
      lowerAmenities.has('in_villa_chef') ||
      lowerAmenities.has('private_chef') ||
      lowerAmenities.has('cook_available') ||
      lowerAmenities.has('chef'),
  );

  if (hasAp) {
    badges.push({ code: 'ap', icon: '🍲', i18nKey: 'marketplace.mealPlanAp', testId: 'marketplace-meal-ap-badge' });
  }
  if (hasMap) {
    badges.push({ code: 'map', icon: '🍽️', i18nKey: 'marketplace.mealPlanMap', testId: 'marketplace-meal-map-badge' });
  }
  if (hasCp && !hasAp && !hasMap) {
    badges.push({ code: 'cp', icon: '☕', i18nKey: 'marketplace.breakfastIncluded', testId: 'marketplace-breakfast-badge' });
  } else if (upperCodes.has('CP') && (hasAp || hasMap)) {
    badges.push({ code: 'cp', icon: '☕', i18nKey: 'marketplace.mealPlanCp', testId: 'marketplace-breakfast-badge' });
  } else if (!hasAp && !hasMap && item.hasBreakfastOptional) {
    badges.push({ code: 'breakfast_option', icon: '☕', i18nKey: 'marketplace.breakfastOption', testId: 'marketplace-breakfast-badge' });
  }
  if (hasPureVeg) {
    badges.push({ code: 'pure_veg', icon: '🥬', i18nKey: 'marketplace.mealPlanPureVeg', testId: 'marketplace-pure-veg-badge' });
  }
  if (hasChef) {
    badges.push({ code: 'in_villa_chef', icon: '👨‍🍳', i18nKey: 'marketplace.mealPlanInVillaChef', testId: 'marketplace-in-villa-chef-badge' });
  }

  return badges;
}

export const DEFAULT_MARKETPLACE_AMENITY_PILLS: AmenityFilterPillItem[] = [
  { label: 'Pool', icon: '🏊', categoryKey: 'pool' },
  { label: 'Pet Friendly', icon: '🐾', categoryKey: 'pet-friendly' },
  { label: 'Beachfront', icon: '🏖️', categoryKey: 'beachfront' },
  { label: 'Mountain View', icon: '🏔️', categoryKey: 'mountain-view' },
  // MKT-108: server filter familyFriendly=true (host-declared crib / high chair / play area / child-safe space).
  { label: 'Family friendly', icon: '👶', categoryKey: 'family-friendly' },
  // MKT-105: server filter accessibility=step_free_entrance (host-declared only).
  { label: 'Step-free', icon: '♿', categoryKey: 'step-free' },
  // MKT-105: more host-declared accessibility pills; several together are ANDed by the server.
  { label: 'Ground floor', icon: '🚪', categoryKey: 'ground-floor' },
  { label: 'Wheelchair accessible', icon: '♿', categoryKey: 'wheelchair-accessible' },
  { label: 'Wide doorways', icon: '↔️', categoryKey: 'wide-doorways' },
  // MKT-114: several pills can be on together; the server ANDs the groups (OR inside a group).
  { label: 'AC', icon: '❄️', categoryKey: 'ac' },
  { label: 'Parking', icon: '🅿️', categoryKey: 'parking' },
  { label: 'Kitchen', icon: '🍳', categoryKey: 'kitchen' },
  { label: 'Wi-Fi', icon: '📶', categoryKey: 'wi-fi' },
];

/**
 * MKT-026: pill category → the API's AmenityMaster codes. Sent as `amenities=` (comma-separated,
 * ANY match) on GET /marketplace/listings so the server filters across ALL pages. A pill with no
 * master code (Pet Friendly - the master list has none) is intentionally absent: it stays a
 * client-side filter over the loaded page.
 */
export const AMENITY_PILL_SERVER_CODES: Record<string, string[]> = {
  pool: ['swimming_pool', 'pool_private'],
  beachfront: ['beach_access', 'waterfront'],
  'mountain-view': ['mountain_view'],
  // MKT-114
  ac: ['ac'],
  parking: ['parking_free', 'parking_paid'],
  kitchen: ['kitchen_full', 'kitchen_partial', 'kitchenette'],
  'wi-fi': ['wifi', 'high_speed_wifi'],
};

/** MKT-114: the selected pills live in one string (URL `?amenities=AC,Parking`); split it into labels. */
export function parseSelectedAmenities(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of raw.split(',')) {
    const label = part.trim();
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    out.push(label);
  }
  return out;
}

/** MKT-114: toggle one pill label in the selected list; returns the joined string or null when empty. */
export function toggleSelectedAmenity(raw: string | null | undefined, label: string): string | null {
  const list = parseSelectedAmenities(raw);
  const idx = list.findIndex((l) => l.toLowerCase() === label.toLowerCase());
  if (idx >= 0) list.splice(idx, 1);
  else list.push(label);
  return list.length > 0 ? list.join(',') : null;
}

/** MKT-114: one code list per selected pill that has server codes (a home needs one code from EVERY group). */
export function serverAmenityGroupsFor(selected: string[]): string[][] {
  return selected.map((l) => serverAmenityCodesFor(l)).filter((codes) => codes.length > 0);
}

/** MKT-114: `amenityGroups` query value: groups split by `;`, codes by `,`. Empty string when none. */
export function amenityGroupsQueryValue(groups: string[][]): string {
  return groups.map((g) => g.join(',')).join(';');
}

/** Server amenity codes for the selected pill label (e.g. "Mountain View") or direct master code (e.g. "mountain_view"). */
export function serverAmenityCodesFor(selectedAmenity: string | null): string[] {
  if (!selectedAmenity) return [];
  const trimmed = selectedAmenity.trim().toLowerCase();
  const key = trimmed.replace(/[\s_]+/g, '-');
  if (AMENITY_PILL_SERVER_CODES[key]) return AMENITY_PILL_SERVER_CODES[key];
  if (trimmed.includes('_') && key !== 'pet-friendly') return [trimmed];
  return [];
}

/**
 * MKT-104: the Pet Friendly pill is a server filter (`petFriendly=true`, the host's own house-rule pet policy),
 * so it is not also matched by title text on the client.
 */
export function isPetFriendlyPill(selectedAmenity: string | null): boolean {
  if (!selectedAmenity) return false;
  return selectedAmenity.trim().toLowerCase().replace(/[\s_]+/g, '-') === 'pet-friendly';
}

/** MKT-108: the Family friendly pill is the server filter `familyFriendly=true`, never a title-text guess. */
export function isFamilyFriendlyPill(selectedAmenity: string | null): boolean {
  if (!selectedAmenity) return false;
  return selectedAmenity.trim().toLowerCase().replace(/[\s_]+/g, '-') === 'family-friendly';
}

/** MKT-105: accessibility pills -> the host-declared AmenityMaster code the server filter matches. */
const ACCESSIBILITY_PILL_CODES: Record<string, string> = {
  'step-free': 'step_free_entrance',
  'ground-floor': 'ground_floor',
  'wheelchair-accessible': 'wheelchair_accessible',
  'wide-doorways': 'wide_doorways',
};

/** MKT-105: the accessibility pills send `accessibility=<code>[,<code>]` (host-declared only). Null for other pills. */
export function serverAccessibilityCodeFor(selectedAmenity: string | null): string | null {
  if (!selectedAmenity) return null;
  return ACCESSIBILITY_PILL_CODES[selectedAmenity.trim().toLowerCase().replace(/[\s_]+/g, '-')] ?? null;
}

/** MKT-105: every accessibility code selected across pills, de-duplicated, for the comma-joined `accessibility` param. */
export function serverAccessibilityCodesFor(selectedAmenities: (string | null)[]): string[] {
  return Array.from(new Set(selectedAmenities.map((a) => serverAccessibilityCodeFor(a)).filter((c): c is string => c != null)));
}

/** MKT-105: card badges for the declared accessibility codes of a listing (never inferred). */
export const ACCESSIBILITY_BADGE_LABELS: Record<string, string> = {
  step_free_entrance: 'Step-free entrance',
  ground_floor: 'Ground floor',
  wheelchair_accessible: 'Wheelchair accessible',
  wide_doorways: 'Wide doorways',
};

export type ListingWithAmenities = {
  title?: string | null;
  slug?: string | null;
  city?: string | null;
  description?: string | null;
  amenityCodes?: (string | null | undefined)[] | null;
  amenities?: (string | { code?: string | null; name?: string | null; title?: string | null } | null | undefined)[] | null;
};

/**
 * TASK-10298932: Robust amenity filtering for marketplace listings.
 * Checks:
 * 1. Explicit `amenityCodes` array if available on the listing
 * 2. `amenities` array of codes/objects if available
 * 3. Text fallback across title, slug, city, and description
 *
 * Ensures valid matches are never dropped just because the property title omits the amenity word,
 * while safely falling back when amenity codes are omitted by the DTO.
 */
export function matchesAmenityFilter(
  item: ListingWithAmenities,
  selectedAmenity: string | null,
): boolean {
  if (!selectedAmenity) return true;

  const term = selectedAmenity.trim().toLowerCase();
  const categoryKey = term.replace(/\s+/g, '-');
  const normTerm = normalizeAmenityToken(term);

  // 1. Check explicit amenityCodes if present
  if (Array.isArray(item.amenityCodes) && item.amenityCodes.length > 0) {
    const hasCodeMatch = item.amenityCodes.some((code) => {
      if (!code || typeof code !== 'string') return false;
      if (amenityCodeMatchesCategory(code, term) || amenityCodeMatchesCategory(code, categoryKey)) {
        return true;
      }
      const normCode = normalizeAmenityToken(code);
      if (normCode && (normCode.includes(normTerm) || normTerm.includes(normCode))) {
        return true;
      }
      // Common code mappings
      if (categoryKey === 'pool' && (normCode.includes('pool') || normCode.includes('swim'))) return true;
      if (categoryKey === 'pet-friendly' && (normCode.includes('pet') || normCode.includes('dog') || normCode.includes('cat'))) return true;
      if (categoryKey === 'beachfront' && (normCode.includes('beach') || normCode.includes('ocean') || normCode.includes('sea'))) return true;
      if (categoryKey === 'mountain-view' && (normCode.includes('mountain') || normCode.includes('hill') || normCode.includes('valley'))) return true;
      return false;
    });
    if (hasCodeMatch) return true;
  }

  // 2. Check explicit amenities object list if present
  if (Array.isArray(item.amenities) && item.amenities.length > 0) {
    const hasAmenityMatch = item.amenities.some((a) => {
      if (!a) return false;
      const raw = typeof a === 'string' ? a : (a.code || a.name || a.title || '');
      if (!raw) return false;
      if (amenityCodeMatchesCategory(raw, term) || amenityCodeMatchesCategory(raw, categoryKey)) {
        return true;
      }
      const norm = normalizeAmenityToken(raw);
      if (norm && (norm.includes(normTerm) || normTerm.includes(norm))) {
        return true;
      }
      if (categoryKey === 'pool' && (norm.includes('pool') || norm.includes('swim'))) return true;
      if (categoryKey === 'pet-friendly' && (norm.includes('pet') || norm.includes('dog') || norm.includes('cat'))) return true;
      if (categoryKey === 'beachfront' && (norm.includes('beach') || norm.includes('ocean') || norm.includes('sea'))) return true;
      if (categoryKey === 'mountain-view' && (norm.includes('mountain') || norm.includes('hill') || norm.includes('valley'))) return true;
      return false;
    });
    if (hasAmenityMatch) return true;
  }

  // 3. Fallback to title, slug, city, description substring matching
  const text = `${item.title ?? ''} ${item.slug ?? ''} ${item.city ?? ''} ${item.description ?? ''}`.toLowerCase();
  if (categoryKey === 'pool' || term === 'pool') {
    return text.includes('pool') || text.includes('swimming');
  }
  if (categoryKey === 'pet-friendly' || term === 'pet friendly') {
    return text.includes('pet') || text.includes('dog');
  }
  if (categoryKey === 'beachfront' || term === 'beachfront') {
    return text.includes('beach') || text.includes('sea') || text.includes('ocean');
  }
  if (categoryKey === 'mountain-view' || term === 'mountain view') {
    return text.includes('mountain') || text.includes('hill') || text.includes('valley');
  }

  return text.includes(term);
}

const WORKATION_WIFI_TOKENS = new Set([
  'wifi',
  'highspeedwifi',
  'wifi100mbps',
  'wifi300mbps',
]);

const WORKATION_WORKSPACE_TOKENS = new Set([
  'workspacededicated',
  'dedicatedworkspace',
  'desk',
  'coworkingdesk',
]);

/** MKT-067: True when listing declares Wi-Fi via canonical code or WifiSpeedMbps >= 25. */
export function hasListingWifi(item: {
  wifiSpeedMbps?: number | null;
  amenityCodes?: (string | null | undefined)[] | null;
}): boolean {
  if (typeof item.wifiSpeedMbps === 'number' && item.wifiSpeedMbps >= 25) return true;
  if (!Array.isArray(item.amenityCodes)) return false;
  return item.amenityCodes.some(
    (c) => typeof c === 'string' && WORKATION_WIFI_TOKENS.has(normalizeAmenityToken(c)),
  );
}

/** MKT-067: True when listing declares a dedicated workspace via API flag or canonical code. */
export function hasListingWorkspace(item: {
  hasDedicatedWorkspace?: boolean | null;
  amenityCodes?: (string | null | undefined)[] | null;
}): boolean {
  if (item.hasDedicatedWorkspace === true) return true;
  if (!Array.isArray(item.amenityCodes)) return false;
  return item.amenityCodes.some(
    (c) => typeof c === 'string' && WORKATION_WORKSPACE_TOKENS.has(normalizeAmenityToken(c)),
  );
}

/** MKT-067: True only when listing has BOTH Wi-Fi and a dedicated workspace. */
export function hasListingWorkation(item: {
  hasDedicatedWorkspace?: boolean | null;
  wifiSpeedMbps?: number | null;
  amenityCodes?: (string | null | undefined)[] | null;
}): boolean {
  return hasListingWifi(item) && hasListingWorkspace(item);
}
