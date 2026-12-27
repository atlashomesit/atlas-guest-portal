import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { buildApiUrl } from "@/api/client";
import { buildHomeUnitPath, getPropertySlug } from "@/utils/navigation";
import VerifiedLocationBadge from "@/components/marketplace/VerifiedLocationBadge";
import GuestReadyHostBadge, { type HostReadinessBadgeDto } from "@/components/property/GuestReadyHostBadge";
import { useTranslation } from '@/hooks/useTranslation';

type HostListing = {
  id: number;
  tenantSlug?: string;
  title?: string;
  city?: string;
  maxGuests?: number;
  slug?: string;
  coverImageUrl?: string | null;
  isLocationVerified?: boolean;
  isGuestReadyHost?: boolean;
  engagementBadge?: HostReadinessBadgeDto | null;
};

type HostProfile = {
  slug: string;
  displayName: string;
  bio?: string | null;
  hostingSinceYear?: number | null;
  hostIdentityVerified: boolean;
  isGuestReadyHost?: boolean;
  engagementBadge?: HostReadinessBadgeDto | null;
  spokenLanguages: string[];
  averageRating?: number | null;
  reviewCount: number;
  listings: HostListing[];
};

export default function MarketplaceHostProfilePage() {
  const { t } = useTranslation();
  const { slug } = useParams<{ slug: string }>();
  const [profile, setProfile] = useState<HostProfile | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const trimmedSlug = slug?.trim() ?? "";
    if (!trimmedSlug) {
      setProfile(null);
      setError(true);
      return;
    }
    const ac = new AbortController();
    setProfile(null);
    setError(false);
    void fetch(buildApiUrl(`/marketplace/hosts/${encodeURIComponent(trimmedSlug)}`), { signal: ac.signal })
      .then(async (res) => {
        if (!res.ok) throw new Error("missing");
        return res.json() as Promise<HostProfile>;
      })
      .then((data) => {
        if (!ac.signal.aborted) setProfile(data);
      })
      .catch(() => {
        if (!ac.signal.aborted) setError(true);
      });
    return () => ac.abort();
  }, [slug]);

  if (error) {
    return (
      <div className="container mx-auto px-4 py-6 sm:py-10 max-w-xl" data-testid="host-profile-missing">
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1 space-y-4">
          <h1 className="text-xl font-semibold text-text-primary">{t('sweep.hostProfileNotFound')}</h1>
          <Link
            to="/"
            className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] transition hover:opacity-90"
          >
            {t('sweep.backToStays')}
          </Link>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="container mx-auto px-4 py-6 sm:py-10 max-w-xl" data-testid="host-profile-loading">
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1">
          <h1 className="text-xl font-semibold text-text-primary">{t('sweep.loadingHostProfile')}</h1>
          <p role="status" className="mt-2 text-sm text-text-muted">{t('common.loading')}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto px-4 py-6 pb-10 sm:py-8 max-w-3xl" data-testid="host-profile-page">
      <Link to="/" className="inline-flex min-h-[44px] items-center text-sm font-medium text-brand-primary underline underline-offset-2 mb-3">
        {t('sweep.allStays')}
      </Link>
      <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1">
        <h1 className="text-2xl font-semibold text-text-primary break-words">{profile.displayName}</h1>
        {(profile.isGuestReadyHost || profile.engagementBadge) && (
          <div className="mt-2">
            <GuestReadyHostBadge earned={profile.isGuestReadyHost} badge={profile.engagementBadge} />
          </div>
        )}
        {profile.hostIdentityVerified && (
          <p className="text-sm text-emerald-700 mt-1" data-testid="host-kyc-verified">
            {t('sweep.identityVerified')}
          </p>
        )}
        {profile.hostingSinceYear && (
          <p className="text-sm text-text-muted mt-1">{t('sweep.hostingSince', { hostingSinceYear: profile.hostingSinceYear })}</p>
        )}
        {profile.spokenLanguages.length > 0 && (
          <p className="text-sm text-text-secondary mt-2">Languages: {profile.spokenLanguages.join(", ")}</p>
        )}
        {profile.averageRating != null && profile.reviewCount > 0 && (
          <p className="text-sm font-medium mt-2">{t('sweep.guestReviews', { toFixed: profile.averageRating.toFixed(1), reviewCount: profile.reviewCount })}</p>
        )}
        {profile.bio?.trim() && <p className="text-sm text-text-secondary mt-4 whitespace-pre-wrap break-words">{profile.bio}</p>}
      </div>
      <section className="mt-6 sm:mt-8">
        <h2 className="text-lg font-semibold mb-3 text-text-primary">{t('sweep.staysByThisHost')}</h2>
        <ul className="space-y-3">
          {profile.listings.map((l) => {
            // Same address as the search cards; "/homes/{id}" alone is a legacy route that finds nothing.
            const path = buildHomeUnitPath(getPropertySlug({ property_name: l.title ?? "" }), l.id);
            const href = `${path}?tenant=${encodeURIComponent(l.tenantSlug ?? profile.slug)}&brand=atlastays`;
            return (
              <li key={l.id} className="rounded-2xl border border-border-subtle bg-bg-surface p-4 shadow-level1">
                {l.coverImageUrl && (
                  <img src={l.coverImageUrl} alt="" loading="lazy" className="mb-3 aspect-video w-full rounded-lg object-cover" />
                )}
                <Link to={href} className="inline-flex min-h-[44px] w-full items-center font-semibold text-text-primary hover:underline">
                  {l.title ?? `Listing ${l.id}`}
                </Link>
                <p className="text-sm text-text-muted mt-0.5">
                  {[l.city, l.maxGuests ? `Up to ${l.maxGuests} guests` : null].filter(Boolean).join(" · ")}
                </p>
                <VerifiedLocationBadge verified={l.isLocationVerified} />
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}