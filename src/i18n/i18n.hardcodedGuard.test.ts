import { readFileSync } from 'node:fs';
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
 * Core guest booking-flow and stay files under strict zero-hardcoded-English
 * AST enforcement (GUEST-134 / R4-GuestI18n-Complete).
 */
const STRICT_ZERO_HARDCODED_FILES = [
  'src/pages/MarketplaceHomepage.tsx',
  'src/pages/Reserve.tsx',
  'src/pages/BookingConfirmationPage.tsx',
  'src/pages/YourBookingPage.tsx',
  'src/pages/RebookingAssistPage.tsx',
  'src/pages/MyBookingsPage.tsx',
  'src/pages/home/Home.tsx',
  'src/pages/PayLinkPage.tsx',
  'src/pages/ReviewSubmitPage.tsx',
  'src/components/GuestGuidebook.tsx',
  'src/components/commonComponents/footer/Footer.tsx',
  'src/components/homepage_components/homepage_locations/HomePage_Locations.tsx',
  'src/components/homepage_components/hotelBooking_form/BookingCard.tsx',
  'src/components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.tsx',
  'src/components/booking/BookingProgressSteps.tsx',
  'src/components/booking/ListingMismatchClaimDialog.tsx',
  'src/components/booking/BunkPreferenceSelector.tsx',
  'src/components/booking/CompanionArrivalHub.tsx',
  'src/components/booking/PreArrivalExtrasCard.tsx',
  'src/components/booking/SelfCheckoutCard.tsx',
  'src/components/booking/StayServiceRequestsCard.tsx',
  'src/components/booking/StaffTipCard.tsx',
  'src/components/booking/StayModifyCard.tsx',
  'src/components/commonComponents/navbar/Navbar.tsx',
  'src/components/availability/SearchAvailabilityWidget.tsx',
  'src/pages/SearchPage.tsx',
  'src/pages/SelfCheckIn.tsx',
  'src/pages/QrMenuPage.tsx',
  'src/components/availability/UnitBookingWidget.tsx',
  'src/pages/booking/GuestDetailsPage.tsx',
  'src/pages/StayExtensionPage.tsx',
  'src/pages/SecurityDepositPage.tsx',
  'src/pages/PreArrivalFormPage.tsx',
  'src/pages/QuickPayPage.tsx',
  'src/pages/contactus/ContactUs.tsx',
  'src/pages/Policies.tsx',
  'src/pages/FavoritesPage.tsx',
  'src/pages/GuestLoginPage.tsx',
  'src/pages/Amenities.tsx',
  'src/pages/GiftCertificatesPage.tsx',
  'src/pages/GroupHoldBookingPage.tsx',
] as const;

/**
 * Full set of booking-flow files whose `t(...)` key references are audited
 * against `en.json` and every offered locale (0 excluded core files).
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

    expect(STRICT_ZERO_HARDCODED_FILES.length).toBe(41);
    expect(totalCalls).toBeGreaterThanOrEqual(1200);
    expect(missing).toEqual([]);
    expect(untranslated).toEqual([]);
  });
});
