import { buildApiUrl, getApiHeaders } from './client';
import type { DestinationOption } from '@/components/marketplace/airbnbSearch/types';

const TRAILING_PINCODE_RE = /[\s,-]+\d{5,6}$/;
const PINCODE_LABEL_RE = /^pin\s*code\b/i;

function normalizeCityLabel(raw: string): string | null {
  const cleaned = raw.trim().replace(TRAILING_PINCODE_RE, '').trim();
  if (!cleaned) return null;
  if (PINCODE_LABEL_RE.test(cleaned)) return null;
  if (!/[a-zA-Z]/.test(cleaned)) return null;
  return cleaned;
}

export async function fetchPublicCities(signal?: AbortSignal): Promise<DestinationOption[]> {
  const res = await fetch(buildApiUrl('/api/public/cities'), {
    headers: getApiHeaders(),
    signal,
  });
  if (!res.ok) return [];
  const body = (await res.json().catch(() => null)) as { cities?: Array<string | { name?: string; region?: string }> } | null;
  const list = body?.cities ?? [];
  const seen = new Set<string>();
  const out: DestinationOption[] = [];
  for (const c of list) {
    let rawLabel: string | null = null;
    let region = 'India';
    if (typeof c === 'string') {
      rawLabel = c;
    } else if (typeof c === 'object' && c !== null && typeof c.name === 'string') {
      rawLabel = c.name;
      region = c.region ?? 'India';
    }
    if (!rawLabel) continue;
    const label = normalizeCityLabel(rawLabel);
    if (!label) continue;
    const key = label.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ label, region, kind: 'city' });
  }
  return out;
}
