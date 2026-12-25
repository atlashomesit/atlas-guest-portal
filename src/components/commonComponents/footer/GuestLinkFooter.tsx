import { Link } from "react-router-dom";
import { useTranslation } from "@/i18n";
import { getWhatsAppLink } from "../../../config/contact";

const LINK_CLASS = "inline-flex min-h-11 items-center px-3 underline underline-offset-2 hover:text-text-primary";

/**
 * The whole footer of a booking page opened from a message: help and the legal links, nothing else. The help link stands
 * in for the support drawer this page does not have, so no link page is left without a way to reach someone.
 */
export default function GuestLinkFooter() {
  const { t } = useTranslation();
  const whatsapp = getWhatsAppLink();
  return (
    <footer data-testid="guest-link-footer" className="flex flex-wrap justify-center gap-2 px-4 pb-24 pt-4 text-sm text-text-muted">
      {whatsapp && (
        <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={LINK_CLASS} data-testid="guest-link-help">
          {t("guestLink.chatSupport")}
        </a>
      )}
      <Link to="/privacy" className={LINK_CLASS}>{t("footer.privacy")}</Link>
      <Link to="/terms" className={LINK_CLASS}>{t("footer.terms")}</Link>
    </footer>
  );
}
