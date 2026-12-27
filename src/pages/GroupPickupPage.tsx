import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { buildApiUrl, getApiHeaders } from "@/api/client";
import { toSafeRedirectUrl } from "@/utils/safeUrl";
import { useTranslation } from '@/hooks/useTranslation';
import { clampMin, toEditableInt } from "@/utils/numericInput";
import { serverReason } from "@/utils/serverReason";

interface GroupPickupInfo {
  groupName: string;
  listingName?: string;
  checkIn: string;
  checkOut: string;
  nights?: number;
  bedNightlyRateInr?: number | null;
  bedsHeld: number;
  bedsPickedUp: number;
  remainingBeds: number;
  cutoffDate?: string | null;
  allotmentStatus: string;
  isClosed?: boolean;
}

interface GroupPickupConfirmation {
  bookingId?: number;
  bookingRef?: string;
  bedsBooked: number;
  remainingBeds: number;
  totalAmountInr?: number;
  payUrl?: string | null;
}

export const GroupPickupPage: React.FC = () => {
  const { t } = useTranslation();
  const { code = "" } = useParams<{ code: string }>();
  const [info, setInfo] = useState<GroupPickupInfo | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [beds, setBeds] = useState<number | "">(1);
  const [loading, setLoading] = useState(Boolean(code));
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<GroupPickupConfirmation | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) {
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    fetch(buildApiUrl(`/api/hostel/group-pickup/${encodeURIComponent(code)}`), {
      headers: getApiHeaders(),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Not found"))))
      .then((data: GroupPickupInfo) => {
        if (active) setInfo(data);
      })
      .catch(() => {
        if (active) setError(t('sweep.groupPickupLinkNotFoundOr'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [code]);

  const handleBook = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setConfirmation(null);
    setSubmitting(true);
    try {
      const safeBeds = Math.min(Math.max(1, info?.remainingBeds ?? 1), clampMin(beds, 1));
      const res = await fetch(buildApiUrl(`/api/hostel/group-pickup/${encodeURIComponent(code)}/book`), {
        method: "POST",
        headers: {
          ...getApiHeaders(),
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ guestName, guestEmail, guestPhone, beds: safeBeds }),
      });
      if (!res.ok) {
        setError(serverReason(await res.json().catch(() => null)) ?? t('sweep.couldNotClaimBedsFromThis'));
        return;
      }
      const data = (await res.json()) as GroupPickupConfirmation;
      setConfirmation(data);
      if (info) {
        const nextRemaining = Math.max(0, data.remainingBeds);
        setInfo({
          ...info,
          remainingBeds: nextRemaining,
          bedsPickedUp: info.bedsPickedUp + (data.bedsBooked ?? safeBeds),
        });
        if (nextRemaining > 0) {
          setBeds((prev) => Math.min(clampMin(prev, 1), nextRemaining));
        }
      }
    } catch {
      setError(t('sweep.couldNotClaimBedsFromThis'));
    } finally {
      setSubmitting(false);
    }
  };

  const isClosed = Boolean(
    info && (info.isClosed || info.allotmentStatus === "Released" || info.remainingBeds <= 0)
  );
  const rawDiffDays = info
    ? Math.round((new Date(info.checkOut).getTime() - new Date(info.checkIn).getTime()) / 86400000)
    : 1;
  const nights =
    typeof info?.nights === "number" && Number.isFinite(info.nights) && info.nights >= 1
      ? Math.floor(info.nights)
      : Number.isFinite(rawDiffDays) && rawDiffDays >= 1
        ? rawDiffDays
        : 1;
  const perBedNight = info?.bedNightlyRateInr ?? 0;
  const estimatedTotal = perBedNight > 0 ? perBedNight * nights * clampMin(beds, 1) : 0;

  return (
    <div className="mx-auto w-full max-w-lg px-4 py-6 sm:py-10" data-testid="group-pickup-page">
      <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1 space-y-4">
        <h1 className="text-2xl font-bold text-text-primary">{t('sweep.groupBedPickup')}</h1>
        {loading && !info && !error && (
          <p aria-live="polite" className="text-sm text-text-secondary">{t('common.loading')}</p>
        )}
        {error && (
          <div className="space-y-4">
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800">
              {error}
            </p>
            {!info && (
              <Link
                to="/"
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] transition hover:opacity-90"
              >
                {t('favorites.backToHome')}
              </Link>
            )}
          </div>
        )}
        {confirmation && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-emerald-900 space-y-2"
          >
            <p className="m-0 text-sm font-semibold">
              {t('sweep.reserved')} {confirmation.bedsBooked} bed(s)
              {confirmation.bookingRef ? ` · Ref ${confirmation.bookingRef}` : ""}. {confirmation.remainingBeds} {t('sweep.bedSRemainingInGroup')}
            </p>
            {typeof confirmation.totalAmountInr === "number" && confirmation.totalAmountInr > 0 && (
              <p className="m-0 text-sm">{t('sweep.totalDue', { toLocaleString: confirmation.totalAmountInr.toLocaleString("en-IN") })}</p>
            )}
            {toSafeRedirectUrl(confirmation.payUrl) && (
              <a
                href={toSafeRedirectUrl(confirmation.payUrl)!}
                data-testid="group-pickup-pay-link"
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] no-underline transition hover:opacity-90"
              >
                {t('bookingWidget.payNow')}
              </a>
            )}
          </div>
        )}
        {info && (
          <div className="flex flex-col gap-2.5">
            <p className="m-0 text-base text-text-primary break-words">
              <strong>{info.groupName}</strong>
              {info.listingName ? ` · ${info.listingName}` : ""}
            </p>
            <p className="m-0 text-sm text-text-secondary">{t('sweep.toBedSLeft', { checkIn: info.checkIn, checkOut: info.checkOut, remainingBeds: info.remainingBeds })}</p>
            {perBedNight > 0 && (
              <p className="m-0 text-sm font-semibold text-text-primary" data-testid="group-pickup-pricing">
                {t('sweep.groupPickupPriceSummary', { price: `₹${perBedNight.toLocaleString("en-IN")}`, beds: beds === 1 ? t('sweep.bedCountOne', { count: beds }) : t('sweep.bedCountMany', { count: beds }), nights: nights === 1 ? t('sweep.nightCountOne', { count: nights }) : t('sweep.nightCountMany', { count: nights }), total: `₹${estimatedTotal.toLocaleString("en-IN")}` })}
              </p>
            )}
            {isClosed ? (
              <div
                role="status"
                data-testid="group-pickup-closed-banner"
                className="mt-1 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900"
              >
                {t('sweep.thisGroupBedAllotmentIsClosed')}
              </div>
            ) : (
              <form onSubmit={(e) => void handleBook(e)} className="mt-2">
                <div className="flex flex-col gap-3">
                  <input
                    placeholder={t('groupHold.yourFullName')}
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    required
                    className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
                  />
                  <input
                    placeholder={t('checkout.email')}
                    type="email"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
                  />
                  <input
                    placeholder={t('checkout.phone')}
                    type="tel"
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    required
                    className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary placeholder:text-text-muted focus:border-brand-primary focus:outline-none"
                  />
                  <label className="flex flex-col gap-1 text-sm font-medium text-text-primary">
                    <span>{t('marketplace.beds')}</span>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, info.remainingBeds)}
                      value={beds}
                      onChange={(e) => {
                        setBeds(toEditableInt(e.target.value));
                      }}
                      onBlur={() => {
                        const maxBeds = Math.max(1, info.remainingBeds);
                        setBeds((prev) => Math.min(maxBeds, clampMin(prev, 1)));
                      }}
                      className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary focus:border-brand-primary focus:outline-none"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={submitting || info.remainingBeds <= 0}
                    className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-4 py-3 text-sm font-semibold text-[var(--text-on-cta)] shadow-level1 transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? "Reserving…" : "Book bed from group"}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default GroupPickupPage;
