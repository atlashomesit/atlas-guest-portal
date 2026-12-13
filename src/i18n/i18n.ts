// Minimal i18n implementation without external dependencies
// Supports EN, HI (Hindi), TE (Telugu), MR (Marathi), BN (Bengali), TA (Tamil), KN (Kannada)

import enLocale from './locales/en.json';
import { parseDate } from '../utils/formatting';
import { getTenantContext } from '@/tenant/tenantContext';

/**
 * Every locale this portal can LOAD. Not the same thing as what it advertises —
 * see getAvailableLanguages() below.
 *
 * NOTE: the guest portal's storage key is `atlas_language`; the admin portal's is
 * `atlas-lang`. They are deliberately NOT shared (different origins, different
 * supported-copy levels) — do not "unify" them without checking both initialisers.
 */
const SUPPORTED_LANGUAGES = [
  'en', 'hi', 'te', 'mr', 'bn', 'ta', 'kn', 'ml',
  'es', 'fr', 'de', 'ar', 'ja', 'zh', 'pt', 'ko', 'it', 'ru',
] as const;

export type Language = (typeof SUPPORTED_LANGUAGES)[number];

/**
 * PERF-002: Only English (`en.json`, 29 KB) is bundled eagerly in the entry chunk.
 * All other 17 locales (~693 KB raw, including 10 incomplete stub locales) are
 * dynamically imported on demand so English visitors never download them.
 */
const LOCALE_LOADERS: Record<Exclude<Language, 'en'>, () => Promise<{ default: Record<string, any> }>> = {
  hi: () => import('./locales/hi.json'),
  te: () => import('./locales/te.json'),
  mr: () => import('./locales/mr.json'),
  bn: () => import('./locales/bn.json'),
  ta: () => import('./locales/ta.json'),
  kn: () => import('./locales/kn.json'),
  ml: () => import('./locales/ml.json'),
  es: () => import('./locales/es.json'),
  fr: () => import('./locales/fr.json'),
  de: () => import('./locales/de.json'),
  ar: () => import('./locales/ar.json'),
  ja: () => import('./locales/ja.json'),
  zh: () => import('./locales/zh.json'),
  pt: () => import('./locales/pt.json'),
  ko: () => import('./locales/ko.json'),
  it: () => import('./locales/it.json'),
  ru: () => import('./locales/ru.json'),
};

const loadedLocales: Partial<Record<Language, Record<string, any>>> = {
  en: enLocale as unknown as Record<string, any>,
};

const inflightLocaleLoads = new Map<Language, Promise<void>>();

/**
 * Load a locale bundle on demand (deduped). Resolves immediately for `en` or any
 * locale that is already cached in memory.
 */
export function loadLocale(lang: Language): Promise<void> {
  if (loadedLocales[lang]) {
    return Promise.resolve();
  }
  const existing = inflightLocaleLoads.get(lang);
  if (existing) {
    return existing;
  }
  const loader = LOCALE_LOADERS[lang as Exclude<Language, 'en'>];
  if (!loader) {
    return Promise.resolve();
  }
  const promise = loader()
    .then((mod) => {
      loadedLocales[lang] = mod.default ?? (mod as unknown as Record<string, any>);
    })
    .finally(() => {
      inflightLocaleLoads.delete(lang);
    });
  inflightLocaleLoads.set(lang, promise);
  return promise;
}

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

// PERF-002: Static list of 100%-translated locales (verified exhaustively in i18n.test.ts)
// so we don't eagerly load or scan ~693 KB of non-English JSON at boot time.
export const COMPLETE_LANGUAGES: readonly Language[] = ['en', 'hi', 'te', 'mr', 'bn', 'ta', 'kn', 'ml'];

function parseCompleteLanguage(candidate: string | null | undefined): Language | null {
  if (!candidate) return null;
  const base = candidate.trim().toLowerCase().split(/[-_]/)[0];
  return (COMPLETE_LANGUAGES as readonly string[]).includes(base) ? (base as Language) : null;
}

/**
 * Guests must only ever land in a FULLY translated language. Every source of a
 * language code (localStorage, URL param, browser detection, tenant default) must
 * pass through this resolver; stub locales and junk fall back to English.
 * Accepts region tags (hi-IN) and any case.
 */
export function resolveGuestLanguage(candidate: string | null | undefined): Language {
  return parseCompleteLanguage(candidate) ?? DEFAULT_LANGUAGE;
}

export interface LanguageResolutionInput {
  search?: string | null;
  storedLanguage?: string | null;
  tenantDefault?: string | null;
  browserLanguages?: readonly string[] | null;
}

/**
 * Resolve the active guest language across URL (`?lang=`), localStorage (`atlas_language`),
 * tenant default, and browser language detection. Every candidate is validated against
 * `COMPLETE_LANGUAGES` so guests never land in stub locales like `es` (falling back to `en`).
 */
export function getCurrentLanguage(overrides?: LanguageResolutionInput): Language {
  const search =
    overrides?.search !== undefined
      ? (overrides.search ?? '')
      : typeof window !== 'undefined'
        ? (window.location?.search ?? '')
        : '';
  if (search) {
    const urlLang = new URLSearchParams(search).get('lang');
    if (urlLang && urlLang.trim()) {
      return resolveGuestLanguage(urlLang);
    }
  }

  const saved =
    overrides?.storedLanguage !== undefined
      ? overrides.storedLanguage
      : typeof localStorage !== 'undefined'
        ? localStorage.getItem(STORAGE_KEY)
        : null;
  if (saved && saved.trim()) {
    return resolveGuestLanguage(saved);
  }

  const tenant = getTenantContext();
  const tenantCandidate =
    overrides?.tenantDefault !== undefined
      ? overrides.tenantDefault
      : (tenant?.defaultLanguage ??
         tenant?.websiteLanguages?.defaultLocale ??
         tenant?.websiteLanguages?.enabledLocales?.[0] ??
         null);
  if (tenantCandidate && tenantCandidate.trim()) {
    return resolveGuestLanguage(tenantCandidate);
  }

  const browserList =
    overrides?.browserLanguages !== undefined
      ? overrides.browserLanguages
      : typeof navigator !== 'undefined'
        ? (Array.isArray(navigator.languages) && navigator.languages.length > 0
            ? navigator.languages
            : navigator.language
              ? [navigator.language]
              : null)
        : null;
  if (browserList && browserList.length > 0) {
    return resolveGuestLanguage(browserList[0]);
  }

  return DEFAULT_LANGUAGE;
}

function dispatchLanguageChanged(lang: Language): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('i18n-language-changed', { detail: { language: lang } }));
  }
}

/**
 * Set the user language preference in localStorage and notify mounted subscribers.
 * Loads the locale chunk on demand when not yet cached so subscribers re-render with
 * real translations instead of flashing English.
 */
export function setLanguage(requested: Language): void {
  const lang = resolveGuestLanguage(requested);
  localStorage.setItem(STORAGE_KEY, lang);
  if (typeof window !== 'undefined' && window.location?.search) {
    const params = new URLSearchParams(window.location.search);
    if (params.has('lang')) {
      params.set('lang', lang);
      const qs = params.toString();
      const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash ?? ''}`;
      window.history?.replaceState?.(window.history.state, '', nextUrl);
    }
  }
  if (loadedLocales[lang]) {
    dispatchLanguageChanged(lang);
    return;
  }
  void loadLocale(lang).then(() => {
    if (getCurrentLanguage() === lang) {
      dispatchLanguageChanged(lang);
    }
  });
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

export type TranslationParams = Record<string, string | number | null | undefined>;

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
  const locale: Record<string, any> = loadedLocales[lang] ?? loadedLocales.en!;
  const translated = getNestedValue(locale, key);
  if (translated) {
    return interpolate(translated, params);
  }
  // Fallback to English
  const fallback = getNestedValue(loadedLocales.en!, key);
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
  const bundle = loadedLocales[lang];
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
  const bundle = loadedLocales[lang];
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

const MAX_FORMATTER_CACHE = 64;
const dateFormatterCache = new Map<string, Intl.DateTimeFormat>();
const numberFormatterCache = new Map<string, Intl.NumberFormat>();

function stableOptionsKey(locale: string, options?: Record<string, unknown>): string {
  if (!options) return locale;
  const sorted = Object.keys(options)
    .sort()
    .map((k) => `${k}=${String(options[k])}`)
    .join('&');
  return `${locale}|${sorted}`;
}

function getCachedDateFormatter(locale: string, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const key = stableOptionsKey(locale, options as Record<string, unknown>);
  let fmt = dateFormatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.DateTimeFormat(locale, options);
    if (dateFormatterCache.size >= MAX_FORMATTER_CACHE) dateFormatterCache.clear();
    dateFormatterCache.set(key, fmt);
  }
  return fmt;
}

function getCachedNumberFormatter(locale: string, options?: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = stableOptionsKey(locale, options as Record<string, unknown> | undefined);
  let fmt = numberFormatterCache.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, options);
    if (numberFormatterCache.size >= MAX_FORMATTER_CACHE) numberFormatterCache.clear();
    numberFormatterCache.set(key, fmt);
  }
  return fmt;
}

export function formatLocaleDate(
  date: Date | string,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
  lang?: Language,
): string {
  const d = typeof date === 'string' ? parseDate(date) : date;
  if (!d || Number.isNaN(d.getTime())) return typeof date === 'string' ? date : '';
  try {
    return getCachedDateFormatter(getIntlLocale(lang), options).format(d);
  } catch {
    return d.toDateString();
  }
}

export function formatLocaleNumber(value: number, options?: Intl.NumberFormatOptions, lang?: Language): string {
  try {
    return getCachedNumberFormatter(getIntlLocale(lang), options).format(value);
  } catch {
    return String(value);
  }
}

export function formatLocaleCurrency(amount: number, currency = 'INR', lang?: Language): string {
  try {
    return getCachedNumberFormatter(getIntlLocale(lang), {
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
