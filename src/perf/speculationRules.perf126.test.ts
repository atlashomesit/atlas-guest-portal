import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  installSpeculationRules,
  prefetchListingDetails,
  buildSpeculationRules,
  SPECULATION_RULES_SCRIPT_ID,
  SPECULATION_RULES_MAX_URLS,
} from './speculationRules';

const urls = ['/homes/goa-villa/101', '/homes/goa-villa/102', 'https://evil.example/x'];

describe('PERF-126 speculation rules for property cards', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
  });

  it('injects a moderate prefetch rule for same-origin property URLs when Save-Data is off', () => {
    const written = installSpeculationRules(urls, { connection: { saveData: false, effectiveType: '4g' } }, document);
    expect(written).toBe(true);
    const script = document.getElementById(SPECULATION_RULES_SCRIPT_ID) as HTMLScriptElement;
    expect(script).not.toBeNull();
    expect(script.getAttribute('type')).toBe('speculationrules');
    const parsed = JSON.parse(script.textContent ?? '{}');
    expect(parsed.prefetch[0].eagerness).toBe('moderate');
    expect(parsed.prefetch[0].urls).toEqual(['/homes/goa-villa/101', '/homes/goa-villa/102']);
  });

  it('writes nothing and removes an old rule when Save-Data is on', () => {
    installSpeculationRules(urls, { connection: { saveData: false } }, document);
    expect(document.getElementById(SPECULATION_RULES_SCRIPT_ID)).not.toBeNull();

    const written = installSpeculationRules(urls, { connection: { saveData: true } }, document);
    expect(written).toBe(false);
    expect(document.getElementById(SPECULATION_RULES_SCRIPT_ID)).toBeNull();
  });

  it('also suppresses on slow connections (2g) so data-light guests never prefetch', () => {
    const written = installSpeculationRules(urls, { connection: { effectiveType: '2g' } }, document);
    expect(written).toBe(false);
    expect(document.querySelectorAll('script[type="speculationrules"]').length).toBe(0);
  });

  it('caps the number of prefetched URLs', () => {
    const many = Array.from({ length: 20 }, (_, i) => `/homes/x/${i}`);
    const parsed = JSON.parse(buildSpeculationRules(many));
    expect(parsed.prefetch[0].urls.length).toBe(SPECULATION_RULES_MAX_URLS);
  });

  it('does not inject when there are no usable same-origin URLs', () => {
    expect(installSpeculationRules(['https://other.example/a'], { connection: {} }, document)).toBe(false);
    expect(document.getElementById(SPECULATION_RULES_SCRIPT_ID)).toBeNull();
  });
});

describe('PERF-126 listing API prefetch', () => {
  it('prefetches at most 3 unique ids when Save-Data is off', () => {
    const calls: Array<number | string> = [];
    const n = prefetchListingDetails([1, 1, 2, 3, 4], { connection: { saveData: false } }, async (id) => { calls.push(id); });
    expect(n).toBe(3);
    expect(calls).toEqual([1, 2, 3]);
  });
  it('does nothing under Save-Data or 2g', () => {
    const f = vi.fn(async () => undefined);
    expect(prefetchListingDetails([1, 2], { connection: { saveData: true } }, f)).toBe(0);
    expect(prefetchListingDetails([1, 2], { connection: { effectiveType: '2g' } }, f)).toBe(0);
    expect(f).not.toHaveBeenCalled();
  });
  it('swallows fetch failures', () => {
    expect(() => prefetchListingDetails([1], null, () => Promise.reject(new Error('x')))).not.toThrow();
  });
});
