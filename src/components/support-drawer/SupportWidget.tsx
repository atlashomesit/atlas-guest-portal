import { useBookingContentVisible } from '@/hooks/useBookingContentVisible';
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { matchPath, useLocation } from "react-router-dom";

import { translate } from "@/i18n/i18n";
import { CONTACT } from "../../config/contact";
import { getApiHeaders } from "../../api/client";
import { getFeatureFlags } from "../../config/featureFlags";
import { SUPPORT_DRAWER_COPY } from "../../config/supportDrawerCopy";
import { trackEvent } from "../../utils/analytics";
import { buildWaLink, defaultPrefill } from "../../utils/whatsapp";
import { getTenantBrandName } from "../../tenant/displayBrand";
import { getTenantContext } from "../../tenant/tenantContext";
import { OPEN_SUPPORT_EVENT, OPEN_VOICE_EVENT, VOICE_ENABLED_BODY_ATTR } from "../property/propertyHelpEvents";
import { submitCallbackRequest } from "../support/callbackService";
import CallbackRequestForm from "./CallbackRequestForm";
import ChatbotPlaceholder from "./ChatbotPlaceholder";
import SupportActionGrid from "./SupportActionGrid";
import { SupportDrawerFlagsProvider, useSupportDrawerFlags } from "./SupportDrawerFlagsContext";
import SupportDrawer, { useSupportDrawerView } from "./SupportDrawer";
import SupportWidgetTrigger from "./SupportWidgetTrigger";
import { useSupportTriggerSlot } from "./SupportTriggerSlot";
import { useIsPhone } from "@/hooks/useIsPhone";
import StayIssueActions from "./StayIssueActions";
import { CallbackStatus, SupportAnalyticsMetadata } from "./supportDrawer.types";

const SCROLL_BUFFER_PX = 320;
const DISMISS_KEY = "supportDrawer:dismissed";
// GUEST-195: Include homepage guarantee pills ([data-testid="hero-guarantees"], .ahv2-guarantees,
// .ahv2-chip, [data-testid="hero-refund-processing-chip"]) so "Chat with us" never overlaps them on 360px mobile.
const COLLISION_GUARD_SELECTOR =
  '[data-testid="home-direct-booking-promo"], [data-testid="hero-widget"], [data-testid="hero-guarantees"], [data-testid="hero-refund-processing-chip"], .ahv2-guarantees, .ahv2-chip-row, .ahv2-chip, .ahv2-ribbon, .ahv2-hero-photo, .search-filters, form button[type="submit"]';
const COLLISION_BUFFER_PX = 12;

function rectsOverlap(a: DOMRect, b: DOMRect, bufferPx: number): boolean {
  if (a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
  return (
    a.left < b.right + bufferPx &&
    a.right > b.left - bufferPx &&
    a.top < b.bottom + bufferPx &&
    a.bottom > b.top - bufferPx
  );
}

type SupportWidgetProps = { placement?: "floating" | "inline" | "search" };

const SupportWidgetContent = ({ placement: requestedPlacement = "floating" }: SupportWidgetProps) => {
  // Phones: Search gets the same floating launcher as the other guest pages, not an in-flow row.
  const isPhone = useIsPhone();
  const placement = requestedPlacement === "search" && isPhone ? "floating" : requestedPlacement;
  const brandName = getTenantBrandName();
  const location = useLocation();
  const matchPropertyDetails =
    matchPath("/property_details/:id", location.pathname) ?? matchPath("/properties/:id", location.pathname);
  const matchHomeUnit = matchPath("/homes/:propertySlug/:unitSlug", location.pathname);
  const listingId = matchHomeUnit?.params?.unitSlug && /^\d+$/.test(matchHomeUnit.params.unitSlug)
    ? matchHomeUnit.params.unitSlug
    : matchPropertyDetails?.params?.id ?? null;
  const assistantTenant = getApiHeaders()['X-Tenant-Slug'] ?? getTenantContext()?.slug ?? '';
  const assistantContextKey = `${assistantTenant}:${listingId ?? ''}`;

  const [isOpen, setIsOpen] = useState(false);
  const [collisionHidden, setCollisionHidden] = useState(false);
  const bookingContentVisible = useBookingContentVisible();
  const [pageUrl, setPageUrl] = useState("");
  const [footerOffset, setFooterOffset] = useState(0);
  const [callbackPhone, setCallbackPhone] = useState("");
  const [callbackStatus, setCallbackStatus] = useState<CallbackStatus>("idle");
  const [callbackError, setCallbackError] = useState<string | null>(null);
  const {
    enableCompactDrawer,
    enableSupportCtaHierarchy,
    enableSupportLayoutVariants,
    enableChatbotPlaceholder,
    enableRevealCallbackOnClickOnly,
    enableRecommendedWhatsAppPrimary,
    enableCloseReassurance,
    enableSessionDismissRemember,
    enableTrustMicrocopy,
  } = useSupportDrawerFlags();
  const [isDismissed, setIsDismissed] = useState(false);
  const [isCallbackExpanded, setIsCallbackExpanded] = useState(() => !enableRevealCallbackOnClickOnly);
  // TASK-101880: the trigger unmounts while the drawer is open, so the drawer's
  // own unmount cleanup cannot restore focus to it — focus the remounted
  // trigger on the open→closed transition instead (WCAG 2.4.3).
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { target: searchTarget } = useSupportTriggerSlot();
  const restoreMovedTrigger = useRef(false);
  const triggerOwnsFocus = useRef(false);
  const bindTrigger = useCallback((element: HTMLButtonElement | null) => {
    if (!element && triggerOwnsFocus.current) restoreMovedTrigger.current = true;
    triggerRef.current = element;
    if (element && restoreMovedTrigger.current) {
      // A portal target can disappear during Suspense/route/empty transitions. Restore
      // only the support action that owned focus, never an unrelated input's focus.
      if (document.activeElement === document.body) element.focus();
      restoreMovedTrigger.current = false;
    }
  }, []);
  const wasOpenRef = useRef(false);
  useEffect(() => {
    if (wasOpenRef.current && !isOpen) {
      triggerRef.current?.focus();
    }
    wasOpenRef.current = isOpen;
  }, [isOpen]);
  const routePath = location?.pathname ?? "";

  const analyticsMetadata: SupportAnalyticsMetadata = {
    route: location.pathname,
    listingId: listingId ?? undefined,
  };

  const bottomSpacing = useMemo(() => {
    const base = 20;
    // --pp-sticky-bar-offset: the property/checkout phone sticky bar publishes its live height here.
    // --atlas-cookie-bar-h: the floating DPDP CookieConsentBanner publishes its live height here
    // so the Chat with us launcher and drawer NEVER overlap the cookie banner or sticky bars.
    return `calc(var(--safe-area-bottom, env(safe-area-inset-bottom, 0px)) + var(--pp-sticky-bar-offset, 0px) + var(--atlas-cookie-bar-h, 0px) + ${base + footerOffset}px)`;
  }, [footerOffset]);

  const whatsappLink = useMemo(
    () =>
      buildWaLink({
        phoneE164: CONTACT.business.whatsapp,
        text: defaultPrefill({ href: pageUrl, context: "booking or payments", brandName }),
      }),
    [pageUrl, brandName],
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    // The booking token belongs only on internal booking/message links, never in
    // external WhatsApp prefills or generic callback notes.
    const publicPageUrl = new URL(window.location.href);
    publicPageUrl.searchParams.delete('t');
    setPageUrl(publicPageUrl.toString());
  }, [location.key]);

  useEffect(() => {
    if (!enableSessionDismissRemember || typeof window === "undefined") return;
    setIsDismissed(sessionStorage.getItem(DISMISS_KEY) === "true");
  }, [enableSessionDismissRemember]);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;

    const updateOffset = () => {
      const doc = document.documentElement;
      const scrollBottom = window.scrollY + window.innerHeight;
      const distanceToBottom = doc.scrollHeight - scrollBottom;
      setFooterOffset(distanceToBottom < SCROLL_BUFFER_PX ? 120 : 0);
    };

    updateOffset();
    window.addEventListener("scroll", updateOffset, { passive: true });
    window.addEventListener("resize", updateOffset);
    return () => {
      window.removeEventListener("scroll", updateOffset);
      window.removeEventListener("resize", updateOffset);
    };
  }, []);

  useEffect(() => {
    if (placement !== "floating" || isOpen || bookingContentVisible || typeof window === "undefined") {
      setCollisionHidden(false);
      return undefined;
    }

    let frame = 0;
    const checkCollision = () => {
      frame = 0;
      const triggerEl = triggerRef.current;
      if (!triggerEl) {
        setCollisionHidden(false);
        return;
      }
      const triggerRect = triggerEl.getBoundingClientRect();
      if (triggerRect.width <= 0 || triggerRect.height <= 0) {
        setCollisionHidden(false);
        return;
      }
      const guarded = document.querySelectorAll<HTMLElement>(COLLISION_GUARD_SELECTOR);
      let overlaps = false;
      for (const node of guarded) {
        if (rectsOverlap(triggerRect, node.getBoundingClientRect(), COLLISION_BUFFER_PX)) {
          overlaps = true;
          break;
        }
      }
      setCollisionHidden((prev) => (prev === overlaps ? prev : overlaps));
    };

    const scheduleCheck = () => {
      if (!frame) frame = window.requestAnimationFrame(checkCollision);
    };

    checkCollision();
    window.addEventListener("scroll", scheduleCheck, { passive: true });
    window.addEventListener("resize", scheduleCheck);
    window.addEventListener("animationend", scheduleCheck, true);
    window.addEventListener("transitionend", scheduleCheck, true);
    const mo = typeof MutationObserver !== "undefined" ? new MutationObserver(scheduleCheck) : null;
    mo?.observe(document.body, { childList: true, subtree: true });
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleCheck) : null;
    ro?.observe(document.documentElement);

    return () => {
      window.removeEventListener("scroll", scheduleCheck);
      window.removeEventListener("resize", scheduleCheck);
      window.removeEventListener("animationend", scheduleCheck, true);
      window.removeEventListener("transitionend", scheduleCheck, true);
      mo?.disconnect();
      ro?.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [placement, isOpen, bookingContentVisible, footerOffset, location.pathname]);

  useEffect(() => {
    if (!isOpen) {
      setIsCallbackExpanded(!enableRevealCallbackOnClickOnly);
    }
  }, [enableRevealCallbackOnClickOnly, isOpen]);

  const rememberDismissal = () => {
    if (!enableSessionDismissRemember || typeof window === "undefined") return;
    sessionStorage.setItem(DISMISS_KEY, "true");
    setIsDismissed(true);
  };

  const handleOpen = () => {
    setIsOpen(true);
    trackEvent("chat_opened", { surface: "support_widget", entryPoint: "floating_pill" }, { route: analyticsMetadata.route, listingId: analyticsMetadata.listingId ?? undefined });
  };

  // TOP10-2026-10-27-01-D: the property page's sticky-bar Chat button opens this same drawer.
  useEffect(() => {
    const openFromStickyBar = () => {
      setIsDismissed(false);
      setIsOpen(true);
      trackEvent("chat_opened", { surface: "support_widget", entryPoint: "sticky_bar" }, { route: analyticsMetadata.route, listingId: analyticsMetadata.listingId ?? undefined });
    };
    window.addEventListener(OPEN_SUPPORT_EVENT, openFromStickyBar);
    return () => window.removeEventListener(OPEN_SUPPORT_EVENT, openFromStickyBar);
  }, [analyticsMetadata.route, analyticsMetadata.listingId]);

  const handleClose = () => {
    setIsOpen(false);
    rememberDismissal();
    trackEvent("chat_minimized", { surface: "support_widget" }, { route: analyticsMetadata.route, listingId: analyticsMetadata.listingId ?? undefined });
  };

  const handlePhoneChange = (value: string) => {
    setCallbackPhone(value.replace(/\D/g, "").slice(-10));
  };

  const handleCallbackSubmit = async () => {
    setCallbackError(null);
    const sanitized = callbackPhone.replace(/\D/g, "");
    if (sanitized.length !== 10) {
      setCallbackError(SUPPORT_DRAWER_COPY.callbackForm.invalidPhoneError);
      setCallbackStatus("error");
      return;
    }

    try {
      setCallbackStatus("sending");
      await submitCallbackRequest({
        phone: `+91${sanitized}`,
        note: `Support widget callback from ${pageUrl || location.pathname}`,
        route: location.pathname,
        unitCode: listingId ?? undefined,
        source: "support_widget",
      });
      setCallbackStatus("sent");
      trackEvent("chat_callback_submitted", { surface: "support_widget" }, { route: analyticsMetadata.route, listingId: analyticsMetadata.listingId ?? undefined });
      setTimeout(() => setIsOpen(false), 1200);
    } catch (error) {
      console.error("[support-widget] callback request failed", error);
      setCallbackStatus("error");
      setCallbackError(SUPPORT_DRAWER_COPY.callbackForm.submissionError);
    }
  };

  const handleRevealCallback = () => {
    setIsCallbackExpanded(true);
  };

  const DrawerContent = () => {
    const { view, goToCallback, goToFaq, goToChat } = useSupportDrawerView();

    useEffect(() => {
      if (!enableRevealCallbackOnClickOnly) return;
      if (view === "callback") {
        setIsCallbackExpanded(true);
      }
    }, [view]);

    const handleCallbackCardClick = () => {
      if (enableRevealCallbackOnClickOnly) {
        goToCallback();
        handleRevealCallback();
        return;
      }

      handleRevealCallback();
    };

    const handleFaqClick = () => {
      trackEvent("support_faq", { surface: "support_widget" }, { route: analyticsMetadata.route, listingId: analyticsMetadata.listingId ?? undefined });
      if (enableRevealCallbackOnClickOnly) {
        goToFaq();
      }
    };

    const handleWhatsappClick = () => {
      trackEvent("support_whatsapp", { surface: "support_widget" }, { route: analyticsMetadata.route, listingId: analyticsMetadata.listingId ?? undefined });
      if (enableRevealCallbackOnClickOnly) {
        goToChat();
      }
    };

    return (
      <>
        <SupportActionGrid
          contactPhone={CONTACT.business.phone}
          enableCtaHierarchy={enableSupportCtaHierarchy}
          enableRecommendedWhatsAppPrimary={enableRecommendedWhatsAppPrimary}
          onCallClick={() => trackEvent("support_call", { surface: "support_widget" }, { route: analyticsMetadata.route, listingId: analyticsMetadata.listingId ?? undefined })}
          onFaqClick={handleFaqClick}
          onCallbackClick={enableRevealCallbackOnClickOnly ? handleCallbackCardClick : undefined}
          onWhatsappClick={handleWhatsappClick}
          whatsappLink={whatsappLink}
        />

        <div className="flex flex-col gap-[var(--drawer-section-gap,0.75rem)] px-[var(--drawer-card-padding-inline,1rem)] pb-[calc(var(--drawer-card-padding-block,0.75rem)+0.25rem)]">
          {typeof document !== "undefined" && document.body.hasAttribute(VOICE_ENABLED_BODY_ATTR) ? (
            <button
              type="button"
              data-testid="support-drawer-talk-to-us"
              className="md:hidden flex min-h-[44px] items-center justify-center rounded-2xl border border-border-subtle bg-bg-surface px-3 py-2 text-sm font-semibold"
              onClick={() => {
                setIsOpen(false);
                window.dispatchEvent(new CustomEvent(OPEN_VOICE_EVENT));
              }}
            >
              {translate("sweep.talkToUs")}
            </button>
          ) : null}
          <StayIssueActions onSelect={handleClose} />
          {isCallbackExpanded ? (
            <CallbackRequestForm
              callbackError={callbackError}
              callbackPhone={callbackPhone}
              callbackStatus={callbackStatus}
              expectationText={SUPPORT_DRAWER_COPY.callbackForm.expectationText}
              onClose={handleClose}
              onPhoneChange={handlePhoneChange}
              onSubmit={handleCallbackSubmit}
            />
          ) : null}

          {enableChatbotPlaceholder ? (
            <ChatbotPlaceholder />
          ) : null}
        </div>
      </>
    );
  };

  if (
    routePath.includes("payment") ||
    routePath.includes("checkout") ||
    Boolean(matchPath("/book/:propertySlug/:unitSlug/details", routePath))
  ) {
    return null;
  }

  if (enableSessionDismissRemember && isDismissed) {
    return null;
  }

  const launcher = !isOpen && !bookingContentVisible ? (
    <SupportWidgetTrigger
      bottomSpacing={bottomSpacing}
      onOpen={handleOpen}
      triggerRef={bindTrigger}
      placement={placement}
      collisionHidden={collisionHidden}
      onFocus={() => { triggerOwnsFocus.current = true; }}
      onBlur={() => { triggerOwnsFocus.current = false; }}
    />
  ) : null;

  return (
    <>
      {placement === "search"
        ? searchTarget
          ? createPortal(launcher, searchTarget)
          : <div className="search-support-fallback">{launcher}</div>
        : launcher}

      {isOpen ? (
        <>
          {/*
            TASK-2647: removed the click-outside <div> overlay. It sat at zIndex var(--z-floating)-1
            (=29), above the listing detail's sticky booking widget (z-sticky=20), and intercepted
            clicks targeting #unit-booking-guests on /homes/{slug}/{unit} — the guests popover
            could not be opened while the support drawer was open. SupportDrawer already installs
            a document-level mousedown listener (see SupportDrawer.tsx ~L109-124) that closes the
            drawer on any click outside drawerRef, so the overlay was redundant. With the overlay
            gone, the booking-widget click both closes the drawer (via the document listener) AND
            reaches its target.
          */}
          {/* Enable layoutVariants + ctaHierarchy (e.g., ?ff=layoutVariants,compactDrawer,ctaHierarchy)
              to trial the compact drawer and CTA priority without changing the default experience. */}
          <SupportDrawer
            assistantContextKey={assistantContextKey}
            assistantListingId={listingId}
            bottomSpacing={bottomSpacing}
            layoutVariant={
              enableSupportLayoutVariants
                ? enableCompactDrawer
                  ? "compactDrawer"
                  : "fullHeightDrawer"
                : "legacy"
            }
            onClose={handleClose}
            enableCloseReassurance={enableCloseReassurance}
            trustMicrocopy={enableTrustMicrocopy ? SUPPORT_DRAWER_COPY.trustMicrocopy : undefined}
          >
            <DrawerContent />
          </SupportDrawer>
        </>
      ) : null}
    </>
  );
};

const SupportWidget = ({ placement = "floating" }: SupportWidgetProps) => {
  const location = useLocation();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- location changes on navigate, linter flags as outer scope
  const featureFlags = useMemo(() => getFeatureFlags(), [location.search]);

  return (
    <SupportDrawerFlagsProvider flags={featureFlags}>
      <SupportWidgetContent placement={placement} />
    </SupportDrawerFlagsProvider>
  );
};

export default SupportWidget;
