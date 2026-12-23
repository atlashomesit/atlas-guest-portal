/** The checkout draft the details page keeps for a reload. */
const CHECKOUT_HOLD_KEY = 'atlas_guest_checkout_hold';

export type SavedDayEvent = {
  dayEventListingId?: number | null;
  dayEventVisitors?: number | null;
  dayEventTermsAccepted?: boolean;
  dayEventSurchargeInr?: number | null;
};

export function dayEventOf(source: SavedDayEvent | null | undefined): SavedDayEvent {
  return {
    dayEventListingId: source?.dayEventListingId ?? null,
    dayEventVisitors: source?.dayEventVisitors ?? null,
    dayEventTermsAccepted: source?.dayEventTermsAccepted ?? false,
    dayEventSurchargeInr: source?.dayEventSurchargeInr ?? null,
  };
}

/** CLU-158: after a reload the saved event comes back. Changes nothing when none was saved or a choice was made since (also "no event"). */
export function restoreDayEvent(booking: SavedDayEvent, saved: SavedDayEvent | null | undefined): SavedDayEvent {
  return booking.dayEventListingId != null || saved?.dayEventVisitors == null ? {} : dayEventOf(saved);
}

/** The guest is on the room page with no event chosen: a reload of the details page must not bring an older one back. */
export function forgetSavedDayEvent(): void {
  try {
    const raw = window.sessionStorage.getItem(CHECKOUT_HOLD_KEY);
    if (!raw) return;
    const draft = JSON.parse(raw) as SavedDayEvent;
    if (draft?.dayEventVisitors == null) return;
    window.sessionStorage.setItem(CHECKOUT_HOLD_KEY, JSON.stringify({ ...draft, ...dayEventOf(null) }));
  } catch {
    /* a blocked or broken store has no event to bring back */
  }
}
