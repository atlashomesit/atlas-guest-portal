import { useEffect, useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';

export interface ResolvedChainBranding {
  propertyId: number;
  subBrandId?: number | null;
  subBrandName?: string | null;
  brandTier?: string | null;
  displayName?: string | null;
  logoUrl?: string | null;
  primaryColor?: string | null;
  accentColor?: string | null;
  fontFamily?: string | null;
  resolvedFrom: string;
}

const SAFE_HEX_COLOR = /^#[0-9a-fA-F]{3,8}$/;
const SAFE_FONT_FAMILY = /^[a-zA-Z0-9,\-'"\s]+$/;

export function applyResolvedChainBrandingToDocument(branding: ResolvedChainBranding | null): () => void {
  if (typeof document === 'undefined' || !branding) return () => {};
  const root = document.documentElement;
  const previousPrimary = root.style.getPropertyValue('--brand-primary');
  const previousCta = root.style.getPropertyValue('--cta-primary');
  const previousAccent = root.style.getPropertyValue('--accent-primary');
  const previousFont = root.style.getPropertyValue('--font-brand');

  if (branding.primaryColor && SAFE_HEX_COLOR.test(branding.primaryColor.trim())) {
    const color = branding.primaryColor.trim();
    root.style.setProperty('--brand-primary', color);
    root.style.setProperty('--cta-primary', color);
  }
  if (branding.accentColor && SAFE_HEX_COLOR.test(branding.accentColor.trim())) {
    root.style.setProperty('--accent-primary', branding.accentColor.trim());
  }
  if (branding.fontFamily && SAFE_FONT_FAMILY.test(branding.fontFamily.trim())) {
    root.style.setProperty('--font-brand', branding.fontFamily.trim());
  }
  if (branding.resolvedFrom) {
    root.dataset.chainBrandingSource = branding.resolvedFrom;
  }

  return () => {
    if (previousPrimary) root.style.setProperty('--brand-primary', previousPrimary);
    else root.style.removeProperty('--brand-primary');
    if (previousCta) root.style.setProperty('--cta-primary', previousCta);
    else root.style.removeProperty('--cta-primary');
    if (previousAccent) root.style.setProperty('--accent-primary', previousAccent);
    else root.style.removeProperty('--accent-primary');
    if (previousFont) root.style.setProperty('--font-brand', previousFont);
    else root.style.removeProperty('--font-brand');
    delete root.dataset.chainBrandingSource;
  };
}

/**
 * CHN-121: Fetches resolved chain branding (SubBrand -> Property -> Tenant) from the public endpoint.
 */
export async function fetchResolvedChainBranding(
  propertyId: number,
  explicitTenant?: string | null,
  signal?: AbortSignal,
): Promise<ResolvedChainBranding | null> {
  if (!Number.isFinite(propertyId) || propertyId <= 0) return null;
  try {
    const res = await fetch(
      buildApiUrl(`/api/public/chain/properties/${Math.trunc(propertyId)}/resolved-branding`),
      {
        headers: { Accept: 'application/json', ...getApiHeaders(explicitTenant) },
        signal,
      },
    );
    if (!res.ok) return null;
    const data = (await res.json()) as ResolvedChainBranding | null;
    if (!data || typeof data !== 'object') return null;
    return data;
  } catch {
    return null;
  }
}

export function useResolvedChainBranding(propertyId?: number | null, explicitTenant?: string | null) {
  const [branding, setBranding] = useState<ResolvedChainBranding | null>(null);

  useEffect(() => {
    if (!propertyId || !Number.isFinite(propertyId) || propertyId <= 0) {
      setBranding(null);
      return;
    }
    const ctrl = new AbortController();
    let cleanupDoc: (() => void) | null = null;
    void fetchResolvedChainBranding(propertyId, explicitTenant, ctrl.signal).then((resolved) => {
      if (ctrl.signal.aborted) return;
      setBranding(resolved);
      cleanupDoc = applyResolvedChainBrandingToDocument(resolved);
    });
    return () => {
      ctrl.abort();
      cleanupDoc?.();
    };
  }, [propertyId, explicitTenant]);

  return branding;
}
