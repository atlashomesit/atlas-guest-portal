/**
 * HSL-011: the dorm facts the guest portal reads from the listing payload (`GET /listings/{id}`,
 * `/listings/public`). Everything here comes from the API only: a listing whose payload does not carry
 * the field is NOT a dorm and has NO gender rule. Nothing is guessed from the listing name.
 */

export type DormGenderPolicy = 'FemaleOnly' | 'MaleOnly' | 'Mixed';

/** HSL-117: Selectable dorm gender kinds for a night-by-night flexible dorm. */
export type DormGenderKind = 'Mixed' | 'FemaleOnly';

export interface FlexibleDormNightLock {
  night: string;
  lockedKind: DormGenderKind | null;
  openKinds: DormGenderKind[];
  closedKinds: DormGenderKind[];
}

export interface FlexibleDormSelectionState {
  mixedOpen: boolean;
  femaleOnlyOpen: boolean;
  mixedClosedReason: string | null;
  femaleOnlyClosedReason: string | null;
}

/**
 * HSL-117: Determine whether Mixed and/or FemaleOnly can be booked across a selected stay range
 * given per-night lock rows from GET /api/public/dorms/{id}/flexible-gender-nights.
 */
export function evaluateFlexibleDormSelection(
  nights: readonly FlexibleDormNightLock[],
): FlexibleDormSelectionState {
  let mixedOpen = true;
  let femaleOnlyOpen = true;

  for (const row of nights) {
    if (row.lockedKind === 'FemaleOnly' || row.closedKinds?.includes('Mixed')) {
      mixedOpen = false;
    }
    if (row.lockedKind === 'Mixed' || row.closedKinds?.includes('FemaleOnly')) {
      femaleOnlyOpen = false;
    }
  }

  return {
    mixedOpen,
    femaleOnlyOpen,
    mixedClosedReason: mixedOpen ? null : 'Mixed closed for selected dates',
    femaleOnlyClosedReason: femaleOnlyOpen ? null : 'Female-only closed for selected dates',
  };
}

/** The API stores exactly these three values (Listing.DormGenderPolicy). Anything else is "not stated". */
export function parseDormGenderPolicy(raw: unknown): DormGenderPolicy | null {
  if (typeof raw !== 'string') return null;
  const v = raw.trim().toLowerCase();
  if (v === 'femaleonly') return 'FemaleOnly';
  if (v === 'maleonly') return 'MaleOnly';
  if (v === 'mixed') return 'Mixed';
  return null;
}

/**
 * GCP-138 / HSL-011: quantity-aware dorm test matching the API's `AccommodationTypes.IsDorm(type, quantity)`.
 * - If canonical server `isDorm` is supplied, honors it directly.
 * - `"HostelDorm"` is always a bed dorm.
 * - Legacy `"Hostel"` is a bed dorm only when `quantity > 1`; `"Hostel"` with `quantity === 1` is a whole-dorm private room.
 */
export function isHostelDormType(
  accommodationType: unknown,
  quantity?: unknown,
  canonicalIsDorm?: boolean | null,
): boolean {
  if (typeof canonicalIsDorm === 'boolean') return canonicalIsDorm;
  if (typeof accommodationType !== 'string') return false;
  const normalized = accommodationType.trim().toLowerCase();
  if (normalized === 'hosteldorm') return true;
  if (normalized === 'hostel') {
    const qty = Number(quantity);
    return Number.isFinite(qty) && qty > 1;
  }
  return false;
}

/**
 * GCP-138: resolves canonical `isDorm` from an API listing payload (prefers server `isDorm`,
 * falls back to quantity-aware `isHostelDormType(accommodationType, quantity)`).
 */
export function readCanonicalIsDorm(raw: Record<string, unknown> | null | undefined): boolean {
  if (!raw) return false;
  const serverFlag = raw.isDorm ?? raw.IsDorm;
  if (typeof serverFlag === 'boolean') return serverFlag;
  const acc = raw.accommodationType ?? raw.AccommodationType;
  const qty = raw.quantity ?? raw.Quantity;
  return isHostelDormType(acc, qty);
}

/** A women-only / men-only dorm makes the guest acknowledge the rule before paying. */
export function dormNeedsGenderAcknowledgement(policy: DormGenderPolicy | null | undefined): boolean {
  return policy === 'FemaleOnly' || policy === 'MaleOnly';
}

/** HSL-034: Parse optional `Listing.DormMinAge` (e.g. 18). Null when absent or invalid. */
export function parseDormMinAge(raw: unknown): number | null {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 && n <= 99 ? n : null;
}

/** HSL-034: True when a dorm enforces a minimum age rule (requires age confirmation at checkout). */
export function dormNeedsAgeAcknowledgement(dormMinAge: number | null | undefined): boolean {
  return typeof dormMinAge === 'number' && Number.isInteger(dormMinAge) && dormMinAge > 0;
}

/** HSL-034: Human-readable badge copy for a dorm's minimum age rule. */
export function formatDormMinAgeBadge(dormMinAge: number | null | undefined): string | null {
  if (!dormNeedsAgeAcknowledgement(dormMinAge)) return null;
  if (dormMinAge! >= 18) {
    return `${dormMinAge}+ only — under ${dormMinAge}s must book a private room`;
  }
  return `${dormMinAge}+ only`;
}

/** HSL-034: Compute age in whole years from an ISO date-of-birth string (`YYYY-MM-DD`). */
export function ageYearsFromDob(dobIso: string, referenceDate: Date = new Date()): number | null {
  const trimmed = dobIso.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dob = new Date(Date.UTC(year, month - 1, day));
  if (dob.getUTCFullYear() !== year || dob.getUTCMonth() !== month - 1 || dob.getUTCDate() !== day) {
    return null;
  }
  let age = referenceDate.getUTCFullYear() - year;
  const mDiff = (referenceDate.getUTCMonth() + 1) - month;
  if (mDiff < 0 || (mDiff === 0 && referenceDate.getUTCDate() < day)) {
    age -= 1;
  }
  return age >= 0 && age <= 130 ? age : null;
}

export type DormListingFields = {
  accommodationType: string | null;
  dormGenderPolicy: DormGenderPolicy | null;
  /** Total beds in the dorm (`Listing.Quantity`). Null unless the payload carries a positive whole number. */
  bedCount: number | null;
  /** HSL-034: Optional minimum age for shared dorm guests (`Listing.DormMinAge`, e.g. 18). */
  dormMinAge: number | null;
  /** HSL-117: Night-by-night flexible Mixed / Female-Only dorm mode enabled. */
  flexibleGenderEnabled?: boolean;
};

function pick(raw: Record<string, unknown>, camel: string, pascal: string): unknown {
  return raw[camel] ?? raw[pascal];
}

/** Read the dorm fields from a listing payload (camelCase or PascalCase JSON, like every other client here). */
export function readDormListingFields(raw: Record<string, unknown> | null | undefined): DormListingFields {
  if (!raw) return { accommodationType: null, dormGenderPolicy: null, bedCount: null, dormMinAge: null, flexibleGenderEnabled: false };
  const acc = pick(raw, 'accommodationType', 'AccommodationType');
  const qty = Number(pick(raw, 'quantity', 'Quantity'));
  const flex = pick(raw, 'flexibleGenderEnabled', 'FlexibleGenderEnabled');
  return {
    accommodationType: typeof acc === 'string' && acc.trim() ? acc.trim() : null,
    dormGenderPolicy: parseDormGenderPolicy(pick(raw, 'dormGenderPolicy', 'DormGenderPolicy')),
    bedCount: Number.isInteger(qty) && qty > 0 ? qty : null,
    dormMinAge: parseDormMinAge(pick(raw, 'dormMinAge', 'DormMinAge')),
    flexibleGenderEnabled: Boolean(flex),
  };
}

/**
 * Beds free for the whole stay: the smallest per-night count across the nights. Null when any night is
 * unknown or no night is given - the widget then shows no "left" line rather than a guess.
 */
export function bedsLeftForNights(
  nightIsos: string[],
  roomsAvailableByDate: ReadonlyMap<string, number>,
): number | null {
  if (nightIsos.length === 0) return null;
  let min = Infinity;
  for (const iso of nightIsos) {
    const n = roomsAvailableByDate.get(iso);
    if (n == null || !Number.isFinite(n) || n < 0) return null;
    if (n < min) min = n;
  }
  return Number.isFinite(min) ? min : null;
}
