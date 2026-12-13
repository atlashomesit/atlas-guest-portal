// Custom hook for i18n translation in components
import { useCallback, useEffect, useState } from 'react';
import {
  translate,
  getCurrentLanguage,
  setLanguage,
  Language,
  TranslationParams,
  getAvailableLanguages,
  getLanguageName,
  getIntlLocale,
  formatLocaleDate,
  formatLocaleNumber,
  formatLocaleCurrency,
} from '@/i18n/i18n';

/**
 * Hook to use translations in components
 * Returns translate function and current language
 * Forces re-render when language changes via the global listener
 */
export function useTranslation() {
  const [language, setLanguageState] = useState<Language>(getCurrentLanguage());

  useEffect(() => {
    const handleLanguageChange = () => {
      setLanguageState(getCurrentLanguage());
    };

    // Listen for storage changes (from other tabs/windows) and in-tab language switches
    window.addEventListener('storage', handleLanguageChange);
    window.addEventListener('i18n-language-changed', handleLanguageChange);

    return () => {
      window.removeEventListener('storage', handleLanguageChange);
      window.removeEventListener('i18n-language-changed', handleLanguageChange);
    };
  }, []);

  const changeLanguage = (lang: Language) => {
    setLanguage(lang);
    setLanguageState(getCurrentLanguage());
  };

  const t = useCallback(
    (key: string, paramsOrLang?: Language | TranslationParams, explicitLang?: Language) => {
      if (typeof paramsOrLang === 'string') {
        return translate(key, paramsOrLang);
      }
      return translate(key, paramsOrLang, explicitLang ?? language);
    },
    [language],
  );

  return {
    t,
    language,
    intlLocale: getIntlLocale(language),
    changeLanguage,
    availableLanguages: getAvailableLanguages(),
    getLanguageName,
    formatDate: (date: Date | string, options?: Intl.DateTimeFormatOptions) => formatLocaleDate(date, options, language),
    formatNumber: (value: number, options?: Intl.NumberFormatOptions) => formatLocaleNumber(value, options, language),
    formatCurrency: (amount: number, currency = 'INR') => formatLocaleCurrency(amount, currency, language),
  };
}
