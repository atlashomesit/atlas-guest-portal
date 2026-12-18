import { marketplaceStayNights, toMarketplaceDateOnly } from '@/hooks/useMarketplaceCardPrices';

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
  const normIn = toMarketplaceDateOnly(checkIn);
  const normOut = toMarketplaceDateOnly(checkOut);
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
  const nights = marketplaceStayNights(checkIn ?? null, checkOut ?? null);
  return nights != null && nights >= 28;
}
