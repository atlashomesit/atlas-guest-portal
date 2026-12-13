/**
 * TASK-1708: Direct booking discount nudge banner.
 *
 * Shown when the user's traffic is direct (no OTA UTM source detected).
 * Promotes the DIRECT5 promo code — 5% off for direct bookings.
 * TASK-8016: only renders after /api/promo-codes/validate confirms the code is active.
 * The code is stored in localStorage when the user copies it so UnitBookingWidget can auto-fill.
 */

import { useEffect, useState } from "react";
import { useAdvertisedPromoActive } from "@/hooks/useAdvertisedPromoActive";
import { useTranslation } from '@/hooks/useTranslation';

const PROMO_CODE = "DIRECT5";
const OTA_UTM_SOURCES = ["booking.com", "airbnb", "makemytrip", "mmt", "goibibo", "agoda", "expedia", "tripadvisor"];
const DISMISS_KEY = "directDiscountBannerDismissed";

function isDirectTraffic(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    const utmSource = (params.get("utm_source") || "").toLowerCase();
    if (OTA_UTM_SOURCES.some((ota) => utmSource.includes(ota))) return false;

    // Also check referrer
    const ref = document.referrer.toLowerCase();
    if (OTA_UTM_SOURCES.some((ota) => ref.includes(ota))) return false;

    return true;
  } catch {
    return true; // assume direct if we can't check
  }
}

export default function DirectDiscountBanner() {
  const { t } = useTranslation();
  const [eligible, setEligible] = useState(false);
  const [copied, setCopied] = useState(false);
  const promoState = useAdvertisedPromoActive(PROMO_CODE);

  useEffect(() => {
    if (!isDirectTraffic()) return;
    try {
      if (sessionStorage.getItem(DISMISS_KEY) === "1") return;
    } catch { /* ignore */ }
    setEligible(true);
  }, []);

  function handleDismiss() {
    try { sessionStorage.setItem(DISMISS_KEY, "1"); } catch { /* ignore */ }
    setEligible(false);
  }

  function handleCopy() {
    // TASK-4966: the banner claims the code "auto-applies when you tap Book now" —
    // make that true by setting the same localStorage key UnitBookingWidget reads
    // from `?promo=` (see UnitBookingWidget.tsx:362-371), not just the clipboard.
    try {
      window.localStorage.setItem('atlas_guest_promo_code', PROMO_CODE);
    } catch {
      // no-op — clipboard copy below still lets the guest apply it manually
    }
    navigator.clipboard.writeText(PROMO_CODE).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {
      // fallback: select text
    });
  }

  // TASK-8016: render nothing while checking or when the code is inactive in this tenant.
  if (!eligible || promoState !== "active") return null;

  return (
    <div
      // "banner" is the ARIA landmark for the page's own site-wide header — using it here for a
      // promotional callout creates a second, nested banner landmark (axe
      // landmark-no-duplicate-banner / landmark-banner-is-top-level). This is a labeled content
      // section, which is exactly what role="region" + aria-label is for.
      role="region"
      aria-label={t('sweep.directBookingDiscount2')}
      data-testid="direct-discount-banner"
      className="relative flex items-center justify-between gap-3 rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-800 ring-1 ring-inset ring-emerald-200"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span aria-hidden className="text-lg">🎁</span>
        <span className="font-semibold">{t('sweep.youReBookingDirectSave')}</span>
        <span className="text-emerald-700">{t('sweep.useCode')}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-white px-3 py-2 text-sm font-mono font-bold tracking-widest text-emerald-700 ring-1 ring-emerald-300 transition hover:bg-emerald-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-600"
          // label-content-name-mismatch: the accessible name starts with the visible text ("DIRECT5 Copy" / "DIRECT5 Copied!").
          aria-label={copied ? t('sweep.copied', { PROMO_CODE }) : t('sweep.copyPromoCode', { PROMO_CODE })}
          title={t('sweep.clickToCopy')}
        >
          {PROMO_CODE}{" "}
          <span className="ml-1 text-xs font-normal text-emerald-700">{copied ? "Copied!" : "Copy"}</span>
        </button>
        <span className="text-xs text-emerald-800">{t('sweep.atCheckoutAutoAppliedWhenYou')}</span>
      </div>
      <button
        type="button"
        onClick={handleDismiss}
        className="ml-auto flex-shrink-0 inline-flex min-h-11 min-w-11 items-center justify-center rounded text-emerald-600 transition hover:bg-emerald-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-600"
        aria-label={t('sweep.dismissDirectDiscountBanner')}
      >
        ✕
      </button>
    </div>
  );
}
