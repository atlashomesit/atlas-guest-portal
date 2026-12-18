/** Normalizes a date-like string (e.g. '2026-10-30') to 'YYYY-MM-DD' or null. */
export function parseMarketplaceDateOnly(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = value.match(/^(\d{4}-\d{2}-\d{2})/);
  if (!match) return null;
  const dateStr = match[1];
  const parsed = Date.parse(`${dateStr}T00:00:00Z`);
  return Number.isNaN(parsed) ? null : dateStr;
}

/** Whole nights between two yyyy-MM-dd dates, or null when the pair is not a valid stay. */
export function countMarketplaceStayNights(
  checkIn: string | null | undefined,
  checkOut: string | null | undefined,
): number | null {
  const dIn = parseMarketplaceDateOnly(checkIn);
  const dOut = parseMarketplaceDateOnly(checkOut);
  if (!dIn || !dOut) return null;
  const nights = Math.round((Date.parse(`${dOut}T00:00:00Z`) - Date.parse(`${dIn}T00:00:00Z`)) / 86_400_000);
  return Number.isFinite(nights) && nights > 0 ? nights : null;
}

/** Formats a local calendar Date as YYYY-MM-DD without UTC timezone shift. */
export function formatLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addLocalDays(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

/** MKT-140: Tonight..tomorrow (1 night) date window for the "Available tonight" discovery pill. */
export function getTonightDateRange(now: Date = new Date()): { checkIn: string; checkOut: string } {
  return {
    checkIn: formatLocalYmd(now),
    checkOut: formatLocalYmd(addLocalDays(now, 1)),
  };
}

/** MKT-140: 28-night stay window for the "Monthly stays (28+ nights)" discovery pill. */
export function getMonthlyStayDateRange(now: Date = new Date()): { checkIn: string; checkOut: string } {
  return {
    checkIn: formatLocalYmd(now),
    checkOut: formatLocalYmd(addLocalDays(now, 28)),
  };
}

export function isTonightDateRange(
  checkIn: string | null | undefined,
  checkOut: string | null | undefined,
  now: Date = new Date(),
): boolean {
  const normIn = parseMarketplaceDateOnly(checkIn);
  const normOut = parseMarketplaceDateOnly(checkOut);
  if (!normIn || !normOut) return false;
  const tonight = getTonightDateRange(now);
  return normIn === tonight.checkIn && normOut === tonight.checkOut;
}

export function isMonthlyStayWindow(
  checkIn: string | null | undefined,
  checkOut: string | null | undefined,
  flexLength?: string | null,
): boolean {
  if (flexLength?.trim().toLowerCase() === 'month') return true;
  const nights = countMarketplaceStayNights(checkIn ?? null, checkOut ?? null);
  return nights != null && nights >= 28;
}
