import React from 'react';
import { useTranslation } from '@/hooks/useTranslation';

export interface RatePlanBadgesWave9Props {
  isRecommended?: boolean;
  isTaxInclusive?: boolean;
}

export const RatePlanBadgesWave9: React.FC<RatePlanBadgesWave9Props> = ({
  isRecommended = false,
  isTaxInclusive = false,
}) => {
  const { t } = useTranslation();
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5" data-testid="rate-plan-badges-wave9">
      {isRecommended && (
        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
          {t('guestWaveFeatures.recommended')}
        </span>
      )}
      {/* GST is never added on top, so there is no "+ GST" state. */}
      {isTaxInclusive && (
        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-700">
          {t('guestWaveFeatures.includesGst')}
        </span>
      )}
    </span>
  );
};

export default RatePlanBadgesWave9;
