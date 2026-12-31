import { Link } from "react-router-dom";
import SEO from "../SEO";
import { Card } from "../ui/Card";
import { Typography } from "../ui/Typography";
import {
  formatDisplayNumber,
  formatMarketplaceSecondaryNumber,
  getMarketplaceSecondaryTelLink,
  getMarketplaceSecondaryWhatsAppLink,
  getTelLink,
  getWhatsAppLink,
} from "@/config/contact";
import { MARKETPLACE_LEGAL } from "@/config/marketplaceLegal";
import { getMarketplaceSupportEmail, MARKETPLACE_BRAND_BASELINE } from "@/tenant/displayBrand";
import { buildGoogleMapsHref } from "@/utils/mapsUrl";
import { useTranslation } from "@/hooks/useTranslation";

/**
 * Marketplace `/location` view for `atlastays.com` / `?brand=atlastays`.
 * Renders immediately without waiting on single-tenant listing fetches or the Google Maps JS SDK,
 * showing the registered head office and links to explore stays across India.
 */
export default function MarketplaceLocationView() {
  const { t } = useTranslation();
  const legalName = MARKETPLACE_LEGAL.legalName.trim();
  const address = MARKETPLACE_LEGAL.headOfficeAddress.trim();
  const supportEmail = getMarketplaceSupportEmail();
  const phoneDisplay = formatDisplayNumber("business", { marketplace: true });
  const telHref = getTelLink("business", { marketplace: true });
  const whatsappHref = getWhatsAppLink("business", { marketplace: true });
  const secondaryPhoneDisplay = formatMarketplaceSecondaryNumber({ marketplace: true });
  const secondaryTelHref = getMarketplaceSecondaryTelLink({ marketplace: true });
  const secondaryWhatsappHref = getMarketplaceSecondaryWhatsAppLink({ marketplace: true });
  const mapsHref = buildGoogleMapsHref({
    propertyAddress: address,
    propertyName: legalName || MARKETPLACE_BRAND_BASELINE,
  });

  return (
    <div
      className="px-4 md:px-10 lg:px-20 pt-8 pb-24 sm:py-12 lg:py-16 bg-bg-muted"
      data-testid="marketplace-location-view"
    >
      <SEO
        title={t("sweep.locationNeighborhood", { tenantName: MARKETPLACE_BRAND_BASELINE })}
        description={`Registered head office and pan-India homestay destinations for ${MARKETPLACE_BRAND_BASELINE}${legalName ? `, operated by ${legalName}` : ""}.`}
        siteName={MARKETPLACE_BRAND_BASELINE}
        url="/location"
      />

      <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8">
        <header className="space-y-2 sm:space-y-3 text-center">
          <Typography as="h1" variant="h1" className="text-text-primary">
            {t("sweep.locationNeighborhood2")}
          </Typography>
          <Typography className="text-text-muted text-base sm:text-lg">
            {legalName
              ? `${MARKETPLACE_BRAND_BASELINE}, operated by ${legalName} — connecting guests with verified stays across India.`
              : `${MARKETPLACE_BRAND_BASELINE} — connecting guests with verified stays across India.`}
          </Typography>
        </header>

        <Card className="space-y-5 p-6 sm:p-8 text-center" data-testid="marketplace-head-office-card">
          <div className="space-y-2">
            <Typography as="h2" variant="h2" className="text-text-primary">
              {t("marketplaceLegal.headOffice")}
            </Typography>
            {legalName && (
              <Typography className="text-text-primary font-semibold">{legalName}</Typography>
            )}
            {address && (
              <Typography className="text-text-muted max-w-2xl mx-auto">{address}</Typography>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-text-muted">
            {telHref && phoneDisplay && (
              <a
                href={telHref}
                className="inline-flex min-h-[44px] items-center justify-center px-2 font-medium text-cta-primary underline underline-offset-2"
              >
                {phoneDisplay} ({t("marketplaceLegal.primaryPhoneLabel")})
              </a>
            )}
            {secondaryTelHref && secondaryPhoneDisplay && (
              <a
                href={secondaryTelHref}
                className="inline-flex min-h-[44px] items-center justify-center px-2 font-medium text-cta-primary underline underline-offset-2"
              >
                {secondaryPhoneDisplay} ({t("marketplaceLegal.secondaryPhoneLabel")})
              </a>
            )}
            {supportEmail && (
              <a
                href={`mailto:${supportEmail}`}
                className="inline-flex min-h-[44px] items-center justify-center px-2 font-medium text-cta-primary underline underline-offset-2 break-all"
              >
                {supportEmail}
              </a>
            )}
            {whatsappHref && phoneDisplay && (
              <a
                href={whatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center px-2 font-medium text-cta-primary underline underline-offset-2"
              >
                {t("footer.whatsappLabel")} {phoneDisplay} ({t("marketplaceLegal.primaryPhoneLabel")})
              </a>
            )}
            {secondaryWhatsappHref && secondaryPhoneDisplay && (
              <a
                href={secondaryWhatsappHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] items-center justify-center px-2 font-medium text-cta-primary underline underline-offset-2"
              >
                {t("footer.whatsappLabel")} {secondaryPhoneDisplay} ({t("marketplaceLegal.secondaryPhoneLabel")})
              </a>
            )}
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-3 items-center justify-center pt-2">
            {mapsHref && (
              <a
                className="rb-button rb-button--secondary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center"
                href={mapsHref}
                rel="noopener noreferrer"
                target="_blank"
              >
                {t("confirmation.openInGoogleMaps")}
              </a>
            )}
            <Link
              to="/destinations?brand=atlastays"
              className="rb-button rb-button--primary inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center"
            >
              {t("sweep.exploreDestinations")}
            </Link>
            <Link
              to="/contact?brand=atlastays"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-lg border border-border-subtle bg-bg-surface px-5 py-2.5 text-sm font-semibold text-text-primary hover:border-cta-primary transition"
            >
              {t("footer.contact")}
            </Link>
          </div>
        </Card>
      </div>
    </div>
  );
}
