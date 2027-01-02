// AGT-1116: Persist direct lead attribution (?src=ai_receptionist|instagram_link|whatsapp_qr, utm_source, utm_campaign)
// in sessionStorage (24h TTL) so browsing from one room to a sibling unit before checkout retains attribution.

const STORAGE_KEY = 'atlas_direct_lead_attribution';
const MAX_FIELD_LEN = 120;
export const DIRECT_LEAD_ATTRIBUTION_TTL_MS = 24 * 60 * 60 * 1000;

export type DirectLeadSrc = 'ai_receptionist' | 'instagram_link' | 'whatsapp_qr';

export interface StoredDirectLeadAttribution {
  src?: DirectLeadSrc | null;
  utmSource?: string | null;
  utmCampaign?: string | null;
  tenantSlug?: string | null;
  savedAt: number;
}

function normalizeDirectLeadSrc(raw: string | null | undefined): DirectLeadSrc | null {
  const normalized = raw?.trim().toLowerCase();
  if (normalized === 'ai_ig') {
    return 'ai_receptionist';
  }
  if (normalized === 'ai_receptionist' || normalized === 'instagram_link' || normalized === 'whatsapp_qr') {
    return normalized;
  }
  return null;
}

function sanitizeField(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed || trimmed.length > MAX_FIELD_LEN) return null;
  return trimmed;
}

function normalizeTenantSlug(raw: string | null | undefined): string | null {
  const clean = sanitizeField(raw)?.toLowerCase();
  return clean || null;
}

export function readDirectLeadAttribution(
  nowMs: number = Date.now(),
  tenantSlug?: string | null,
): StoredDirectLeadAttribution | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage?.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDirectLeadAttribution> | null;
    if (!parsed || typeof parsed.savedAt !== 'number' || !Number.isFinite(parsed.savedAt)) {
      window.sessionStorage?.removeItem(STORAGE_KEY);
      return null;
    }
    if (nowMs - parsed.savedAt > DIRECT_LEAD_ATTRIBUTION_TTL_MS) {
      window.sessionStorage?.removeItem(STORAGE_KEY);
      return null;
    }
    const storedTenant = normalizeTenantSlug(parsed.tenantSlug);
    const requestedTenant = normalizeTenantSlug(tenantSlug);
    if (storedTenant && (!requestedTenant || storedTenant !== requestedTenant)) {
      return null;
    }
    return {
      src: normalizeDirectLeadSrc(parsed.src),
      utmSource: sanitizeField(parsed.utmSource),
      utmCampaign: sanitizeField(parsed.utmCampaign),
      tenantSlug: storedTenant,
      savedAt: parsed.savedAt,
    };
  } catch {
    return null;
  }
}

export function captureDirectLeadAttribution(
  search: string,
  nowMs: number = Date.now(),
  tenantSlug?: string | null,
): StoredDirectLeadAttribution | null {
  if (typeof window === 'undefined') return null;
  try {
    const sp = new URLSearchParams(search || '');
    const utmSource = sanitizeField(sp.get('utm_source'));
    const utmCampaign = sanitizeField(sp.get('utm_campaign'));
    const explicitSrc = normalizeDirectLeadSrc(sp.get('src'));
    const normalizedUtmSource = utmSource?.toLowerCase();
    const inferredSrc =
      explicitSrc ??
      (normalizedUtmSource === 'ai_receptionist' || normalizedUtmSource === 'ai_ig' ? 'ai_receptionist' : null);
    const resolvedTenant = normalizeTenantSlug(sp.get('tenant') ?? tenantSlug);

    if (!inferredSrc && !utmSource && !utmCampaign) {
      return readDirectLeadAttribution(nowMs, resolvedTenant);
    }

    const existing = readDirectLeadAttribution(nowMs, resolvedTenant);
    const merged: StoredDirectLeadAttribution = {
      src: inferredSrc ?? existing?.src ?? null,
      utmSource: utmSource ?? existing?.utmSource ?? null,
      utmCampaign: utmCampaign ?? existing?.utmCampaign ?? null,
      tenantSlug: resolvedTenant ?? existing?.tenantSlug ?? null,
      savedAt: nowMs,
    };
    window.sessionStorage?.setItem(STORAGE_KEY, JSON.stringify(merged));
    return merged;
  } catch {
    return null;
  }
}

export function resolveDirectLeadSrc(
  search: string,
  nowMs: number = Date.now(),
  tenantSlug?: string | null,
): DirectLeadSrc | null {
  const sp = new URLSearchParams(search || '');
  const explicitSrc = normalizeDirectLeadSrc(sp.get('src'));
  if (explicitSrc) return explicitSrc;
  const utmSource = sanitizeField(sp.get('utm_source'));
  const normalizedUtmSource = utmSource?.toLowerCase();
  if (normalizedUtmSource === 'ai_receptionist' || normalizedUtmSource === 'ai_ig') return 'ai_receptionist';
  const resolvedTenant = normalizeTenantSlug(sp.get('tenant') ?? tenantSlug);
  return readDirectLeadAttribution(nowMs, resolvedTenant)?.src ?? null;
}

export function clearDirectLeadAttribution(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage?.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}
