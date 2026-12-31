import { type CityLandingSlug } from "@/content/cities/cityLandingSlugs";

import CityLandingPage from "./CityLandingPage";

export type AtlasOnlyCityLandingProps = {
  citySlug: CityLandingSlug;
};

/**
 * GUEST-217 (supersedes TASK-7194 silent redirect to `/`):
 * `/homestays-in-{city}` always renders an honest city landing view and NEVER silently dumps
 * visitors onto the unfiltered `/` homepage. `CityLandingPage` itself filters the tenant's own
 * listings for that city, strips Atlas-specific editorial copy on non-Atlas/white-label tenants,
 * and shows an honest empty-city view with clickable available locations when the tenant has
 * zero listings in that city.
 */
export default function AtlasOnlyCityLanding({ citySlug }: AtlasOnlyCityLandingProps) {
  return <CityLandingPage citySlug={citySlug} />;
}
