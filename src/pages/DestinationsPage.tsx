import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";

import SEO from "@/components/SEO";
import { getTenantContext } from "@/tenant/tenantContext";
import { getTenantOverrides, shouldHideAtlasBranding } from "@/tenant/tenantOverrides";
import { isAtlastaysMarketplaceSurface, isMarketplaceMode } from "@/tenant/tenantResolver";
import { CITY_DIRECTORY } from "@/content/cities/cityDirectory";
import type { CityLandingSlug } from "@/content/cities/cityLandingSlugs";
import { countStaysByCity, fetchAllMarketplaceStays } from "@/utils/cityStayCounts";
import { useTranslation } from '@/hooks/useTranslation';

const stayCountLabel = (n: number): string => `${n} ${n === 1 ? "stay" : "stays"}`;

function DestinationsDirectory() {
  const { t } = useTranslation();
  const onMarketplace = isMarketplaceMode() && isAtlastaysMarketplaceSurface();
  const [counts, setCounts] = useState<Partial<Record<CityLandingSlug, number>>>({});

  useEffect(() => {
    // Counts come from the cross-tenant marketplace feed, so only the marketplace surface asks for them.
    if (!onMarketplace) return;
    const ac = new AbortController();
    fetchAllMarketplaceStays(ac.signal)
      .then((rows) => {
        if (!ac.signal.aborted) setCounts(countStaysByCity(rows));
      })
      .catch(() => {
        // A failed load leaves the cards without counts; the links still work.
      });
    return () => ac.abort();
  }, [onMarketplace]);

  // MKT-055: sort cities with live stays first (desc by count, preserving editorial order for ties)
  // and carry active brand / utm_* query params onto every city link.
  const carriedQuery = useMemo(() => {
    if (typeof window === "undefined") return "";
    const params = new URLSearchParams(window.location.search);
    const out = new URLSearchParams();
    for (const [k, v] of params.entries()) {
      if (k === "brand" || k === "tenant" || k.startsWith("utm_")) {
        out.set(k, v);
      }
    }
    const qs = out.toString();
    return qs ? `?${qs}` : "";
  }, []);

  const cities = useMemo(() => {
    return [...CITY_DIRECTORY].sort((a, b) => {
      const ca = counts[a.slug] ?? 0;
      const cb = counts[b.slug] ?? 0;
      if (cb !== ca) return cb - ca;
      return 0;
    });
  }, [counts]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 text-text-primary sm:px-6" data-testid="destinations-page">
      <SEO
        title={t('sweep.exploreDestinationsHomestaysAcrossIndia')}
        description="Browse homestay destinations across India: Goa, Coorg, Manali, Hyderabad, Bengaluru, Gurugram, Nashik, Guwahati and Jalandhar. Book direct with the host."
        url="/destinations"
      />
      <header className="mb-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-primary">{t('sweep.destinations')}</p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">{t('sweep.exploreDestinations')}</h1>
        <p className="mt-3 max-w-3xl text-sm text-text-muted">
          {t('sweep.pickACityToSeeIts')}
        </p>
      </header>
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="list">
        {cities.map((city) => {
          const count = counts[city.slug];
          return (
            <li key={city.slug}>
              <Link
                to={`${city.path}${carriedQuery}`}
                data-testid={`destination-card-${city.slug}`}
                className="flex h-full flex-col gap-1 rounded-2xl border border-border bg-bg-surface p-5 shadow-sm transition-all hover:border-border-subtle hover:shadow-md"
              >
                <span className="text-lg font-semibold">{city.name}</span>
                <span className="text-sm text-text-muted">{city.tagline}</span>
                {count ? (
                  <span className="mt-2 text-sm font-medium text-emerald-700" data-testid={`destination-count-${city.slug}`}>
                    {stayCountLabel(count)}
                  </span>
                ) : onMarketplace && Object.keys(counts).length > 0 ? (
                  <span className="mt-2 text-xs text-text-muted">{t('sweep.comingSoon')}</span>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * MKT-034: `/destinations` (alias `/explore`), the city directory. Like the `/homestays-in-{city}` guides it links to, it is
 * Atlas marketplace content: a white-label tenant domain is sent home rather than shown Atlas city guides.
 */
export default function DestinationsPage() {
  const tenant = getTenantContext();
  const overrides = getTenantOverrides(tenant?.slug);
  if (shouldHideAtlasBranding(tenant, overrides)) {
    return <Navigate to="/" replace />;
  }
  return <DestinationsDirectory />;
}
