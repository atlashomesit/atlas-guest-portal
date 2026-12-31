/**
 * TASK-4925 / ADR-0081 D8 — "photoFirst" layout's full-bleed listings showcase.
 *
 * Founder-specified visual direction: "near-zero chrome ... huge full-bleed photography as the
 * primary content." This replaces `classic`'s uniform grid (`HomePage_Locations`) with a
 * vertical stack of edge-to-edge photo frames for this layout only — no card borders, no
 * shadows, no rounded corners; each listing IS one huge photograph with a minimal caption.
 *
 * Composes shared primitives ONLY — no forked booking/payment/listing-fetch logic
 * (AGENTS.md "Theme ≠ integration" HARD RULE), same precedent `coastal/ListingsGallery.tsx`
 * (TASK-4907) already established:
 *   - `useTenantListings()` — the same shared listing-data hook every other layout uses.
 *   - `useHomeCardPriceLines()` — the same quote hook the default grid reads (GUEST-065 item 1: the live
 *     price for the dates the guest picked, else "See the price for your dates"; never a static rate).
 *   - `getPropertySlug`/`buildHomeUnitPath` — the same shared navigation utilities.
 *   - `getListingDisplayName` — the same shared SKU/floor-id display-name mapping.
 *   - `OptimizedImage` — the shared responsive-image component.
 * No new data-fetching path, no new pricing formula, no new booking/payment code.
 *
 * AA contrast note (epic §3.11/AC15, this task's stop-and-ask): caption text sits on a
 * deterministic bottom-scrim gradient (`photofirst-stack.css`), never directly on unpredictable
 * photo content — same scrim treatment as the hero (`Home.css`), verified against a worst-case
 * pure-white tenant photo in `defaultColorTokens.ts`'s header comment.
 */
import { Link, useLocation } from "react-router-dom";
import { useTenantListings, type TenantPropertyRecord } from "../../hooks/useTenantListings";
import { useHomeCardPriceLines } from "../../hooks/useHomeCardPriceLines";
import { appendActiveTenantQuery, getPropertySlug, buildHomeUnitPath } from "../../utils/navigation";
import { getListingDisplayName } from "../../lib/listingDisplayName";
import { getPropertyDesignImage } from "../../config/branding";
import { sanitizeGuestImageUrl, filterGuestImageUrls } from "../../utils/guestImageUrl";
import { getUnitNoun, getTenantOverrides } from "../../tenant/tenantOverrides";
import { getTenantContext } from "../../tenant/tenantContext";
import OptimizedImage from "../../components/ui/OptimizedImage";
import GuestReadyHostBadge from "@/components/property/GuestReadyHostBadge";

const resolveCoverImage = (property: TenantPropertyRecord): string => {
  const filtered = filterGuestImageUrls(property.property_img ?? []);
  if (filtered.length > 0) return filtered[0];
  return sanitizeGuestImageUrl(getPropertyDesignImage(property.id)) ?? getPropertyDesignImage(property.id);
};

const PhotoFirstListingsStack = () => {
  const location = useLocation();
  const { properties } = useTenantListings();
  const priceLineFor = useHomeCardPriceLines(properties);
  const tenant = getTenantContext();
  const overrides = getTenantOverrides(tenant?.slug);
  const unitNoun = getUnitNoun(overrides);

  if (!properties.length) return null;

  return (
    <section
      className="photofirst-stack"
      aria-labelledby="photofirst-listings-heading"
      data-testid="photofirst-listings-stack"
    >
      <h2 id="photofirst-listings-heading" className="sr-only">
        {`Our ${unitNoun.capitalPlural}, available to book`}
      </h2>
      <div role="list" aria-label={`${unitNoun.capitalPlural} available to book`}>
        {properties.map((property, index) => {
          const listingId = property.listingId ?? Number(property.id);
          const slug = getPropertySlug({
            id: property.id,
            property_name: property.property_name,
          });
          const path = Number.isFinite(listingId)
            ? appendActiveTenantQuery(buildHomeUnitPath(slug, listingId), location.search)
            : "#";
          const title = getListingDisplayName(property.id, property.property_name);
          const priceLine = priceLineFor(property);

          return (
            <Link
              key={`${property.id}-${index}`}
              to={path}
              role="listitem"
              className="photofirst-stack-frame"
              aria-label={`See ${title}`}
              data-testid="photofirst-stack-frame"
            >
              <OptimizedImage
                src={resolveCoverImage(property)}
                fallbackSrcs={[getPropertyDesignImage(property.id)]}
                alt={title}
                width={1200}
                height={800}
                className="photofirst-stack-photo"
                wrapperClassName="photofirst-stack-photo-inner"
                sizes="100vw"
                loading={index < 1 ? "eager" : undefined}
                showSkeleton={false}
              />
              <div className="photofirst-stack-scrim" aria-hidden="true" />
              <div className="photofirst-stack-caption">
                <span className="photofirst-stack-title">{title}</span>
                <GuestReadyHostBadge earned={property.isGuestReadyHost} badge={property.engagementBadge} compact />
                {property.property_location && (
                  <span className="photofirst-stack-location">{property.property_location}</span>
                )}
                <span className="photofirst-stack-price" data-testid={priceLine.testId}>
                  {priceLine.text}
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
};

export default PhotoFirstListingsStack;
