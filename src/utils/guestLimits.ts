/**
 * NEW-GCP-114 (Row 11): Shared pure helpers for per-room maxAdults / maxChildren limits
 * and server adult/child capacity refusal error codes.
 */

export type GuestLimitTranslator = (
  key: string,
  params?: Record<string, string | number>,
) => string;

/** Parse an optional integer guest limit from a camelCase or PascalCase API field. */
export function parseOptionalNonNegativeInt(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.floor(num);
}

/** Parse an optional positive (>= 1) integer guest limit from a camelCase or PascalCase API field. */
export function parseOptionalPositiveInt(value: unknown): number | null {
  const num = parseOptionalNonNegativeInt(value);
  return num !== null && num >= 1 ? num : null;
}

/**
 * Formats a concise, localized room limit label when either `maxAdults` or `maxChildren`
 * is explicitly configured on the listing (returns null when neither is set).
 */
export function formatAdultsChildrenLimitLabel(
  maxAdults: number | null | undefined,
  maxChildren: number | null | undefined,
  t: GuestLimitTranslator,
): string | null {
  const adults = parseOptionalPositiveInt(maxAdults);
  const children = parseOptionalNonNegativeInt(maxChildren);

  if (adults === null && children === null) return null;

  if (children === 0) {
    if (adults !== null) {
      return t('guestCounts.maxAdultsNoChildren', { adults });
    }
    return t('guestCounts.adultsOnlyNoChildren');
  }

  if (adults !== null && children !== null) {
    return t(
      children === 1 ? 'guestCounts.maxAdultsAndOneChild' : 'guestCounts.maxAdultsAndChildren',
      { adults, children },
    );
  }

  if (adults !== null) {
    return t(adults === 1 ? 'guestCounts.maxOneAdultOnly' : 'guestCounts.maxAdultsOnly', { adults });
  }

  return t(children === 1 ? 'guestCounts.maxOneChildOnly' : 'guestCounts.maxChildrenOnly', {
    children: children!,
  });
}

const MAX_ADULTS_ERROR_CODES = new Set([
  'MAX_ADULTS_EXCEEDED',
  'ADULT_COUNT_EXCEEDS_CAPACITY',
]);

const MAX_CHILDREN_ERROR_CODES = new Set([
  'MAX_CHILDREN_EXCEEDED',
  'CHILD_COUNT_EXCEEDS_CAPACITY',
]);

/**
 * Maps server adult/child capacity refusal codes to their localized guest-facing fallback key.
 * Returns null for any other error code.
 */
export function resolveAdultsChildrenErrorKey(code: string | null | undefined): string | null {
  const normalized = (code ?? '').trim().toUpperCase();
  if (!normalized) return null;
  if (MAX_ADULTS_ERROR_CODES.has(normalized)) return 'guestCounts.maxAdultsExceededError';
  if (MAX_CHILDREN_ERROR_CODES.has(normalized)) return 'guestCounts.maxChildrenExceededError';
  return null;
}
