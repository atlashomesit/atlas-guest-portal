import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import SEO from '@/components/SEO';
import { useTranslation } from '@/i18n';
import { useRegisterGuestStayMeta } from '@/contexts/GuestStayContext';
import { useIsGuestLinkPage } from '@/utils/guestLinkPage';
import { resolveGoogleMapsLink } from '@/utils/mapsUrl';
import { OfflineGuidebookDownloadButton } from '@/components/booking/OfflineGuidebookDownloadButton'; // GUEST-100 / ENG-090

interface GuidebookPin {
  id?: string;
  name?: string;
  title?: string;
  category?: string;
  note?: string;
  description?: string;
  distanceKm?: number | null;
}

interface GuidebookQaItem {
  id?: string;
  question?: string;
  answer?: string;
}

interface PublicRoomGuidebookPayload {
  tenantSlug: string;
  listingId: number;
  roomName: string;
  propertyName: string;
  hostBrandName?: string | null;
  propertyAddress?: string | null;
  googleMapsUrl?: string | null;
  propertyLatitude?: number | null;
  propertyLongitude?: number | null;
  hostContactPhone?: string | null;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  wifiNetwork?: string | null;
  wifiPassword?: string | null;
  houseRules?: string | null;
  localPins?: GuidebookPin[] | null;
  publishedQa?: GuidebookQaItem[] | null;
}

/**
 * BNB-132: Public non-PII Digital Welcome Book for character-room QR posters (/guide/:tenantSlug/:listingId).
 */
export default function GuestGuidebookPage() {
  const { t } = useTranslation();
  const isGuestLinkPage = useIsGuestLinkPage();
  const { tenantSlug = '', listingId = '' } = useParams<{ tenantSlug: string; listingId: string }>();
  const [searchParams] = useSearchParams();
  const rawBookingId = searchParams.get('bookingId')?.trim() ?? '';
  const bookingIdForPdf = /^\d+$/.test(rawBookingId) && Number(rawBookingId) > 0 ? rawBookingId : '';
  const bookingTokenForPdf = searchParams.get('t')?.trim() ?? '';
  const guidebookPdfUrl =
    bookingIdForPdf && bookingTokenForPdf
      ? buildApiUrl(
          `/api/public/bookings/${bookingIdForPdf}/guidebook/pdf?t=${encodeURIComponent(bookingTokenForPdf)}`,
        )
      : '';
  const [guide, setGuide] = useState<PublicRoomGuidebookPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [copiedWifi, setCopiedWifi] = useState(false);
  useRegisterGuestStayMeta(
    guide
      ? {
          hostBrandName: guide.hostBrandName?.trim() || guide.propertyName?.trim() || null,
          hostPhone: guide.hostContactPhone?.trim() || null,
        }
      : null,
  );

  useEffect(() => {
    const slug = tenantSlug.trim();
    const idNum = Number(listingId);
    if (!slug || !Number.isInteger(idNum) || idNum <= 0) {
      setLoading(false);
      setNotFound(true);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    fetch(buildApiUrl(`/api/public/guide/${encodeURIComponent(slug)}/${idNum}`), {
      headers: { Accept: 'application/json', ...getApiHeaders(slug) },
    })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as PublicRoomGuidebookPayload;
      })
      .then((data) => {
        if (cancelled) return;
        if (!data) {
          setNotFound(true);
          setGuide(null);
        } else {
          setGuide(data);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setNotFound(true);
          setGuide(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [tenantSlug, listingId]);

  const handleCopyPassword = async (password: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(password);
      }
      setCopiedWifi(true);
      window.setTimeout(() => setCopiedWifi(false), 2000);
    } catch {
      setCopiedWifi(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10" data-testid="guest-guidebook-loading">
        <SEO title={t('w4d3.guidebookTitle')} siteName={t('w4d3.guidebookTitle')} noindex />
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1 text-center">
          <h1 className="text-xl font-bold text-text-primary">{t('w4d3.guidebookTitle')}</h1>
          <p role="status" className="mt-2 text-sm text-text-secondary">{t('common.loading')}</p>
        </div>
      </div>
    );
  }

  if (notFound || !guide) {
    return (
      <div className="mx-auto max-w-md px-4 py-6 sm:py-12" data-testid="guest-guidebook-not-found">
        <SEO title={t('w4d3.guidebookNotFound')} siteName={t('w4d3.guidebookTitle')} noindex />
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1 space-y-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
            <h1 className="text-lg font-semibold">{t('w4d3.guidebookNotFound')}</h1>
            <p className="mt-2 text-sm text-amber-900">{t('w4d3.guidebookNotFoundBody')}</p>
          </div>
          {!isGuestLinkPage && (
            <Link
              to="/"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] transition hover:opacity-90"
            >
              {t('favorites.backToHome')}
            </Link>
          )}
        </div>
      </div>
    );
  }

  const pins = Array.isArray(guide.localPins) ? guide.localPins : [];
  const qaItems = Array.isArray(guide.publishedQa) ? guide.publishedQa : [];
  const wifiNetwork = (guide.wifiNetwork ?? '').trim();
  const wifiPassphrase = (guide.wifiPassword ?? '').trim();
  const mapsLink = resolveGoogleMapsLink({
    googleMapsUrl: guide.googleMapsUrl,
    latitude: guide.propertyLatitude,
    longitude: guide.propertyLongitude,
    propertyName: guide.propertyName,
    propertyAddress: guide.propertyAddress,
  });

  const hostSiteBrand = guide.hostBrandName?.trim() || guide.propertyName?.trim() || undefined;

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 pb-10 sm:py-10 space-y-4" data-testid="guest-guidebook-page">
      <SEO
        title={`${guide.roomName} - ${t('w4d3.guidebookTitle')}`}
        description={guide.propertyName}
        siteName={hostSiteBrand}
      />

      <header className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1">
        <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">{t('w4d3.guidebookTitle')}</p>
        <h1 className="mt-1 text-2xl font-bold text-text-primary break-words" data-testid="guidebook-room-name">
          {guide.roomName}
        </h1>
        <p className="mt-0.5 text-sm font-medium text-text-secondary">{guide.propertyName}</p>
        {guide.propertyAddress && <p className="mt-1 text-xs text-text-muted">{guide.propertyAddress}</p>}
        {(mapsLink.href || mapsLink.precision === 'approx') && (
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
            {mapsLink.href && (
              <a
                href={mapsLink.href}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="guidebook-open-maps"
                data-maps-precision={mapsLink.precision}
                className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-primary underline underline-offset-2"
              >
                {t('confirmation.openInGoogleMaps')}
              </a>
            )}
            {mapsLink.precision === 'approx' && (
              <span data-testid="guidebook-maps-approx-hint" className="text-xs text-text-muted">
                {t('confirmation.mapsApproxPinNotSet')}
              </span>
            )}
          </div>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {guidebookPdfUrl && (
            <a
              href={guidebookPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              download={`stay-guide-${bookingIdForPdf}.pdf`}
              data-testid="guidebook-download-pdf-btn"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-lg border border-brand-primary px-3.5 py-2 text-xs font-semibold text-brand-primary hover:bg-brand-primary/5 transition-colors"
            >
              {t('confirmation.downloadGuidebookPdf')}
            </a>
          )}
          <OfflineGuidebookDownloadButton
            guidebook={{
              propertyName: guide.propertyName,
              bookingCode: bookingIdForPdf ? `BK-${bookingIdForPdf}` : `${guide.tenantSlug}-${guide.listingId}`,
              checkInDate: guide.checkInTime || '',
              checkOutDate: guide.checkOutTime || '',
              address: guide.propertyAddress || undefined,
              wifiNetwork: wifiNetwork || undefined,
              wifiPassword: wifiPassphrase || undefined,
              hostPhone: guide.hostContactPhone || undefined,
              houseRules: guide.houseRules
                ? guide.houseRules.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
                : undefined,
              localTips: pins
                .map((pin) => {
                  const title = (pin.name ?? pin.title ?? '').trim();
                  const note = (pin.note ?? pin.description ?? '').trim();
                  return title && note ? `${title}: ${note}` : title || note;
                })
                .filter(Boolean),
            }}
          />
        </div>
      </header>

      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1 space-y-2" data-testid="guidebook-wifi-card">
        <h2 className="text-base font-semibold text-text-primary">{t('w4d3.guidebookWifi')}</h2>
        {wifiNetwork && (
          <p className="text-sm text-text-primary break-words">
            <span className="text-text-secondary">{t('w4d3.guidebookWifiNetwork')}: </span>
            <strong>{wifiNetwork}</strong>
          </p>
        )}
        {wifiPassphrase ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-text-primary break-all">
              <span className="text-text-secondary">{t('w4d3.guidebookWifiPassword')}: </span>
              <strong className="font-mono">{wifiPassphrase}</strong>
            </p>
            <button
              type="button"
              onClick={() => void handleCopyPassword(wifiPassphrase)}
              data-testid="guidebook-copy-wifi-btn"
              className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-brand-primary px-3.5 py-2 text-xs font-semibold text-brand-primary"
            >
              {copiedWifi ? t('w4d3.guidebookCopied') : t('w4d3.guidebookCopy')}
            </button>
          </div>
        ) : (
          <p className="text-sm text-text-secondary" data-testid="guidebook-wifi-unlock-hint">
            {t('w4d3.guidebookWifiUnlockHint')}
          </p>
        )}
      </section>

      {(guide.checkInTime || guide.checkOutTime) && (
        <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1">
          <h2 className="text-base font-semibold text-text-primary">{t('w4d3.guidebookCheckInOut')}</h2>
          <p className="mt-1.5 text-sm text-text-secondary">
            {[guide.checkInTime, guide.checkOutTime].filter(Boolean).join(' · ')}
          </p>
        </section>
      )}

      {guide.houseRules && (
        <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1" data-testid="guidebook-house-rules">
          <h2 className="text-base font-semibold text-text-primary">{t('w4d3.guidebookHouseRules')}</h2>
          <p className="mt-2 whitespace-pre-line text-sm text-text-secondary">{guide.houseRules}</p>
        </section>
      )}

      {pins.length > 0 && (
        <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1 space-y-2.5" data-testid="guidebook-local-tips">
          <h2 className="text-base font-semibold text-text-primary">{t('w4d3.guidebookLocalTips')}</h2>
          <ul className="space-y-2">
            {pins.map((pin, idx) => (
              <li key={pin.id ?? idx} className="rounded-xl border border-border-subtle bg-bg-page p-3 text-sm">
                <p className="font-semibold text-text-primary">{pin.name ?? pin.title}</p>
                {(pin.note ?? pin.description) && (
                  <p className="mt-0.5 text-xs text-text-secondary">{pin.note ?? pin.description}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {qaItems.length > 0 && (
        <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1 space-y-2.5" data-testid="guidebook-qa">
          <h2 className="text-base font-semibold text-text-primary">{t('w4d3.guidebookQaTitle')}</h2>
          <dl className="space-y-2.5">
            {qaItems.map((item, idx) => (
              <div key={item.id ?? idx} className="rounded-xl border border-border-subtle bg-bg-page p-3">
                <dt className="text-sm font-semibold text-text-primary">{item.question}</dt>
                {item.answer && <dd className="mt-1 text-xs text-text-secondary">{item.answer}</dd>}
              </div>
            ))}
          </dl>
        </section>
      )}

      {guide.hostContactPhone && (
        <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1" data-testid="guidebook-host-contact">
          <h2 className="text-base font-semibold text-text-primary">{t('w4d3.guidebookHostContact')}</h2>
          <a
            href={`tel:${guide.hostContactPhone.replace(/[^\d+]/g, '')}`}
            className="mt-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-brand-primary underline underline-offset-2"
          >
            {guide.hostContactPhone}
          </a>
        </section>
      )}
    </div>
  );
}
