import { beforeEach, describe, expect, it } from 'vitest';
import {
  DIRECT_LEAD_ATTRIBUTION_TTL_MS,
  captureDirectLeadAttribution,
  clearDirectLeadAttribution,
  readDirectLeadAttribution,
  resolveDirectLeadSrc,
} from './directLeadAttribution';

describe('AGT-1116 directLeadAttribution (sessionStorage 24h TTL)', () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  it('persists src=ai_receptionist, utm_source, and utm_campaign across sibling-room hops with empty query params', () => {
    const t0 = 1_765_000_000_000;
    captureDirectLeadAttribution('?src=ai_receptionist&utm_source=whatsapp&utm_campaign=night_ai', t0);

    // Guest navigates from Atlas101 to sibling unit Atlas501_PH where URL has no query params
    expect(resolveDirectLeadSrc('', t0 + 60_000)).toBe('ai_receptionist');
    const stored = readDirectLeadAttribution(t0 + 60_000);
    expect(stored?.src).toBe('ai_receptionist');
    expect(stored?.utmSource).toBe('whatsapp');
    expect(stored?.utmCampaign).toBe('night_ai');
  });

  it('expires stored attribution after 24 hours', () => {
    const t0 = 1_765_000_000_000;
    captureDirectLeadAttribution('?src=ai_receptionist&utm_source=instagram&utm_campaign=dm_link', t0);

    expect(resolveDirectLeadSrc('', t0 + DIRECT_LEAD_ATTRIBUTION_TTL_MS)).toBe('ai_receptionist');
    expect(resolveDirectLeadSrc('', t0 + DIRECT_LEAD_ATTRIBUTION_TTL_MS + 1)).toBeNull();
    expect(readDirectLeadAttribution(t0 + DIRECT_LEAD_ATTRIBUTION_TTL_MS + 1)).toBeNull();
  });

  it('infers ai_receptionist when utm_source=ai_receptionist is supplied without src', () => {
    const t0 = 1_765_000_000_000;
    captureDirectLeadAttribution('?utm_source=ai_receptionist&utm_campaign=direct', t0);
    expect(resolveDirectLeadSrc('', t0 + 5_000)).toBe('ai_receptionist');
  });

  it('lets a newer explicit src in the URL override stored session attribution and clears cleanly', () => {
    const t0 = 1_765_000_000_000;
    captureDirectLeadAttribution('?src=ai_receptionist', t0);
    expect(resolveDirectLeadSrc('?src=instagram_link', t0 + 1_000)).toBe('instagram_link');
    clearDirectLeadAttribution();
    expect(readDirectLeadAttribution(t0 + 2_000)).toBeNull();
  });

  it('never leaks tenant-bound attribution to another tenant or an unspecified tenant', () => {
    const t0 = 1_765_000_000_000;
    captureDirectLeadAttribution('?tenant=tenant-a&src=ai_receptionist', t0);

    expect(resolveDirectLeadSrc('', t0 + 1_000, 'tenant-a')).toBe('ai_receptionist');
    expect(resolveDirectLeadSrc('', t0 + 1_000, 'tenant-b')).toBeNull();
    expect(resolveDirectLeadSrc('', t0 + 1_000, null)).toBeNull();
    expect(readDirectLeadAttribution(t0 + 1_000, null)).toBeNull();
    expect(readDirectLeadAttribution(t0 + 1_000)).toBeNull();
  });

  it('normalizes legacy src=ai_ig and utm_source=ai_ig to ai_receptionist', () => {
    const t0 = 1_765_000_000_000;
    const captured = captureDirectLeadAttribution('?src=ai_ig&utm_source=instagram&utm_campaign=ig_dm', t0);
    expect(captured?.src).toBe('ai_receptionist');
    expect(resolveDirectLeadSrc('', t0 + 5_000)).toBe('ai_receptionist');
    expect(resolveDirectLeadSrc('?src=AI_IG', t0 + 5_000)).toBe('ai_receptionist');

    clearDirectLeadAttribution();
    expect(resolveDirectLeadSrc('?utm_source=ai_ig', t0 + 10_000)).toBe('ai_receptionist');
  });
});
