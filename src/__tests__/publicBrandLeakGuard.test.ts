import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * TASK-10300052: Permanent static-asset white-label brand-leak guard over `public/`.
 *
 * ESLint covers `src/` and `functions/`, but static files in `public/` are served verbatim
 * across white-label tenant subdomains and custom domains. Fail fast if any host-impersonation
 * brand string appears in `public/embed.js`, `public/llms.txt`, or `public/images/*.svg`.
 *
 * Marketplace attribution (`atlastays.com`, `Powered by Atlas`, `Atlas PMS`) is intentionally allowed.
 */

const REPO_ROOT = resolve(import.meta.dirname, '../..');

const HOST_IMPERSONATION_PATTERNS: ReadonlyArray<{ label: string; regex: RegExp }> = [
  { label: 'atlashomestays.com', regex: /atlashomestays\.com/i },
  { label: 'Atlas Homestays', regex: /atlas\s*homestays/i },
  { label: 'Atlas Homes', regex: /\batlas\s+homes\b/i },
  { label: 'choosing Atlas', regex: /choosing\s+atlas/i },
  { label: 'Book with Atlas', regex: /book\s+with\s+atlas/i },
];

export function findHostImpersonationLeaks(content: string): string[] {
  const hits: string[] = [];
  for (const { label, regex } of HOST_IMPERSONATION_PATTERNS) {
    const match = content.match(regex);
    if (match) {
      hits.push(`${label} (matched "${match[0]}")`);
    }
  }
  return hits;
}

function getGuardedPublicFiles(): string[] {
  const imagesDir = join(REPO_ROOT, 'public', 'images');
  const svgFiles = readdirSync(imagesDir)
    .filter((name) => name.toLowerCase().endsWith('.svg'))
    .sort()
    .map((name) => `public/images/${name}`);

  return ['public/embed.js', 'public/llms.txt', ...svgFiles];
}

describe('TASK-10300052: public/ static asset brand-leak guard', () => {
  const guardedFiles = getGuardedPublicFiles();

  it('covers embed.js, llms.txt, and public/images/*.svg including the static map', () => {
    expect(guardedFiles).toContain('public/embed.js');
    expect(guardedFiles).toContain('public/llms.txt');
    expect(guardedFiles).toContain('public/images/atlas-homestays-static-map.svg');
  });

  it('contains zero host-impersonation brand leaks in guarded public/ static assets', () => {
    const violations: string[] = [];
    for (const relPath of guardedFiles) {
      const fullPath = join(REPO_ROOT, relPath);
      const text = readFileSync(fullPath, 'utf8');
      const hits = findHostImpersonationLeaks(text);
      for (const hit of hits) {
        violations.push(`${relPath}: ${hit}`);
      }
    }
    expect(violations).toEqual([]);
  });

  it('uses neutral iframe title in public/embed.js', () => {
    const embedJs = readFileSync(join(REPO_ROOT, 'public/embed.js'), 'utf8');
    expect(embedJs).toContain("iframe.title = 'Book your stay';");
    expect(embedJs).not.toMatch(/book\s+with\s+atlas/i);
  });

  it('flags all host-impersonation strings while allowing atlastays.com and Powered by Atlas', () => {
    expect(findHostImpersonationLeaks('Visit https://atlashomestays.com')).not.toEqual([]);
    expect(findHostImpersonationLeaks('Welcome to Atlas Homestays')).not.toEqual([]);
    expect(findHostImpersonationLeaks('Hosted by Atlas Homes')).not.toEqual([]);
    expect(findHostImpersonationLeaks('Thank you for choosing Atlas!')).not.toEqual([]);
    expect(findHostImpersonationLeaks("iframe.title = 'Book with Atlas';")).not.toEqual([]);

    expect(findHostImpersonationLeaks('Discover stays on https://atlastays.com')).toEqual([]);
    expect(findHostImpersonationLeaks('Official direct booking website powered by Atlas PMS.')).toEqual([]);
    expect(findHostImpersonationLeaks('Powered by Atlas')).toEqual([]);
  });
});
