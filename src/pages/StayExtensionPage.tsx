import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import SEO from '../components/SEO';
import { buildApiUrl, getApiHeaders } from '../api/client';
import { toSafeRedirectUrl } from '../utils/safeUrl';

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
  const { token = '' } = useParams<{ token: string }>();
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [offer, setOffer] = useState<StayExtensionOfferDto | null>(null);
  const [confirmed, setConfirmed] = useState<StayExtensionAcceptDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (!token.trim()) {
      setError('This stay extension offer link is invalid.');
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
          const body = await res.json().catch(() => ({}));
          throw new Error(
            typeof body?.message === 'string'
              ? body.message
              : 'This stay extension offer is invalid or has expired.',
          );
        }
        return res.json() as Promise<StayExtensionOfferDto>;
      })
      .then((data) => {
        if (!active) return;
        setOffer(data);
        if (!data.available) {
          setError('Sorry, this extra night is no longer available.');
        }
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load your stay extension offer.');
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
        const body = await res.json().catch(() => ({}));
        throw new Error(
          typeof body?.message === 'string'
            ? body.message
            : 'Sorry, we could not extend your stay. This night may no longer be available.',
        );
      }
      const data = (await res.json()) as StayExtensionAcceptDto;
      setConfirmed(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to confirm your stay extension.');
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-page">
      <main className="mx-auto max-w-lg px-4 py-8" data-testid="stay-extension-page">
        <SEO title="Extend your stay" description="Add an extra night at a special guest rate." robots="noindex, nofollow" />
        <h1 className="text-xl font-semibold text-stone-900">Extend your stay by 1 night</h1>

        {loading && (
          <p role="status" className="mt-4 text-sm text-stone-600">
            Checking live room availability…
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
                Extra night: <strong>{formatStayDate(offer.extraNightDate)}</strong> ({offer.side === 'before' ? 'arrive 1 night earlier' : 'stay 1 extra night'})
              </p>
              <p className="mt-0.5 text-xs text-stone-600">
                Updated stay dates: {formatStayDate(offer.newCheckInDate)} to {formatStayDate(offer.newCheckOutDate)} · Booking #{offer.bookingId}
              </p>
            </div>

            <div className="rounded-lg bg-emerald-50 p-4 text-sm text-emerald-950">
              <div className="flex items-center justify-between">
                <span>Standard rate</span>
                <span className="line-through text-stone-500">{formatInr(offer.standardRateInr)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between font-medium" data-testid="stay-extension-savings">
                <span>Special guest discount ({offer.discountPercent}%)</span>
                <span className="text-emerald-700">- {formatInr(offer.savingsInr)}</span>
              </div>
              <div className="mt-1 flex items-center justify-between text-xs text-stone-700">
                <span>Room rate + GST</span>
                <span>
                  {formatInr(offer.discountedRateInr)} + {formatInr(offer.gstAmountInr)} GST
                </span>
              </div>
              <div className="mt-2 flex items-center justify-between border-t border-emerald-200 pt-2 text-base font-bold" data-testid="stay-extension-total">
                <span>Total for extra night</span>
                <span>{formatInr(offer.totalOfferInr)}</span>
              </div>
            </div>

            <button
              type="button"
              disabled={accepting || !offer.available}
              onClick={() => void handleAccept()}
              className="min-h-[44px] w-full rounded-lg bg-emerald-700 px-4 py-3 text-base font-semibold text-white hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 disabled:opacity-60"
            >
              {accepting ? 'Extending your stay…' : `Extend my stay for ${formatInr(offer.totalOfferInr)}`}
            </button>
          </section>
        )}

        {confirmed && (
          <div
            role="status"
            data-testid="stay-extension-confirmed"
            className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-sm text-emerald-950"
          >
            <p className="text-base font-semibold">Your stay has been extended!</p>
            <p className="mt-1 text-xs text-emerald-900">
              Booking #{confirmed.bookingId} is now confirmed for {formatStayDate(confirmed.newCheckInDate)} to {formatStayDate(confirmed.newCheckOutDate)}.
            </p>
            {toSafeRedirectUrl(confirmed.payUrl) && (
              <a
                href={toSafeRedirectUrl(confirmed.payUrl)!}
                className="mt-3 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white no-underline hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2"
              >
                Complete payment now
              </a>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
