import { Link, useLocation } from "react-router-dom";
import { useTranslation } from "@/i18n";
import { useGuestStayMeta } from "@/contexts/GuestStayContext";
import { getTenantContext } from "@/tenant/tenantContext";
import { isMarketplaceSite } from "@/tenant/displayBrand";
import { extractGuideRouteTenantSlug } from "@/utils/guestLinkPage";

const LINK_CLASS = "inline-flex min-h-11 items-center px-3 underline underline-offset-2 hover:text-text-primary";

function buildHostWhatsAppHref(rawPhone?: string | null): string {
  if (!rawPhone) return "";
  const digits = rawPhone.replace(/\D/g, "");
  if (digits.length === 10) return `https://wa.me/91${digits}`;
  if (digits.length === 11 && digits.startsWith("0")) return `https://wa.me/91${digits.slice(1)}`;
  if (digits.length >= 11 && digits.length <= 15) return `https://wa.me/${digits}`;
  return "";
}

/**
 * The whole footer of a booking page opened from a message: host help (ONLY when the host's own
 * support phone/WhatsApp is configured — never Atlas's personal fallback number on shared atlastays.com)
 * and the legal links, nothing else.
 */
export default function GuestLinkFooter() {
  const { t } = useTranslation();
  const location = useLocation();
  const stayMeta = useGuestStayMeta();
  const tenantCtx = getTenantContext();
  const guideRouteSlug = extractGuideRouteTenantSlug(location.pathname);
  const tenantSlugLower = tenantCtx?.slug?.trim().toLowerCase() ?? "";
  // TASK-1040769: On /guide/:tenantSlug/:listingId, never inherit another tenant's (or Tenant 1's) phone.
  const isMismatchedGuideTenant =
    guideRouteSlug !== null &&
    (tenantSlugLower !== guideRouteSlug || (tenantCtx?.id === 1 && guideRouteSlug !== "atlas"));

  // On shared atlastays.com stay links or cross-tenant room QR links, ONLY render the booking/stay's
  // own host WhatsApp if configured. On a direct non-marketplace host domain matching the stay host,
  // also allow the host tenant's own configured API phone (never Atlas's DEFAULT_BUSINESS_PHONE 7032493290).
  const directTenantPhone =
    !isMarketplaceSite() && !isMismatchedGuideTenant
      ? (tenantCtx?.whatsappBookingPhone || tenantCtx?.legalContactPack?.contactPhone || "")
      : "";
  const whatsapp = buildHostWhatsAppHref(stayMeta?.hostPhone) || buildHostWhatsAppHref(directTenantPhone);
  const stayQuery = stayMeta?.hostBrandName?.trim()
    ? `?stayHost=${encodeURIComponent(stayMeta.hostBrandName.trim())}`
    : "?stay=1";
  const privacyTo = `/privacy${stayQuery}`;
  const termsTo = `/terms${stayQuery}`;

  return (
    <footer data-testid="guest-link-footer" className="flex flex-wrap justify-center gap-2 px-4 pb-24 pt-4 text-sm text-text-muted max-sm:pb-[calc(7rem+var(--pp-sticky-bar-offset,0px))]">
      {whatsapp && (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={LINK_CLASS} data-testid="guest-link-help">
          {t("guestLink.chatSupport")}
        </a>
      )}
      <Link to={privacyTo} className={LINK_CLASS}>{t("footer.privacy")}</Link>
      <Link to={termsTo} className={LINK_CLASS}>{t("footer.terms")}</Link>
    </footer>
  );
}
