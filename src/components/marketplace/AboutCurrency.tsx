import { useEffect, useState } from 'react';
import { buildApiUrl } from '@/api/client';
import { useTranslation } from '@/i18n';

/** MKT-106: "about" prices in another currency. Guests always see and pay the rupee price. */
export type AboutCode = 'USD' | 'EUR' | 'GBP';

interface Rates {
  asOf: string;
  usd: number;
  eur: number;
  gbp: number;
}

export interface About {
  code: AboutCode;
  perRupee: number;
}

const STORAGE_KEY = 'atlas.aboutCurrency';
const CODES: AboutCode[] = ['USD', 'EUR', 'GBP'];

const readStored = (): AboutCode | '' => {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return CODES.find((c) => c === stored) ?? '';
  } catch {
    return '';
  }
};

export function useAboutCurrency() {
  const [rates, setRates] = useState<Rates | null>(null);
  const [code, setCode] = useState<AboutCode | ''>(readStored);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(buildApiUrl('/marketplace/fx-rates'), { signal: ctrl.signal })
      .then(async (res) => (res.status === 200 ? ((await res.json()) as Rates) : null))
      .then((data) => {
        if (data && data.usd > 0 && data.eur > 0 && data.gbp > 0) setRates(data);
      })
      .catch(() => {
        // no rates: rupee prices only
      });
    return () => ctrl.abort();
  }, []);

  const choose = (next: AboutCode | '') => {
    setCode(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // private mode: the choice lasts for this visit
    }
  };

  const perRupee = rates && code ? rates[code.toLowerCase() as 'usd' | 'eur' | 'gbp'] : 0;
  const about: About | null = code && perRupee > 0 ? { code, perRupee } : null;
  return { available: rates !== null, code, choose, about };
}

export function AboutCurrencySelect({ code, onChange }: { code: AboutCode | ''; onChange: (c: AboutCode | '') => void }) {
  const { t } = useTranslation();
  return (
    <label className="flex min-h-[44px] flex-wrap items-center gap-2 text-xs font-medium text-text-primary">
      {t('marketplace.aboutCurrencyLabel')}
      <select
        value={code}
        onChange={(e) => onChange(e.target.value as AboutCode | '')}
        data-testid="marketplace-about-currency"
        className="min-h-[44px] rounded-lg border border-border-subtle bg-bg-surface px-2 text-sm"
      >
        <option value="">INR</option>
        {CODES.map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AboutPrice({ inr, about }: { inr: number; about: About | null | undefined }) {
  const { t, intlLocale } = useTranslation();
  if (!about || !(inr > 0)) return null;
  const amount = new Intl.NumberFormat(intlLocale, {
    style: 'currency',
    currency: about.code,
    maximumFractionDigits: 0,
  }).format(inr * about.perRupee);
  return (
    <p className="text-xs text-text-muted" data-testid="marketplace-card-about-price">
      {t('marketplace.aboutPrice', { amount })}
    </p>
  );
}
