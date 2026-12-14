import React from "react";
import { useTranslation } from '@/hooks/useTranslation';
import { translate } from '@/i18n/i18n';

export interface SafetyDisclosures {
  smokeAlarm?: boolean | null;
  coAlarm?: boolean | null;
  fireExtinguisher?: boolean | null;
  firstAidKit?: boolean | null;
  exteriorSecurityCamera?: boolean | null;
  exteriorSecurityCameraNote?: string | null;
}

export interface PropertySafetyAndLanguagesProps {
  spokenLanguages?: string[] | null;
  safetyDisclosures?: SafetyDisclosures | null;
}

const LANGUAGE_LABELS: Record<string, string> = {
  en: "English",
  hi: "Hindi",
  ta: "Tamil",
  te: "Telugu",
  kn: "Kannada",
  mr: "Marathi",
  ml: "Malayalam",
  bn: "Bengali",
  gu: "Gujarati",
  pa: "Punjabi",
};

const SAFETY_ITEMS: { key: keyof Omit<SafetyDisclosures, "exteriorSecurityCameraNote">; label: string }[] = [
  { key: "smokeAlarm", get label() { return translate('marketplace.smokeAlarm'); } },
  { key: "coAlarm", get label() { return translate('sweep.carbonMonoxideAlarm'); } },
  { key: "fireExtinguisher", get label() { return translate('marketplace.fireExtinguisher'); } },
  { key: "firstAidKit", get label() { return translate('marketplace.firstAidKit'); } },
  { key: "exteriorSecurityCamera", get label() { return translate('sweep.exteriorSecurityCameraOnProperty'); } },
];

export const PropertySafetyAndLanguages: React.FC<PropertySafetyAndLanguagesProps> = ({
  spokenLanguages,
  safetyDisclosures,
}) => {
  const { t } = useTranslation();
  const langs = Array.isArray(spokenLanguages)
    ? spokenLanguages.map((l) => l.trim()).filter(Boolean)
    : [];

  const hasSafety =
    safetyDisclosures != null &&
    SAFETY_ITEMS.some((item) => safetyDisclosures[item.key] !== undefined && safetyDisclosures[item.key] !== null);

  if (langs.length === 0 && !hasSafety) {
    return null;
  }

  return (
    <div className="space-y-6">
      {langs.length > 0 && (
        <section
          className="pp-section"
          aria-label={t('sweep.languagesSpoken')}
          data-testid="property-spoken-languages"
        >
          <div className="pp-section-head">
            <h2>{t('sweep.languagesSpokenByHostStaff')}</h2>
          </div>
          <div className="flex flex-wrap gap-2">
            {langs.map((code) => (
              <span
                key={code}
                className="rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1 text-xs font-medium text-neutral-800"
              >
                {LANGUAGE_LABELS[code.toLowerCase()] ?? code}
              </span>
            ))}
          </div>
        </section>
      )}

      {hasSafety && safetyDisclosures && (
        <section
          className="pp-section"
          aria-label={t('sweep.safetyAndProperty')}
          data-testid="property-safety-disclosures"
        >
          <div className="pp-section-head">
            <h2>{t('sweep.safetyProperty')}</h2>
          </div>
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {SAFETY_ITEMS.map(({ key, label }) => {
              const val = safetyDisclosures[key];
              const statusText =
                val === true ? "Disclosed" : val === false ? "Not available" : "Not reported";
              const statusColor =
                val === true
                  ? "text-emerald-700"
                  : val === false
                  ? "text-neutral-500"
                  : "text-amber-700";

              return (
                <li
                  key={key}
                  className="flex items-center justify-between rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-sm"
                >
                  <span className="text-neutral-900">{label}</span>
                  <span className={`text-xs font-semibold ${statusColor}`}>{statusText}</span>
                </li>
              );
            })}
          </ul>
          {safetyDisclosures.exteriorSecurityCamera && safetyDisclosures.exteriorSecurityCameraNote && (
            <p className="mt-2 text-xs text-neutral-600">{t('sweep.cameraNote', { exteriorSecurityCameraNote: safetyDisclosures.exteriorSecurityCameraNote })}</p>
          )}
        </section>
      )}
    </div>
  );
};

export default PropertySafetyAndLanguages;
