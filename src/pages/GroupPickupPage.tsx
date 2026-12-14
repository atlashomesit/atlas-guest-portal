import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { buildApiUrl, getApiHeaders } from "@/api/client";
import { toSafeRedirectUrl } from "@/utils/safeUrl";
import { useTranslation } from '@/hooks/useTranslation';
import { clampMin, toEditableInt } from "@/utils/numericInput";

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
  const [submitting, setSubmitting] = useState(false);
  const [confirmation, setConfirmation] = useState<GroupPickupConfirmation | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) return;
    let active = true;
    fetch(buildApiUrl(`/api/hostel/group-pickup/${encodeURIComponent(code)}`), {
      headers: getApiHeaders(),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Not found"))))
      .then((data: GroupPickupInfo) => {
        if (active) setInfo(data);
      })
      .catch(() => {
        if (active) setError(t('sweep.groupPickupLinkNotFoundOr'));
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
        let errMsg = "Could not claim beds from this allotment.";
        try {
          const errJson = (await res.json()) as { error?: string; message?: string };
          if (errJson?.error || errJson?.message) {
            errMsg = errJson.error ?? errJson.message ?? errMsg;
          }
        } catch {
          // ignore non-json error body
        }
        setError(errMsg);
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
    <div style={{ maxWidth: 480, width: "100%", boxSizing: "border-box", margin: "2rem auto", padding: "1rem" }} data-testid="group-pickup-page">
      <h1 style={{ fontSize: "1.5rem", marginBottom: "0.75rem" }}>{t('sweep.groupBedPickup')}</h1>
      {error && (
        <p role="alert" style={{ color: "#b91c1c", background: "#fef2f2", padding: "0.75rem", borderRadius: 8 }}>
          {error}
        </p>
      )}
      {confirmation && (
        <div
          role="status"
          style={{
            color: "#166534",
            background: "#f0fdf4",
            border: "1px solid #bbf7d0",
            padding: "0.875rem",
            borderRadius: 8,
            marginBottom: "1rem",
          }}
        >
          <p style={{ margin: 0, fontWeight: 600 }}>
            {t('sweep.reserved')} {confirmation.bedsBooked} bed(s)
            {confirmation.bookingRef ? ` · Ref ${confirmation.bookingRef}` : ""}. {confirmation.remainingBeds} {t('sweep.bedSRemainingInGroup')}
          </p>
          {typeof confirmation.totalAmountInr === "number" && confirmation.totalAmountInr > 0 && (
            <p style={{ margin: "0.35rem 0 0" }}>{t('sweep.totalDue', { toLocaleString: confirmation.totalAmountInr.toLocaleString("en-IN") })}</p>
          )}
          {toSafeRedirectUrl(confirmation.payUrl) && (
            <a
              href={toSafeRedirectUrl(confirmation.payUrl)!}
              data-testid="group-pickup-pay-link"
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                marginTop: "0.75rem",
                minHeight: 44,
                padding: "0 1rem",
                borderRadius: 8,
                background: "#0f172a",
                color: "#ffffff",
                textDecoration: "none",
                fontWeight: 600,
              }}
            >
              {t('bookingWidget.payNow')}
            </a>
          )}
        </div>
      )}
      {info && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <p style={{ margin: 0 }}>
            <strong>{info.groupName}</strong>
            {info.listingName ? ` · ${info.listingName}` : ""}
          </p>
          <p style={{ margin: 0, color: "#475569" }}>{t('sweep.toBedSLeft', { checkIn: info.checkIn, checkOut: info.checkOut, remainingBeds: info.remainingBeds })}</p>
          {perBedNight > 0 && (
            <p style={{ margin: 0, color: "#0f172a", fontWeight: 500 }} data-testid="group-pickup-pricing">
              {t('sweep.groupPickupPriceSummary', { price: `₹${perBedNight.toLocaleString("en-IN")}`, beds: beds === 1 ? t('sweep.bedCountOne', { count: beds }) : t('sweep.bedCountMany', { count: beds }), nights: nights === 1 ? t('sweep.nightCountOne', { count: nights }) : t('sweep.nightCountMany', { count: nights }), total: `₹${estimatedTotal.toLocaleString("en-IN")}` })}
            </p>
          )}
          {isClosed ? (
            <div
              role="status"
              data-testid="group-pickup-closed-banner"
              style={{
                marginTop: "0.5rem",
                padding: "0.875rem",
                borderRadius: 8,
                background: "#fffbeb",
                border: "1px solid #fde68a",
                color: "#92400e",
              }}
            >
              {t('sweep.thisGroupBedAllotmentIsClosed')}
            </div>
          ) : (
            <form onSubmit={(e) => void handleBook(e)} style={{ marginTop: "0.5rem" }}>
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <input
                  placeholder={t('groupHold.yourFullName')}
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  required
                  style={{ minHeight: 44, padding: "0.5rem 0.75rem", boxSizing: "border-box", width: "100%" }}
                />
                <input
                  placeholder={t('checkout.email')}
                  type="email"
                  value={guestEmail}
                  onChange={(e) => setGuestEmail(e.target.value)}
                  style={{ minHeight: 44, padding: "0.5rem 0.75rem", boxSizing: "border-box", width: "100%" }}
                />
                <input
                  placeholder={t('checkout.phone')}
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  required
                  style={{ minHeight: 44, padding: "0.5rem 0.75rem", boxSizing: "border-box", width: "100%" }}
                />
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
                  style={{ minHeight: 44, padding: "0.5rem 0.75rem", boxSizing: "border-box", width: "100%" }}
                />
                <button
                  type="submit"
                  disabled={submitting || info.remainingBeds <= 0}
                  style={{ minHeight: 44, padding: "0.5rem 1rem", fontWeight: 600, cursor: "pointer", width: "100%" }}
                >
                  {submitting ? "Reserving…" : "Book bed from group"}
                </button>
              </div>
            </form>
          )}
        </div>
      )}
    </div>
  );
};

export default GroupPickupPage;
