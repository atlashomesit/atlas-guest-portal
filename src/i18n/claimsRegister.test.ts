/**
 * Claims about booking sites (FOUNDER approved 2026-12-26, prod-bug-retro proposal check B).
 *
 * Every English string that names a travel site, "OTA", or says lowest / lower than /
 * cheaper / vs must be accounted for in claimsRegister.json. A figure worked out from
 * our own markup or commission settings is not evidence: only a price read from the
 * other site is.
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import enLocale from './locales/en.json';
import register from './claimsRegister.json';

const CLAIM_WORDS =
  /(?<![\p{L}\p{N}_])(airbnb|booking\.com|agoda|makemytrip|goibibo|expedia|otas?|lowest|lower than|cheaper|vs|best\s+rates?|best\s+rate\s+guarantee)(?![\p{L}\p{N}_])/iu;

/** Frozen on 2026-12-26. Remove entries as they are resolved; never add one. */
const UNMEASURED_CEILING = [
  'sweep.directVersusOtaPriceComparison',
  'sweep.directVsOtaTotal',
  'sweep.whyDirectBulletPricing',
  'corporateStays.rateCardSubheadingLive',
  'corporateStays.tierMonthlyPoint1',
];

const READING_FIELDS = ['site', 'room', 'dates', 'guests', 'readDate', 'figure'] as const;

function matchingKeys(node: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(node).flatMap(([k, v]) => {
    const path = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'string') return CLAIM_WORDS.test(v) ? [path] : [];
    return v && typeof v === 'object' ? matchingKeys(v as Record<string, unknown>, path) : [];
  });
}

const readings = register.readings as Record<string, Record<string, unknown>>;
const noPriceClaim = register.noPriceClaim as Record<string, string>;
const listed = [
  ...Object.keys(noPriceClaim),
  ...Object.keys(readings),
  ...register.unmeasuredAwaitingFounder,
];
const matches = matchingKeys(enLocale as unknown as Record<string, unknown>);

describe('claims about booking sites (claimsRegister.json)', () => {
  it('lists every English line that names a travel site or compares prices', () => {
    const unlisted = matches.filter((key) => !listed.includes(key));
    expect(
      unlisted,
      'New claim about a booking site or price. In src/i18n/claimsRegister.json either add the key to ' +
        '"noPriceClaim" with a short reason (only if it states no comparison and no lowest/best price), ' +
        'or add it to "readings" with site, room, dates, guests, readDate and figure as read from that site. ' +
        'A figure computed from our settings is not allowed. Otherwise reword or remove the line.',
    ).toEqual([]);
  });

  it('has no stale register key', () => {
    const stale = listed.filter((key) => !matches.includes(key));
    expect(stale, 'Remove these keys from claimsRegister.json: the line is gone or no longer matches.').toEqual([]);
  });

  it('lists each key once, with a reason or a complete reading', () => {
    expect(listed.filter((key, i) => listed.indexOf(key) !== i)).toEqual([]);
    for (const [key, reason] of Object.entries(noPriceClaim)) {
      expect(reason.trim(), `${key} needs a reason`).not.toBe('');
    }
    for (const [key, reading] of Object.entries(readings)) {
      for (const field of READING_FIELDS) {
        expect(String(reading[field] ?? '').trim(), `${key} reading needs "${field}"`).not.toBe('');
      }
      expect(JSON.stringify(reading), `${key}: computed from our settings is not a reading`).not.toMatch(
        /computed|markup|commission|settings/i,
      );
    }
  });

  it('only lets the unmeasured list shrink', () => {
    const added = register.unmeasuredAwaitingFounder.filter((key) => !UNMEASURED_CEILING.includes(key));
    expect(added, 'Do not add to "unmeasuredAwaitingFounder": get a reading or reword the line.').toEqual([]);
  });

  it('TASK-1040653: blocks unmeasured bestRateGuarantee / best-rates claims in locales, TrustBanner, OffersPage, and directBookingPromo', () => {
    const sweepKeys = (enLocale as unknown as { sweep?: Record<string, string> }).sweep ?? {};
    expect(sweepKeys).not.toHaveProperty('bestRateGuarantee');

    const guardedFiles = [
      '../components/commonComponents/footer/TrustBanner.tsx',
      '../pages/OffersPage.tsx',
      '../utils/directBookingPromo.ts',
    ];
    for (const rel of guardedFiles) {
      const source = readFileSync(resolve(__dirname, rel), 'utf8');
      const stripped = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      expect(stripped, `${rel} must not emit unmeasured best-rate claims`).not.toMatch(
        /bestRateGuarantee|best\s+rate\s+guarantee|best\s+rates?/i,
      );
    }
  });
});
