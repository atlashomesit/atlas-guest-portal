import type { ListingDetail } from '../api/listingClient';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { dedupedJsonFetch } from '@/api/dedupedJsonFetch';
import { getTenantContext } from '@/tenant/tenantContext';
import { getTenantOverrides, getTenantListingAddress } from '@/tenant/tenantOverrides';
import { resolveEffectiveListingAddress } from '@/utils/listingAddress';
import { getListingDisplayName } from '@/lib/listingDisplayName';

const normalizeListingPayload = (
  payload: Record<string, unknown>,
  fallbackId: string,
): ListingDetail => {
  const overrides = getTenantOverrides(getTenantContext()?.slug);
  const rawId = payload.id ?? payload.listingId ?? fallbackId;
  const numId = Number(rawId);
  const override = getTenantListingAddress(overrides, Number.isFinite(numId) ? numId : null);
  const resolvedAddress = resolveEffectiveListingAddress(payload, override);
  return {
    ...payload,
    id: rawId as string | number,
    propertyId: (payload.propertyId ?? payload.property_id ?? payload.propertyID) as
      | string
      | number
      | undefined,
    name: (payload.name ?? payload.property_name ?? payload.title) as string | undefined,
    propertyAddress: resolvedAddress,
    address: typeof payload.address === 'string' && payload.address.trim() ? payload.address.trim() : null,
    locationAddress: typeof payload.locationAddress === 'string' && payload.locationAddress.trim()
      ? payload.locationAddress.trim()
      : typeof payload.propertyLocationAddress === 'string' && payload.propertyLocationAddress.trim()
        ? payload.propertyLocationAddress.trim()
        : null,
  };
};

const normalizeMatchValue = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, '');

/** Names shorter than this must not use "param includes name" matching (TASK-1185: "in"/"id" inside "invalid-…"). */
const MIN_NORMALIZED_NAME_LEN_FOR_PARAM_INCLUDES = 8;

const coercePublicListingsArray = (payload: unknown): Record<string, unknown>[] => {
  if (Array.isArray(payload)) {
    return payload.filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object');
  }
  if (payload && typeof payload === 'object') {
    const items = (payload as { items?: unknown }).items;
    if (Array.isArray(items)) {
      return items.filter((e): e is Record<string, unknown> => Boolean(e) && typeof e === 'object');
    }
  }
  return [];
};

const isAbortLikeError = (error: unknown, signal?: AbortSignal) => {
  if (signal?.aborted === true) {
    return true;
  }

  if (!error || typeof error !== 'object') {
    return false;
  }

  const name = (error as { name?: string }).name;
  if (name === 'AbortError') {
    return true;
  }

  const message = (error as { message?: string }).message;
  if (typeof message === 'string' && message.toLowerCase().includes('aborted')) {
    return true;
  }

  return false;
};
export const resolveListing = async (
  param: string,
  signal?: AbortSignal,
  tenantSlug?: string | null,
  locale?: string | null,
): Promise<ListingDetail | null> => {
  const headers = getApiHeaders(tenantSlug);
  const normLocale = locale?.trim().toLowerCase().split(/[-_]/)[0];
  const localeQs = normLocale && normLocale !== 'en' ? `?locale=${encodeURIComponent(normLocale)}` : '';

  const attemptResolveListing = async (): Promise<{
    listing: ListingDetail | null;
    error?: Error;
  }> => {
    const singleListingUrl = buildApiUrl(`/listings/${encodeURIComponent(param)}${localeQs}`);
    try {
      const result = await dedupedJsonFetch(singleListingUrl, { signal, headers });
      if (result.ok && result.body && typeof result.body === 'object') {
        return { listing: normalizeListingPayload(result.body as Record<string, unknown>, param) };
      }

      if (result.status !== 404) {
        const msg = `Request failed (${result.status})`;
        console.error(`[resolveListing] API Error (${result.status}):`, result.body ?? msg);
        return { listing: null, error: new Error(msg) };
      }

      // TASK-7824: when the URL already carries a numeric listing id, do not
      // pull GET /listings/public (264 KB) to resolve an id the path already has.
      // Slug-only params still use the catalog fallback below.
      if (/^\d+$/.test(param)) {
        return { listing: null };
      }
    } catch (error) {
      if (isAbortLikeError(error, signal)) {
        return { listing: null };
      }
      console.error('[resolveListing] Error during direct lookup:', error);
      return { listing: null, error: error as Error };
    }

    const listEndpoint = buildApiUrl(`/listings/public${localeQs}`);
    try {
      const listResult = await dedupedJsonFetch(listEndpoint, { signal, headers });

      if (!listResult.ok) {
        const msg =
          typeof listResult.body === 'object' && listResult.body
            ? JSON.stringify(listResult.body)
            : `Request failed (${listResult.status})`;
        console.error('[resolveListing] Failed to fetch public listings:', msg);
        return {
          listing: null,
          error: new Error(msg),
        };
      }

      const listingRows = coercePublicListingsArray(listResult.body);

      const normalizedParam = normalizeMatchValue(param);
      const atlasParam = `atlas${normalizedParam}`;
      const paramIsAllDigits = /^\d+$/.test(normalizedParam);
      const allowLooseNameIncludesParam =
        normalizedParam.length >= 4 || paramIsAllDigits;

      // Try to find a match using different strategies
      const match = listingRows.find((entry) => {
        const payload = entry;
        const name = (payload.name ?? payload.property_name ?? payload.title ?? payload.listingName) as
          | string
          | undefined;

        if (typeof name !== 'string' || !name.trim()) return false;

        const rawDisplayName = (payload.displayName ?? payload.DisplayName) as string | undefined;
        const resolvedDisplayName = getListingDisplayName(
          (payload.id ?? payload.listingId) as string | number | undefined,
          name,
          rawDisplayName,
        );
        const atlasDigitsMatch = name.trim().match(/^atlas[-_\s]*(\d{3})\b/i);
        const candidateNames = [
          name,
          rawDisplayName,
          resolvedDisplayName,
          ...(atlasDigitsMatch ? [`room${atlasDigitsMatch[1]}`, `atlashomesroom${atlasDigitsMatch[1]}`] : []),
        ].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);

        return candidateNames.some((candidate) => {
          const normalizedName = normalizeMatchValue(candidate);
          if (!normalizedName) return false;

          // 1. Exact match with the provided param
          if (normalizedName === normalizedParam) return true;

          // 2. Match with "atlas" prefix
          if (normalizedName === atlasParam) return true;

          // 3. Match when param is a substring of the name (e.g., "501" matches "Atlas501_PH")
          if (allowLooseNameIncludesParam && normalizedName.includes(normalizedParam)) return true;

          // 4. Match when name is a substring of the param (strict min length — avoids "in"/"id" in "invalid-…")
          if (
            normalizedName.length >= MIN_NORMALIZED_NAME_LEN_FOR_PARAM_INCLUDES &&
            normalizedParam.includes(normalizedName)
          ) {
            return true;
          }

          return false;
        });
      }) as Record<string, unknown> | undefined;

      const resolved = match ? normalizeListingPayload(match, param) : null;

      return { listing: resolved };
    } catch (error) {
      if (isAbortLikeError(error, signal)) {
        return { listing: null };
      }
      console.error('[resolveListing] Error during listing search:', error);
      return { listing: null, error: error as Error };
    }
  };

  const primaryResult = await attemptResolveListing();
  if (primaryResult.error) {
    throw primaryResult.error;
  }

  return primaryResult.listing;
};
