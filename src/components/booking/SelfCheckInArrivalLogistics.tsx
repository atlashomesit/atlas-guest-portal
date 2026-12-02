import React, { useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';

export type ParkingNeedOption = 'none' | 'car' | 'two_wheeler' | 'ev_charging';

export interface SelfCheckInArrivalLogisticsProps {
  bookingId: number;
  token?: string | null;
  initialVehicleRegistration?: string | null;
  initialParkingNeed?: ParkingNeedOption | null;
  initialArrivalTransitNumber?: string | null;
  initialPickupRequested?: boolean | null;
  initialPickupNotes?: string | null;
}

/**
 * GUEST-115: Optional vehicle registration number and parking need (car, two-wheeler, EV charging).
 * GUEST-116: Optional flight/train arrival number and airport/station pickup transfer request.
 */
export const SelfCheckInArrivalLogistics: React.FC<SelfCheckInArrivalLogisticsProps> = ({
  bookingId,
  token,
  initialVehicleRegistration = '',
  initialParkingNeed = 'none',
  initialArrivalTransitNumber = '',
  initialPickupRequested = false,
  initialPickupNotes = '',
}) => {
  const [parkingNeed, setParkingNeed] = useState<ParkingNeedOption>(initialParkingNeed ?? 'none');
  const [vehicleRegistration, setVehicleRegistration] = useState(initialVehicleRegistration ?? '');
  const [arrivalTransitNumber, setArrivalTransitNumber] = useState(initialArrivalTransitNumber ?? '');
  const [pickupRequested, setPickupRequested] = useState(Boolean(initialPickupRequested));
  const [pickupNotes, setPickupNotes] = useState(initialPickupNotes ?? '');
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setErrorMsg(null);
    const normalizedVehicle = vehicleRegistration.trim().toUpperCase().slice(0, 24) || null;
    const normalizedTransit = arrivalTransitNumber.trim().toUpperCase().slice(0, 32) || null;
    const normalizedPickupNotes = pickupNotes.trim().slice(0, 240) || null;
    const authQuery = token ? `?t=${encodeURIComponent(token)}` : '';

    try {
      const res = await fetch(
        buildApiUrl(`/api/public/bookings/${bookingId}/arrival-logistics${authQuery}`),
        {
          method: 'PATCH',
          headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            parkingNeed,
            vehicleRegistration: normalizedVehicle,
            arrivalTransitNumber: normalizedTransit,
            pickupRequested,
            pickupNotes: normalizedPickupNotes,
          }),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setErrorMsg(body?.error || 'Could not save arrival details right now.');
        return;
      }
      setSavedMsg('Arrival vehicle & transit details saved for your host.');
    } catch {
      setErrorMsg('Could not save arrival details right now.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      data-testid="self-checkin-arrival-logistics"
      className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 space-y-5 shadow-sm"
    >
      {/* GUEST-115: Arriving by vehicle? */}
      <div data-testid="vehicle-parking-section" className="space-y-3">
        <div>
          <h3 className="text-base font-bold text-slate-900">Arriving by vehicle?</h3>
          <p className="text-xs text-slate-600">
            Optional — share your parking or EV charging need and vehicle number for faster gate entry.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block text-xs font-medium text-slate-700">
            Parking need
            <select
              data-testid="parking-need-select"
              value={parkingNeed}
              onChange={(e) => setParkingNeed(e.target.value as ParkingNeedOption)}
              className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm bg-white"
            >
              <option value="none">No parking needed</option>
              <option value="car">Car parking</option>
              <option value="two_wheeler">Two-wheeler parking</option>
              <option value="ev_charging">Car + EV charging</option>
            </select>
          </label>

          <label className="block text-xs font-medium text-slate-700">
            Vehicle number (optional)
            <input
              type="text"
              data-testid="vehicle-registration-input"
              maxLength={24}
              placeholder="e.g. KA01AB1234"
              value={vehicleRegistration}
              onChange={(e) => setVehicleRegistration(e.target.value.toUpperCase())}
              className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm uppercase"
            />
          </label>
        </div>
      </div>

      {/* GUEST-116: Flight / train & pickup */}
      <div data-testid="flight-pickup-section" className="space-y-3 pt-4 border-t border-slate-100">
        <div>
          <h3 className="text-base font-bold text-slate-900">Flight / train &amp; pickup</h3>
          <p className="text-xs text-slate-600">
            Optional — share your incoming flight or train number if you would like to request a pickup transfer.
          </p>
        </div>

        <div className="space-y-3">
          <label className="block text-xs font-medium text-slate-700">
            Flight or train number (optional)
            <input
              type="text"
              data-testid="arrival-transit-number-input"
              maxLength={32}
              placeholder="e.g. 6E 2145 or 12028 Shatabdi"
              value={arrivalTransitNumber}
              onChange={(e) => setArrivalTransitNumber(e.target.value)}
              className="mt-1 w-full min-h-[44px] rounded-lg border border-slate-300 px-3 text-sm"
            />
          </label>

          <label className="flex items-center gap-2.5 text-sm font-medium text-slate-800 min-h-[44px] cursor-pointer">
            <input
              type="checkbox"
              data-testid="pickup-requested-checkbox"
              checked={pickupRequested}
              onChange={(e) => setPickupRequested(e.target.checked)}
              className="w-4 h-4 rounded border-slate-300"
            />
            <span>Request airport / railway station pickup transfer</span>
          </label>

          {pickupRequested && (
            <label className="block text-xs font-medium text-slate-700">
              Pickup notes (terminal, luggage, arrival time)
              <textarea
                data-testid="pickup-notes-input"
                maxLength={240}
                rows={2}
                placeholder="e.g. Terminal 2, 2 suitcases, landing around 10:30 PM"
                value={pickupNotes}
                onChange={(e) => setPickupNotes(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          )}
        </div>
      </div>

      {errorMsg && (
        <p data-testid="arrival-logistics-error" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2.5">
          {errorMsg}
        </p>
      )}
      {savedMsg && (
        <p data-testid="arrival-logistics-saved" className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5 font-medium">
          {savedMsg}
        </p>
      )}

      <button
        type="submit"
        data-testid="arrival-logistics-save-btn"
        disabled={saving}
        className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-50"
      >
        {saving ? 'Saving...' : 'Save arrival details'}
      </button>
    </form>
  );
};

export default SelfCheckInArrivalLogistics;
