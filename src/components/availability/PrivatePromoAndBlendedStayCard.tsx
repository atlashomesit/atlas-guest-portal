import React, { useState } from 'react';
import { buildApiUrl, getApiHeaders } from '../../api/client';
import { useTranslation } from '@/hooks/useTranslation';

export interface BlendedNightLine {
  date: string;
  rate: number;
  sourcePlanName: string;
  isPromoNight: boolean;
}

export interface PublicRatePlanOffer {
  id: number;
  name: string;
  baseNightlyRate: number;
  visibilityMode: string;
  isPrivatePromoUnlocked: boolean;
  allowMixedRateBlendedStay: boolean;
}

interface PrivatePromoAndBlendedStayCardProps {
  listingId: number;
  checkinDate?: string;
  blendedNights?: BlendedNightLine[];
  onUnlockedOffer?: (offers: PublicRatePlanOffer[]) => void;
}

export const PrivatePromoAndBlendedStayCard: React.FC<PrivatePromoAndBlendedStayCardProps> = ({
  listingId,
  checkinDate,
  blendedNights,
  onUnlockedOffer,
}) => {
  const { t } = useTranslation();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [unlocked, setUnlocked] = useState<PublicRatePlanOffer[]>([]);
  const [status, setStatus] = useState<string | null>(null);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    setLoading(true);
    setStatus(null);
    try {
      const params = new URLSearchParams({ promoCode: code.trim() });
      if (checkinDate) params.set('checkinDate', checkinDate);
      const res = await fetch(
        buildApiUrl(`/api/listings/${listingId}/rate-plans/public?${params.toString()}`),
        { headers: getApiHeaders() },
      );
      if (!res.ok) throw new Error('Could not check voucher code.');
      const offers: PublicRatePlanOffer[] = await res.json();
      const privateOnes = offers.filter((o) => o.isPrivatePromoUnlocked);
      setUnlocked(privateOnes);
      if (privateOnes.length > 0) {
        setStatus(`Unlocked ${privateOnes.length} private offer(s).`);
        onUnlockedOffer?.(privateOnes);
      } else {
        setStatus('No private offer matched that code.');
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Unable to apply code.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3" data-testid="private-promo-blended-card">
      <form onSubmit={handleUnlock} className="flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder={t('sweep.haveAPrivateOfferCode')}
          aria-label={t('sweep.privateOfferVoucherCode')}
          className="min-h-[44px] flex-1 rounded-lg border border-slate-300 px-3 text-sm"
        />
        <button
          type="submit"
          disabled={loading}
          className="min-h-[44px] rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? 'Checking...' : 'Unlock Offer'}
        </button>
      </form>

      {status && <p className="text-xs text-slate-600">{status}</p>}

      {unlocked.length > 0 && (
        <div className="space-y-1.5" data-testid="unlocked-private-offers">
          {unlocked.map((o) => (
            <div key={o.id} className="flex items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
              <span className="font-semibold text-emerald-900">{o.name}</span>
              <span className="font-bold text-emerald-900">₹{Math.round(o.baseNightlyRate).toLocaleString('en-IN')}/night</span>
            </div>
          ))}
        </div>
      )}

      {blendedNights && blendedNights.length > 0 && (
        <div className="space-y-1.5 border-t border-slate-100 pt-2.5" data-testid="blended-nightly-breakdown">
          <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t('sweep.nightlyRateBreakdown')}</div>
          {blendedNights.map((n) => (
            <div key={n.date} className="flex items-center justify-between text-xs text-slate-700">
              <span>
                {n.date}{' '}
                <span className={n.isPromoNight ? 'rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700 font-medium' : 'text-slate-500'}>
                  {n.sourcePlanName}
                </span>
              </span>
              <span className="font-semibold">₹{Math.round(n.rate).toLocaleString('en-IN')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
