import React, { useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { useTranslation } from '@/hooks/useTranslation';
import { resolveGoogleMapsLink } from '@/utils/mapsUrl';
import { toSafeHttpsUrl } from '@/utils/safeUrl';

export interface WalletStayPassProps {
  bookingId?: number | string;
  token?: string | null;
  bookingCode: string;
  hostBrandName?: string | null;
  propertyName: string;
  checkInDate: string;
  checkOutDate: string;
  guestName: string;
  address?: string | null;
  googleMapsUrl?: string | null;
  propertyLatitude?: number | null;
  propertyLongitude?: number | null;
  hostPhone?: string | null;
  doorCode?: string | null;
  googleWalletUrl?: string | null;
  applePassUrl?: string | null;
}

export interface OfflineStayBoardingPass {
  type: 'stay_boarding_pass';
  hostBrandName?: string | null;
  tenantBrand?: string | null;
  propertyName: string;
  bookingRef: string;
  bookingCode: string;
  guestName?: string | null;
  checkinDate: string;
  checkoutDate: string;
  checkInDate: string;
  checkOutDate: string;
  address?: string | null;
  googleMapsUrl?: string | null;
  propertyLatitude?: number | null;
  propertyLongitude?: number | null;
  hostPhone?: string | null;
  doorCode?: string | null;
}

export function buildWalletPassFallbackPayload(props: WalletStayPassProps): OfflineStayBoardingPass {
  return {
    type: 'stay_boarding_pass',
    hostBrandName: props.hostBrandName?.trim() || props.propertyName,
    propertyName: props.propertyName,
    bookingRef: props.bookingCode,
    bookingCode: props.bookingCode,
    guestName: props.guestName,
    checkinDate: props.checkInDate,
    checkoutDate: props.checkOutDate,
    checkInDate: props.checkInDate,
    checkOutDate: props.checkOutDate,
    address: props.address ?? null,
    googleMapsUrl: props.googleMapsUrl ?? null,
    propertyLatitude: props.propertyLatitude ?? null,
    propertyLongitude: props.propertyLongitude ?? null,
    hostPhone: props.hostPhone ?? null,
    doorCode: props.doorCode ?? null,
  };
}

function normalizeOfflinePass(
  raw: Record<string, unknown> | null | undefined,
  props: WalletStayPassProps,
): OfflineStayBoardingPass {
  const base = buildWalletPassFallbackPayload(props);
  if (!raw || typeof raw !== 'object') return base;
  const pickStr = (key: string): string | null =>
    typeof raw[key] === 'string' && String(raw[key]).trim() ? String(raw[key]).trim() : null;
  const pickNum = (key: string): number | null =>
    typeof raw[key] === 'number' && Number.isFinite(raw[key]) ? (raw[key] as number) : null;
  const checkin = pickStr('checkinDate') ?? pickStr('checkInDate') ?? base.checkinDate;
  const checkout = pickStr('checkoutDate') ?? pickStr('checkOutDate') ?? base.checkoutDate;
  const bookingRef = pickStr('bookingRef') ?? pickStr('bookingCode') ?? base.bookingRef;
  return {
    type: 'stay_boarding_pass',
    hostBrandName: pickStr('hostBrandName') ?? pickStr('tenantBrand') ?? base.hostBrandName,
    tenantBrand: pickStr('tenantBrand') ?? pickStr('hostBrandName') ?? base.hostBrandName,
    propertyName: pickStr('propertyName') ?? base.propertyName,
    bookingRef,
    bookingCode: bookingRef,
    guestName: pickStr('guestName') ?? base.guestName,
    checkinDate: checkin,
    checkoutDate: checkout,
    checkInDate: checkin,
    checkOutDate: checkout,
    address: pickStr('address') ?? base.address,
    googleMapsUrl: pickStr('googleMapsUrl') ?? base.googleMapsUrl,
    propertyLatitude: pickNum('propertyLatitude') ?? base.propertyLatitude,
    propertyLongitude: pickNum('propertyLongitude') ?? base.propertyLongitude,
    hostPhone: pickStr('hostPhone') ?? base.hostPhone,
    doorCode: pickStr('doorCode') ?? base.doorCode,
  };
}

export const WalletStayPassCard: React.FC<WalletStayPassProps> = (props) => {
  const { t } = useTranslation();
  const { bookingId, token, bookingCode, propertyName, googleWalletUrl, applePassUrl } = props;
  const [busyPlatform, setBusyPlatform] = useState<'apple' | 'google' | null>(null);
  const [offlinePass, setOfflinePass] = useState<OfflineStayBoardingPass | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);

  const hasLiveEndpoints = Boolean(bookingId && token);
  const appleEndpoint = hasLiveEndpoints
    ? buildApiUrl(`/api/public/bookings/${bookingId}/wallet/apple?t=${encodeURIComponent(token!)}`)
    : null;
  const googleEndpoint = hasLiveEndpoints
    ? buildApiUrl(`/api/public/bookings/${bookingId}/wallet/google?t=${encodeURIComponent(token!)}`)
    : null;

  const fallbackPayload = buildWalletPassFallbackPayload(props);
  const buildOfflineJsonHref = (pass: OfflineStayBoardingPass) =>
    `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(pass, null, 2))}`;
  const fallbackHref = buildOfflineJsonHref(fallbackPayload);

  const handleAppleWalletClick = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (applePassUrl || !appleEndpoint) return;
    event.preventDefault();
    if (busyPlatform) return;
    setBusyPlatform('apple');
    setStatusError(null);
    try {
      const res = await fetch(appleEndpoint, { headers: getApiHeaders() });
      if (!res.ok) {
        setOfflinePass(fallbackPayload);
        setStatusError(t('walletPass.loadError'));
        return;
      }
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('application/vnd.apple.pkpass')) {
        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = objectUrl;
        a.download = `stay-pass-${bookingCode}.pkpass`;
        a.click();
        URL.revokeObjectURL(objectUrl);
        return;
      }
      const data = (await res.json().catch(() => null)) as {
        offlineBoardingPass?: Record<string, unknown>;
        payload?: Record<string, unknown>;
      } | null;
      setOfflinePass(normalizeOfflinePass(data?.offlineBoardingPass ?? data?.payload, props));
    } catch {
      setOfflinePass(fallbackPayload);
      setStatusError(t('walletPass.loadError'));
    } finally {
      setBusyPlatform(null);
    }
  };

  const handleGoogleWalletClick = async (event: React.MouseEvent<HTMLAnchorElement>) => {
    if (googleWalletUrl || !googleEndpoint) return;
    event.preventDefault();
    if (busyPlatform) return;
    setBusyPlatform('google');
    setStatusError(null);
    try {
      const res = await fetch(googleEndpoint, { headers: getApiHeaders() });
      if (!res.ok) {
        setOfflinePass(fallbackPayload);
        setStatusError(t('walletPass.loadError'));
        return;
      }
      const data = (await res.json().catch(() => null)) as {
        walletPassAvailable?: boolean;
        saveUrl?: string | null;
        offlineBoardingPass?: Record<string, unknown>;
        payload?: Record<string, unknown>;
      } | null;
      const safeSaveUrl = data?.walletPassAvailable ? toSafeHttpsUrl(data.saveUrl) : null;
      if (safeSaveUrl) {
        window.open(safeSaveUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      setOfflinePass(normalizeOfflinePass(data?.offlineBoardingPass ?? data?.payload, props));
    } catch {
      setOfflinePass(fallbackPayload);
      setStatusError(t('walletPass.loadError'));
    } finally {
      setBusyPlatform(null);
    }
  };

  const offlineMapsLink = offlinePass
    ? resolveGoogleMapsLink({
        googleMapsUrl: offlinePass.googleMapsUrl,
        latitude: offlinePass.propertyLatitude,
        longitude: offlinePass.propertyLongitude,
        propertyName: offlinePass.propertyName,
        propertyAddress: offlinePass.address,
      })
    : null;

  const googleHref = googleWalletUrl || googleEndpoint || fallbackHref;
  const appleHref = applePassUrl || appleEndpoint || fallbackHref;

  return (
    <div
      data-testid="wallet-stay-pass-card"
      className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3"
    >
      <div>
        <p className="text-sm font-semibold text-text-primary">
          {t('sweep.saveOfflineStayPass')}
        </p>
        <p className="mt-0.5 text-xs text-text-secondary">
          {t('sweep.keepHandyInYourPhoneWallet', { propertyName, bookingCode })}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <a
          href={googleHref}
          onClick={hasLiveEndpoints && !googleWalletUrl ? (e) => void handleGoogleWalletClick(e) : undefined}
          download={!googleWalletUrl && !googleEndpoint ? `stay-pass-${bookingCode}.json` : undefined}
          target={googleWalletUrl ? '_blank' : undefined}
          rel={googleWalletUrl ? 'noopener noreferrer' : undefined}
          data-testid="save-google-wallet-link"
          aria-busy={busyPlatform === 'google'}
          className="inline-flex min-h-[40px] items-center rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
        >
          {busyPlatform === 'google' ? t('walletPass.preparingPass') : t('sweep.addToGoogleWallet')}
        </a>
        <a
          href={appleHref}
          onClick={hasLiveEndpoints && !applePassUrl ? (e) => void handleAppleWalletClick(e) : undefined}
          download={
            applePassUrl
              ? `stay-pass-${bookingCode}.pkpass`
              : !appleEndpoint
                ? `stay-pass-${bookingCode}.json`
                : undefined
          }
          data-testid="save-apple-wallet-link"
          aria-busy={busyPlatform === 'apple'}
          className="inline-flex min-h-[40px] items-center rounded-lg border border-border-strong bg-bg-page px-3.5 py-2 text-xs font-semibold text-text-primary hover:bg-bg-surface"
        >
          {busyPlatform === 'apple' ? t('walletPass.preparingPass') : t('sweep.addToAppleWalletPkpass')}
        </a>
      </div>

      {statusError && (
        <p role="alert" data-testid="wallet-pass-error" className="text-xs text-amber-800">
          {statusError}
        </p>
      )}

      {offlinePass && (
        <div
          data-testid="offline-boarding-pass-card"
          className="rounded-xl border border-border-subtle bg-bg-page p-4 space-y-2 text-xs text-text-primary"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-text-primary">{t('walletPass.offlinePassTitle')}</span>
            <span className="font-mono text-text-secondary">{offlinePass.bookingRef}</span>
          </div>
          {offlinePass.hostBrandName && (
            <p className="text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
              {offlinePass.hostBrandName}
            </p>
          )}
          <p className="text-sm font-semibold text-text-primary">{offlinePass.propertyName}</p>
          <p className="text-text-secondary">
            {t('searchPage.checkIn')}: <strong>{offlinePass.checkinDate}</strong> ·{' '}
            {t('searchPage.checkOut')}: <strong>{offlinePass.checkoutDate}</strong>
          </p>
          {offlinePass.address && <p className="text-text-secondary">{offlinePass.address}</p>}
          {offlinePass.doorCode && (
            <p className="font-mono text-text-primary">
              {t('stayPage.doorCode')}: <strong>{offlinePass.doorCode}</strong>
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {offlineMapsLink?.href && (
              <a
                href={offlineMapsLink.href}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="offline-boarding-pass-maps-link"
                data-maps-precision={offlineMapsLink.precision}
                className="font-semibold text-brand-primary underline underline-offset-2"
              >
                {t('confirmation.openInGoogleMaps')}
              </a>
            )}
            <a
              href={buildOfflineJsonHref(offlinePass)}
              download={`stay-pass-${offlinePass.bookingRef}.json`}
              data-testid="offline-boarding-pass-download-json"
              className="font-semibold text-text-primary underline underline-offset-2"
            >
              {t('walletPass.downloadOfflineJson')}
            </a>
          </div>
          {offlineMapsLink?.precision === 'approx' && (
            <p className="text-[11px] text-text-muted">{t('confirmation.mapsApproxPinNotSet')}</p>
          )}
        </div>
      )}
    </div>
  );
};
