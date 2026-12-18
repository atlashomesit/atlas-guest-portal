import { useState, useEffect } from 'react';
import { fetchPublicListings, type PublicListing } from '../api/listingClient';
import { getTenantContext } from '../tenant/tenantContext';
import { getTenantOverrides, getTenantPublicListingIdAllowlist } from '../tenant/tenantOverrides';
import { appendActiveTenantQuery, buildHomeUnitPath, getPropertySlug } from '../utils/navigation';
import { getCurrentLanguage } from '../i18n/i18n';
import { translate } from '@/i18n/i18n';

export type HomeLink = {
  roomNo: string;
  title: string;
  href: string;
};

export type PropertyListingsState = {
  homes: HomeLink[];
  /** Full API listing objects, keyed by listing id string. Available for components needing rich data (e.g. JSON-LD). */
  listingsById: Record<string, PublicListing>;
  isLoading: boolean;
  /** True when the API request failed and static tenant/default homes are shown instead. */
  usedFallback: boolean;
};

function mapPublicListingToHomeLink(listing: {
  id: number;
  name?: string;
  propertyName?: string;
}): HomeLink {
  const propertySlug = getPropertySlug({
    property_name: listing.propertyName,
    name: listing.name,
  });
  return {
    roomNo: String(listing.id),
    title: listing.name?.trim() || translate('sweep.listing3', { id: listing.id }),
    href: appendActiveTenantQuery(buildHomeUnitPath(propertySlug, listing.id)),
  };
}

export function usePropertyListings(): PropertyListingsState {
  const [homes, setHomes] = useState<HomeLink[]>([]);
  const [listingsById, setListingsById] = useState<Record<string, PublicListing>>({});
  const [isLoading, setIsLoading] = useState(false);
  const [usedFallback, setUsedFallback] = useState(false);
  const tenant = getTenantContext();

  const [langVersion, setLangVersion] = useState(0);

  useEffect(() => {
    const onLangChanged = () => setLangVersion((v) => v + 1);
    window.addEventListener('i18n-language-changed', onLangChanged);
    window.addEventListener('storage', onLangChanged);
    return () => {
      window.removeEventListener('i18n-language-changed', onLangChanged);
      window.removeEventListener('storage', onLangChanged);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    const load = async () => {
      setIsLoading(true);
      setUsedFallback(false);
      try {
        const currentLang = getCurrentLanguage();
        const listings = await fetchPublicListings(controller.signal, { locale: currentLang });
        if (cancelled) return;
        const overrides = getTenantOverrides(tenant?.slug);
        const tenantAllowedIds = getTenantPublicListingIdAllowlist(overrides);

        let filtered = listings;
        if (tenantAllowedIds.size > 0) {
          filtered = listings.filter((l) => tenantAllowedIds.has(l.id));
        }

        const mapped = filtered.map(mapPublicListingToHomeLink);
        mapped.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }));
        setHomes(mapped);
        const byId: Record<string, PublicListing> = {};
        for (const l of filtered) byId[String(l.id)] = l;
        setListingsById(byId);
      } catch (error) {
        if (cancelled || controller.signal.aborted) return;
        console.error('Error fetching /listings/public:', error);
        const overrides = getTenantOverrides(tenant?.slug);
        const shouldUseFallback = overrides.onlyApiListings !== true;
        console.warn(`API failed. Using fallback: ${shouldUseFallback}`);
        setUsedFallback(shouldUseFallback);
        setHomes([]);
        setListingsById({});
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [tenant?.slug, langVersion]);

  return { homes, listingsById, isLoading, usedFallback };
}
