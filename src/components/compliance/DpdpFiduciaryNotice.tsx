/**
 * NOTIF-208: Concise DPDP Act 2023 §5 fiduciary notice rendered directly above guest contact
 * and self-check-in submission controls. Always names the Host brand/property as Data Fiduciary
 * (never "Channex" or a hardcoded platform brand like "Atlas Homestays").
 */
import { translate } from "@/i18n/i18n";
import { resolvePrivacyHref } from "@/config/navigation";
import { isMarketplaceMode } from "@/tenant/tenantResolver";

export interface DpdpFiduciaryNoticeProps {
  hostName?: string | null;
  includesIdRetention?: boolean;
  testId?: string;
  className?: string;
}

function sanitizeFiduciaryName(raw?: string | null): string {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return "your host";
  if (/channex/i.test(trimmed)) return "your host";
  return trimmed;
}

export default function DpdpFiduciaryNotice({
  hostName,
  includesIdRetention = false,
  testId = "dpdp-fiduciary-notice",
  className = "",
}: DpdpFiduciaryNoticeProps) {
  const fiduciary = sanitizeFiduciaryName(hostName);
  const search = typeof window !== "undefined" ? window.location.search : "";
  const privacyHref = resolvePrivacyHref("/privacy", {
    marketplace: search.includes("brand=atlastays") || isMarketplaceMode(),
    search,
  });

  return (
    <p
      data-testid={testId}
      className={`text-xs text-text-secondary leading-relaxed ${className}`.trim()}
    >
      {includesIdRetention
        ? `${fiduciary} collects your contact details and government ID for mandatory local guest registration (Form III for foreign/OCI guests) and stay updates. ID records are retained for 7 years as required by law.`
        : `${fiduciary} collects your contact details for mandatory local guest registration (Form III for foreign/OCI guests) and stay updates.`}{" "}
      <a
        href={privacyHref}
        className="underline underline-offset-2 text-brand-primary hover:opacity-80"
        data-testid={`${testId}-privacy-link`}
      >
        {translate("footer.privacyPolicyTitle")}
      </a>
    </p>
  );
}
