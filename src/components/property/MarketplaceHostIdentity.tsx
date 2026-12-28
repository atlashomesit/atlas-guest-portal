import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import ReportListingModal from '@/components/marketplace/ReportListingModal';
import VerifiedLocationBadge from '@/components/marketplace/VerifiedLocationBadge';
import { buildApiUrl } from '@/api/client';
import { isMarketplaceMode } from '@/tenant/tenantResolver';
import HostIdentityLabel from './HostIdentityLabel';
import GuestReadyHostBadge, { type HostReadinessBadgeDto } from './GuestReadyHostBadge';
import { TopHostBadge, type TopHostStatsDto } from '@/components/marketplace/TopHostBadge';
import { useTranslation } from '@/hooks/useTranslation';

/** Read only the public marketplace DTO; tenant listing payloads never establish this claim. */
export default function MarketplaceHostIdentity({
  listingId,
  marketplace = isMarketplaceMode(),
  hostSlug,
}: {
  listingId: number | string | null | undefined;
  marketplace?: boolean;
  /** MKT-121: tenant slug for the public host profile link. */
  hostSlug?: string | null;
}) {
  const id = typeof listingId === 'string' && /^\d+$/.test(listingId) ? Number(listingId) : listingId;
  if (!marketplace || typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) return null;
  return <IdentityRead key={id} listingId={id} hostSlug={hostSlug} />;
}

function IdentityRead({ listingId, hostSlug }: { listingId: number; hostSlug?: string | null }) {
  const { t } = useTranslation();
  const [reportOpen, setReportOpen] = useState(false);
  const [result, setResult] = useState<{
    id: number;
    verified: boolean;
    topHost: boolean;
    topHostStats: TopHostStatsDto | null;
    locationVerified: boolean;
    isGuestReadyHost: boolean;
    engagementBadge: HostReadinessBadgeDto | null;
  } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(buildApiUrl(`/marketplace/properties/${listingId}`), { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error('Identity read unavailable');
        return response.json() as Promise<{
          listingId?: unknown;
          hostIdentityVerified?: unknown;
          topHost?: unknown;
          topHostStats?: TopHostStatsDto | null;
          isLocationVerified?: unknown;
          isGuestReadyHost?: unknown;
          engagementBadge?: HostReadinessBadgeDto | null;
        }>;
      })
      .then(data => {
        if (!controller.signal.aborted) {
          setResult({
            id: listingId,
            verified: data.listingId === listingId && data.hostIdentityVerified === true,
            topHost: data.listingId === listingId && data.topHost === true,
            topHostStats: data.topHostStats ?? null,
            locationVerified: data.listingId === listingId && data.isLocationVerified === true,
            isGuestReadyHost: data.listingId === listingId && data.isGuestReadyHost === true,
            engagementBadge: data.listingId === listingId ? (data.engagementBadge ?? null) : null,
          });
        }
      })
      .catch(() => { if (!controller.signal.aborted) setResult(null); });
    return () => controller.abort();
  }, [listingId]);
  const isSame = result?.id === listingId;
  return (
    <div className="flex flex-col gap-2">
      {isSame && result?.topHost && <TopHostBadge stats={result.topHostStats} />}
      {isSame && result?.isGuestReadyHost && <GuestReadyHostBadge earned badge={result.engagementBadge} />}
      <HostIdentityLabel marketplace verified={isSame && result?.verified === true} explain />
      <VerifiedLocationBadge verified={isSame && result?.locationVerified === true} />
      <div className="flex flex-wrap items-center gap-x-4">
        {hostSlug && (
          <Link
            to={`/host/${encodeURIComponent(hostSlug)}`}
            className="inline-flex min-h-[44px] items-center text-sm font-medium underline"
            data-testid="host-profile-link"
          >
            {t('sweep.aboutThisHost')}
          </Link>
        )}
        <button
          type="button"
          className="min-h-[44px] text-sm text-text-muted underline"
          onClick={() => setReportOpen(true)}
          data-testid="report-listing-button"
        >
          {t('sweep.reportThisListing')}
        </button>
      </div>
      <ReportListingModal listingId={listingId} open={reportOpen} onClose={() => setReportOpen(false)} />
    </div>
  );
}
