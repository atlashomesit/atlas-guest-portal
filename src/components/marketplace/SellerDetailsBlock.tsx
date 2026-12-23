import { useEffect, useState } from "react";

import { buildApiUrl } from "@/api/client";
import { SELLER_DOMAIN_BY_SLUG } from "@/config/marketplaceLegal";
import { useTranslation } from "@/hooks/useTranslation";
import { isMarketplaceSite } from "@/tenant/displayBrand";
import { parseLegalContactPack, type TenantLegalContactPack } from "@/tenant/tenantContext";

/**
 * GUEST-200: who sells this stay, on atlastays.com listing pages. Shows only what the host's own record holds;
 * a missing field is left out, never filled in.
 */
export default function SellerDetailsBlock({ tenantSlug }: { tenantSlug: string | null | undefined }) {
  const { t } = useTranslation();
  const slug = tenantSlug?.trim().toLowerCase() ?? "";
  const enabled = Boolean(slug) && isMarketplaceSite();
  const [found, setFound] = useState<{ slug: string; pack: TenantLegalContactPack; brandName: string } | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const ac = new AbortController();
    const domain = SELLER_DOMAIN_BY_SLUG[slug] ?? `${slug}.atlastays.com`;
    fetch(buildApiUrl(`/tenants/from-domain?domain=${encodeURIComponent(domain)}`), {
      headers: { Accept: "application/json" },
      signal: ac.signal,
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as Record<string, unknown>;
        // Never show another business as this home's seller.
        if (String(data.tenantSlug ?? "").toLowerCase() !== slug) return;
        const pack = parseLegalContactPack(data);
        if (pack) setFound({ slug, pack, brandName: String(data.brandName ?? "").trim() });
      })
      .catch(() => {
        // No details, no block.
      });
    return () => ac.abort();
  }, [enabled, slug]);

  if (!enabled || !found || found.slug !== slug) return null;
  const { pack, brandName } = found;
  const tradeName = pack.displayName?.trim() || pack.legalName?.trim();
  if (!tradeName) return null;
  const address = [pack.registeredAddress, pack.city, pack.state, pack.pincode]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(", ");
  const care = [pack.contactPhone, pack.contactEmail].map((v) => v?.trim()).filter(Boolean).join(" · ");
  // The API fills an unsaved legal name with the brand name; that is not a legal name, so it gets no label.
  const legalName = pack.legalName?.trim();
  const savedLegalName = legalName && legalName.toLowerCase() !== brandName.toLowerCase() ? legalName : undefined;
  const rows: Array<[string, string | undefined]> = [
    [t("marketplaceLegal.seller"), tradeName],
    [t("marketplaceLegal.legalName"), savedLegalName],
    [t("marketplaceLegal.address"), address],
    [t("marketplaceLegal.gstNumber"), pack.gstin?.trim()],
    [t("marketplaceLegal.sellerCare"), care],
  ];

  return (
    <section className="pp-section break-words" aria-label={t("marketplaceLegal.sellerTitle")} data-testid="seller-details">
      <div className="pp-section-head">
        <h2>{t("marketplaceLegal.sellerTitle")}</h2>
      </div>
      <dl className="space-y-1 text-sm">
        {rows
          .filter(([, value]) => Boolean(value))
          .map(([label, value]) => (
            <div key={label}>
              <dt className="inline font-semibold">{label}: </dt>
              <dd className="inline">{value}</dd>
            </div>
          ))}
      </dl>
    </section>
  );
}
