/**
 * TASK-8103: guest-portal locale parity with the admin portal (en/hi/te/mr/bn/ta/kn).
 *
 * The load-bearing assertion here is done-when #2: a key that exists in English but is
 * ABSENT from a newly added locale must resolve to the English string — never to an
 * empty string, and never to the raw dotted key. The four new locales are almost
 * entirely fallback (see i18n.ts for the provenance note), so the fallback path is not
 * an edge case in this repo: it is the normal path.
 *
 * Note for whoever edits this next: these tests run in the non-isolated `shared-fast`
 * vitest project, so the localStorage key MUST be restored in afterEach — leaking a
 * non-English value would change what `usePropertyListings` sends to the API as
 * `?locale=` for every later test in the same worker.
 */

import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import enLocale from './locales/en.json';
import { _setTenantContextForTests } from '@/tenant/tenantContext';
import {
  COMPLETE_LANGUAGES,
  LANGUAGE_SWITCHER_ENABLED,
  formatLocaleCurrency,
  formatLocaleDate,
  formatLocaleNumber,
  getAvailableLanguages,
  getCurrentLanguage,
  getIntlLocale,
  getLanguageName,
  getMissingOrEmptyKeys,
  getSupportedLanguages,
  isLocaleFullyTranslated,
  loadLocale,
  resolveGuestLanguage,
  setLanguage,
  translate,
  type Language,
} from './i18n';

const STORAGE_KEY = 'atlas_language';

/** Every leaf (string-valued) dotted path in the English corpus. */
function flattenKeys(obj: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) => {
    const path = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      return flattenKeys(v as Record<string, unknown>, path);
    }
    return typeof v === 'string' ? [path] : [];
  });
}

const ENGLISH_KEYS = flattenKeys(enLocale as unknown as Record<string, unknown>);
const ALL_LOCALES: Language[] = [
  'en', 'hi', 'te', 'mr', 'bn', 'ta', 'kn', 'ml',
  'es', 'fr', 'de', 'ar', 'ja', 'zh', 'pt', 'ko', 'it', 'ru',
];

let savedLanguage: string | null = null;

beforeAll(async () => {
  await Promise.all(ALL_LOCALES.map((lang) => loadLocale(lang)));
});

beforeEach(() => {
  savedLanguage = localStorage.getItem(STORAGE_KEY);
});

afterEach(() => {
  if (savedLanguage === null) {
    localStorage.removeItem(STORAGE_KEY);
  } else {
    localStorage.setItem(STORAGE_KEY, savedLanguage);
  }
});

describe('TASK-8103 locale parity', () => {
  it('supports the same seven locales the admin portal loads', () => {
    expect(getSupportedLanguages()).toEqual(ALL_LOCALES);
  });

  it.each(['mr', 'bn', 'ta', 'kn', 'ml'] as const)(
    'resolves %s as the active language when persisted',
    (lang) => {
      localStorage.setItem(STORAGE_KEY, lang);
      expect(getCurrentLanguage()).toBe(lang);
    },
  );

  it('gives every locale a display name in its own script', () => {
    for (const lang of ALL_LOCALES) {
      expect(getLanguageName(lang)).toBeTruthy();
    }
    // Standard endonyms (each language's own name for itself), matching the style of
    // the existing hi/te entries. The admin portal has no display-name map to copy.
    expect(getLanguageName('mr')).toBe('मराठी');
    expect(getLanguageName('bn')).toBe('বাংলা');
    expect(getLanguageName('ta')).toBe('தமிழ்');
    expect(getLanguageName('kn')).toBe('ಕನ್ನಡ');
    expect(getLanguageName('ml')).toBe('മലയാളം');
  });
});

describe('TASK-8103 done-when #2: English fallback, never blank', () => {
  it('translates Marathi natively and falls back cleanly for unknown keys', () => {
    localStorage.setItem(STORAGE_KEY, 'mr');
    expect(getCurrentLanguage()).toBe('mr');
    expect(translate('searchPage.guests')).toBe('पाहुणे');
    expect(translate('bookingWidget.book')).toBe('आत्ताच बुक करा');
    // Unknown key falls back to the key itself, never empty.
    expect(translate('nonexistent.key')).toBe('nonexistent.key');
  });

  it.each(ALL_LOCALES)(
    'never renders an empty string or a raw key for any English key in %s',
    (lang) => {
      localStorage.setItem(STORAGE_KEY, lang);
      expect(ENGLISH_KEYS.length).toBeGreaterThan(0);

      for (const key of ENGLISH_KEYS) {
        const value = translate(key);
        expect(value, `${lang}:${key} rendered empty`).not.toBe('');
        expect(value, `${lang}:${key} leaked the raw key`).not.toBe(key);
        expect(typeof value, `${lang}:${key} was not a string`).toBe('string');
      }
    },
  );

  it('leaves the pre-existing hi/te translations untouched', () => {
    localStorage.setItem(STORAGE_KEY, 'hi');
    expect(translate('bookingWidget.book')).toBe('अभी बुक करें');
    localStorage.setItem(STORAGE_KEY, 'te');
    expect(translate('common.loading')).toBe('లోడ్ చేస్తోంది...');
  });
});

describe('TASK-8103: switcher enabled, advertised set now equals the loadable set', () => {
  /**
   * TASK-4517 originally hid the switcher because only ~12 keys exist and picking a
   * language changed nothing on screen. TASK-8103's orchestrator ruling (2026-08-21)
   * turned the switcher on anyway: the English-fallback tests above prove picking mr/
   * bn/ta/kn (or hi/te, which have the same coverage gap) degrades to a fully-English
   * page rather than a blank or broken one, which is the documented bar for shipping.
   *
   * `getAvailableLanguages()` is not cosmetic: TenantJsonLd.tsx feeds it straight into
   * public hreflang <link> tags, so it must track the switcher's on/off state exactly —
   * asserted below so the two can never silently diverge again.
   */
  it('advertises only completely translated languages in the picker (hides incomplete English stubs)', () => {
    expect(LANGUAGE_SWITCHER_ENABLED).toBe(true);
    const available = getAvailableLanguages();
    // Every Indian locale has 100% translated parity with en.json; incomplete stub locales stay hidden until done.
    expect(available).toEqual(['en', 'hi', 'te', 'mr', 'bn', 'ta', 'kn', 'ml']);
    expect(available).not.toContain('fr');
    expect(available).not.toContain('es');
    expect(available).not.toContain('de');
  });

  it('advertises no more than it can load', () => {
    const loadable = new Set<string>(getSupportedLanguages());
    for (const lang of getAvailableLanguages()) {
      expect(loadable.has(lang)).toBe(true);
    }
  });
});

describe('GUEST-134 / R5c: COMPLETE_LANGUAGES guard across localStorage, URL, tenant default, and browser detection', () => {
  const STUB_LOCALES: Language[] = ['es', 'fr', 'de', 'ar', 'ja', 'zh', 'pt', 'ko', 'it', 'ru'];

  afterEach(() => {
    _setTenantContextForTests(null);
    window.history.replaceState(null, '', '/');
    vi.restoreAllMocks();
  });

  it('validates localStorage atlas_language against COMPLETE_LANGUAGES so stub locales like es fall back to en', () => {
    localStorage.setItem(STORAGE_KEY, 'es');
    expect(getCurrentLanguage()).toBe('en');

    for (const stub of STUB_LOCALES) {
      localStorage.setItem(STORAGE_KEY, stub);
      expect(getCurrentLanguage()).toBe('en');
    }

    localStorage.setItem(STORAGE_KEY, 'hi-IN');
    expect(getCurrentLanguage()).toBe('hi');

    setLanguage('es');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('en');
    expect(getCurrentLanguage()).toBe('en');
  });

  it('validates URL ?lang= query parameter against COMPLETE_LANGUAGES and falls back to en for stub locales', () => {
    localStorage.removeItem(STORAGE_KEY);
    window.history.replaceState(null, '', '/?lang=es');
    expect(getCurrentLanguage()).toBe('en');

    window.history.replaceState(null, '', '/?lang=fr-FR');
    expect(getCurrentLanguage()).toBe('en');

    window.history.replaceState(null, '', '/?lang=te-IN');
    expect(getCurrentLanguage()).toBe('te');

    window.history.replaceState(null, '', '/?lang=ML');
    expect(getCurrentLanguage()).toBe('ml');

    // Even when localStorage holds a valid language, an explicit stub ?lang=es in URL falls back to en, never es
    localStorage.setItem(STORAGE_KEY, 'hi');
    window.history.replaceState(null, '', '/?lang=es');
    expect(getCurrentLanguage()).toBe('en');
  });

  it('validates tenant default language and websiteLanguages.enabledLocales against COMPLETE_LANGUAGES', () => {
    localStorage.removeItem(STORAGE_KEY);

    _setTenantContextForTests({
      name: 'Spanish Stub Villa',
      slug: 'spanish-stub-villa',
      defaultLanguage: 'es',
      websiteLanguages: { enabledLocales: ['es', 'fr'], autoTranslateEnabled: true, defaultLocale: 'es' },
    });
    expect(getCurrentLanguage()).toBe('en');

    _setTenantContextForTests({
      name: 'Coorg Estate',
      slug: 'coorg-estate',
      defaultLanguage: 'kn-IN',
    });
    expect(getCurrentLanguage()).toBe('kn');

    _setTenantContextForTests({
      name: 'Munnar Retreat',
      slug: 'munnar-retreat',
      websiteLanguages: { enabledLocales: ['ml', 'en'], autoTranslateEnabled: true },
    });
    expect(getCurrentLanguage()).toBe('ml');
  });

  it('validates browser navigator.languages / navigator.language against COMPLETE_LANGUAGES', () => {
    localStorage.removeItem(STORAGE_KEY);
    _setTenantContextForTests(null);

    vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['es-ES', 'fr-FR']);
    vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('es-ES');
    expect(getCurrentLanguage()).toBe('en');

    vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue(['ta-IN', 'en-US']);
    vi.spyOn(window.navigator, 'language', 'get').mockReturnValue('ta-IN');
    expect(getCurrentLanguage()).toBe('ta');

    expect(COMPLETE_LANGUAGES).toEqual(['en', 'hi', 'te', 'mr', 'bn', 'ta', 'kn', 'ml']);
    expect(resolveGuestLanguage('es')).toBe('en');
    expect(resolveGuestLanguage('bn-BD')).toBe('bn');
  });
});

describe('TASK-8103: script/glyph coverage — endonyms and translated strings use the right Unicode block', () => {
  /**
   * A unit test cannot render a font, so it cannot prove glyphs paint on screen. What it
   * CAN prove — and what actually catches the class of bug this matters for (mojibake,
   * a pasted-in wrong-script string, a mis-mapped locale key) — is that every visible
   * string for a given language falls in that language's Unicode script block, not in
   * Latin (which would mean it silently leaked English/ASCII) and not in some other
   * Indic script (which would mean a copy-paste mixup between locale files).
   */
  // \s covers plain whitespace; the extra literals cover punctuation and joiners that
  // legitimately appear inside otherwise-native-script strings (hyphen in "चेक-इन",
  // ZWNJ/ZWJ in Telugu/Devanagari conjuncts, "…" in loading copy) without opening the
  // door to actual Latin letters or digits leaking through.
  const NEUTRAL = '\\s\\-.,!?…&‌‍';
  const SCRIPT_RANGES: Record<Exclude<Language, 'en'>, RegExp> = {
    hi: new RegExp(`^[ऀ-ॿ${NEUTRAL}]+$`), // Devanagari
    mr: new RegExp(`^[ऀ-ॿ${NEUTRAL}]+$`), // Devanagari
    te: new RegExp(`^[ఀ-౿${NEUTRAL}]+$`), // Telugu
    bn: new RegExp(`^[ঀ-৿${NEUTRAL}]+$`), // Bengali
    ta: new RegExp(`^[஀-௿${NEUTRAL}]+$`), // Tamil
    kn: new RegExp(`^[ಀ-೿${NEUTRAL}]+$`), // Kannada
    ml: new RegExp(`^[ഀ-ൿ${NEUTRAL}]+$`), // Malayalam
  };

  it.each(Object.keys(SCRIPT_RANGES) as Array<Exclude<Language, 'en'>>)(
    "renders %s's endonym in its own script block, not Latin or another Indic script",
    (lang) => {
      const name = getLanguageName(lang);
      expect(name).toMatch(SCRIPT_RANGES[lang]);
    },
  );

  it.each(Object.keys(SCRIPT_RANGES) as Array<Exclude<Language, 'en'>>)(
    'renders every real (non-fallback) translated string for %s in its own script block',
    (lang) => {
      localStorage.setItem(STORAGE_KEY, lang);
      let realTranslationCount = 0;
      for (const key of ENGLISH_KEYS) {
        const value = translate(key);
        const enValue = getEnglishValue(key);
        // A value differs from the English corpus only when a real translation exists
        // for that key in this locale (the stub locales have exactly one such key today).
        if (value !== enValue) {
          realTranslationCount += 1;
          // Strip {{param}} interpolation tokens before checking native script block.
          // The ranking line has to name Atlas and give its figures (GUEST-208); nothing else in it may leave the script. '।' is also Bengali's full stop.
          const stripped = value
            .replace(/\{\{[a-zA-Z0-9_]+\}\}/g, '')
            .replace(key === 'marketplaceLegal.rankingBody' ? /\bAtlas\b|[0-9();।]/g : /(?!)/, '');
          expect(stripped, `${lang}:${key} = "${value}" is not in the ${lang} script block`).toMatch(
            SCRIPT_RANGES[lang],
          );
          // Every {{param}} placeholder present in English must also exist in the translation.
          const enPlaceholders = [...enValue.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map((m) => m[1]).sort();
          const trPlaceholders = [...value.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map((m) => m[1]).sort();
          expect(trPlaceholders, `${lang}:${key} placeholder mismatch`).toEqual(enPlaceholders);
        }
      }
      // GUEST-094 / GUEST-110 / GUEST-134: every Indian locale must have full key parity with en.json.
      expect(ENGLISH_KEYS.length).toBeGreaterThanOrEqual(400);
      expect(realTranslationCount).toBe(ENGLISH_KEYS.length);
    },
  );

  it('GUEST-123 / GUEST-134: translates > 400 phrases across booking and stay pages with zero missing/empty keys', () => {
    expect(ENGLISH_KEYS.length).toBeGreaterThanOrEqual(400);
    for (const locale of ALL_LOCALES) {
      expect(getMissingOrEmptyKeys(locale), `${locale} has missing or empty keys`).toEqual([]);
      if (locale === 'en') continue;
      for (const key of ENGLISH_KEYS) {
        const val = translate(key, locale);
        expect(val, `${locale} missing or empty for ${key}`).toBeTruthy();
        expect(val, `${locale} returned raw key for ${key}`).not.toBe(key);
      }
    }
    for (const offered of getAvailableLanguages()) {
      expect(isLocaleFullyTranslated(offered), `${offered} must be fully translated`).toBe(true);
      expect(getMissingOrEmptyKeys(offered)).toEqual([]);
    }
  });

  it('GUEST-134: supports {{param}} interpolation and locale-aware date/number/currency helpers', () => {
    expect(translate('yourBooking.greeting', { name: 'Aarav' }, 'en')).toBe('Hi Aarav, this is your booking.');
    expect(translate('yourBooking.greeting', { name: 'Aarav' }, 'hi')).toBe('नमस्ते Aarav, यह आपकी बुकिंग है।');
    expect(translate('bookingSteps.backToStep', { step: 2, label: 'Guest Info' }, 'en')).toBe('Back to step 2: Guest Info');
    expect(getIntlLocale('hi')).toBe('hi-IN');
    expect(getIntlLocale('te')).toBe('te-IN');
    expect(getIntlLocale('ta')).toBe('ta-IN');
    expect(getIntlLocale('kn')).toBe('kn-IN');
    // Calendar date strings remain timezone-safe (no day shift) and format per locale.
    expect(formatLocaleDate('2026-12-10', { day: 'numeric', month: 'short', year: 'numeric' }, 'en')).toContain('10');
    expect(formatLocaleDate('2026-12-10', { day: 'numeric', month: 'short', year: 'numeric' }, 'hi')).toContain('2026');
    expect(formatLocaleNumber(12500, undefined, 'en')).toBe('12,500');
    expect(formatLocaleCurrency(5600, 'INR', 'hi')).toContain('5,600');
  });

  it('PERF-006: caches Intl.DateTimeFormat and Intl.NumberFormat instances across repeated calls', () => {
    const dateSpy = vi.spyOn(Intl, 'DateTimeFormat');
    const numSpy = vi.spyOn(Intl, 'NumberFormat');
    try {
      const opts: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit', year: 'numeric' };
      formatLocaleDate('2026-12-10', opts, 'ta');
      formatLocaleDate('2026-12-11', opts, 'ta');
      formatLocaleDate('2026-12-12', opts, 'ta');
      expect(dateSpy).toHaveBeenCalledTimes(1);

      formatLocaleCurrency(4000, 'INR', 'kn');
      formatLocaleCurrency(5000, 'INR', 'kn');
      formatLocaleCurrency(6000, 'INR', 'kn');
      expect(numSpy).toHaveBeenCalledTimes(1);
    } finally {
      dateSpy.mockRestore();
      numSpy.mockRestore();
    }
  });
});

describe('GCP-090: guestCounts strings are localized in all 17 non-English locales and preserve interpolation tokens', () => {
  const NON_EN_LOCALES = ALL_LOCALES.filter((lang): lang is Exclude<Language, 'en'> => lang !== 'en');
  const GUEST_COUNT_KEYS = Object.keys(
    (enLocale as unknown as { guestCounts: Record<string, string> }).guestCounts,
  ).map((k) => `guestCounts.${k}`);

  it.each(NON_EN_LOCALES)(
    'translates every guestCounts key in %s without repeating English and keeps all {{tokens}} intact',
    (lang) => {
      expect(GUEST_COUNT_KEYS.length).toBeGreaterThanOrEqual(28);
      for (const key of GUEST_COUNT_KEYS) {
        const enVal = getEnglishValue(key);
        const localized = translate(key, lang);
        expect(localized, `${lang}:${key} must not be empty`).toBeTruthy();
        expect(localized, `${lang}:${key} must not leak raw key`).not.toBe(key);
        expect(localized, `${lang}:${key} must not repeat English "${enVal}"`).not.toBe(enVal);

        const enTokens = [...enVal.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map((m) => m[1]).sort();
        const trTokens = [...localized.matchAll(/\{\{([a-zA-Z0-9_]+)\}\}/g)].map((m) => m[1]).sort();
        expect(trTokens, `${lang}:${key} interpolation token mismatch`).toEqual(enTokens);
      }
    },
  );
});

function getEnglishValue(key: string): string {
  return translateFromLocale(enLocale as unknown as Record<string, unknown>, key) ?? key;
}

function translateFromLocale(locale: Record<string, unknown>, path: string): string | undefined {
  const keys = path.split('.');
  let current: unknown = locale;
  for (const k of keys) {
    if (current == null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[k];
  }
  return typeof current === 'string' ? current : undefined;
}
