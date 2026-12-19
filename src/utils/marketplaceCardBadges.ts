/**
 * GUEST-189: Deduplicate and cap public marketplace card badges so cards never emit
 * duplicate Wi-Fi / Wifi chips or stack 10+ vertical badge rows above nightly pricing.
 */

export const MAX_VISIBLE_CARD_BADGES = 3;

const WIFI_KEYS = new Set([
  'wifi',
  'wireless',
  'internet',
  'wlan',
  'freewifi',
  'highspeedwifi',
  'fastwifi',
]);

const WORKSPACE_KEYS = new Set([
  'workspace',
  'dedicatedworkspace',
  'workspacededicated',
  'workdesk',
  'desk',
  'workarea',
  'coworking',
  'laptopfriendlyworkspace',
]);

const SELF_CHECKIN_KEYS = new Set([
  'selfcheckin',
  'smartlock',
  'keypad',
  'keypadentry',
  'lockbox',
  'frontdesk24h',
  '24hourfrontdesk',
]);

const PETS_KEYS = new Set(['pet', 'pets', 'petfriendly', 'petswelcome', 'petsallowed']);

const BREAKFAST_KEYS = new Set([
  'breakfast',
  'breakfastincluded',
  'freebreakfast',
  'breakfastoptionavailable',
]);

const FAMILY_KEYS = new Set([
  'family',
  'familyandkids',
  'familyfriendly',
  'crib',
  'highchair',
  'kidsplayarea',
  'childsafespace',
]);

/** Case-insensitive canonical badge key (e.g. `"Wi-Fi"`, `"Wifi"`, `"150 Mbps Wi-Fi"` -> `"wifi"`). */
export function normalizeCardBadgeKey(raw: string): string {
  const token = raw.trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
  if (!token) return '';
  if (WIFI_KEYS.has(token) || token.includes('wifi')) return 'wifi';
  if (WORKSPACE_KEYS.has(token)) return 'workspace';
  if (SELF_CHECKIN_KEYS.has(token)) return 'self_checkin';
  if (PETS_KEYS.has(token)) return 'pets';
  if (BREAKFAST_KEYS.has(token)) return 'breakfast';
  if (FAMILY_KEYS.has(token)) return 'family';
  return token;
}

/**
 * Deduplicate raw listing amenity codes/labels against both each other and any feature
 * badges already rendered on the stay card (such as workation Wi-Fi/workspace or self check-in).
 */
export function dedupeCardAmenityChips(
  rawAmenities: readonly string[],
  resolveLabel: (code: string) => string | null,
  alreadyRenderedKeys: ReadonlySet<string>,
  maxCount = MAX_VISIBLE_CARD_BADGES,
): string[] {
  const seen = new Set<string>(alreadyRenderedKeys);
  const result: string[] = [];

  for (const raw of rawAmenities) {
    const label = resolveLabel(raw);
    if (!label) continue;
    const rawKey = normalizeCardBadgeKey(raw);
    const labelKey = normalizeCardBadgeKey(label);
    const key = labelKey || rawKey;
    if (!key) continue;
    if (seen.has(key) || (rawKey && seen.has(rawKey))) continue;
    seen.add(key);
    if (rawKey) seen.add(rawKey);
    result.push(label);
    if (result.length >= maxCount) break;
  }

  return result;
}
