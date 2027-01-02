import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  getCookieConsent,
  setCookieConsent,
  type CookieConsentRecord,
} from "../utils/cookieConsent";
import { resolvePrivacyHref } from "../config/navigation";
import { getTenantContext } from "../tenant/tenantContext";
import { getGuestDataProcessingEntityName } from "../tenant/displayBrand";
import { getTenantOverrides } from "../tenant/tenantOverrides"; // TASK-1877
import { isMarketplaceHostname, isMarketplaceMode } from "../tenant/tenantResolver";
import { readStoredGuestStayMeta, useGuestStayMeta, writeStoredGuestStayMeta } from "../contexts/GuestStayContext";
import { extractGuideRouteTenantSlug, isGuestStayRoutePath } from "../utils/guestLinkPage";
import { COOKIE_BAR_OFFSET_VAR, STICKY_BAR_OFFSET_VAR } from "./property/propertyHelpEvents";
import { observeElementResize } from "../utils/safeResizeObserver";
import { useTranslation } from '@/hooks/useTranslation'; // GUEST-065 / GUEST-152

const DISMISS_KEY = "atlas:cookie-banner-dismissed";
const readSessionDismissed = (): boolean => {
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
};
const writeSessionDismissed = () => {
  try {
    window.sessionStorage.setItem(DISMISS_KEY, "1");
  } catch {
    /* storage blocked: the bar still hides for this page view via component state */
  }
};

// GUEST-065: a tenant's OWN consent wording can run to ten lines. In the floating bar on a phone it showed all of them (a
// 240 px card) over the sticky Reserve bar. The wording stays complete (every word is in the page, read in full by a screen
// reader, and "Read more" shows it all); on a phone the bar shows two lines of it, then the privacy link and "Read more".
// From 768 px up nothing is clamped. Consent logic is untouched: this only changes how much of the notice is visible.
const TenantNoticeText = ({ text, privacyUrl, privacyLinkLabel }: { text: string; privacyUrl: string; privacyLinkLabel: string }) => {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  const textRef = useRef<HTMLSpanElement>(null);
  const textId = useId();
  useLayoutEffect(() => {
    if (expanded) return undefined; // the collapsed measurement decides whether "Show less" is offered
    const el = textRef.current;
    if (!el) return undefined;
    const measure = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [text, expanded]);
  return (
    <p id="cookie-consent-desc" className="text-xs md:text-sm text-text-muted max-w-full break-words">
      <span
        ref={textRef}
        id={textId}
        data-testid="cookie-consent-tenant-text"
        className={expanded ? "block max-h-[40vh] overflow-y-auto md:inline md:max-h-none md:overflow-visible" : "line-clamp-2 md:line-clamp-none"}
      >
        {text}{" "}
      </span>
      <Link to={privacyUrl} className="inline-flex min-h-[44px] items-center -my-2.5 text-primary underline font-semibold break-words max-w-full">
        {privacyLinkLabel}
      </Link>{" "}
      <span className={expanded ? undefined : "hidden md:inline"}>{t('sweep.forDetailsYouCanChangeYour')}</span>
      {(overflows || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((open) => !open)}
          aria-expanded={expanded}
          aria-controls={textId}
          data-testid="cookie-consent-read-more"
          className="ml-2 inline-flex min-h-[44px] items-center px-1 -my-2.5 align-baseline font-semibold text-text-primary underline md:hidden"
        >
          {expanded ? "Show less" : "Read more"}
        </button>
      )}
    </p>
  );
};

// DPDP-compliant cookie consent banner.
// - Appears only when there is no stored choice (accepted OR rejected).
// - Accept and Reject are given equal visual weight.
// - Rejecting does NOT block access to any part of the site.
// - Clicking the X (close without choice) is NOT treated as consent — banner re-appears next page.
// - TASK-1877: banner copy + privacy link are tenant-aware for white-label subdomains.
const CookieConsentBanner = ({ inline = false }: { inline?: boolean }) => {
  const { t } = useTranslation();
  const location = useLocation();
  const stayMeta = useGuestStayMeta();
  const storedStayMeta = readStoredGuestStayMeta();
  const bannerSearchParams = new URLSearchParams(location.search);
  const stayHostParam = bannerSearchParams.get("stayHost")?.trim() || "";
  const isStayPrivacyRoute =
    /^\/privacy(-policy)?\/?$/i.test(location.pathname) &&
    (Boolean(stayHostParam) ||
      bannerSearchParams.get("stay") === "1" ||
      Boolean(stayMeta?.hostBrandName?.trim()) ||
      Boolean(storedStayMeta?.isStayContext));
  const isGuestStayRoute = isGuestStayRoutePath(location.pathname) || isStayPrivacyRoute;
  const resolvedStayHostBrand =
    stayMeta?.hostBrandName?.trim() ||
    stayHostParam ||
    (isStayPrivacyRoute ? storedStayMeta?.hostBrandName?.trim() || "" : "");
  const isCheckoutRoute =
    location.pathname.includes("/checkout") ||
    /\/book\/[^/]+\/[^/]+\/details\/?$/i.test(location.pathname);
  const [record, setRecord] = useState<CookieConsentRecord | null>(() => {
    // SSR-safe default: no record. We re-read in useEffect after mount.
    return null;
  });
  const [ready, setReady] = useState(false);
  // GUEST-048: "Not now" hides the floating bar for this browser session only. It is NOT a consent choice, nothing is
  // stored in the consent record, and the banner returns in the next session.
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    setRecord(getCookieConsent());
    setDismissed(readSessionDismissed());
    setReady(true);

    const handler = (e: Event) => {
      const next = (e as CustomEvent<CookieConsentRecord | null>).detail;
      setRecord(next ?? null);
    };
    window.addEventListener("atlas:cookie-consent-changed", handler);
    return () => window.removeEventListener("atlas:cookie-consent-changed", handler);
  }, []);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  const visible = ready && record === null && (!dismissed || inline);

  useEffect(() => {
    if (typeof document === "undefined") return undefined;
    const rootStyle = document.documentElement.style;
    // GUEST-194: Inline banners live in normal document flow, so --atlas-cookie-bar-h must stay 0px
    // (no ghost bottom gap on checkout or inline placements).
    if (inline || !visible) {
      rootStyle.setProperty(COOKIE_BAR_OFFSET_VAR, "0px");
      rootStyle.scrollPaddingBottom = "";
      return undefined;
    }
    let rafId = 0;
    const publish = () => {
      const target = wrapperRef.current ?? barRef.current;
      const h = Math.round(target?.getBoundingClientRect().height || 52);
      const nextValue = `${h}px`;
      if (rootStyle.getPropertyValue(COOKIE_BAR_OFFSET_VAR) !== nextValue) {
        rootStyle.setProperty(COOKIE_BAR_OFFSET_VAR, nextValue);
      }
      const nextScrollPadding = `calc(var(${COOKIE_BAR_OFFSET_VAR}, 0px) + var(${STICKY_BAR_OFFSET_VAR}, 0px) + 24px)`;
      if (rootStyle.scrollPaddingBottom !== nextScrollPadding) {
        rootStyle.scrollPaddingBottom = nextScrollPadding;
      }
    };
    const schedulePublish = () => {
      if (typeof window !== "undefined" && typeof window.requestAnimationFrame === "function") {
        if (rafId) return;
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          publish();
        });
      } else {
        publish();
      }
    };
    publish();
    const observedTarget = wrapperRef.current ?? barRef.current;
    const stopObserving = observeElementResize(observedTarget, publish);
    window.addEventListener("resize", schedulePublish);
    return () => {
      stopObserving();
      if (rafId && typeof window !== "undefined" && typeof window.cancelAnimationFrame === "function") {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener("resize", schedulePublish);
      rootStyle.setProperty(COOKIE_BAR_OFFSET_VAR, "0px");
      rootStyle.scrollPaddingBottom = "";
    };
  }, [inline, visible]);

  useEffect(() => {
    if (!isGuestStayRoute) return;
    const baseMeta = stayMeta ?? (isStayPrivacyRoute ? readStoredGuestStayMeta() : null);
    if (resolvedStayHostBrand) {
      writeStoredGuestStayMeta({ ...baseMeta, hostBrandName: resolvedStayHostBrand }, true);
    } else {
      writeStoredGuestStayMeta(baseMeta, true);
    }
  }, [isGuestStayRoute, isStayPrivacyRoute, resolvedStayHostBrand, stayMeta]);

  if (!visible) return null;
  const onAccept = () => setRecord(setCookieConsent("accepted"));
  const onReject = () => setRecord(setCookieConsent("rejected"));
  const onDismiss = () => {
    writeSessionDismissed();
    setDismissed(true);
  };
  // GUEST-008: resolve per-tenant banner copy and privacy link from API context, then overrides
  const tenantCtx = getTenantContext();
  const tenantOverrides = getTenantOverrides(tenantCtx?.slug);
  const isAtlastaysMarketplace = isMarketplaceMode() || isMarketplaceHostname();
  const isDefaultOrMarketplaceTenant =
    Boolean(tenantCtx?.isMarketplaceRoot) ||
    tenantCtx?.slug?.trim().toLowerCase() === "atlas" ||
    tenantCtx?.id === 1;
  const guideRouteSlug = extractGuideRouteTenantSlug(location.pathname);
  const isMismatchedGuideTenant =
    guideRouteSlug !== null && guideRouteSlug !== (tenantCtx?.slug?.trim().toLowerCase() ?? "");
  const isResolvedHostTenant =
    !isAtlastaysMarketplace && !isMismatchedGuideTenant && Boolean(tenantCtx) && !isDefaultOrMarketplaceTenant;
  const cookieBannerConfig =
    isGuestStayRoute && !isResolvedHostTenant
      ? undefined
      : (tenantCtx?.cookieBanner ?? tenantOverrides.cookieBanner);

  const bannerTitle = cookieBannerConfig?.title ?? "Your privacy choice";
  const rawEntityName = (getGuestDataProcessingEntityName() ?? "").trim();
  const hasExplicitTenantBrand = Boolean(
    tenantCtx?.legalContactPack?.displayName?.trim() ||
    tenantCtx?.brandNameLong?.trim() ||
    tenantCtx?.legalContactPack?.legalName?.trim() ||
    tenantCtx?.brandName?.trim() ||
    tenantCtx?.name?.trim()
  );
  const isUnscopedPlatformBrand =
    rawEntityName.toLowerCase() === "atlastays" ||
    /^atlas\s+(homes|homestays)$/i.test(rawEntityName);
  // Active stay host brand (on shared atlastays.com stay links) or direct non-default host website,
  // "Atlastays" on the Atlastays marketplace discovery surface (never on guest stay routes),
  // and safe fallback to "This site" otherwise.
  const entityName = isGuestStayRoute
    ? resolvedStayHostBrand
      ? resolvedStayHostBrand
      : isResolvedHostTenant && hasExplicitTenantBrand && rawEntityName && !isUnscopedPlatformBrand
        ? rawEntityName
        : "This site"
    : rawEntityName && (isAtlastaysMarketplace || hasExplicitTenantBrand || rawEntityName !== "Atlastays")
      ? rawEntityName
      : "This site";
  const bannerText = cookieBannerConfig?.text ??
    `${entityName} uses strictly necessary cookies to make this site work, and optional analytics cookies ` +
    "to understand how it is used. Under India’s DPDP Act 2023 we ask for your consent " +
    "before loading anything non-essential. Read our";
  const configuredPrivacyUrl = cookieBannerConfig?.privacyUrl?.trim();
  const isMarketplacePrivacyHref = Boolean(
    configuredPrivacyUrl &&
    (/^\/marketplace(\/|$)/i.test(configuredPrivacyUrl) ||
      /(^|[/.])atlastays\.com(\/|$)/i.test(configuredPrivacyUrl) ||
      /[?&]brand=atlastays(&|$)/i.test(configuredPrivacyUrl)),
  );
  const rawPrivacyUrl =
    isGuestStayRoute && isMarketplacePrivacyHref
      ? "/privacy"
      : (configuredPrivacyUrl || "/privacy");
  const basePrivacyUrl = resolvePrivacyHref(rawPrivacyUrl, {
    marketplace: !isGuestStayRoute && (location.search.includes("brand=atlastays") || isMarketplaceMode()),
    search: location.search,
  });
  const privacyUrl = isGuestStayRoute
    ? resolvedStayHostBrand
      ? `${basePrivacyUrl}${basePrivacyUrl.includes("?") ? "&" : "?"}stayHost=${encodeURIComponent(resolvedStayHostBrand)}`
      : `${basePrivacyUrl}${basePrivacyUrl.includes("?") ? "&" : "?"}stay=1`
    : basePrivacyUrl;
  const privacyLinkLabel = cookieBannerConfig?.privacyLinkLabel ?? "privacy notice";

  // GUEST-048: on a phone the full notice (title + 6 lines + two stacked-looking buttons) filled ~40% of the screen and
  // sat over the hero and the Reserve bar. Floating mode is now a compact bar: no heading on small screens (still the
  // dialog's accessible name), a short sentence + the same privacy link, equal-weight choices on one row, and a close
  // control that hides it for the session without recording any consent.
  const compactText = `${entityName} uses cookies. Optional analytics cookies load only if you accept. `;
  const useCompactCopy = !cookieBannerConfig?.text;

  return (
    <div
      ref={wrapperRef}
      role={inline ? "region" : "dialog"}
      aria-live="polite"
      aria-labelledby="cookie-consent-title"
      aria-describedby="cookie-consent-desc"
      data-testid="cookie-consent-banner"
      className={
        inline
          ? "home-privacy-choice w-full max-w-full min-w-0 overflow-x-clip box-border"
          : "fixed left-0 right-0 md:right-auto z-[60] pointer-events-none w-full md:w-auto max-w-full max-w-[100vw] min-w-0 overflow-x-clip box-border px-2 pb-2 md:pl-4 md:pr-0 md:pb-4 motion-safe:transition-[bottom] motion-safe:duration-300"
      }
      // GUEST-065 + GUEST-151 + GUEST-198: on a phone the Reserve/Pay bar is fixed to the bottom edge (publishing its live
      // height into STICKY_BAR_OFFSET_VAR) and safe-area-inset-bottom adds notch clearance; maxWidth: 100% prevents
      // subpixel/100vw mobile overflow (e.g. 390.4px on 390x844). On desktop the bar docks compactly at bottom-left
      // (md:max-w-md) with pointer-events-none on the wrapper so it NEVER overlaps or occludes CTAs or date-pickers.
      style={
        inline
          ? undefined
          : { bottom: `calc(var(${STICKY_BAR_OFFSET_VAR}, 0px) + env(safe-area-inset-bottom, 0px))`, maxWidth: "100%" }
      }
    >
      <div
        ref={barRef}
        data-mobile-slim={!inline ? "true" : undefined}
        data-checkout-compact={!inline && isCheckoutRoute ? "true" : undefined}
        data-inline-consent={inline ? "true" : undefined}
        className={
          inline
            ? "relative w-full max-w-full md:max-w-3xl mx-auto min-w-0 box-border overflow-hidden bg-bg-surface border border-border-subtle rounded-2xl shadow-level2 p-3 md:p-5"
            : `pointer-events-auto relative w-full max-w-full md:max-w-md min-w-0 box-border overflow-hidden bg-bg-surface border border-border-subtle rounded-xl md:rounded-2xl shadow-level2 px-2.5 py-1.5 ${isCheckoutRoute ? "md:px-3 md:py-2" : "md:px-3.5 md:py-2.5"}`
        }
      >
        {!inline && (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('sweep.dismissForNowNoChoiceSaved')}
            data-testid="cookie-consent-dismiss"
            className="absolute right-1 top-1 inline-flex h-11 w-11 items-center justify-center rounded-full text-text-muted hover:text-text-primary"
          >
            <span aria-hidden="true">&times;</span>
          </button>
        )}
        <div className={inline ? "flex flex-col md:flex-row md:items-center gap-3 md:gap-4" : "flex flex-col items-stretch gap-1.5 md:gap-2"}>
          <div className={inline ? "flex-1 min-w-0 space-y-1" : "flex-1 min-w-0 space-y-0 md:space-y-1 pr-11"}>
            <h2
              id="cookie-consent-title"
              className={
                inline
                  ? "text-base md:text-lg font-bold text-text-primary"
                  : isCheckoutRoute
                    ? "sr-only"
                    : "sr-only md:not-sr-only text-sm font-bold text-text-primary"
              }
            >
              {bannerTitle}
            </h2>
            {useCompactCopy || inline ? (
              <p id="cookie-consent-desc" className={inline ? "text-xs text-text-muted max-w-full break-words" : "text-[11px] max-sm:text-xs leading-snug md:text-xs text-text-muted max-w-full break-words"}>
                {useCompactCopy && !inline && (
                  <span className={isCheckoutRoute ? undefined : "md:hidden"} data-testid="cookie-consent-compact-copy">
                    {compactText}
                  </span>
                )}
                <span className={useCompactCopy && !inline ? (isCheckoutRoute ? "sr-only" : "hidden md:inline") : undefined}>
                  {bannerText}{" "}
                </span>
                <Link to={privacyUrl} className="inline-flex min-h-[44px] items-center -my-2.5 text-primary underline font-semibold break-words max-w-full">
                  {privacyLinkLabel}
                </Link>{" "}
                <span className={useCompactCopy && !inline ? (isCheckoutRoute ? "hidden" : "hidden md:inline") : undefined}>{t('sweep.forDetailsYouCanChangeYour')}</span>
              </p>
            ) : (
              <TenantNoticeText text={bannerText} privacyUrl={privacyUrl} privacyLinkLabel={privacyLinkLabel} />
            )}
          </div>
          <div className={inline ? "flex flex-wrap sm:flex-nowrap md:flex-col md:items-stretch gap-2 shrink-0 max-w-full min-w-0" : "flex flex-wrap sm:flex-nowrap gap-1.5 md:gap-2 shrink-0 max-w-full min-w-0"}>
            <button
              type="button"
              onClick={onReject}
              className={inline ? "px-3 py-2 min-h-[44px] rounded-xl border border-border-subtle text-text-primary text-xs md:text-sm font-semibold hover:border-primary flex-1 min-w-0 text-center whitespace-normal" : "px-2.5 py-2 min-h-[44px] md:px-3 md:py-2 md:min-h-11 rounded-lg md:rounded-xl border border-border-subtle text-text-primary text-xs md:text-sm font-semibold hover:border-primary flex-1 min-w-0 text-center whitespace-normal"}
            >
              {t('sweep.rejectNonEssential')}
            </button>
            <button
              type="button"
              onClick={onAccept}
              className={inline ? "px-3 py-2 min-h-[44px] rounded-xl border border-border-subtle text-text-primary text-xs md:text-sm font-semibold hover:border-primary flex-1 min-w-0 text-center whitespace-normal" : "px-2.5 py-2 min-h-[44px] md:px-3 md:py-2 md:min-h-11 rounded-lg md:rounded-xl border border-border-subtle text-text-primary text-xs md:text-sm font-semibold hover:border-primary flex-1 min-w-0 text-center whitespace-normal"}
            >
              {t('sweep.acceptAll')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
export default CookieConsentBanner;
