import { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import LegalLayout from "../components/legal/LegalLayout";
import LegalSearch from "../components/legal/LegalSearch";
import SectionNav from "../components/legal/SectionNav";
import SEO from "../components/SEO";
import { policyMetadata, policySections } from "../content/legal/policies";
import { termsSections } from "../content/legal/terms";
import {
  marketplacePolicyMetadata,
  marketplacePolicySections,
  marketplaceTermsSections,
} from "../content/legal/marketplaceLegalDraft";
import { isMarketplaceLegalDraftEnabled } from "../config/marketplaceLegal";
import {
  formatDisplayNumber,
  formatMarketplaceSecondaryNumber,
  getMarketplaceSecondaryTelLink,
  getTelLink,
  getWhatsAppPhone,
} from "../config/contact";
import { buildWaLink, defaultPrefill } from "../utils/whatsapp";
import { getSiteBrandName, isMarketplaceSite, MARKETPLACE_BRAND_BASELINE } from "../tenant/displayBrand";
import { useTranslation } from "@/hooks/useTranslation";

import "./Policies.css";

const Policies = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const brandName = getSiteBrandName();
  const isMarketplace = isMarketplaceSite() || (location.search ?? "").includes("brand=atlastays");
  // GUEST-204: draft marketplace refund/policies behind one default-off flag, on atlastays.com only.
  const useMarketplaceDraft = isMarketplace && isMarketplaceLegalDraftEnabled();
  const activePolicyMetadata = useMarketplaceDraft ? marketplacePolicyMetadata : policyMetadata;
  const activePolicySections = useMarketplaceDraft ? marketplacePolicySections : policySections;
  const activeTermsSections = useMarketplaceDraft ? marketplaceTermsSections : termsSections;
  const localizedPolicies = useMemo(
    () =>
      activePolicySections.map((section) => ({
        ...section,
        summary: section.summary.replaceAll(MARKETPLACE_BRAND_BASELINE, brandName),
        details: section.details.map((d) => d.replaceAll(MARKETPLACE_BRAND_BASELINE, brandName)),
      })),
    [activePolicySections, brandName],
  );
  const [search, setSearch] = useState("");
  // Keep Cancellation & Refunds expanded by default so refund timelines are immediately visible on load.
  const [open, setOpen] = useState<Set<string>>(() => new Set(["cancellation-refunds"]));

  const marketplacePhoneOpts = isMarketplace ? { marketplace: true } : undefined;
  const marketplacePrimaryDisplay = isMarketplace ? formatDisplayNumber("business", marketplacePhoneOpts) : "";
  const marketplacePrimaryTel = isMarketplace ? getTelLink("business", marketplacePhoneOpts) : "";
  const marketplaceSecondaryDisplay = isMarketplace ? formatMarketplaceSecondaryNumber(marketplacePhoneOpts) : "";
  const marketplaceSecondaryTel = isMarketplace ? getMarketplaceSecondaryTelLink(marketplacePhoneOpts) : "";

  const whatsappLink = useMemo(() => {
    const href = typeof window !== "undefined" ? window.location.href : "";
    const prefill = defaultPrefill({ href, context: "Policies", brandName });
    const phone = getWhatsAppPhone("business", isMarketplace ? { marketplace: true } : undefined);
    return buildWaLink({ phoneE164: phone, text: prefill });
  }, [brandName, isMarketplace]);

  const filteredPolicies = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return localizedPolicies;

    return localizedPolicies.filter((section) => {
      const haystack = `${section.title} ${section.summary} ${section.details.join(" ")}`.toLowerCase();
      return haystack.includes(term);
    });
  }, [search, localizedPolicies]);

  const toggle = (id: string) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const sectionNav = filteredPolicies.map((section) => ({ id: section.id, label: section.title }));

  return (
    <LegalLayout
      className="policies-page"
      current="policies"
      title={t("policiesPage.title")}
      description={t("policiesPage.description")}
      lastUpdated={activePolicyMetadata.effectiveDate}
    >
      <SEO
        title={t('r5.policies.seoTitle', { brandName })}
        description={`${brandName} guest policies covering booking rules, cancellations, conduct, and amenity usage.`}
        url="/policies"
      />

      <div className={`policies-grid grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6 ${sectionNav.length ? "" : "policies-grid--empty"}`}>
        <SectionNav key={sectionNav.length ? "topics" : "empty"} sections={sectionNav} collapsibleOnMobile toggleLabel={t("policiesPage.jumpToPolicy")} />

        <div className="policies-body space-y-6">
          <div className="policies-search bg-bg-surface border border-border-subtle rounded-2xl p-6 shadow-level1 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <LegalSearch value={search} onChange={setSearch} placeholder={t("policiesPage.searchPlaceholder")} />
              <div className="bg-[color:color-mix(in_srgb,var(--accent-soft)_65%,var(--bg-surface))] text-text-primary border border-border-subtle rounded-xl p-4 text-sm md:max-w-md">
                <p className="font-semibold">{t("policiesPage.termsConflictNotice")}</p>
                <p>{t("policiesPage.policiesSummaryNotice")}</p>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {filteredPolicies.map((section) => (
              <article
                key={section.id}
                id={section.id}
                className="bg-bg-surface border border-border-subtle rounded-2xl p-4 sm:p-6 shadow-level1"
              >
                <header className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-primary-dark">{t("policiesPage.policyLabel")}</p>
                    <h2 className="text-2xl font-bold text-text-primary">{section.title}</h2>
                    <p className="text-text-muted mt-1">{section.summary}</p>
                  </div>
                  <div className="flex flex-wrap gap-2 items-center">
                    {section.termsRefs.map((ref) => {
                      const term = activeTermsSections.find((item) => item.id === ref);
                      return (
                        <a
                          key={ref}
                          className="text-sm px-4 py-2.5 min-h-[44px] inline-flex items-center rounded-full bg-bg-muted text-primary-dark font-semibold hover:bg-primary/10 transition"
                          href={`/terms#${ref}`}
                        >
                          {t("policiesPage.termsRef", { title: term?.title || ref })}
                        </a>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => toggle(section.id)}
                      className="inline-flex min-h-[44px] items-center justify-center text-sm font-semibold px-4 py-2.5 rounded-full border border-border-subtle hover:border-cta-primary text-primary-dark transition"
                      aria-expanded={open.has(section.id)}
                      aria-controls={`${section.id}-details`}
                      aria-label={open.has(section.id) ? t('r5.policies.hideDetails', { title: section.title }) : t('r5.policies.readDetails', { title: section.title })}
                    >
                      {open.has(section.id) ? t("policiesPage.hideDetails") : t("policiesPage.readDetails")}
                    </button>
                  </div>
                </header>

                {open.has(section.id) && (
                  <div id={`${section.id}-details`} className="mt-4 space-y-3 text-text-primary">
                    <ul className="list-disc pl-5 space-y-2">
                      {section.details.map((detail, idx) => (
                        <li key={idx}>{detail}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>
            ))}

            {filteredPolicies.length === 0 && (
              <div className="bg-bg-surface border border-border-subtle rounded-2xl p-6 text-text-muted shadow-level1">
                {t("policiesPage.noPoliciesMatch")}
              </div>
            )}
          </div>

          <div className="bg-gradient-to-r from-primary/90 to-primary text-[var(--text-contrast)] rounded-2xl p-5 sm:p-6 shadow-level2">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h3 className="text-xl font-bold">{t("stayPage.needHelp")}</h3>
                <p className="text-[color-mix(in_srgb,var(--text-contrast)_90%,transparent)]">{t("policiesPage.chatClarifications")}</p>
                {isMarketplace && marketplacePrimaryTel && marketplacePrimaryDisplay && (
                  <p className="mt-2 text-sm text-[color-mix(in_srgb,var(--text-contrast)_92%,transparent)] flex flex-wrap items-center gap-x-2 gap-y-1 max-sm:flex-col max-sm:items-start max-sm:gap-y-0">
                    <a href={marketplacePrimaryTel} className="underline underline-offset-2 font-semibold max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
                      {marketplacePrimaryDisplay} ({t("marketplaceLegal.primaryPhoneLabel")})
                    </a>
                    {marketplaceSecondaryTel && marketplaceSecondaryDisplay && (
                      <>
                        <span aria-hidden="true" className="max-sm:hidden">·</span>
                        <a href={marketplaceSecondaryTel} className="underline underline-offset-2 font-medium max-sm:inline-flex max-sm:min-h-11 max-sm:items-center">
                          {marketplaceSecondaryDisplay} ({t("marketplaceLegal.secondaryPhoneLabel")})
                        </a>
                      </>
                    )}
                  </p>
                )}
              </div>
              <a
                href={whatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t('r5.policies.whatsappAria', { brandName })}
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-5 py-3 bg-bg-surface text-primary-dark font-semibold rounded-xl shadow-level1 hover:shadow-level2 transition"
              >
                {t("propertyDetails.messageOnWhatsapp")}
              </a>
            </div>
          </div>
        </div>
      </div>
    </LegalLayout>
  );
};

export default Policies;
