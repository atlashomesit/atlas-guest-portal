import { useEffect, useState } from "react";

import { buildApiUrl } from "@/api/client";
import { useTranslation } from "@/hooks/useTranslation";
import { isMarketplaceSite } from "@/tenant/displayBrand";

/** GET /api/public/listings/{id}/seller: only what the host saved. */
type Seller = {
  listingId: number;
  tradeName?: string | null;
  legalName?: string | null;
  registeredAddress?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  gstin?: string | null;
  gstinVerified?: boolean;
};

/**
 * GUEST-200 / GUEST-207: who sells this stay, on atlastays.com listing pages. Shows only what the host's own record
 * holds; a missing field is left out, never filled in.
 */
export default function SellerDetailsBlock({ listingId }: { listingId: number }) {
  const { t } = useTranslation();
  const enabled = listingId > 0 && isMarketplaceSite();
  const [found, setFound] = useState<Seller | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const ac = new AbortController();
    fetch(buildApiUrl(`/api/public/listings/${listingId}/seller`), {
      headers: { Accept: "application/json" },
      signal: ac.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        setFound((await res.json()) as Seller);
      })
      .catch(() => {
        // No details, no block.
      });
    return () => ac.abort();
  }, [enabled, listingId]);

  // Never show another home's seller while the next one loads.
  if (!enabled || !found || found.listingId !== listingId) return null;
  const clean = (v: string | null | undefined) => v?.trim() || undefined;
  const address = [found.registeredAddress, found.city, found.state, found.pincode].map(clean).filter(Boolean).join(", ");
  const care = [found.contactPhone, found.contactEmail].map(clean).filter(Boolean).join(" · ");
  const gstin = clean(found.gstin);
  const rows = (
    [
      [t("marketplaceLegal.seller"), clean(found.tradeName)],
      [t("marketplaceLegal.legalName"), clean(found.legalName)],
      [t("marketplaceLegal.address"), address],
      [t("marketplaceLegal.gstNumber"), gstin && !found.gstinVerified ? `${gstin} (${t("marketplaceLegal.gstNotVerified")})` : gstin],
      [t("marketplaceLegal.sellerCare"), care],
    ] as Array<[string, string | undefined]>
  ).filter(([, value]) => Boolean(value));
  if (rows.length === 0) return null;

  return (
    <section className="pp-section break-words" aria-label={t("marketplaceLegal.sellerTitle")} data-testid="seller-details">
      <div className="pp-section-head">
        <h2>{t("marketplaceLegal.sellerTitle")}</h2>
      </div>
      <dl className="space-y-1 text-sm">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="inline font-semibold">{label}: </dt>
            <dd className="inline">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
