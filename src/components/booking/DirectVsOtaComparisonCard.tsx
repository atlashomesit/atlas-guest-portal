import { useEffect, useState } from "react";
import * as apiClient from "@/api/client";
import { buildApiUrl } from "@/api/client";

const resolveStorefrontPricingHeaders = (explicitTenant?: string | null): Record<string, string> => {
  try {
    if (typeof apiClient.getStorefrontPricingHeaders === "function") {
      return apiClient.getStorefrontPricingHeaders(explicitTenant);
    }
  } catch {
    // Partial vi.mock('@/api/client') in unit tests may omit getStorefrontPricingHeaders.
  }
  try {
    if (typeof apiClient.getApiHeaders === "function") {
      return apiClient.getApiHeaders(explicitTenant);
    }
  } catch {
    // Fallback when neither header helper is mocked.
  }
  return {};
};
import DirectBookingTrustCallout, {
  NET_ANCHOR_DIRECT_BADGE_COPY,
  NET_ANCHOR_MARKETPLACE_BADGE_COPY,
} from "./DirectBookingTrustCallout";
import { useTranslation } from '@/hooks/useTranslation';

export interface DirectVsOtaChannelRow {
  channelCode: string;
  channelName: string;
  otaTotalInr: number;
  savingsInr: number;
  verifiedMarkupPercent: number;
}

export interface DirectVsOtaComparisonResponse {
  hasVerifiedComparison: boolean;
  directTotalInr: number;
  maxSavingsInr: number;
  channels: DirectVsOtaChannelRow[];
}

export type DirectVsOtaComparisonCardProps = {
  listingId: number;
  checkIn: string;
  checkOut: string;
  guests: number;
  ratePlanId?: number | null;
  tenantSlug?: string | null;
  allInTotalLabel: string;
  directDiscountLabel?: string | null;
  pricingAnchorMode?: 'NetDirectBase' | 'LegacyOtaBase' | null;
  storefrontChannel?: 'DirectSite' | 'AtlastaysMarketplace' | null;
  paidOnAtlastays?: boolean;
  formatAmount: (n: number) => string;
};

/**
 * GUEST-154 (Runner-Up #1): Live side-by-side Direct-vs-OTA price comparison card.
 * Fetches strictly verified connected channel markups from GET /api/pricing/direct-vs-ota.
 * When zero connected channels have verified positive markups (or on any error), cleanly falls back
 * to DirectBookingTrustCallout ('₹0 OTA guest service fee') — NEVER fabricates OTA quotes.
 */
export default function DirectVsOtaComparisonCard({
  listingId,
  checkIn,
  checkOut,
  guests,
  ratePlanId,
  tenantSlug,
  allInTotalLabel,
  directDiscountLabel,
  pricingAnchorMode,
  storefrontChannel,
  paidOnAtlastays = false,
  formatAmount,
}: DirectVsOtaComparisonCardProps) {
  const { t } = useTranslation();
  const [comparison, setComparison] = useState<DirectVsOtaComparisonResponse | null>(null);

  useEffect(() => {
    if (!listingId || listingId <= 0 || !checkIn || !checkOut) {
      setComparison(null);
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      listingId: String(listingId),
      checkIn,
      checkOut,
      guests: String(Math.max(1, guests || 1)),
    });
    if (ratePlanId != null && ratePlanId > 0) {
      params.set("ratePlanId", String(ratePlanId));
    }

    fetch(buildApiUrl(`/api/pricing/direct-vs-ota?${params.toString()}`), {
      headers: resolveStorefrontPricingHeaders(tenantSlug),
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: DirectVsOtaComparisonResponse | null) => {
        if (controller.signal.aborted) return;
        if (
          data &&
          data.hasVerifiedComparison &&
          Array.isArray(data.channels) &&
          data.channels.length > 0 &&
          typeof data.directTotalInr === "number" &&
          data.directTotalInr > 0
        ) {
          setComparison(data);
        } else {
          setComparison(null);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setComparison(null);
        }
      });

    return () => {
      controller.abort();
    };
  }, [listingId, checkIn, checkOut, guests, ratePlanId, tenantSlug]);

  if (!comparison || !comparison.hasVerifiedComparison || comparison.channels.length === 0) {
    return (
      <DirectBookingTrustCallout
        allInTotalLabel={allInTotalLabel}
        directDiscountLabel={pricingAnchorMode === 'NetDirectBase' ? null : directDiscountLabel}
        pricingAnchorMode={pricingAnchorMode}
        storefrontChannel={storefrontChannel}
        paidOnAtlastays={paidOnAtlastays}
      />
    );
  }

  const isNetDirectBase = pricingAnchorMode === 'NetDirectBase';
  const isMarketplace = storefrontChannel === 'AtlastaysMarketplace';
  const netAnchorHeadline = paidOnAtlastays
    ? t('propertyDetails.payOnAtlastays', { site: 'atlastays.com' })
    : isMarketplace
      ? NET_ANCHOR_MARKETPLACE_BADGE_COPY
      : NET_ANCHOR_DIRECT_BADGE_COPY;

  const maxSavings = Math.max(
    0,
    typeof comparison.maxSavingsInr === "number"
      ? comparison.maxSavingsInr
      : comparison.channels.reduce((acc, ch) => Math.max(acc, ch.savingsInr), 0),
  );

  return (
    <div
      className="w-full min-w-0 break-words rounded-xl border border-emerald-200/90 bg-emerald-50/90 px-3 py-2.5 text-left space-y-2"
      data-testid="direct-vs-ota-comparison-card"
      role="region"
      aria-label={t('sweep.directVersusOtaPriceComparison')}
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-xs font-semibold text-emerald-950" data-testid={isNetDirectBase ? "net-anchor-value-badge" : undefined}>
          {isNetDirectBase ? netAnchorHeadline : t('sweep.directVsOtaTotal')}
        </span>
        {maxSavings > 0 && (
          <span
            className="inline-flex items-center rounded-full bg-emerald-700 px-2 py-0.5 text-[11px] font-semibold text-white"
            data-testid="direct-vs-ota-savings-badge"
          >{t('sweep.saveByBookingDirect', { formatAmount: formatAmount(maxSavings) })}</span>
        )}
      </div>

      <div className="space-y-1.5 text-xs">
        <div
          className="flex items-center justify-between gap-2 rounded-lg bg-white/90 border border-emerald-300 px-2.5 py-1.5"
          data-testid="direct-vs-ota-row-direct"
        >
          <span className="font-semibold text-emerald-900 truncate">
            {isNetDirectBase && isMarketplace ? 'atlastays.com' : t('sweep.bookDirect')}
          </span>
          <span className="font-bold text-emerald-900 shrink-0">
            {formatAmount(comparison.directTotalInr)}
          </span>
        </div>

        {comparison.channels.map((ch) => (
          <div
            key={ch.channelCode}
            className="flex items-center justify-between gap-2 rounded-lg bg-white/60 border border-emerald-200/70 px-2.5 py-1.5 text-emerald-950/80"
            data-testid={`direct-vs-ota-row-${ch.channelCode}`}
          >
            <span className="truncate">{ch.channelName}</span>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="line-through text-slate-500">{formatAmount(ch.otaTotalInr)}</span>
              {ch.savingsInr > 0 && (
                <span className="text-[10px] font-semibold text-emerald-800">
                  −{formatAmount(ch.savingsInr)}
                </span>
              )}
            </div>
          </div>
        ))}
      </div>

      {!isNetDirectBase && directDiscountLabel ? (
        <p className="text-[11px] text-emerald-900/90" data-testid="direct-booking-discount-line">
          {directDiscountLabel}
        </p>
      ) : null}

      <p className="text-[10px] text-emerald-800/80 leading-snug">
        {t('sweep.comparedAgainstThisHostSLive')}
      </p>
    </div>
  );
}
