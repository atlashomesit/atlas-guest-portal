import React from 'react';
import { ShieldCheck, Tag, MessageCircle, Lock } from 'lucide-react';
import { useTenantProcessingFee } from '@/hooks/useTenantProcessingFee';
import { getTenantContext } from '@/tenant/tenantContext';
import { isMarketplacePricingSurface } from '@/api/client';
import { useTranslation } from '@/hooks/useTranslation';

export const TrustBanner: React.FC = () => {
  const { t } = useTranslation();
    // TASK-1040653 / TASK-1040676: never render an unmeasured "Best Rate Guarantee" claim without
    // a timestamped live OTA price reading. Gate the factual "Transparent direct pricing" item on
    // zero add-on fee AND non-marketplace direct host surfaces (excluding both marketplace root
    // and ?brand=atlastays via !isAtlastaysSurface).
    const feePercent = useTenantProcessingFee();
    const isMarketplaceRoot = getTenantContext()?.isMarketplaceRoot === true;
    const isAtlastaysSurface = isMarketplacePricingSurface();
    const showTransparentDirectPricing = feePercent === 0 && !isMarketplaceRoot && !isAtlastaysSurface;

    const items = [
        {
            title: isAtlastaysSurface ? t('sweep.verifiedReservationGuarantee') : t('sweep.bookDirectWithTheHost'),
            icon: ShieldCheck,
        },
        ...(showTransparentDirectPricing
            ? [{
                title: t('sweep.transparentDirectPricing'),
                icon: Tag,
            }]
            : []),
        {
            title: t('sweep.directHostWhatsappSupport'),
            icon: MessageCircle,
        },
        {
            title: t('sweep.securePayments'),
            icon: Lock,
        }
    ];

    // Three items fill one even row; four items keep the original 2x2 / 4-across grid.
    const gridClass = items.length === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : 'grid-cols-2 lg:grid-cols-4';

    return (
        <div className="bg-bg-surface border-y border-border-subtle py-8 max-sm:py-6">
            <div className="mx-auto max-w-[1240px] px-4 md:px-8">
                <div className={`grid ${gridClass} gap-6 max-sm:grid-cols-1 max-sm:w-fit max-sm:mx-auto max-sm:gap-3`}>
                    {items.map((item) => (
                        <div key={item.title} data-testid="trust-banner-item" className="flex flex-col items-center text-center gap-3 max-sm:flex-row max-sm:text-left">
                            <div className="flex h-12 w-12 max-sm:h-6 max-sm:w-6 max-sm:shrink-0 items-center justify-center rounded-full bg-primary-light text-primary-dark">
                                <item.icon className="h-6 w-6 max-sm:h-5 max-sm:w-5" aria-hidden />
                            </div>
                            <span className="text-sm font-semibold text-text-primary leading-snug max-w-[150px] max-sm:max-w-none">
                                {item.title}
                            </span>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
};
