import { useTenantProcessingFee } from "../hooks/useTenantProcessingFee";
import { getTenantBrandName } from "../tenant/displayBrand";
import { paymentFeeCopy } from "../utils/paymentFeeCopy";
import { useTranslation } from "../i18n";

interface OwnerShareBadgeProps {
  /** Retained for callers; a room tariff cannot establish the host's actual settlement. */
  nightlyPrice?: number | null;
  className?: string;
  /** Marketplace callers must supply the listing's own fee, never the platform tenant's fee. */
  processingFeePercent?: number | null;
  /** GUEST-201: the guest pays on atlastays.com for this home, so the host keeps-more claim does not apply. */
  paidOnAtlastays?: boolean;
}

export default function OwnerShareBadge({ className = "", processingFeePercent, paidOnAtlastays = false }: OwnerShareBadgeProps) {
  const { t } = useTranslation();
  const brandName = getTenantBrandName();
  const tenantFee = useTenantProcessingFee(processingFeePercent === undefined);
  const percent = processingFeePercent === undefined ? tenantFee : processingFeePercent;
  const label = paidOnAtlastays ? t('propertyDetails.payOnAtlastays', { site: 'atlastays.com' }) : "Book direct — host keeps more";
  const tooltip = paidOnAtlastays ? label : `Direct booking via ${brandName} has no OTA commission. ${paymentFeeCopy({ percent })}`;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 ring-1 ring-inset ring-emerald-200 cursor-default ${className}`}
      title={tooltip}
      aria-label={paidOnAtlastays ? label : `${label}. ${tooltip}`}
    >
      🏦 {label}
    </span>
  );
}
