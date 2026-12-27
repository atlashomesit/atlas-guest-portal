import { useEffect, useState } from 'react';
import { mayShowStruckPrice } from "@/tenant/struckPrice";
import { useParams } from 'react-router-dom';
import SEO from '../components/SEO';
import { buildApiUrl, getApiHeaders } from '../api/client';
import { toSafeRedirectUrl } from '../utils/safeUrl';
import { useTranslation } from '@/hooks/useTranslation';
import { useRegisterGuestStayMeta } from '@/contexts/GuestStayContext';
import { guestErrorText, serverReason } from '@/utils/serverReason';

interface StayExtensionOfferDto {
  bookingId: number;
  guestName?: string | null;
  propertyName?: string | null;
  listingName?: string | null;
  side: 'before' | 'after' | string;
  extraNightDate: string;
  newCheckInDate: string;
  newCheckOutDate: string;
  standardRateInr: number;
  discountedRateInr: number;
  gstAmountInr: number;
  totalOfferInr: number;
  discountPercent: number;
  savingsInr: number;
  available: boolean;
}

interface StayExtensionAcceptDto {
  accepted: boolean;
  bookingId: number;
  newCheckInDate: string;
  newCheckOutDate: string;
  newTotalAmountInr: number;
  payUrl?: string | null;
}

function formatInr(value: number): string {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value);
  } catch {
    return `₹${value}`;
  }
}

function formatStayDate(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim());
  if (!m) return value;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  if (Number.isNaN(dt.getTime())) return value;
  try {
    return new Intl.DateTimeFormat('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(dt);
  } catch {
    return value;
  }
}

export default function StayExtensionPage() {
  const { t } = useTranslation();
  const { token = '' } = useParams<{ token: string }>();
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [offer, setOffer] = useState<StayExtensionOfferDto | null>(null);
  useRegisterGuestStayMeta(
    offer
      ? { hostBrandName: offer.propertyName?.trim() || offer.listingName?.trim() || null }
      : null,
  );
  const [confirmed, setConfirmed] = useState<StayExtensionAcceptDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!token.trim()) {
      setError(t('r5.stayExtension.linkInvalid'));
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    fetch(buildApiUrl(`/api/public/stay-extension/${encodeURIComponent(token)}`), {
      headers: getApiHeaders(),
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(serverReason(await res.json().catch(() => null)) ?? 'This stay extension offer is invalid or has expired.');
        }
        return res.json() as Promise<StayExtensionOfferDto>;
      })
      .then((data) => {
        if (!active) return;
        setOffer(data);
        if (!data.available) {
          setError(t('r5.stayExtension.nightUnavailable'));
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(guestErrorText(err, t('r5.stayExtension.loadFailed')));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleAccept = async () => {
    setAccepting(true);
    setError(null);
    try {
      const res = await fetch(buildApiUrl(`/api/public/stay-extension/${encodeURIComponent(token)}/accept`), {
        method: 'POST',
        headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
      });
      if (!res.ok) {
        throw new Error(
          serverReason(await res.json().catch(() => null)) ?? 'Sorry, we could not extend your stay. This night may no longer be available.',
        );
      }
      const data = (await res.json()) as StayExtensionAcceptDto;
      setConfirmed(data);
    } catch (err: unknown) {
      setError(guestErrorText(err, t('r5.stayExtension.confirmFailed')));
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-page">
      <main className="mx-auto max-w-lg px-4 py-8" data-testid="stay-extension-page">
        <SEO title={t('stayExtension.seoTitle')} description={t('stayExtension.seoDescription')} robots="noindex, nofollow" />
        <h1 className="text-xl font-semibold text-stone-900">{t('stayExtension.heading')}</h1>

        {loading && (
          <p role="status" className="mt-4 text-sm text-stone-600">
            {t('stayExtension.checkingAvailability')}
          </p>
        )}

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
            {error}
          </div>
        )}

        {!loading && offer && !confirmed && (
          <section className="mt-4 space-y-4 rounded-xl border border-stone-200 bg-white p-5">
            <div>
              <p className="text-base font-semibold text-stone-900">
                {[offer.propertyName, offer.listingName].filter(Boolean).join(' · ')}
              </p>
              <p className="mt-1 text-sm text-stone-600">
                {t('stayExtension.extraNightLabel')} <strong>{formatStayDate(offer.extraNightDate)}</strong> ({offer.side === 'before' ? t('stayExtension.arriveEarlier') : t('stayExtension.stayExtraNight')})
              </p>
              <p className="mt-0.5 text-xs text-stone-600">
                {t('stayExtension.updatedStayDates', {
                  checkIn: formatStayDate(offer.newCheckInDate),
                  checkOut: formatStayDate(offer.newCheckOutDate),
                  bookingId: offer.bookingId,
                })}
              </p>
            </div>

            <div className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-950">
              <div className="flex items-center justify-between">
                <span>{t('stayExtension.standardRate')}</span>
                <span className={mayShowStruckPrice() ? "line-through text-stone-500" : "text-stone-500"}>{formatInr(offer.standardRateInr)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between font-medium" data-testid="stay-extension-savings">
                <span>{t('stayExtension.specialGuestDiscount', { percent: offer.discountPercent })}</span>
                <span className="text-emerald-700">- {formatInr(offer.savingsInr)}</span>
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-emerald-200 pt-2 text-base font-bold" data-testid="stay-extension-total">
                <span>{t('stayExtension.totalForExtraNight')}</span>
                <span>{formatInr(offer.totalOfferInr)}</span>
              </div>
              {offer.gstAmountInr > 0 && (
                <div className="mt-1 flex items-center justify-between text-xs text-stone-700" data-testid="stay-extension-gst">
                  <span>{t('guestWaveFeatures.includesGst')}</span>
                  <span>{formatInr(offer.gstAmountInr)}</span>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={accepting || !offer.available}
              onClick={() => void handleAccept()}
              className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 py-3 text-base font-semibold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {accepting
                ? t('stayExtension.extendingStay')
                : t('stayExtension.extendStayFor', { amount: formatInr(offer.totalOfferInr) })}
            </button>
          </section>
        )}

        {confirmed && (
          <div
            role="status"
            data-testid="stay-extension-confirmed"
            className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950"
          >
            <p className="text-base font-semibold">{t('stayExtension.extendedSuccess')}</p>
            <p className="mt-1 text-xs text-emerald-900">
              {t('stayExtension.confirmedDates', {
                bookingId: confirmed.bookingId,
                checkIn: formatStayDate(confirmed.newCheckInDate),
                checkOut: formatStayDate(confirmed.newCheckOutDate),
              })}
            </p>
            {toSafeRedirectUrl(confirmed.payUrl) && (
              <a
                href={toSafeRedirectUrl(confirmed.payUrl)!}
                className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
              >
                {t('stayExtension.completePaymentNow')}
              </a>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
