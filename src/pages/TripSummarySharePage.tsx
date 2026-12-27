import React, { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { api } from "../api/client";
import SEO from "../components/SEO";
import { useTranslation } from '@/hooks/useTranslation';
import { useRegisterGuestStayMeta } from "@/contexts/GuestStayContext";
import { resolveGoogleMapsLink } from "../utils/mapsUrl";

function formatStayDate(value?: string | null): string {
  if (!value) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!m) return value;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(dt.getTime())) return value;
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(dt);
  } catch {
    return value;
  }
}

export interface PublicTripSummaryDto {
  tenantBrand?: string | null;
  propertyName?: string | null;
  unitName?: string | null;
  propertyAddress?: string | null;
  googleMapsUrl?: string | null;
  propertyLatitude?: number | null;
  propertyLongitude?: number | null;
  checkinDate?: string | null;
  checkoutDate?: string | null;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  hostPhone?: string | null;
}

export const TripSummarySharePage: React.FC = () => {
  const { t } = useTranslation();
  const { shareToken } = useParams<{ shareToken: string }>();
  const [summary, setSummary] = useState<PublicTripSummaryDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  useRegisterGuestStayMeta(
    summary
      ? {
          hostBrandName: summary.tenantBrand?.trim() || summary.propertyName?.trim() || null,
          hostPhone: summary.hostPhone?.trim() || null,
        }
      : null,
  );

  useEffect(() => {
    if (!shareToken) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    api
      .get(`/public/trip-summary/${encodeURIComponent(shareToken)}`)
      .then((res) => {
        if (cancelled) return;
        if (res?.data) {
          setSummary(res.data as PublicTripSummaryDto);
        } else {
          setNotFound(true);
        }
      })
      .catch(() => {
        if (!cancelled) setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [shareToken]);

  if (loading) {
    return (
      <div className="min-h-screen bg-bg-page">
        <SEO title={t('sweep.sharedTripSummary')} description="Privacy-safe shared stay summary." robots="noindex, nofollow" />
        <main className="mx-auto max-w-lg px-4 py-12 text-center" data-testid="trip-summary-loading">
          <p role="status" className="text-sm text-text-secondary">{t('sweep.loadingSharedTripSummary')}</p>
        </main>
      </div>
    );
  }

  if (notFound || !summary) {
    return (
      <div className="min-h-screen bg-bg-page">
        <SEO title={t('sweep.sharedTripSummary')} description="Privacy-safe shared stay summary." robots="noindex, nofollow" />
        <main role="alert" className="mx-auto max-w-lg px-4 py-12 text-center" data-testid="trip-summary-not-found">
          <h1 className="text-xl font-bold text-text-primary">{t('sweep.tripSummaryLinkUnavailable')}</h1>
          <p className="mt-2 text-sm text-text-secondary">
            {t('sweep.thisSharedLinkMayHaveBeen')}
          </p>
        </main>
      </div>
    );
  }

  const mapsLink = resolveGoogleMapsLink({
    googleMapsUrl: summary.googleMapsUrl,
    latitude: summary.propertyLatitude,
    longitude: summary.propertyLongitude,
    propertyName: summary.propertyAddress ? summary.propertyName : null,
    propertyAddress: summary.propertyAddress,
  });
  const mapsUrl = mapsLink.href;
  const isApproxMapsPin = mapsLink.precision === "approx";

  const seoHeading = summary.propertyName?.trim() || summary.tenantBrand?.trim() || summary.unitName?.trim() || "";
  const seoTitle = seoHeading ? `${seoHeading} — ${t('sweep.sharedTripSummary')}` : t('sweep.sharedTripSummary');

  return (
    <div className="min-h-screen bg-bg-page">
      <SEO title={seoTitle} description="Privacy-safe shared stay summary." siteName={summary.tenantBrand?.trim() || summary.propertyName?.trim() || undefined} robots="noindex, nofollow" />
      <main
        data-testid="trip-summary-page"
        className="mx-auto max-w-lg px-4 py-8 sm:py-12"
      >
      <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-sm">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-brand-primary/10 px-3 py-1 text-xs font-semibold text-brand-primary">
          {t('sweep.sharedTripSummary')}
        </div>

        {summary.tenantBrand && (
          <p data-testid="trip-summary-tenant-brand" className="mt-3 text-xs font-medium uppercase tracking-wide text-text-secondary">
            {summary.tenantBrand}
          </p>
        )}

        <h1 className="mt-1 text-2xl font-bold text-text-primary break-words">
          {summary.propertyName || summary.unitName || "Your stay"}
        </h1>
        {summary.unitName && summary.propertyName && summary.unitName !== summary.propertyName && (
          <p data-testid="trip-summary-unit-name" className="text-sm text-text-secondary mt-0.5">{summary.unitName}</p>
        )}

        <p className="mt-2 text-xs text-text-secondary">
          {t('sweep.privacySafeViewDoorCodesWi')}
        </p>

        <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-bg-page border border-border-subtle p-4">
          <div>
            <div className="text-xs font-medium text-text-secondary">{t('searchPage.checkIn')}</div>
            <div className="mt-0.5 text-sm font-semibold text-text-primary" data-testid="trip-summary-checkin">
              {formatStayDate(summary.checkinDate)}
            </div>
            {summary.checkInTime && (
              <div className="text-xs text-text-secondary">{summary.checkInTime}</div>
            )}
          </div>
          <div>
            <div className="text-xs font-medium text-text-secondary">{t('searchPage.checkOut')}</div>
            <div className="mt-0.5 text-sm font-semibold text-text-primary" data-testid="trip-summary-checkout">
              {formatStayDate(summary.checkoutDate)}
            </div>
            {summary.checkOutTime && (
              <div className="text-xs text-text-secondary">{summary.checkOutTime}</div>
            )}
          </div>
        </div>

        {summary.propertyAddress && (
          <div className="mt-4 rounded-xl bg-bg-page border border-border-subtle p-4">
            <div className="text-xs font-medium text-text-secondary">{t('sweep.address')}</div>
            <p className="mt-1 text-sm text-text-primary break-words" data-testid="trip-summary-address">
              {summary.propertyAddress}
            </p>
          </div>
        )}

        <div className="mt-5 flex flex-col sm:flex-row gap-3">
          {mapsUrl && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="trip-summary-maps-btn"
              data-maps-precision={mapsLink.precision}
              className="min-h-[44px] flex-1 inline-flex items-center justify-center rounded-xl bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white hover:opacity-95 transition text-center"
            >
              {t('confirmation.openInGoogleMaps')}
            </a>
          )}
          {summary.hostPhone && (
            <a
              href={`tel:${summary.hostPhone.replace(/\s+/g, "")}`}
              data-testid="trip-summary-call-btn"
              className="min-h-[44px] flex-1 inline-flex items-center justify-center rounded-xl border border-border-subtle bg-bg-page px-4 py-2.5 text-sm font-semibold text-text-primary hover:border-brand-primary transition text-center"
            >
              {t('sweep.callHost')}
            </a>
          )}
        </div>
        {isApproxMapsPin && (mapsUrl || summary.propertyAddress) && (
          <p
            data-testid="trip-summary-maps-approx-hint"
            className="mt-2 text-xs text-text-muted"
          >
            {t("confirmation.mapsApproxPinNotSet")}
          </p>
        )}
      </div>
    </main>
    </div>
  );
};

export default TripSummarySharePage;
