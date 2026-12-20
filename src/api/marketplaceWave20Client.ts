import { buildApiUrl, getApiHeaders } from '@/api/client';
import type { PublicReviewPhoto } from '@/components/booking/GuestPortalWave20Cards';

export interface VerifiedReviewPhotoCandidate {
  reviewId: number;
  rating: number;
  isHidden: boolean;
  guestName: string;
  photoUrl: string;
  isPhotoHidden: boolean;
  reviewExcerpt?: string | null;
}

export interface HostResponsivenessRequest {
  hostTenantId: number;
  replyMinutesSamples: number[];
  confirmedBookings: number;
  totalBookingRequests: number;
}

export interface HostResponsivenessResult {
  tenantId: number;
  hasSufficientSample: boolean;
  sampleThreadCount: number;
  medianReplyMinutes: number | null;
  confirmationRatePercent: number | null;
  replySpeedBadge: string | null;
  isFastReply: boolean;
}

export interface GroupSearchOpenListingCandidate {
  propertyId: number;
  propertyName: string;
  listingId: number;
  listingName: string;
  maxGuests: number;
  allInQuoteInr: number;
  clusterRole?: string | null;
  parentListingId?: number | null;
}

export interface GroupSearchMatchResult {
  propertyId: number;
  propertyName: string;
  roomsCount: number;
  combinedMaxGuests: number;
  combinedAllInTotalInr: number;
  listingIds: number[];
  summaryLabel: string;
}

export interface IncludedPerkItem {
  code: string;
  label: string;
}

export interface NeighborhoodSummaryResult {
  listingId: number;
  vibeTags: string[];
  walkabilitySummary: string;
  nearbyHighlights: string[];
  updatedAtUtc?: string;
}

/** MKT-130 / MKT-135: POST /api/public/marketplace/verified-review-photos (enforces >= 4★ & non-hidden). */
export async function filterVerifiedReviewPhotosApi(
  candidates: VerifiedReviewPhotoCandidate[],
  signal?: AbortSignal,
): Promise<PublicReviewPhoto[]> {
  if (!candidates.length) return [];
  try {
    const res = await fetch(buildApiUrl('/api/public/marketplace/verified-review-photos'), {
      method: 'POST',
      headers: { ...getApiHeaders(), 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ candidates }),
      signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    if (!Array.isArray(data)) return [];
    return (data as PublicReviewPhoto[]).filter(
      (p) => Number(p.rating) >= 4 && !p.isHidden && !p.isPhotoHidden && Boolean(p.photoUrl),
    );
  } catch {
    return [];
  }
}

/** MKT-131 / MKT-135: POST /api/public/marketplace/host-responsiveness */
export async function computeHostResponsivenessApi(
  request: HostResponsivenessRequest,
  signal?: AbortSignal,
): Promise<HostResponsivenessResult | null> {
  if (!request.replyMinutesSamples || request.replyMinutesSamples.length < 5) return null;
  try {
    const res = await fetch(buildApiUrl('/api/public/marketplace/host-responsiveness'), {
      method: 'POST',
      headers: { ...getApiHeaders(), 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(request),
      signal,
    });
    if (!res.ok) return null;
    return (await res.json()) as HostResponsivenessResult;
  } catch {
    return null;
  }
}

/** MKT-132 / MKT-135: POST /api/public/marketplace/group-search */
export async function fetchCombinedGroupSearchApi(
  requestedGuests: number,
  openListings: GroupSearchOpenListingCandidate[],
  signal?: AbortSignal,
): Promise<GroupSearchMatchResult[]> {
  if (requestedGuests < 2 || openListings.length < 2) return [];
  try {
    const res = await fetch(buildApiUrl('/api/public/marketplace/group-search'), {
      method: 'POST',
      headers: { ...getApiHeaders(), 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ requestedGuests, openListings }),
      signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    return Array.isArray(data) ? (data as GroupSearchMatchResult[]) : [];
  } catch {
    return [];
  }
}

/** MKT-133 / MKT-135: POST /api/public/marketplace/included-perks */
export async function deriveIncludedPerksApi(
  mealPlanCode?: string | null,
  packageInclusions?: string[] | null,
  signal?: AbortSignal,
): Promise<IncludedPerkItem[]> {
  const hasMeal = Boolean(mealPlanCode && mealPlanCode.trim());
  const hasInclusions = Boolean(packageInclusions && packageInclusions.length > 0);
  if (!hasMeal && !hasInclusions) return [];
  try {
    const res = await fetch(buildApiUrl('/api/public/marketplace/included-perks'), {
      method: 'POST',
      headers: { ...getApiHeaders(), 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        mealPlanCode: mealPlanCode ?? null,
        packageInclusions: packageInclusions ?? null,
      }),
      signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as unknown;
    return Array.isArray(data) ? (data as IncludedPerkItem[]) : [];
  } catch {
    return [];
  }
}

/** MKT-134 / MKT-135: GET /api/public/marketplace/listings/{listingId}/neighborhood-summary (404 -> null). */
export async function fetchListingNeighborhoodSummaryApi(
  listingId: number,
  tenantSlug?: string | null,
  signal?: AbortSignal,
): Promise<NeighborhoodSummaryResult | null> {
  if (!Number.isFinite(listingId) || listingId <= 0) return null;
  try {
    const res = await fetch(
      buildApiUrl(`/api/public/marketplace/listings/${listingId}/neighborhood-summary`),
      {
        headers: { ...getApiHeaders(tenantSlug), Accept: 'application/json' },
        signal,
      },
    );
    if (res.status === 404 || !res.ok) return null;
    return (await res.json()) as NeighborhoodSummaryResult;
  } catch {
    return null;
  }
}
