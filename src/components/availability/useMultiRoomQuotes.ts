import { useEffect, useState } from 'react';
import { fetchGuestPriceBreakdown } from '@/api/pricingClient';

/**
 * GCP-052: the several-rooms panel shows what each room costs for the guests who would sleep in it, from the same public quote the
 * order uses. It used to show every other room at its 1-guest price, so the total differed from the one at Pay.
 */
export interface RoomQuoteRequest {
  listingId: number;
  guests: number;
  listingRatePlanId?: number | null;
  includeBreakfast?: boolean;
  /** Lower-bunk charge: the order adds it on top of the quote, so the panel does too. */
  surcharge?: number;
}

export interface MultiRoomLine {
  guests: number;
  /** Null while the price is being fetched, or when it could not be got. */
  amount: number | null;
  failed: boolean;
}

export function useMultiRoomQuotes(
  requests: RoomQuoteRequest[],
  checkIn: string | null,
  checkOut: string | null,
  tenantSlug: string | null | undefined,
): Record<number, MultiRoomLine> {
  const [answers, setAnswers] = useState<Record<string, number | 'failed'>>({});
  const stayKey = `${checkIn}|${checkOut}|${tenantSlug ?? ''}`;
  const keyOf = (r: RoomQuoteRequest) =>
    `${stayKey}|${r.listingId}|${r.guests}|${r.listingRatePlanId ?? ''}|${r.includeBreakfast ? 1 : 0}`;
  const signature = checkIn && checkOut ? requests.map(keyOf).join(';') : '';

  useEffect(() => {
    if (!signature || !checkIn || !checkOut) return undefined;
    const controller = new AbortController();
    for (const r of requests) {
      const key = keyOf(r);
      const ask = () =>
        fetchGuestPriceBreakdown(r.listingId, checkIn, checkOut, controller.signal, r.listingRatePlanId ?? null, r.guests, tenantSlug, r.includeBreakfast ?? null);
      ask()
        .catch(ask) // one more try by itself: a single dropped request must not leave the Book button off
        .then((quote) => {
          if (controller.signal.aborted) return;
          const total = quote.finalAmount;
          setAnswers((current) => ({ ...current, [key]: total != null && total > 0 ? total : 'failed' }));
        })
        .catch(() => {
          if (!controller.signal.aborted) setAnswers((current) => ({ ...current, [key]: 'failed' }));
        });
    }
    return () => controller.abort();
    // `signature` names every request; `requests` itself is a new array on each render.
  }, [signature]);

  const lines: Record<number, MultiRoomLine> = {};
  for (const r of requests) {
    const answer = answers[keyOf(r)];
    lines[r.listingId] = {
      guests: r.guests,
      amount: typeof answer === 'number' ? answer + (r.surcharge ?? 0) : null,
      failed: answer === 'failed',
    };
  }
  return lines;
}
