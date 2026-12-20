import React, { useState } from 'react';
import { buildApiUrl, getApiHeaders } from '../../api/client';
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText } from '@/utils/serverReason';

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
  effectiveNightlyRate?: number;
  visibilityMode?: string;
  isPrivatePromoUnlocked?: boolean;
  allowMixedRateBlendedStay?: boolean;
  blendedNights?: BlendedNightLine[] | null;
}

interface PrivatePromoAndBlendedStayCardProps {
  listingId: number;
  checkinDate?: string;
  blendedNights?: BlendedNightLine[];
  tenantSlug?: string | null;
  existingPublicPlanIds?: number[];
  initialCode?: string;
  onUnlockedOffer?: (offers: PublicRatePlanOffer[]) => void;
  onUnlockedCode?: (code: string, offers: PublicRatePlanOffer[]) => void;
}

export const PrivatePromoAndBlendedStayCard: React.FC<PrivatePromoAndBlendedStayCardProps> = ({
  listingId,
  checkinDate,
  blendedNights,
  tenantSlug,
  existingPublicPlanIds,
  initialCode = '',
  onUnlockedOffer,
  onUnlockedCode,
}) => {
  const { t } = useTranslation();
  const [code, setCode] = useState(initialCode);
  const [loading, setLoading] = useState(false);
  const [unlocked, setUnlocked] = useState<PublicRatePlanOffer[]>([]);
  const [status, setStatus] = useState<string | null>(null);

  const handleUnlock = async (e?: React.SyntheticEvent) => {
    e?.preventDefault();
    e?.stopPropagation();
    const trimmed = code.trim();
    if (!trimmed) return;
    setLoading(true);
    setStatus(null);
    try {
      const params = new URLSearchParams({ promoCode: trimmed });
      if (checkinDate) params.set('checkinDate', checkinDate);
      // MRP-111: Also pass rateCode (and checkIn) for ListingRatePlansController.ListPublic.
      params.set('rateCode', trimmed);
      if (checkinDate) params.set('checkIn', checkinDate);
      const res = await fetch(
        buildApiUrl(`/api/listings/${listingId}/rate-plans/public?${params.toString()}`),
        { headers: getApiHeaders(tenantSlug) },
      );
      if (!res.ok) throw new Error('Could not check voucher code.');
      const rawOffers = await res.json();
      const offers: PublicRatePlanOffer[] = Array.isArray(rawOffers) ? rawOffers : [];
      const existingSet =
        Array.isArray(existingPublicPlanIds) && existingPublicPlanIds.length > 0
          ? new Set(existingPublicPlanIds)
          : null;
      const privateOnes = offers.filter(
        (o) =>
          Boolean(o.isPrivatePromoUnlocked) ||
          o.visibilityMode?.toLowerCase() === 'privatepromo' ||
          (existingSet !== null && !existingSet.has(o.id)),
      );
      setUnlocked(privateOnes);
      if (privateOnes.length > 0) {
        setStatus(`Unlocked ${privateOnes.length} private offer(s).`);
        onUnlockedOffer?.(privateOnes);
        onUnlockedCode?.(trimmed, privateOnes);
      } else {
        setStatus('No private offer matched that code.');
      }
    } catch (err) {
      setStatus(guestErrorText(err, 'Unable to apply code.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3.5 space-y-3" data-testid="private-promo-blended-card">
      <div className="flex flex-col gap-2">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              void handleUnlock(e);
            }
          }}
          placeholder={t('sweep.haveAPrivateOfferCode')}
          aria-label={t('sweep.privateOfferVoucherCode')}
          className="min-h-[44px] w-full min-w-0 rounded-lg border border-slate-300 px-3.5 text-base md:text-sm"
        />
        <button
          type="button"
          onClick={(e) => void handleUnlock(e)}
          disabled={loading}
          className="min-h-[44px] w-full rounded-lg bg-slate-900 px-4 text-sm font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
        >
          {loading ? 'Checking...' : 'Unlock Offer'}
        </button>
      </div>

      {status && <p className="text-xs text-slate-600">{status}</p>}

      {unlocked.length > 0 && (
        <div className="space-y-1.5" data-testid="unlocked-private-offers">
          {unlocked.map((o) => {
            const displayRate = o.effectiveNightlyRate ?? o.baseNightlyRate ?? 0;
            return (
              <div key={o.id} className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
                <span className="min-w-0 truncate font-semibold text-emerald-900">{o.name}</span>
                <span className="shrink-0 font-bold tabular-nums text-emerald-900">₹{Math.round(displayRate).toLocaleString('en-IN')} / night</span>
              </div>
            );
          })}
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
              <span className="font-semibold tabular-nums">₹{Math.round(n.rate).toLocaleString('en-IN')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
