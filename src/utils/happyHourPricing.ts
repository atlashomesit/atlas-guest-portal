import { DateTime } from 'luxon';

/**
 * POS-152: Automatic day-and-time happy hour and weekday promo pricing windows for QR menu.
 */

export interface HappyHourWindow {
  id: string;
  label: string;
  daysOfWeek: number[]; // 0=Sun .. 6=Sat
  startMinuteOfDay: number; // e.g. 16*60 = 960
  endMinuteOfDay: number; // e.g. 19*60 = 1140
  discountPct: number;
}

export function resolveActiveHappyHourPrice(
  basePriceInr: number,
  windows: HappyHourWindow[],
  now: Date,
  timeZone: string = 'Asia/Kolkata',
): { finalPriceInr: number; activeWindow: HappyHourWindow | null } {
  const safeBase = Number.isFinite(basePriceInr) && basePriceInr > 0 ? basePriceInr : 0;
  if (safeBase === 0 || !Array.isArray(windows) || windows.length === 0 || Number.isNaN(now.getTime())) {
    return { finalPriceInr: safeBase, activeWindow: null };
  }

  const dt = DateTime.fromJSDate(now).setZone(timeZone);
  // Luxon weekday: 1=Mon .. 7=Sun -> convert to JS 0=Sun .. 6=Sat
  const day = dt.weekday % 7;
  const minuteOfDay = dt.hour * 60 + dt.minute;

  let best: HappyHourWindow | null = null;
  let bestPct = 0;
  for (const w of windows) {
    if (!Array.isArray(w.daysOfWeek) || !w.daysOfWeek.includes(day)) continue;
    const pct = Number.isFinite(w.discountPct) ? Math.min(100, Math.max(0, w.discountPct)) : 0;
    if (pct <= 0) continue;
    if (minuteOfDay >= w.startMinuteOfDay && minuteOfDay < w.endMinuteOfDay) {
      if (!best || pct > bestPct) {
        best = w;
        bestPct = pct;
      }
    }
  }

  if (!best) return { finalPriceInr: safeBase, activeWindow: null };
  const finalPriceInr = Math.max(0, Math.round(safeBase * (1 - bestPct / 100)));
  return { finalPriceInr, activeWindow: best };
}
