import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { getTenantContext } from '@/tenant/tenantContext';
import { formatCurrency } from '@/utils/formatting';

export type GroupPickupStatus = 'Tentative' | 'Confirmed' | 'Released' | 'Expired';

export interface HostelGroupAllotmentDto {
  pickupCode: string;
  groupName: string;
  propertyName?: string | null;
  listingName: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  bedsHeld: number;
  bedsPickedUp: number;
  bedsRemaining: number;
  cutoffDateUtc: string;
  status: GroupPickupStatus | string;
  pricePerBedInr: number;
  currency?: string;
}

export interface GroupPickupClaimResponse {
  bookingId: number;
  bookingRef?: string;
  bedsBooked: number;
  bedsRemaining: number;
  totalAmountInr: number;
}

const GroupPickupPage: React.FC = () => {
  const { code } = useParams<{ code: string }>();

  const [allotment, setAllotment] = useState<HostelGroupAllotmentDto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [notFound, setNotFound] = useState<boolean>(false);

  const [bedsCount, setBedsCount] = useState<number>(1);
  const [guestName, setGuestName] = useState<string>('');
  const [guestPhone, setGuestPhone] = useState<string>('');
  const [guestEmail, setGuestEmail] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<GroupPickupClaimResponse | null>(null);

  const loadAllotment = useCallback(async () => {
    if (!code) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    setLoading(true);
    setNotFound(false);
    try {
      const res = await fetch(buildApiUrl(`/api/public/group-pickup/${encodeURIComponent(code)}`), {
        headers: {
          ...getApiHeaders(getTenantContext()?.slug),
          Accept: 'application/json',
        },
      });
      if (!res.ok) {
        setNotFound(true);
        setAllotment(null);
        return;
      }
      const data = (await res.json()) as HostelGroupAllotmentDto;
      setAllotment(data);
      setBedsCount((prev) => Math.max(1, Math.min(prev, Math.max(1, data.bedsRemaining))));
    } catch {
      setNotFound(true);
      setAllotment(null);
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    void loadAllotment();
  }, [loadAllotment]);

  const isClosed =
    !allotment ||
    allotment.status === 'Released' ||
    allotment.status === 'Expired' ||
    allotment.bedsRemaining <= 0;

  const totalAmountInr = allotment
    ? bedsCount * Math.max(1, allotment.nights) * allotment.pricePerBedInr
    : 0;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!code || !allotment || isClosed) return;
    if (!guestName.trim()) {
      setErrorMessage('Please enter your full name.');
      return;
    }
    const phoneDigits = guestPhone.replace(/\D/g, '');
    if (phoneDigits.length < 7 || phoneDigits.length > 15) {
      setErrorMessage('Please enter a valid phone number.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/group-pickup/${encodeURIComponent(code)}/claim`),
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...getApiHeaders(getTenantContext()?.slug),
          },
          body: JSON.stringify({
            bedsCount,
            guestName: guestName.trim(),
            guestPhone: guestPhone.trim(),
            guestEmail: guestEmail.trim() || undefined,
          }),
        },
      );

      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        setErrorMessage(body.message || 'Could not claim beds from this group allotment.');
        return;
      }

      const claimed = (await res.json()) as GroupPickupClaimResponse;
      setConfirmation(claimed);
      setAllotment((prev) =>
        prev
          ? {
              ...prev,
              bedsPickedUp: prev.bedsPickedUp + claimed.bedsBooked,
              bedsRemaining: claimed.bedsRemaining,
            }
          : prev,
      );
    } catch {
      setErrorMessage('Network error while booking your beds. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center text-sm text-neutral-500" role="status" data-testid="group-pickup-loading">
        Loading group bed allotment…
      </div>
    );
  }

  if (notFound || !allotment) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center space-y-2" data-testid="group-pickup-not-found">
        <h1 className="text-xl font-bold text-neutral-900">Group pickup link not found</h1>
        <p className="text-sm text-neutral-600">
          Please check the pickup link with your group organizer or hostel reception.
        </p>
      </div>
    );
  }

  return (
    <section className="mx-auto max-w-2xl px-4 py-6 sm:py-10 space-y-6" data-testid="group-pickup-page">
      <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
              Hostel Group Allotment
            </p>
            <h1 className="text-xl sm:text-2xl font-bold text-neutral-900" data-testid="group-pickup-name">
              {allotment.groupName}
            </h1>
            {allotment.propertyName && (
              <p className="text-sm text-neutral-600">{allotment.propertyName}</p>
            )}
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              isClosed
                ? 'bg-rose-100 text-rose-800'
                : 'bg-emerald-100 text-emerald-800'
            }`}
            data-testid="group-pickup-status-badge"
          >
            {isClosed
              ? allotment.status === 'Released' || allotment.status === 'Expired'
                ? 'Cut-off released'
                : 'All beds claimed'
              : `${allotment.bedsRemaining} of ${allotment.bedsHeld} beds left`}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-neutral-100 pt-3 text-xs text-neutral-700">
          <div>
            <span className="block text-neutral-500">Dorm</span>
            <strong className="text-neutral-900">{allotment.listingName}</strong>
          </div>
          <div>
            <span className="block text-neutral-500">Stay dates</span>
            <strong className="text-neutral-900">
              {allotment.checkIn} → {allotment.checkOut} ({allotment.nights} night{allotment.nights === 1 ? '' : 's'})
            </strong>
          </div>
          <div>
            <span className="block text-neutral-500">Cut-off date</span>
            <strong className="text-neutral-900" data-testid="group-pickup-cutoff">
              {allotment.cutoffDateUtc.slice(0, 10)}
            </strong>
          </div>
        </div>
      </div>

      {confirmation && (
        <div
          className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 space-y-1 text-emerald-900"
          role="status"
          data-testid="group-pickup-confirmation"
        >
          <h2 className="text-base font-bold">Beds reserved!</h2>
          <p className="text-sm">
            Booked {confirmation.bedsBooked} bed{confirmation.bedsBooked === 1 ? '' : 's'} · Total{' '}
            {formatCurrency(confirmation.totalAmountInr, { maximumFractionDigits: 0 })}
            {confirmation.bookingRef ? ` · Ref: ${confirmation.bookingRef}` : ''}.
          </p>
        </div>
      )}

      {isClosed ? (
        <div
          className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"
          data-testid="group-pickup-closed-banner"
        >
          {allotment.status === 'Released' || allotment.status === 'Expired'
            ? 'This group allotment cut-off date has passed and unpicked beds have been released.'
            : 'All held beds in this group allotment have been claimed.'}
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-sm space-y-4"
          data-testid="group-pickup-form"
        >
          <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
            <div>
              <span className="text-sm font-semibold text-neutral-900 block">Beds to book</span>
              <span className="text-xs text-neutral-500">
                {formatCurrency(allotment.pricePerBedInr, { maximumFractionDigits: 0 })} / bed / night
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                aria-label="Decrease beds"
                disabled={bedsCount <= 1}
                onClick={() => setBedsCount((c) => Math.max(1, c - 1))}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-300 text-sm font-semibold disabled:opacity-40"
                data-testid="group-pickup-beds-decrease"
              >
                −
              </button>
              <span className="w-6 text-center text-sm font-bold" data-testid="group-pickup-beds-count">
                {bedsCount}
              </span>
              <button
                type="button"
                aria-label="Increase beds"
                disabled={bedsCount >= allotment.bedsRemaining}
                onClick={() => setBedsCount((c) => Math.min(allotment.bedsRemaining, c + 1))}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-300 text-sm font-semibold disabled:opacity-40"
                data-testid="group-pickup-beds-increase"
              >
                +
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 text-xs font-semibold text-neutral-700">
              <span>Full name *</span>
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Traveler name"
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900"
                data-testid="group-pickup-guest-name"
              />
            </label>
            <label className="flex flex-col gap-1 text-xs font-semibold text-neutral-700">
              <span>Phone number *</span>
              <input
                type="tel"
                value={guestPhone}
                onChange={(e) => setGuestPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900"
                data-testid="group-pickup-guest-phone"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1 text-xs font-semibold text-neutral-700">
            <span>Email (optional)</span>
            <input
              type="email"
              value={guestEmail}
              onChange={(e) => setGuestEmail(e.target.value)}
              placeholder="you@example.com"
              className="rounded-lg border border-neutral-300 px-3 py-2 text-sm text-neutral-900"
              data-testid="group-pickup-guest-email"
            />
          </label>

          {errorMessage && (
            <p className="text-xs font-medium text-rose-700" role="alert" data-testid="group-pickup-error">
              {errorMessage}
            </p>
          )}

          <div className="flex items-center justify-between border-t border-neutral-100 pt-3">
            <div>
              <span className="text-xs text-neutral-500 block">Total for {bedsCount} bed{bedsCount === 1 ? '' : 's'}</span>
              <span className="text-lg font-bold text-neutral-900" data-testid="group-pickup-total">
                {formatCurrency(totalAmountInr, { maximumFractionDigits: 0 })}
              </span>
            </div>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors"
              data-testid="group-pickup-submit"
            >
              {submitting ? 'Booking…' : 'Book held beds'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
};

export default GroupPickupPage;
