import { MARKETPLACE_LEGAL } from "@/config/marketplaceLegal";
import { useTranslation } from "@/hooks/useTranslation";
import { getMarketplaceSupportEmail, isMarketplaceSite } from "@/tenant/displayBrand";

/** GUEST-200: who runs atlastays.com. Renders nothing on a host's own site, or until the founder's facts are set. */
export default function MarketplaceLegalBlock({
  className = "",
  marketplace,
}: {
  className?: string;
  marketplace?: boolean;
}) {
  const { t } = useTranslation();
  const isMarketplace = marketplace ?? isMarketplaceSite();
  const legalName = MARKETPLACE_LEGAL.legalName.trim();
  const address = MARKETPLACE_LEGAL.headOfficeAddress.trim();
  const officer = MARKETPLACE_LEGAL.complaintsOfficerName.trim();
  if (!isMarketplace || !legalName || !address || !officer) return null;

  const primaryPhone = MARKETPLACE_LEGAL.customerCarePhone.trim();
  const secondaryPhone = MARKETPLACE_LEGAL.secondaryPhone.trim();
  const officerContact = [MARKETPLACE_LEGAL.complaintsOfficerEmail, MARKETPLACE_LEGAL.complaintsOfficerPhone]
    .map((v) => v.trim())
    .filter(Boolean);
  const carePhones = [
    primaryPhone ? `${primaryPhone} (Primary)` : "",
    secondaryPhone && secondaryPhone !== primaryPhone ? `${secondaryPhone} (Secondary)` : "",
  ].filter(Boolean);
  const care = [getMarketplaceSupportEmail(), ...carePhones].filter(Boolean);

  return (
    <div data-testid="marketplace-legal-block" className={`text-xs text-center space-y-1 break-words ${className}`}>
      <p>
        <strong>{legalName}</strong>
      </p>
      <p>
        {t("marketplaceLegal.headOffice")}: {address}
      </p>
      <p>
        {t("marketplaceLegal.customerCare")}: {care.join(" · ")}
      </p>
      <p>
        {t("marketplaceLegal.complaintsOfficer")}: {[officer, ...officerContact].join(" · ")}
      </p>
    </div>
  );
}
