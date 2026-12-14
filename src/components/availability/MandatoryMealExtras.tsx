import React from 'react';
import { formatCurrency } from '@/utils/formatting';
import { useTranslation } from '@/hooks/useTranslation';

export interface MandatoryMealExtra {
  id: string | number;
  name: string;
  isMandatoryPerGuest: boolean;
  adultPriceInr: number;
  childPriceInr: number;
  /** When true (default), multiplied by stay nights (or chosenNights if provided). */
  appliesPerNight?: boolean;
  chosenNights?: number;
}

export interface MandatoryMealLineItem {
  id: string | number;
  name: string;
  adults: number;
  children: number;
  nightsMultiplier: number;
  adultSubtotalInr: number;
  childSubtotalInr: number;
  totalInr: number;
}

export interface MandatoryMealCalculation {
  items: MandatoryMealLineItem[];
  totalInr: number;
  kitchenHeadcount: {
    adults: number;
    children: number;
    totalGuests: number;
  };
}

export function calculateMandatoryMealExtrasTotal(
  extras: MandatoryMealExtra[] | null | undefined,
  params: { adults: number; children?: number; nights: number },
): MandatoryMealCalculation {
  const adults = Math.max(0, Math.floor(params.adults || 0));
  const children = Math.max(0, Math.floor(params.children || 0));
  const stayNights = Math.max(1, Math.floor(params.nights || 1));

  const mandatory = (extras ?? []).filter((e) => e.isMandatoryPerGuest);
  if (mandatory.length === 0) {
    return {
      items: [],
      totalInr: 0,
      kitchenHeadcount: { adults: 0, children: 0, totalGuests: 0 },
    };
  }

  const items: MandatoryMealLineItem[] = mandatory.map((extra) => {
    const perNight = extra.appliesPerNight !== false;
    const nightsMultiplier = perNight
      ? Math.max(1, Math.floor(extra.chosenNights ?? stayNights))
      : 1;
    const adultSubtotalInr = Math.round(adults * Math.max(0, extra.adultPriceInr) * nightsMultiplier);
    const childSubtotalInr = Math.round(children * Math.max(0, extra.childPriceInr) * nightsMultiplier);
    return {
      id: extra.id,
      name: extra.name,
      adults,
      children,
      nightsMultiplier,
      adultSubtotalInr,
      childSubtotalInr,
      totalInr: adultSubtotalInr + childSubtotalInr,
    };
  });

  const totalInr = items.reduce((sum, item) => sum + item.totalInr, 0);

  return {
    items,
    totalInr,
    kitchenHeadcount: {
      adults,
      children,
      totalGuests: adults + children,
    },
  };
}

export interface MandatoryMealExtrasSummaryProps {
  calculation: MandatoryMealCalculation;
}

export const MandatoryMealExtrasSummary: React.FC<MandatoryMealExtrasSummaryProps> = ({
  calculation,
}) => {
  const { t } = useTranslation();
  if (calculation.items.length === 0) return null;

  return (
    <div
      className="rounded-lg border border-amber-200/80 bg-amber-50/60 px-3 py-2 space-y-1.5 text-xs"
      data-testid="mandatory-meal-extras-summary"
    >
      <div className="font-semibold text-amber-950">{t('sweep.mandatoryMealExtrasIncludedInTotal')}</div>
      {calculation.items.map((item) => (
        <div
          key={item.id}
          className="flex items-start justify-between gap-2 text-amber-900"
          data-testid={`mandatory-meal-line-${item.id}`}
        >
          <span>
            {item.name} ({item.adults} {t('sweep.adult')}{item.adults === 1 ? '' : 's'}
            {item.children > 0
              ? `, ${item.children} child${item.children === 1 ? '' : 'ren'}`
              : ''}
            {item.nightsMultiplier > 1 ? ` × ${item.nightsMultiplier} nights` : ''})
          </span>
          <span className="font-semibold shrink-0">
            {formatCurrency(item.totalInr, { maximumFractionDigits: 0 })}
          </span>
        </div>
      ))}
    </div>
  );
};

export default MandatoryMealExtrasSummary;
