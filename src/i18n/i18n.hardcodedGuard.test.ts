import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  extractTranslationKeyUsages,
  findHardcodedJsxEnglish,
} from './hardcodedEnglishGuard';
import { getAvailableLanguages } from './i18n';

const ROOT = resolve(__dirname, '../..');

function flattenLocale(
  obj: Record<string, unknown>,
  prefix = '',
  out: Record<string, string> = {},
): Record<string, string> {
  for (const [key, value] of Object.entries(obj)) {
    const full = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      flattenLocale(value as Record<string, unknown>, full, out);
    } else if (typeof value === 'string') {
      out[full] = value;
    }
  }
  return out;
}

function loadLocaleFlat(lang: string): Record<string, string> {
  const raw = readFileSync(resolve(ROOT, `src/i18n/locales/${lang}.json`), 'utf8');
  return flattenLocale(JSON.parse(raw) as Record<string, unknown>);
}

/**
 * Every guest-facing TS/TSX module is under strict zero-hardcoded-English AST
 * enforcement (GUEST-134 / R4 / R5c). The set is DISCOVERED from disk, not listed,
 * so a new component can never silently escape the guard.
 */
const GUEST_FACING_DIRS = ['src/components', 'src/pages', 'src/hooks', 'src/contexts'];
const GUEST_FACING_ROOT_FILES = ['src/App.tsx', 'src/ScrollTop.tsx'];

/** Files deliberately outside the guard. Each needs a one-line reason; stale entries fail the test. */
const GUARD_EXCLUSIONS: Record<string, string> = {
  'src/components/marketplace/airbnbSearch/destinationData.ts': 'pure data: proper-noun place names (Goa, Coorg...) that are never translated',
};

const NON_GUEST_PATH = /(\.(test|spec|stories)\.[tj]sx?$)|\.d\.ts$|(^|\/)(__tests__|__mocks__|fixtures|testUtils)(\/|$)/;

function walkGuestFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(resolve(ROOT, dir))) {
    const rel = `${dir}/${name}`;
    if (statSync(resolve(ROOT, rel)).isDirectory()) walkGuestFiles(rel, out);
    else if (/\.tsx?$/.test(name) && !NON_GUEST_PATH.test(rel)) out.push(rel);
  }
  return out;
}

const DISCOVERED_GUEST_FILES = [
  ...GUEST_FACING_DIRS.flatMap((d) => walkGuestFiles(d)),
  ...GUEST_FACING_ROOT_FILES.filter((f) => existsSync(resolve(ROOT, f))),
].sort();

const STRICT_ZERO_HARDCODED_FILES = DISCOVERED_GUEST_FILES.filter((f) => !(f in GUARD_EXCLUSIONS));

/**
 * Full set of guest files whose `t(...)` key references are audited
 * against `en.json` and every offered locale.
 */
const ALL_EXTRACTED_BOOKING_FILES = [
  ...STRICT_ZERO_HARDCODED_FILES,
] as const;
describe('GUEST-134 hardcoded-English AST guard', () => {
  it('flags hardcoded English JSX text and static placeholder attributes', () => {
    const badSample = `
      export function BadSample() {
        return (
          <section>
            <h2>Your booking is confirmed today.</h2>
            <button>Reserve</button>
            <input placeholder="Enter your full name" />
          </section>
        );
      }
    `;
    const findings = findHardcodedJsxEnglish(badSample, 'BadSample.tsx');
    expect(findings.map((f) => `${f.kind}:${f.text}`)).toEqual([
      'jsx-text:Your booking is confirmed today.',
      'jsx-text:Reserve',
      'placeholder:Enter your full name',
    ]);
  });

  it('passes when user-facing strings use t() and ignores currency/brand tokens and HTML entities', () => {
    const goodSample = `
      export function GoodSample({ t, amount }: { t: (k: string) => string; amount: number }) {
        return (
          <section>
            <h2>{t('confirmation.bookingConfirmedNow')}</h2>
            <span>INR&nbsp;{amount}</span>
            <input placeholder={t('checkout.namePlaceholder')} />
          </section>
        );
      }
    `;
    expect(findHardcodedJsxEnglish(goodSample, 'GoodSample.tsx')).toEqual([]);
  });

  it('flags hardcoded English in aria-label, label/title props, error setters and copy consts', () => {
    const bad = `
      const ASK_MESSAGE = 'Please ask at the front desk';
      export function Bad() {
        setOtpError('Enter the 6-digit verification code.');
        toast.error('Could not send the request');
        const chips = [{ label: 'Available now' }];
        return <button aria-label="Back to property" title={'Close this dialog'}>{t('x')}</button>;
      }
    `;
    expect(findHardcodedJsxEnglish(bad, 'Bad.tsx').map((f) => f.kind).sort()).toEqual([
      'attr-literal', 'attr-literal', 'prop-literal', 'prop-literal', 'setter-literal', 'setter-literal',
    ]);
    const good = `export function Good(){ setError(t('a.b')); return <i aria-label={t('c.d')} className="a b" />; }`;
    expect(findHardcodedJsxEnglish(good, 'Good.tsx')).toEqual([]);
  });

  it('flags single-word and short user-visible English in labels, aria-labels, alt and placeholders', () => {
    const bad = `
      const PRESETS = [{ label: 'Tonight' }, { label: 'This weekend' }];
      export function Bad({ n }: { n: number }) {
        const dist = \`\${n} km away\`;
        setError('Failed');
        return (
          <div>
            <button aria-label="Close">x</button>
            <img alt="Preview" src="a.png" />
            <input placeholder="e.g." />
            <input placeholder={'Name'} />
            <span>WiFi 50+ Mbps</span>
            <b>Due</b>
          </div>
        );
      }
    `;
    const texts = findHardcodedJsxEnglish(bad, 'Bad.tsx').map((f) => f.text);
    for (const expected of ['Tonight', 'This weekend', 'Failed', 'Close', 'Preview', 'e.g.', 'Name', 'WiFi 50+ Mbps', 'Due']) {
      expect(texts, `expected "${expected}" to be flagged`).toContain(expected);
    }
  });

  it('does not flag CSS classes, keys, URLs, event names, enum tokens or brand names', () => {
    const good = `
      export function Good() {
        track('booking_started');
        const status = 'confirmed';
        return (
          <a href="https://x.test/a b" className="btn btn-primary" data-testid="foo-bar" aria-label="WhatsApp" title="UPI" alt="Atlas" role="button">
            <input placeholder="OTP" type="text" name="guestName" />
          </a>
        );
      }
    `;
    expect(findHardcodedJsxEnglish(good, 'Good.tsx')).toEqual([]);
  });

  it('guards the whole guest surface, with a small justified exclusion list that is not stale', () => {
    expect(DISCOVERED_GUEST_FILES.length).toBeGreaterThanOrEqual(300);
    expect(DISCOVERED_GUEST_FILES).toContain('src/pages/SelfCheckIn.tsx');
    expect(DISCOVERED_GUEST_FILES).toContain('src/components/GuestAssistant.tsx');
    expect(DISCOVERED_GUEST_FILES).toContain('src/components/availability/AtlasBookingCalendar.tsx');
    for (const [file, reason] of Object.entries(GUARD_EXCLUSIONS)) {
      expect(existsSync(resolve(ROOT, file)), `stale exclusion ${file}`).toBe(true);
      expect(reason.length).toBeGreaterThan(10);
    }
    expect(Object.keys(GUARD_EXCLUSIONS).length).toBeLessThanOrEqual(10);
  });
  it.each(STRICT_ZERO_HARDCODED_FILES)(
    '%s has zero hardcoded English JSX text or static placeholders',
    (relPath) => {
      const source = readFileSync(resolve(ROOT, relPath), 'utf8');
      const findings = findHardcodedJsxEnglish(source, relPath);
      expect(
        findings,
        `Found hardcoded English in ${relPath}:\n${findings
          .map((f) => `  ${f.file}:${f.line} [${f.kind}] "${f.text}"`)
          .join('\n')}`,
      ).toEqual([]);
    },
  );

  it('every t() key referenced across extracted booking-flow files exists in en.json and every offered locale', () => {
    const en = loadLocaleFlat('en');
    const offered = getAvailableLanguages();
    const offeredMaps = new Map<string, Record<string, string>>(
      offered.map((lang) => [lang, loadLocaleFlat(lang)]),
    );

    const missing: string[] = [];
    const untranslated: string[] = [];
    let totalCalls = 0;

    for (const relPath of ALL_EXTRACTED_BOOKING_FILES) {
      const source = readFileSync(resolve(ROOT, relPath), 'utf8');
      const usages = extractTranslationKeyUsages(source, relPath);
      totalCalls += usages.length;

      for (const usage of usages) {
        const enVal = en[usage.key];
        if (typeof enVal !== 'string' || enVal.trim().length === 0) {
          missing.push(`${usage.file}:${usage.line} -> ${usage.key} (missing in en.json)`);
          continue;
        }
        for (const lang of offered) {
          if (lang === 'en') continue;
          const localized = offeredMaps.get(lang)?.[usage.key];
          if (typeof localized !== 'string' || localized.trim().length === 0) {
            missing.push(`${usage.file}:${usage.line} -> ${usage.key} (missing in ${lang}.json)`);
          } else if (localized === enVal) {
            untranslated.push(`${usage.file}:${usage.line} -> ${usage.key} (untranslated in ${lang}.json)`);
          }
        }
      }
    }

    expect(STRICT_ZERO_HARDCODED_FILES.length).toBeGreaterThanOrEqual(300);
    expect(totalCalls).toBeGreaterThanOrEqual(2500);
    expect(missing).toEqual([]);
    expect(untranslated).toEqual([]);
  });
});
