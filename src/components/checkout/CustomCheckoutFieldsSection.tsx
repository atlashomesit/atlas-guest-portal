import React from 'react';
import {
  MAX_CUSTOM_CHECKOUT_FIELD_VALUE_LEN,
  MAX_CUSTOM_CHECKOUT_FIELDS,
  type CustomCheckoutFieldDef,
  type CustomCheckoutFieldValidationCode,
} from '@/api/customCheckoutFields';
import { useTranslation } from '@/hooks/useTranslation';

export interface CustomCheckoutFieldsSectionProps {
  fields: readonly CustomCheckoutFieldDef[];
  values: Record<string, string>;
  errors?: Record<string, CustomCheckoutFieldValidationCode | string>;
  disabled?: boolean;
  idPrefix?: string;
  onChange: (key: string, value: string) => void;
}

/**
 * PAY-1130: Renders up to 3 host-configured custom checkout fields (text, number, dropdown)
 * cleanly at 393px and 1440px on both PayLinkPage and direct checkout (GuestDetailsPage).
 */
export const CustomCheckoutFieldsSection: React.FC<CustomCheckoutFieldsSectionProps> = ({
  fields,
  values,
  errors = {},
  disabled = false,
  idPrefix = 'custom-checkout-field',
  onChange,
}) => {
  const { t } = useTranslation();
  const visibleFields = fields.slice(0, MAX_CUSTOM_CHECKOUT_FIELDS);
  if (visibleFields.length === 0) return null;

  const resolveErrorMessage = (
    field: CustomCheckoutFieldDef,
    code: CustomCheckoutFieldValidationCode | string | undefined,
  ): string | null => {
    if (!code) return null;
    if (code === 'required') return t('customCheckoutFields.requiredError', { label: field.label });
    if (code === 'number') return t('customCheckoutFields.numberError', { label: field.label });
    if (code === 'dropdown') return t('customCheckoutFields.dropdownError', { label: field.label });
    return code;
  };

  return (
    <section
      className="mb-4 rounded-xl border border-stone-200 bg-white p-4 text-sm text-stone-800"
      data-testid="custom-checkout-fields-section"
      aria-label={t('customCheckoutFields.heading')}
    >
      <div className="mb-3">
        <h2 className="text-sm font-semibold text-stone-900">{t('customCheckoutFields.heading')}</h2>
        <p className="mt-0.5 text-xs text-stone-600">{t('customCheckoutFields.subheading')}</p>
      </div>

      <div className="space-y-3">
        {visibleFields.map((field) => {
          const inputId = `${idPrefix}-${field.key}`;
          const errorId = `${inputId}-error`;
          const val = values[field.key] ?? '';
          const errorMessage = resolveErrorMessage(field, errors[field.key]);

          return (
            <div key={field.key} className="min-w-0">
              <label
                htmlFor={inputId}
                className="mb-1 block text-xs font-medium text-stone-800"
              >
                <span>{field.label}</span>
                {field.required && (
                  <span aria-hidden="true" className="ml-1 text-red-700">
                    *
                  </span>
                )}
              </label>

              {field.fieldType === 'dropdown' ? (
                <select
                  id={inputId}
                  value={val}
                  disabled={disabled}
                  aria-required={field.required || undefined}
                  aria-invalid={Boolean(errorMessage) || undefined}
                  aria-describedby={errorMessage ? errorId : undefined}
                  onChange={(e) => onChange(field.key, e.target.value)}
                  className="min-h-[44px] w-full min-w-0 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-stone-900 focus:border-emerald-600 focus:outline-none disabled:opacity-60"
                  data-testid={`custom-field-input-${field.key}`}
                >
                  <option value="">{t('customCheckoutFields.selectOption')}</option>
                  {(field.options ?? []).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={inputId}
                  type="text"
                  inputMode={field.fieldType === 'number' ? 'decimal' : 'text'}
                  maxLength={MAX_CUSTOM_CHECKOUT_FIELD_VALUE_LEN}
                  value={val}
                  disabled={disabled}
                  aria-required={field.required || undefined}
                  aria-invalid={Boolean(errorMessage) || undefined}
                  aria-describedby={errorMessage ? errorId : undefined}
                  onChange={(e) => onChange(field.key, e.target.value)}
                  className="min-h-[44px] w-full min-w-0 rounded-lg border border-stone-300 bg-white px-3 py-2 text-base text-stone-900 focus:border-emerald-600 focus:outline-none disabled:opacity-60"
                  data-testid={`custom-field-input-${field.key}`}
                />
              )}

              {errorMessage && (
                <p
                  id={errorId}
                  role="alert"
                  className="mt-1 text-xs font-medium text-red-700"
                  data-testid={`custom-field-error-${field.key}`}
                >
                  {errorMessage}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default CustomCheckoutFieldsSection;
