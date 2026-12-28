/**
 * GUEST-201: an ATLASTAYS home on atlastays.com must not be sold with "pay the host directly" words. This check scans
 * source, locales and link-preview text: a new file that adds an old phrase fails here until it takes the condition.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(__dirname, '../..');
const OLD_PHRASE = /no middlem[ae]n|pay(s|ing)? (the |your )?host,? directly|zero (platform )?booking fees/i;

/** Files that hold an old phrase today, each with how it stays off an ATLASTAYS home. */
const ALLOWED: Record<string, string> = {
  'src/components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.tsx': 'ppPaidOnAtlastays',
  'src/themes/heritage/PropertyDetails.tsx': 'ppPaidOnAtlastays',
  'src/pages/OffersPage.tsx': 'offersPaidOnAtlastays',
  // GUEST-204 default-off legal draft prose explicitly contrasting atlastays-collected, host-direct, and inquiry listings.
  'src/content/legal/marketplaceLegalDraft.ts': 'MARKETPLACE_LEGAL_DRAFT_FLAGS.enabled',
  // A host's own website themes: that website is never atlastays.com.
  'src/themes/heritage/Home.tsx': "host's own website",
  'src/themes/coastal/Home.tsx': "host's own website",
  'src/themes/noir/Home.tsx': "host's own website",
  // The English dictionary; the keys are read only by the files above and by hosts' own home page.
  'src/i18n/locales/en.json': 'dictionary',
};

function walk(dir: string): string[] {
  return readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) => {
    const rel = `${dir}/${e.name}`;
    if (e.isDirectory()) return e.name.startsWith('__') ? [] : walk(rel);
    return /\.(tsx?|json)$/.test(e.name) && !/\.test\./.test(e.name) ? [rel] : [];
  });
}

describe('GUEST-201 money words', () => {
  const files = [...walk('src'), ...walk('functions')];

  it('no new file says the guest pays the host directly without the condition', () => {
    const offenders = files.filter((f) => OLD_PHRASE.test(readFileSync(path.join(root, f), 'utf8')) && !ALLOWED[f]);
    expect(offenders).toEqual([]);
  });

  it('the listing pages take the ATLASTAYS condition', () => {
    for (const [file, marker] of Object.entries(ALLOWED)) {
      if (marker === 'dictionary' || marker === "host's own website") continue;
      expect(readFileSync(path.join(root, file), 'utf8')).toContain(marker);
    }
  });

  it('every language has the Atlastays sentence', () => {
    for (const f of walk('src/i18n/locales')) {
      const json = JSON.parse(readFileSync(path.join(root, f), 'utf8'));
      expect(JSON.stringify(json), f).toContain('"payOnAtlastays"');
    }
  });
});
