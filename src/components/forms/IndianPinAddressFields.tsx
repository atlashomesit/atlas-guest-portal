import React, { useState } from 'react';
import { useTranslation } from '@/hooks/useTranslation';
import {
  CANONICAL_INDIAN_STATES,
  lookupIndianPinCode,
  normalizeIndianPinInput,
} from '@/utils/indianPinCodeLookup';

export interface IndianPinAddressFieldsProps {
  pinCode: string;
  city: string;
  state: string;
  onPinCodeChange: (pin: string) => void;
  onCityChange: (city: string) => void;
  onStateChange: (state: string) => void;
  idPrefix: string;
  testIdPrefix: string;
}

/**
 * GUEST-179 (CHK-GUEST-074): Mobile-first Indian PIN code + City + Canonical State fieldset.
 * Auto-populates city and canonical Indian state on 6-digit PIN entry from offline India Post
 * prefix data without ever blocking manual edits to city or state.
 */
export const IndianPinAddressFields: React.FC<IndianPinAddressFieldsProps> = ({
  pinCode,
  city,
  state,
  onPinCodeChange,
  onCityChange,
  onStateChange,
  idPrefix,
  testIdPrefix,
}) => {
  const { t } = useTranslation();
  const [autoFillInfo, setAutoFillInfo] = useState<{ city: string; state: string } | null>(null);

  const handlePinChange = (raw: string) => {
    const normalized = normalizeIndianPinInput(raw);
    onPinCodeChange(normalized);
    if (normalized.length === 6) {
      const match = lookupIndianPinCode(normalized);
      if (match) {
        onCityChange(match.city);
        onStateChange(match.state);
        setAutoFillInfo({ city: match.city, state: match.state });
      } else {
        setAutoFillInfo(null);
      }
    } else {
      setAutoFillInfo(null);
    }
  };

  const hasCustomState =
    Boolean(state.trim()) &&
    !(CANONICAL_INDIAN_STATES as readonly string[]).includes(state);

  return (
    <div
      data-testid={`${testIdPrefix}-pin-address-section`}
      className="rounded-2xl border border-border-subtle bg-bg-surface p-4 space-y-3"
    >
      <div className="text-sm font-semibold text-text-primary">
        {t('guestWaveFeatures.billingAddressOptional')}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div>
          <label
            htmlFor={`${idPrefix}-pin`}
            className="block text-xs font-medium text-text-secondary mb-1"
          >
            {t('guestWaveFeatures.pinCodeLabel')}
          </label>
          <input
            id={`${idPrefix}-pin`}
            data-testid={`${testIdPrefix}-pin-input`}
            type="text"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={6}
            value={pinCode}
            onChange={(e) => handlePinChange(e.target.value)}
            placeholder={t('guestWaveFeatures.pinCodePlaceholder')}
            className="min-h-[44px] w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-base md:text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
        </div>
        <div>
          <label
            htmlFor={`${idPrefix}-city`}
            className="block text-xs font-medium text-text-secondary mb-1"
          >
            {t('guestWaveFeatures.cityLabel')}
          </label>
          <input
            id={`${idPrefix}-city`}
            data-testid={`${testIdPrefix}-city-input`}
            type="text"
            autoComplete="address-level2"
            maxLength={80}
            value={city}
            onChange={(e) => onCityChange(e.target.value)}
            placeholder={t('guestWaveFeatures.cityPlaceholder')}
            className="min-h-[44px] w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-base md:text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          />
        </div>
        <div>
          <label
            htmlFor={`${idPrefix}-state`}
            className="block text-xs font-medium text-text-secondary mb-1"
          >
            {t('guestWaveFeatures.stateLabel')}
          </label>
          <select
            id={`${idPrefix}-state`}
            data-testid={`${testIdPrefix}-state-select`}
            autoComplete="address-level1"
            value={state}
            onChange={(e) => onStateChange(e.target.value)}
            className="min-h-[44px] w-full rounded-lg border border-border-subtle bg-white px-3 py-2 text-base md:text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
          >
            <option value="">{t('guestWaveFeatures.selectStatePlaceholder')}</option>
            {hasCustomState && <option value={state}>{state}</option>}
            {CANONICAL_INDIAN_STATES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
        </div>
      </div>
      {autoFillInfo && (
        <p
          role="status"
          data-testid={`${testIdPrefix}-pin-autofill-hint`}
          className="text-xs text-emerald-700"
        >
          {t('guestWaveFeatures.pinAutoFilledHint', {
            city: autoFillInfo.city,
            state: autoFillInfo.state,
          })}
        </p>
      )}
    </div>
  );
};
