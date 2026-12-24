import { beforeEach, describe, expect, it } from 'vitest';
import { forgetSavedDayEvent, restoreDayEvent } from './savedDayEvent';

const KEY = 'atlas_guest_checkout_hold';
const saved = { dayEventListingId: 637, dayEventVisitors: 40, dayEventTermsAccepted: true, dayEventSurchargeInr: 5000 };

describe('CLU-158 saved day event', () => {
  beforeEach(() => window.sessionStorage.clear());

  it('comes back after a reload', () => {
    expect(restoreDayEvent({}, saved)).toEqual(saved);
  });

  it('never replaces a newer choice, also when that is "no event"', () => {
    expect(restoreDayEvent({ ...saved, dayEventVisitors: 12 }, saved)).toEqual({});
    expect(restoreDayEvent({ dayEventListingId: 637, dayEventVisitors: null }, saved)).toEqual({});
    expect(restoreDayEvent({}, { dayEventVisitors: null })).toEqual({});
  });

  it('is dropped, and only the event, when the guest is back on the room page with no event', () => {
    window.sessionStorage.setItem(KEY, JSON.stringify({ holdListingId: 637, guests: 2, ...saved }));
    forgetSavedDayEvent();
    const draft = JSON.parse(window.sessionStorage.getItem(KEY) ?? '{}');
    expect(draft).toMatchObject({ holdListingId: 637, guests: 2, dayEventVisitors: null, dayEventSurchargeInr: null });
  });
});
