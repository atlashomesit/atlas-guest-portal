import { useEffect, useRef, useState } from "react";
import SEO from "../components/SEO";
import { Button } from "../components/ui/Button";
import { buildApiUrl, getApiHeaders, isMarketplacePricingSurface } from "@/api/client";
import { usePaidOnAtlastays } from "@/tenant/paymentCollector";
import { normalizePromoCodeInput, normalizePromoCodeSubmit } from "@/utils/promoCodeInput";
import { useTenantListings, type TenantPropertyRecord } from "@/hooks/useTenantListings";
import { useAdvertisedPromoActive } from "@/hooks/useAdvertisedPromoActive";
import { useAbSuggest } from "@/hooks/useAbSuggest";
import { useTenantProcessingFee } from "@/hooks/useTenantProcessingFee";
import { getTenantBrandName } from "@/tenant/displayBrand";
import { getTenantContext } from "@/tenant/tenantContext";
import { useTranslation } from '@/hooks/useTranslation';
import { serverReason } from "@/utils/serverReason";

const DIRECT5_CODE = "DIRECT5";

interface DiscountTier {
  minNights: number;
  percent: number;
}

interface PromoResult {
  valid: boolean;
  message: string;
  discountType?: string | null;
  discountValue?: number;
  discountAmount?: number;
}

function extractDiscountTiers(properties: TenantPropertyRecord[]): DiscountTier[] {
  const tiers = new Map<number, number>();
  for (const p of properties) {
    if ((p.losDiscountMinNights ?? 0) > 0 && (p.losDiscountPercent ?? 0) > 0) {
      const existing = tiers.get(p.losDiscountMinNights!) ?? 0;
      if ((p.losDiscountPercent ?? 0) > existing) tiers.set(p.losDiscountMinNights!, p.losDiscountPercent!);
    }
    if ((p.losDiscount2MinNights ?? 0) > 0 && (p.losDiscount2Percent ?? 0) > 0) {
      const existing = tiers.get(p.losDiscount2MinNights!) ?? 0;
      if ((p.losDiscount2Percent ?? 0) > existing) tiers.set(p.losDiscount2MinNights!, p.losDiscount2Percent!);
    }
  }
  return Array.from(tiers.entries())
    .map(([minNights, percent]) => ({ minNights, percent }))
    .sort((a, b) => a.minNights - b.minNights);
}

function extractLastMinutePercent(properties: TenantPropertyRecord[]): number {
  return Math.max(0, ...properties.map((p) => p.lastMinuteDiscountPercent ?? 0));
}

function DirectBookingCodeCopy() {
  const { t } = useTranslation();
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [copying, setCopying] = useState(false);
  const manualCodeRef = useRef<HTMLInputElement>(null);

  function selectCode() {
    const input = manualCodeRef.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    input.select();
    input.scrollIntoView({ block: "center", behavior: "instant" });
  }

  useEffect(() => {
    if (status === "failed") selectCode();
    if (status !== "copied") return;
    const timer = window.setTimeout(() => setStatus("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function copyCode() {
    setCopying(true);
    if (status === "copied") setStatus("idle");
    try {
      await navigator.clipboard.writeText(DIRECT5_CODE);
      setStatus("copied");
    } catch {
      setStatus("failed");
      // A repeated denied retry keeps the same field and restores its selection.
      selectCode();
    } finally {
      setCopying(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void copyCode()}
        disabled={copying}
        aria-busy={copying}
        className="self-start sm:self-center inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-bg-surface border border-emerald-300 px-4 py-2.5 font-mono font-bold text-emerald-700 text-sm hover:bg-emerald-50 transition"
        aria-label={DIRECT5_CODE + " " + (status === "copied" ? t('confirmation.copied') : t('companion.copy')) + " " + t('sweep.promoCode')}
      >
        {DIRECT5_CODE}{" "}
        <span className="text-xs font-normal text-emerald-700" aria-live="polite">
          {status === "copied" ? "Copied!" : "Copy"}
        </span>
      </button>
      {status === "failed" && (
        <div className="w-full basis-full border-t border-emerald-200 pt-3" data-testid="offers-direct5-copy-fallback">
          <p id="offers-direct5-copy-error" role="alert" className="mb-2 text-sm text-emerald-900">
            {t('sweep.couldNotCopyTheCodeSelect')}
          </p>
          <label htmlFor="offers-direct5-manual-code" className="text-xs font-semibold text-emerald-900">
            {t('sweep.promoCodeToCopy')}
          </label>
          <div className="mt-1 flex flex-wrap gap-2">
            <input
              ref={manualCodeRef}
              id="offers-direct5-manual-code"
              type="text"
              readOnly
              value={DIRECT5_CODE}
              aria-describedby="offers-direct5-copy-error"
              className="w-32 min-w-0 min-h-[44px] rounded-lg border border-emerald-600 bg-bg-surface p-2 font-mono text-base font-bold text-emerald-900 scroll-mt-[120px] scroll-mb-[120px]"
            />
            <button type="button" onClick={selectCode} className="min-h-[44px] rounded-lg border border-emerald-600 bg-bg-surface px-3 py-2 text-emerald-900">
              {t('sweep.selectCode')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default function OffersPage() {
  const { t } = useTranslation();
  const { properties, state, fetchErrorMessage, refetch } = useTenantListings();
  const brandName = getTenantBrandName();
  const feePercent = useTenantProcessingFee();
  const isMarketplaceRoot = getTenantContext()?.isMarketplaceRoot === true;
  const showTransparentDirectPricing = feePercent === 0 && !isMarketplaceRoot;

  const [promoCode, setPromoCode] = useState("");
  const [promoResult, setPromoResult] = useState<PromoResult | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const discountTiers = state === "success" ? extractDiscountTiers(properties) : [];
  const lastMinutePercent = state === "success" ? extractLastMinutePercent(properties) : 0;
  // TASK-8016: never advertise DIRECT5 unless validate confirms it is active.
  const direct5State = useAdvertisedPromoActive(DIRECT5_CODE);
  // TASK-101733: guest A/B suggestion — ?listingId=&abGroup= (alias groupTag) pulls one
  // weighted suggestion from GET /api/promo-codes/ab-suggest for that listing's group.
  // The serve increments AbImpressions server-side; the suggestion only prefills the
  // checker below — validation and checkout discounts still go through the existing
  // /validate + order paths, so this never touches pricing math.
  const abParams = (() => {
    if (typeof window === "undefined") return { listingId: "", groupTag: "", tenantSlug: null as string | null };
    const q = new URLSearchParams(window.location.search);
    return {
      listingId: (q.get("listingId") ?? "").trim(),
      groupTag: (q.get("abGroup") ?? q.get("groupTag") ?? "").trim(),
      tenantSlug: q.get("tenant")?.trim() || null,
    };
  })();
  const isAtlastaysSurface = isMarketplacePricingSurface();
  const offersListingId = Number(abParams.listingId) > 0
    ? Number(abParams.listingId)
    : (properties[0]?.listingId ?? properties[0]?.id ?? null);
  const offersPaidOnAtlastays = usePaidOnAtlastays(offersListingId, abParams.tenantSlug);
  const abState = useAbSuggest(
    abParams.listingId !== "" ? abParams.listingId : null,
    abParams.groupTag !== "" ? abParams.groupTag : null,
  );

  useEffect(() => {
    setPromoResult(null);
  }, [promoCode]);

  async function handleValidate(e: React.FormEvent) {
    e.preventDefault();
    const code = normalizePromoCodeSubmit(promoCode);
    if (!code) return;
    setPromoLoading(true);
    setPromoResult(null);
    try {
      const res = await fetch(buildApiUrl("/api/promo-codes/validate"), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({ code, listingId: 0, subtotal: 10000 }),
      });
      const data = (await res.json()) as PromoResult;
      // A refused reply carries its reason under message or error; show it only when it is a plain sentence.
      setPromoResult(res.ok ? data : { valid: false, message: serverReason(data) ?? t('sweep.couldNotCheckCodePleaseTry') });
    } catch {
      setPromoResult({ valid: false, message: t('sweep.couldNotCheckCodePleaseTry') });
    } finally {
      setPromoLoading(false);
    }
  }

  function handleCopy(code: string) {
    navigator.clipboard.writeText(code).catch(() => undefined);
    setCopied(code);
    setTimeout(() => setCopied(null), 2000);
  }

  return (
    <div className="min-h-screen bg-bg-muted px-4 md:px-10 lg:px-20 pt-8 sm:pt-12 md:pt-16 pb-28 sm:pb-20">
      <SEO title={`Offers | ${brandName}`} description={`Direct booking deals, extended-stay discounts, and promo codes for ${brandName} guests.`} />

      <div className="max-w-3xl mx-auto space-y-6 sm:space-y-8">
        {/* Header */}
        <div className="space-y-2">
          <p className="uppercase tracking-[0.2em] text-primary-dark font-semibold text-sm">{brandName}</p>
          <h1 className="text-3xl md:text-4xl font-bold text-text-primary">{t('sweep.exclusiveOffers')}</h1>
          <p className="text-lg text-text-muted" data-testid="offers-hero-subtitle">
            {offersPaidOnAtlastays
              ? t('propertyDetails.payOnAtlastays', { site: 'atlastays.com' })
              : showTransparentDirectPricing
                ? isAtlastaysSurface
                  ? "Discover direct host offers on Atlastays."
                  : "Book direct with transparent pricing — no OTA fees, no middlemen."
                : "Book direct with the host"}
          </p>
        </div>

        {/* Direct booking deal — TASK-8016: gated on validate; inactive → render nothing */}
        {direct5State === "active" && (
          <div
            data-testid="offers-direct5-card"
            className="rounded-2xl bg-emerald-50 border border-emerald-200 p-5 sm:p-6 flex flex-wrap flex-col sm:flex-row sm:items-center gap-4"
          >
            <div className="text-3xl">🎁</div>
            <div className="flex-1">
              <h2 className="font-bold text-emerald-900 text-lg">{t('sweep.directBookingDiscount')}</h2>
              <p className="text-emerald-800 text-sm mt-1">
                {t('sweep.usePromoCode')} <strong>{DIRECT5_CODE}</strong> {t('sweep.atCheckoutForOffAnyDirect')}
              </p>
            </div>
            <DirectBookingCodeCopy />
          </div>
        )}

        {/* TASK-101733: A/B suggested offer — renders only when ab-suggest served a code.
            Apply prefills the promo checker; the code is still validated on submit. */}
        {abState.status === "ready" && (
          <div
            data-testid="offers-ab-suggest-card"
            className="rounded-2xl bg-violet-50 border border-violet-200 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4"
          >
            <div className="text-3xl">✨</div>
            <div className="flex-1">
              <h2 className="font-bold text-violet-900 text-lg">{t('sweep.suggestedOfferForYou')}</h2>
              <p className="text-violet-800 text-sm mt-1">
                {t('sweep.usePromoCode')} <strong>{abState.suggestion.code}</strong>
                {abState.suggestion.discountType === "Percent" &&
                Number(abState.suggestion.discountValue) > 0
                  ? ` for ${Number(abState.suggestion.discountValue)}% off`
                  : abState.suggestion.discountType === "Flat" &&
                      Number(abState.suggestion.discountValue) > 0
                    ? ` for ₹${Number(abState.suggestion.discountValue)} off`
                    : ""}
                {" "}{t('sweep.atCheckout')}
              </p>
            </div>
            <button
              type="button"
              data-testid="offers-ab-suggest-apply"
              onClick={() => setPromoCode(normalizePromoCodeInput(abState.suggestion.code))}
              className="self-start sm:self-center inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-bg-surface border border-violet-300 px-4 py-2.5 font-semibold text-violet-700 text-sm hover:bg-violet-100 transition"
              aria-label={t('sweep.applySuggestedCode', { code: abState.suggestion.code })}
            >
              {t('sweep.applyCode')}
            </button>
          </div>
        )}

        {/* TASK-4462: explicit error/retry state — a failed deals load must be
            distinguishable from "no deals" (previously the sections just vanished). */}
        {state === "error" && (
          <div
            role="alert"
            data-testid="offers-deals-error"
            className="rounded-2xl bg-red-50 border border-red-200 p-6 space-y-3"
          >
            <h2 className="font-bold text-red-900 text-lg">{t('sweep.weCouldnTLoadCurrentDeals')}</h2>
            <p className="text-red-800 text-sm">
              {fetchErrorMessage?.trim() ||
                "We're having trouble loading current deals right now. Please try again."}
            </p>
            <Button type="button" variant="secondary" size="sm" onClick={() => void refetch()}>
              {t('yourBooking.tryAgain')}
            </Button>
          </div>
        )}

        {/* LOS discount tiers */}
        {(state === "loading" || discountTiers.length > 0) && (
          <div className="space-y-4">
            <h2 className="font-bold text-text-primary text-xl">{t('sweep.extendedStayDiscounts')}</h2>
            {state === "loading" ? (
              <div className="flex items-center gap-2 text-text-muted text-sm">
                <svg className="animate-spin h-4 w-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z" />
                </svg>
                {t('sweep.loadingCurrentDeals')}
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 gap-4">
                {discountTiers.map((tier) => (
                  <div
                    key={tier.minNights}
                    className="rounded-xl bg-amber-50 border border-amber-200 p-5 flex items-start gap-3"
                  >
                    <span className="text-2xl mt-0.5">🏷</span>
                    <div>
                      <p className="font-bold text-amber-900 text-base">{t('sweep.stayNights', { minNights: tier.minNights })}</p>
                      <p className="text-amber-800 text-sm mt-0.5">
                        {t('common.save')} <strong>{Math.round(tier.percent)}%</strong> — {t('sweep.automaticallyAppliedAtCheckout')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Last-minute discount */}
        {lastMinutePercent > 0 && (
          <div className="rounded-2xl bg-sky-50 border border-sky-200 p-6 flex items-start gap-4">
            <div className="text-3xl">⚡</div>
            <div>
              <h2 className="font-bold text-sky-900 text-lg">{t('sweep.lastMinuteDeals')}</h2>
              <p className="text-sky-800 text-sm mt-1">
                {t('sweep.bookCheckInWithinHoursAnd')} <strong>{Math.round(lastMinutePercent)}%</strong> — {t('sweep.appliedAutomatically')}
              </p>
            </div>
          </div>
        )}

        {/* Promo code checker */}
        <div className="rounded-2xl bg-bg-surface border border-border-subtle shadow-level1 p-5 sm:p-6 space-y-4">
          <h2 className="font-bold text-text-primary text-xl">{t('sweep.haveAPromoCode')}</h2>
          <p id="promo-code-help" className="text-text-muted text-sm">{t('sweep.enterYourCodeBelowToCheck')}</p>
          <label htmlFor="guest-promo-code" className="block text-sm font-semibold text-text-primary">{t('checkout.promoCode')}</label>
          <form onSubmit={handleValidate} className="flex flex-col sm:flex-row gap-2.5">
            <input
              ref={inputRef}
              id="guest-promo-code"
              type="text"
              value={promoCode}
              onChange={(e) => setPromoCode(normalizePromoCodeInput(e.target.value))}
              placeholder={t('sweep.egPromoSummer')}
              className="flex-1 min-w-0 min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-4 py-2.5 text-base sm:text-sm font-mono uppercase tracking-widest text-text-primary placeholder:normal-case placeholder:tracking-normal focus:outline-none focus:ring-2 focus:ring-brand-primary"
              aria-label={t('checkout.promoCode')}
              aria-describedby="promo-code-help"
              maxLength={32}
            />
            <button
              type="submit"
              disabled={!promoCode.trim() || promoLoading}
              className="min-h-[44px] w-full sm:w-auto shrink-0 rounded-xl bg-cta-primary px-5 py-2.5 text-base sm:text-sm font-semibold text-[var(--text-on-cta)] shadow-level1 hover:shadow-level2 transition disabled:opacity-50"
            >
              {promoLoading ? t('sweep.checkingEllipsis') : t('sweep.checkPromoBtn')}
            </button>
          </form>

          {promoResult && (
            <div
              className={`rounded-xl px-4 py-3 text-sm font-medium ${
                promoResult.valid
                  ? "bg-green-50 text-green-800 border border-green-200"
                  : "bg-red-50 text-red-700 border border-red-200"
              }`}
              role="status"
            >
              {promoResult.valid ? "✓ " : "✗ "}
              {promoResult.message}
              {promoResult.valid && promoCode && (
                <button
                  type="button"
                  onClick={() => handleCopy(promoCode)}
                  className="inline-flex min-h-[44px] items-center ml-2 px-2 underline underline-offset-2 hover:opacity-75"
                >
                  {copied === promoCode ? "Copied!" : "Copy code"}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Browse properties CTA */}
        <div className="rounded-2xl bg-bg-surface border border-border-subtle shadow-level1 p-5 sm:p-6 flex flex-col sm:flex-row items-stretch sm:items-center gap-4">
          <div className="flex-1">
            <h2 className="font-bold text-text-primary text-lg">{t('sweep.readyToBook')}</h2>
            <p className="text-text-muted text-sm mt-1">{t('sweep.browseAllApartmentsAndApplyYour')}</p>
          </div>
          <a
            href="/apartments"
            className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl bg-cta-primary px-6 py-3 font-semibold text-[var(--text-on-cta)] shadow-level1 hover:shadow-level2 transition text-base sm:text-sm"
          >
            {t('sweep.viewApartments')}
          </a>
        </div>
      </div>
    </div>
  );
}
