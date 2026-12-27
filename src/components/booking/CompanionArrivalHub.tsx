import React, { useEffect, useState } from 'react';
import { Wifi, MapPin, Calendar, Copy, Check, MessageSquare, ShieldAlert, KeyRound } from 'lucide-react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { useTranslation } from '@/i18n';
import SEO from '@/components/SEO';
import { useRegisterGuestStayMeta } from '@/contexts/GuestStayContext';
import GuestMessageThread from '@/components/messaging/GuestMessageThread';
import { resolveGoogleMapsLink } from '@/utils/mapsUrl';
import { guestErrorText, serverReason } from '@/utils/serverReason';

export interface CompanionSummaryData {
  bookingId: number;
  companionName?: string | null;
  hostBrandName?: string | null;
  listingName?: string | null;
  propertyName?: string | null;
  propertyAddress?: string | null;
  googleMapsUrl?: string | null;
  propertyLatitude?: number | null;
  propertyLongitude?: number | null;
  checkinDate?: string | null;
  checkoutDate?: string | null;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  bookingStatus?: string | null;
  wifiVisible?: boolean;
  wifiName?: string | null;
  wifiCode?: string | null;
  doorCode?: string | null;
}

export interface CompanionArrivalHubProps {
  bookingId: number | string;
  companionToken: string;
}

/**
 * GUEST-106: Companion-scoped arrival hub & host chat.
 * Calls GET /api/public/bookings/:bookingId/companion-summary?ct=<token>
 * and hides payment amounts, invoices, cancellation, and co-traveller management.
 */
export const CompanionArrivalHub: React.FC<CompanionArrivalHubProps> = ({
  bookingId,
  companionToken,
}) => {
  const { t, formatDate } = useTranslation();
  const [summary, setSummary] = useState<CompanionSummaryData | null>(null);
  const [loading, setLoading] = useState(true);
  const [revoked, setRevoked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedWifi, setCopiedWifi] = useState(false);

  useRegisterGuestStayMeta(
    summary
      ? {
          hostBrandName: summary.hostBrandName?.trim() || summary.propertyName?.trim() || null,
        }
      : null,
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setRevoked(false);
    setError(null);

    const url = buildApiUrl(
      `/api/public/bookings/${bookingId}/companion-summary?ct=${encodeURIComponent(companionToken)}`,
    );

    fetch(url, { headers: getApiHeaders() })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 403) {
          setRevoked(true);
          return;
        }
        if (!res.ok) {
          throw new Error(serverReason(await res.json().catch(() => null)) ?? t('companion.loadError'));
        }
        const data = (await res.json()) as CompanionSummaryData;
        if (!cancelled) setSummary(data);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(guestErrorText(err, t('companion.loadError')));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bookingId, companionToken, t]);

  const handleCopyWifi = async () => {
    if (!summary?.wifiCode) return;
    try {
      await navigator.clipboard?.writeText(summary.wifiCode);
      setCopiedWifi(true);
      setTimeout(() => setCopiedWifi(false), 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const neutralTitle = t('guestLink.documentTitle');

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10" data-testid="companion-hub-loading">
        <SEO title={neutralTitle} siteName={neutralTitle} noindex />
        <p className="text-sm text-text-secondary">{t('common.loading')}</p>
      </div>
    );
  }

  if (revoked) {
    return (
      <div
        className="max-w-2xl mx-auto px-4 py-10"
        data-testid="companion-hub-revoked"
        role="alert"
      >
        <SEO title={neutralTitle} siteName={neutralTitle} noindex />
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h1 className="text-base font-semibold text-amber-950">
              {t('companion.linkRevokedTitle')}
            </h1>
            <p className="text-sm text-amber-900 mt-1">
              {t('companion.linkRevokedBody')}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (error || !summary) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-10" data-testid="companion-hub-error" role="alert">
        <SEO title={neutralTitle} siteName={neutralTitle} noindex />
        <p className="text-sm text-red-600">{error || t('common.error')}</p>
      </div>
    );
  }

  const hostBrand = summary.hostBrandName?.trim() || null;
  const mapsLink = resolveGoogleMapsLink({
    googleMapsUrl: summary.googleMapsUrl,
    latitude: summary.propertyLatitude,
    longitude: summary.propertyLongitude,
    propertyName: summary.propertyName,
    propertyAddress: summary.propertyAddress,
  });
  const seoTitle = hostBrand
    ? `${hostBrand} — ${t('stayPage.arrivalHub')}`
    : summary.propertyName?.trim()
      ? `${summary.propertyName.trim()} — ${t('stayPage.arrivalHub')}`
      : t('stayPage.arrivalHub');

  return (
    <main className="max-w-2xl mx-auto px-4 py-6 space-y-5" data-testid="companion-arrival-hub">
      <SEO title={seoTitle} siteName={hostBrand || summary.propertyName?.trim() || neutralTitle} robots="noindex, nofollow" />
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center rounded-full bg-brand-primary/10 px-3 py-1 text-xs font-semibold text-brand-primary">
            {t('companion.badge')}
          </span>
          {summary.bookingStatus && (
            <span className="text-xs font-medium text-text-secondary uppercase">
              {summary.bookingStatus}
            </span>
          )}
        </div>

        {hostBrand && (
          <p
            data-testid="companion-host-brand"
            className="text-xs font-semibold uppercase tracking-wide text-text-secondary"
          >
            {hostBrand}
          </p>
        )}

        <h1 className="text-xl font-bold text-text-primary">
          {summary.companionName
            ? `${t('companion.welcome')}, ${summary.companionName}`
            : t('stayPage.arrivalHub')}
        </h1>

        <p className="text-sm font-medium text-text-primary">
          {summary.listingName || summary.propertyName || t('companion.bookingNumber', { id: summary.bookingId })}
        </p>

        {(summary.propertyAddress || mapsLink.href) && (
          <div className="space-y-1.5">
            {summary.propertyAddress && (
              <div className="flex items-start gap-2 text-xs text-text-secondary">
                <MapPin className="w-4 h-4 shrink-0 mt-0.5 text-brand-primary" aria-hidden="true" />
                <span>{summary.propertyAddress}</span>
              </div>
            )}
            {(mapsLink.href || mapsLink.precision === 'approx') && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pl-6">
                {mapsLink.href && (
                  <a
                    href={mapsLink.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="companion-open-maps"
                    data-maps-precision={mapsLink.precision}
                    className="text-xs font-semibold text-brand-primary underline underline-offset-2"
                  >
                    {t('confirmation.openInGoogleMaps')}
                  </a>
                )}
                {mapsLink.precision === 'approx' && (
                  <span data-testid="companion-maps-approx-hint" className="text-xs text-text-muted">
                    {t('confirmation.mapsApproxPinNotSet')}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {(summary.checkinDate || summary.checkoutDate) && (
          <div className="flex items-center gap-2 text-xs text-text-secondary">
            <Calendar className="w-4 h-4 shrink-0 text-brand-primary" aria-hidden="true" />
            <span>
              {t('searchPage.checkIn')}: <strong>{summary.checkinDate ? formatDate(summary.checkinDate) : '—'}</strong>
              {summary.checkInTime ? ` (${summary.checkInTime})` : ''} ·{' '}
              {t('searchPage.checkOut')}: <strong>{summary.checkoutDate ? formatDate(summary.checkoutDate) : '—'}</strong>
              {summary.checkOutTime ? ` (${summary.checkOutTime})` : ''}
            </span>
          </div>
        )}
      </section>

      {summary.doorCode && (
        <section
          className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-2"
          data-testid="companion-door-code"
        >
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-brand-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-text-primary">{t('stayPage.doorCode')}</h2>
          </div>
          <p className="text-base font-mono font-bold tracking-widest text-text-primary">{summary.doorCode}</p>
        </section>
      )}

      {(summary.wifiName || summary.wifiCode) && (
        <section
          className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-2"
          data-testid="companion-wifi-card"
        >
          <div className="flex items-center gap-2">
            <Wifi className="w-4 h-4 text-brand-primary" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-text-primary">{t('companion.wifi')}</h2>
          </div>
          {summary.wifiName && (
            <p className="text-xs text-text-secondary">
              {t('companion.network')}: <strong className="text-text-primary">{summary.wifiName}</strong>
            </p>
          )}
          {summary.wifiCode && (
            <div className="flex items-center justify-between gap-2 rounded-xl bg-bg-muted/50 px-3 py-2">
              <span className="text-xs font-mono text-text-primary">{summary.wifiCode}</span>
              <button
                type="button"
                onClick={handleCopyWifi}
                className="inline-flex items-center gap-1 rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1 text-xs font-medium text-text-primary hover:bg-bg-muted"
              >
                {copiedWifi ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedWifi ? t('companion.copied') : t('companion.copy')}
              </button>
            </div>
          )}
        </section>
      )}

      <section
        className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3"
        data-testid="companion-host-chat"
      >
        <div className="flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-brand-primary" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-text-primary">
            {t('companion.hostChatTitle')}
          </h2>
        </div>
        <GuestMessageThread
          bookingId={Number(summary.bookingId || bookingId)}
          token={companionToken}
        />
      </section>
    </main>
  );
};
