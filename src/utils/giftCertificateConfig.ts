import { useEffect, useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';

const configCache = new Map<string, boolean>();
const inflightCache = new Map<string, Promise<boolean>>();

export function clearGiftCertificateConfigCache(): void {
  configCache.clear();
  inflightCache.clear();
}

export async function fetchGiftCertificatesEnabled(tenantSlug: string): Promise<boolean> {
  const norm = tenantSlug.trim().toLowerCase();
  if (!norm) return false;
  if (configCache.has(norm)) return configCache.get(norm)!;
  const inflight = inflightCache.get(norm);
  if (inflight) return inflight;

  const promise = (async () => {
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/gift-certificates/config?tenantSlug=${encodeURIComponent(norm)}`),
        { headers: getApiHeaders(norm) },
      );
      if (!res.ok) {
        configCache.set(norm, false);
        return false;
      }
      const data = (await res.json()) as { onlinePurchaseEnabled?: boolean };
      const enabled = Boolean(data?.onlinePurchaseEnabled);
      configCache.set(norm, enabled);
      return enabled;
    } catch {
      return false;
    } finally {
      inflightCache.delete(norm);
    }
  })();

  inflightCache.set(norm, promise);
  return promise;
}

/**
 * BNB-115: Conditionally expose /gift-certificates navigation links only when the resolved host
 * has online gift certificate sales enabled (cached per tenant slug).
 */
export function useGiftCertificatesEnabled(
  tenantSlug: string | null | undefined,
  allowQuery = true,
): boolean {
  const norm = (tenantSlug || '').trim().toLowerCase();
  const [enabled, setEnabled] = useState<boolean>(() =>
    allowQuery && norm ? (configCache.get(norm) ?? false) : false,
  );

  useEffect(() => {
    if (!allowQuery || !norm) {
      setEnabled(false);
      return;
    }
    if (configCache.has(norm)) {
      setEnabled(configCache.get(norm)!);
      return;
    }
    let cancelled = false;
    void fetchGiftCertificatesEnabled(norm).then((val) => {
      if (!cancelled) setEnabled(val);
    });
    return () => {
      cancelled = true;
    };
  }, [norm, allowQuery]);

  return enabled;
}
