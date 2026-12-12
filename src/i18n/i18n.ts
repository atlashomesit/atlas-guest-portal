// Minimal i18n implementation without external dependencies
// Supports EN, HI (Hindi), TE (Telugu), MR (Marathi), BN (Bengali), TA (Tamil), KN (Kannada)

import enLocale from './locales/en.json';
import hiLocale from './locales/hi.json';
import teLocale from './locales/te.json';
// TASK-8103: locale-set parity with atlas-admin-portal (added there by TASK-1740…1743).
import mrLocale from './locales/mr.json'; // TASK-1740: Marathi (Pune market)
import bnLocale from './locales/bn.json'; // TASK-1741: Bengali (Kolkata + NE markets)
import taLocale from './locales/ta.json'; // TASK-1742: Tamil (Chennai market)
import knLocale from './locales/kn.json'; // TASK-1743: Kannada (Bangalore market)
import mlLocale from './locales/ml.json'; // GUEST-094: Malayalam (Kerala market)
import esLocale from './locales/es.json';
import frLocale from './locales/fr.json';
import deLocale from './locales/de.json';
import arLocale from './locales/ar.json';
import jaLocale from './locales/ja.json';
import zhLocale from './locales/zh.json';
import ptLocale from './locales/pt.json';
import koLocale from './locales/ko.json';
import itLocale from './locales/it.json';
import ruLocale from './locales/ru.json';
import { parseDate } from '../utils/formatting';

/**
 * TASK-8103 — PROVENANCE OF mr/bn/ta/kn, read before adding keys to those files.
 *
 * These four files are near-empty ON PURPOSE. The brief was to reuse the admin portal's
 * translation files "where keys overlap"; measured against
 * atlas-admin-portal/src/i18n/locales, the real overlap is:
 *
 *   - exact dotted-key overlap ....................... 0 of 12
 *     (the two portals share no namespaces at all: guest has searchPage/listingDetail/
 *      bookingWidget/common, admin has dashboard/calendar/reservations/…)
 *   - guest English value found verbatim in admin en .. 4 of 12
 *   - …and actually TRANSLATED in mr/bn/ta/kn ........ 1 of 12  → searchPage.guests
 *
 * The other three value-matches ("Check-in", "Check-out", "Loading...") are still
 * literal English inside the admin's own mr/bn/ta/kn files — 36 of that corpus's 108
 * keys are untranslated placeholders — so copying them would add nothing the English
 * fallback does not already do, while making these files look more finished than they are.
 *
 * Everything not present here therefore falls back to English by design (done-when #2),
 * which src/i18n/i18n.test.ts asserts exhaustively. Do NOT pad these files with
 * machine-translated or invented copy; add a key only when real translated copy exists.
 */
const locales = {
  en: enLocale,
  hi: hiLocale,
  te: teLocale,
  mr: mrLocale,
  bn: bnLocale,
  ta: taLocale,
  kn: knLocale,
  ml: mlLocale,
  es: esLocale,
  fr: frLocale,
  de: deLocale,
  ar: arLocale,
  ja: jaLocale,
  zh: zhLocale,
  pt: ptLocale,
  ko: koLocale,
  it: itLocale,
  ru: ruLocale,
};

export type Language = keyof typeof locales;

/**
 * Every locale this portal can LOAD. Not the same thing as what it advertises —
 * see getAvailableLanguages() below.
 *
 * NOTE: the guest portal's storage key is `atlas_language`; the admin portal's is
 * `atlas-lang`. They are deliberately NOT shared (different origins, different
 * supported-copy levels) — do not "unify" them without checking both initialisers.
 */
const SUPPORTED_LANGUAGES: readonly Language[] = [
  'en', 'hi', 'te', 'mr', 'bn', 'ta', 'kn', 'ml',
  'es', 'fr', 'de', 'ar', 'ja', 'zh', 'pt', 'ko', 'it', 'ru',
];

/**
 * The locales the product advertises when the switcher is OFF (kept for the rollback
 * path — see LANGUAGE_SWITCHER_ENABLED). Not read while the switcher is on: with the
 * flag true, getAvailableLanguages() returns the full SUPPORTED_LANGUAGES set instead.
 */
const ADVERTISED_LANGUAGES: readonly Language[] = ['en', 'hi', 'te'];

const STORAGE_KEY = 'atlas_language';
const DEFAULT_LANGUAGE: Language = 'en';

/**
 * TASK-4517: Language switcher visibility flag (gate until coverage is real).
 * TASK-8103 (2026-08-20): left OFF pending fallback verification — see prior note in
 * git history for the "selecting Hindi changed nothing" concern.
 *
 * TASK-8103 (2026-08-21, orchestrator product ruling): turned ON. The concern above is
 * unchanged by this task (the guest app still has ~12 real translation keys and most of
 * the booking flow is hardcoded English regardless of locale) — but that is exactly what
 * translate()'s English fallback already produces: picking Marathi shows an English page,
 * not a blank or broken one, which is the documented bar for shipping this switcher (see
 * i18n.test.ts "TASK-8103 done-when #2"). Re-tightening this requires the same translation
 * investment as before; it's a product call, not a plumbing one, and it stays open in
 * TASK-4517 for that follow-up. This flag only controls whether the switcher is reachable.
 */
export const LANGUAGE_SWITCHER_ENABLED = true;

function isLanguage(value: string | null): value is Language {
  return value !== null && (SUPPORTED_LANGUAGES as readonly string[]).includes(value);
}

/**
 * Get the current user language preference from localStorage, or default to EN
 */
export function getCurrentLanguage(): Language {
  const saved = localStorage.getItem(STORAGE_KEY);
  return isLanguage(saved) ? saved : DEFAULT_LANGUAGE;
}

/**
 * Set the user language preference in localStorage and notify mounted subscribers.
 */
export function setLanguage(lang: Language): void {
  localStorage.setItem(STORAGE_KEY, lang);
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('i18n-language-changed', { detail: { language: lang } }));
  }
}

/**
 * Nested key access helper: get(obj, "a.b.c") → obj.a.b.c
 */
function getNestedValue(obj: Record<string, any>, path: string): string | undefined {
  const keys = path.split('.');
  let current: any = obj;
  for (const key of keys) {
    if (current == null || typeof current !== 'object') {
      return undefined;
    }
    current = current[key];
  }
  return typeof current === 'string' ? current : undefined;
}

export type TranslationParams = Record<string, string | number>;

function interpolate(template: string, params?: TranslationParams): string {
  if (!params) return template;
  return template.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (match, token: string) => {
    const replacement = params[token];
    return replacement !== undefined && replacement !== null ? String(replacement) : match;
  });
}

/**
 * Translate a key (dot-separated path) for the current language (or an optional explicit locale).
 * Supports `{{param}}` interpolation via `params`.
 * Falls back to English, then to the key itself — never to an empty string.
 */
export function translate(
  key: string,
  langOrParams?: Language | TranslationParams,
  explicitLang?: Language,
): string {
  const params =
    langOrParams && typeof langOrParams === 'object' ? langOrParams : undefined;
  const lang =
    (typeof langOrParams === 'string' ? langOrParams : explicitLang) ??
    getCurrentLanguage();
  const locale: Record<string, any> = locales[lang] ?? locales.en;
  const translated = getNestedValue(locale, key);
  if (translated) {
    return interpolate(translated, params);
  }
  // Fallback to English
  const fallback = getNestedValue(locales.en, key);
  return fallback ? interpolate(fallback, params) : key;
}

function flattenStringLeaves(obj: Record<string, unknown>, prefix = ''): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const [k, v] of Object.entries(obj)) {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      out.push(...flattenStringLeaves(v as Record<string, unknown>, path));
    } else if (typeof v === 'string') {
      out.push([path, v]);
    }
  }
  return out;
}

const ENGLISH_ENTRIES = flattenStringLeaves(enLocale as unknown as Record<string, unknown>);

/** Short universal tokens that legitimately remain unchanged in other scripts. */
const INVARIANT_TOKENS = new Set(['UPI', 'INR', 'OTP', 'Wi-Fi', 'WiFi', 'GST', 'AC', 'SMS', 'WhatsApp', 'Email']);

/**
 * GUEST-134: Returns every English key that is missing or blank in `lang`.
 */
export function getMissingOrEmptyKeys(lang: Language): string[] {
  const bundle = locales[lang] as unknown as Record<string, unknown> | undefined;
  if (!bundle) return ENGLISH_ENTRIES.map(([k]) => k);
  const missing: string[] = [];
  for (const [key] of ENGLISH_ENTRIES) {
    const val = getNestedValue(bundle, key);
    if (!val || !val.trim()) {
      missing.push(key);
    }
  }
  return missing;
}

/**
 * GUEST-134: Returns true only when every English key exists in this locale with a non-empty
 * genuine translation (not a stub where >10% of keys are untranslated English copies).
 */
export function isLocaleFullyTranslated(lang: Language): boolean {
  if (lang === 'en') return true;
  const bundle = locales[lang] as unknown as Record<string, unknown> | undefined;
  if (!bundle) return false;
  let translatedCount = 0;
  for (const [key, enVal] of ENGLISH_ENTRIES) {
    const val = getNestedValue(bundle, key);
    if (!val || !val.trim()) return false;
    if (val.trim() !== enVal.trim() || INVARIANT_TOKENS.has(enVal.trim())) {
      translatedCount += 1;
    }
  }
  return ENGLISH_ENTRIES.length > 0 && translatedCount >= Math.ceil(ENGLISH_ENTRIES.length * 0.9);
}

const COMPLETE_LANGUAGES: readonly Language[] = SUPPORTED_LANGUAGES.filter((l) => isLocaleFullyTranslated(l));

const INTL_LOCALE_MAP: Record<Language, string> = {
  en: 'en-IN',
  hi: 'hi-IN',
  te: 'te-IN',
  mr: 'mr-IN',
  bn: 'bn-IN',
  ta: 'ta-IN',
  kn: 'kn-IN',
  ml: 'ml-IN',
  es: 'es-ES',
  fr: 'fr-FR',
  de: 'de-DE',
  ar: 'ar-AE',
  ja: 'ja-JP',
  zh: 'zh-CN',
  pt: 'pt-BR',
  ko: 'ko-KR',
  it: 'it-IT',
  ru: 'ru-RU',
};

export function getIntlLocale(lang?: Language): string {
  return INTL_LOCALE_MAP[lang ?? getCurrentLanguage()] ?? 'en-IN';
}

export function formatLocaleDate(
  date: Date | string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
  lang?: Language,
): string {
  const d = typeof date === 'string' ? parseDate(date) : date;
  if (!d || Number.isNaN(d.getTime())) return typeof date === 'string' ? date : '';
  try {
    return new Intl.DateTimeFormat(getIntlLocale(lang), options).format(d);
  } catch {
    return d.toDateString();
  }
}

export function formatLocaleNumber(value: number, options?: Intl.NumberFormatOptions, lang?: Language): string {
  try {
    return new Intl.NumberFormat(getIntlLocale(lang), options).format(value);
  } catch {
    return String(value);
  }
}

export function formatLocaleCurrency(amount: number, currency = 'INR', lang?: Language): string {
  try {
    return new Intl.NumberFormat(getIntlLocale(lang), {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

/**
 * Every locale whose resource bundle is loaded and resolvable.
 */
export function getSupportedLanguages(): Language[] {
  return [...SUPPORTED_LANGUAGES];
}

/**
 * GUEST-134: Honest language picker — offers ONLY languages whose bundle is completely translated
 * (no English stub locales advertised in the picker or hreflang).
 */
export function getAvailableLanguages(): Language[] {
  return LANGUAGE_SWITCHER_ENABLED ? [...COMPLETE_LANGUAGES] : [...ADVERTISED_LANGUAGES];
}

/**
 * Get friendly name for a language (endonym — the language's own name for itself)
 */
export function getLanguageName(lang: Language): string {
  const names: Record<Language, string> = {
    en: 'English',
    hi: 'हिन्दी',
    te: 'తెలుగు',
    mr: 'मराठी',
    bn: 'বাংলা',
    ta: 'தமிழ்',
    kn: 'ಕನ್ನಡ',
    ml: 'മലയാളം',
    es: 'Español',
    fr: 'Français',
    de: 'Deutsch',
    ar: 'العربية',
    ja: '日本語',
    zh: '中文',
    pt: 'Português',
    ko: '한국어',
    it: 'Italiano',
    ru: 'Русский',
  };
  return names[lang];
}
