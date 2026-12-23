import { useTranslation } from "@/hooks/useTranslation";
import { getMarketplaceSupportEmail, isMarketplaceSite } from "@/tenant/displayBrand";

/**
 * GUEST-200: where a complaint about atlastays.com goes. A form with a ticket number waits for a platform-level
 * API route; the tenant grievance route would hand the complaint to one host.
 */
export default function ComplaintContact() {
  const { t } = useTranslation();
  if (!isMarketplaceSite()) return null;
  const email = getMarketplaceSupportEmail();

  return (
    <section
      id="complaint"
      aria-labelledby="complaint-heading"
      className="mx-auto my-8 max-w-2xl space-y-2 rounded-2xl border border-border-subtle bg-bg-surface p-5"
      data-testid="complaint-contact"
    >
      <h2 id="complaint-heading" className="text-xl font-bold text-text-primary">
        {t("marketplaceLegal.complaintTitle")}
      </h2>
      <p className="text-sm text-text-muted">{t("marketplaceLegal.complaintEmailUs")}</p>
      <a className="font-semibold text-cta-primary break-all hover:underline" href={`mailto:${email}`}>
        {email}
      </a>
    </section>
  );
}
