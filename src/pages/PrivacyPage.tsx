import { useMemo, useState, type MouseEvent } from "react";
import { useLocation } from "react-router-dom";
import "./PrivacyPage.css";
import LegalLayout from "../components/legal/LegalLayout";
import LegalSearch from "../components/legal/LegalSearch";
import SectionNav from "../components/legal/SectionNav";
import SEO from "../components/SEO";
import { privacyMetadata, privacySections } from "../content/legal/privacy";
import {
  marketplacePrivacyMetadata,
  marketplacePrivacySections,
} from "../content/legal/marketplaceLegalDraft";
import { isMarketplaceLegalDraftEnabled, MARKETPLACE_LEGAL } from "../config/marketplaceLegal";
import {
  getMarketplaceSecondaryTelLink,
  getTelLink,
  getWhatsAppPhone,
} from "../config/contact";
import { buildWaLink, defaultPrefill } from "../utils/whatsapp";
import { resetCookieConsent } from "../utils/cookieConsent";
import { MARKETPLACE_BRAND_BASELINE, getSiteBrandName, isMarketplaceSite } from "../tenant/displayBrand";
import { getTenantContext } from "../tenant/tenantContext";
import { readStoredGuestStayMeta, useGuestStayMeta } from "../contexts/GuestStayContext";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText, serverReason } from "@/utils/serverReason";

/**
 * RA-006 §3.5 / STAY-008-FE: substitute the baseline notice's marketplace brand / contact /
 * grievance-officer tokens with the active host or tenant's legal pack values.
 * The atlas marketplace tenant keeps the canonical baseline so apex visitors still see Atlas copy.
 */
const legalizeText = (
  source: string,
  pack: {
    legalName: string;
    contactEmail: string;
    shareDomain: string;
    grievanceName: string;
    grievancePhone: string;
  },
): string => {
  const emptyContactFallback = "your host via your booking confirmation";
  return source
    .replaceAll(MARKETPLACE_BRAND_BASELINE, pack.legalName)
    .replaceAll(privacyMetadata.grievanceOfficer.name, pack.grievanceName)
    .replaceAll(privacyMetadata.grievanceOfficer.phone, pack.grievancePhone || emptyContactFallback)
    .replace(/privacy@atlashomestays\.com/g, pack.contactEmail || emptyContactFallback)
    .replace(/privacy@atlastays\.com/g, pack.contactEmail || emptyContactFallback)
    .replace(/atlashomestays\.com/g, pack.shareDomain)
    .replace(/atlastays\.com/g, pack.shareDomain);
};

const PrivacyPage = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const activeStayMeta = useGuestStayMeta();
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState<Set<string>>(new Set());
  const [revoked, setRevoked] = useState(false);
  const [grievanceCategory, setGrievanceCategory] = useState("access");
  const [grievanceEmail, setGrievanceEmail] = useState("");
  const [grievanceDescription, setGrievanceDescription] = useState("");
  const [grievanceSubmitting, setGrievanceSubmitting] = useState(false);
  const [grievanceTicket, setGrievanceTicket] = useState<string | null>(null);
  const [grievanceError, setGrievanceError] = useState<string | null>(null);

  // Build the active legal pack from server-provided values, falling back to the
  // Baseline notice names MARKETPLACE_BRAND_BASELINE. Empty/missing fields can't be
  // substituted in — we keep the baseline string so guests don't see a blank.
  // TASK-4899: `legalName`'s no-legalContactPack fallback goes through getSiteBrandName()
  // (not the hardcoded `privacyMetadata.dataFiduciary`/"Atlastays" baseline) so a Neutral-mode
  // tenant with zero configured branding shows generic/property-only copy here too, matching
  // every other guest-portal surface's fallback — `shareDomain` derives from that same
  // resolved name for the same reason. Platform mode (Atlas's own tenant) is unaffected: its
  // `legalContactPack.legalName` is configured, so this fallback path is never exercised, and
  // even if it were, getSiteBrandName()'s own fallback is the identical "Atlastays" baseline.
  const tenant = getTenantContext();
  const pack = useMemo(() => {
    const params = new URLSearchParams(location.search);
    const stayHostParam = params.get("stayHost")?.trim() || "";
    const stayFlag = params.get("stay") === "1";
    const storedStay = readStoredGuestStayMeta();
    const isStayPrivacyVisit = Boolean(
      stayHostParam || stayFlag || activeStayMeta?.hostBrandName || storedStay?.isStayContext,
    );
    const isMarketplace = isMarketplaceSite() || (location.search ?? "").includes("brand=atlastays");
    const isPlatformAtlasTenant =
      !tenant ||
      tenant.isMarketplaceRoot === true ||
      tenant.slug?.trim().toLowerCase() === "atlas" ||
      tenant.id === 1 ||
      tenant.guestCommsBrandingMode === "Platform";

    if (isStayPrivacyVisit) {
      const lp = !isMarketplace ? tenant?.legalContactPack : undefined;
      const legalName =
        stayHostParam ||
        activeStayMeta?.hostBrandName?.trim() ||
        storedStay?.hostBrandName?.trim() ||
        (!isMarketplace && !isPlatformAtlasTenant ? (lp?.legalName?.trim() || getSiteBrandName()) : "") ||
        "Your host";
      const contactEmail =
        activeStayMeta?.hostEmail?.trim() ||
        storedStay?.hostEmail?.trim() ||
        lp?.contactEmail?.trim() ||
        "";
      const grievanceName =
        activeStayMeta?.grievanceOfficerName?.trim() ||
        storedStay?.grievanceOfficerName?.trim() ||
        lp?.grievanceOfficerName?.trim() ||
        `${legalName} Privacy Officer`;
      const grievancePhone =
        activeStayMeta?.hostPhone?.trim() ||
        storedStay?.hostPhone?.trim() ||
        lp?.contactPhone?.trim() ||
        "";
      return {
        isHostScoped: true,
        legalName,
        contactEmail,
        shareDomain: `${legalName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'yourhost'}.com`,
        grievanceName,
        grievancePhone,
      };
    }

    // GUEST-204: atlastays.com names itself and its own privacy address on marketplace browsing routes.
    const lp = isMarketplace ? undefined : tenant?.legalContactPack;
    const legalName = lp?.legalName?.trim() || getSiteBrandName();
    const isNonAtlasHost = !isMarketplace && !isPlatformAtlasTenant;
    return {
      isHostScoped: isNonAtlasHost,
      legalName,
      contactEmail: lp?.contactEmail?.trim() || (isNonAtlasHost ? "" : privacyMetadata.grievanceOfficer.email),
      shareDomain: `${legalName.toLowerCase().replace(/[^a-z0-9]+/g, '') || 'site'}.com`,
      grievanceName:
        lp?.grievanceOfficerName?.trim() ||
        (isNonAtlasHost ? `${legalName} Privacy Officer` : privacyMetadata.grievanceOfficer.name),
      grievancePhone: lp?.contactPhone?.trim() || (isNonAtlasHost ? "" : privacyMetadata.grievanceOfficer.phone),
    };
  }, [tenant, location.search, activeStayMeta]);
  const legalize = (s: string) => legalizeText(s, pack);
  const tenantTitle = `Privacy Notice | ${pack.legalName}`;

  const isMarketplaceBrowsing = !pack.isHostScoped && (isMarketplaceSite() || (location.search ?? "").includes("brand=atlastays"));
  const marketplaceLegalName = MARKETPLACE_LEGAL.legalName.trim();
  const marketplaceHeadOffice = MARKETPLACE_LEGAL.headOfficeAddress.trim();
  const marketplacePrimaryPhoneLabel = MARKETPLACE_LEGAL.customerCarePhone.trim();
  const marketplaceSecondaryPhoneLabel = MARKETPLACE_LEGAL.secondaryPhone.trim();
  const marketplacePrimaryTel = isMarketplaceBrowsing ? getTelLink("business", { marketplace: true }) : "";
  const marketplaceSecondaryTel = isMarketplaceBrowsing ? getMarketplaceSecondaryTelLink({ marketplace: true }) : "";
  const dataFiduciaryDisplay =
    isMarketplaceBrowsing && marketplaceLegalName
      ? t("marketplaceLegal.operatedBy", { brand: MARKETPLACE_BRAND_BASELINE, legalName: marketplaceLegalName })
      : pack.legalName;

  const whatsappLink = useMemo(() => {
    const href = typeof window !== "undefined" ? window.location.href : "";
    const prefill = defaultPrefill({ href, context: "Privacy", brandName: pack.legalName });
    const phoneDigits = pack.isHostScoped
      ? pack.grievancePhone.replace(/\D/g, "")
      : getWhatsAppPhone("business", isMarketplaceBrowsing ? { marketplace: true } : undefined);
    if (!phoneDigits) return "";
    return buildWaLink({ phoneE164: phoneDigits, text: prefill });
  }, [isMarketplaceBrowsing, pack.isHostScoped, pack.grievancePhone, pack.legalName]);

  // GUEST-204: draft marketplace privacy notice behind one default-off flag, on atlastays.com browsing routes only.
  const useMarketplaceDraft = isMarketplaceBrowsing && isMarketplaceLegalDraftEnabled();
  const activePrivacyMetadata = useMarketplaceDraft ? marketplacePrivacyMetadata : privacyMetadata;
  const activePrivacySections = useMarketplaceDraft ? marketplacePrivacySections : privacySections;

  const filteredSections = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return activePrivacySections;
    return activePrivacySections.filter((section) => {
      const haystack = `${section.title} ${section.summary} ${section.details.join(" ")}`.toLowerCase();
      return haystack.includes(term);
    });
  }, [activePrivacySections, search]);

  const toggle = (id: string) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleRevokeConsent = () => {
    resetCookieConsent();
    setRevoked(true);
    setTimeout(() => setRevoked(false), 4000);
  };

  const handleSubmitGrievance = async (event: React.FormEvent) => {
    event.preventDefault();
    setGrievanceError(null);
    setGrievanceTicket(null);
    if (!grievanceEmail.trim() || !grievanceDescription.trim()) {
      setGrievanceError(t('sweep.pleaseEnterYourEmailAndA'));
      return;
    }
    setGrievanceSubmitting(true);
    try {
      const res = await fetch(buildApiUrl("/api/grievances"), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", ...getApiHeaders() },
        body: JSON.stringify({
          category: grievanceCategory,
          submitterEmail: grievanceEmail.trim(),
          description: grievanceDescription.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as { ticketReference?: string } | null;
      if (!res.ok) {
        setGrievanceError(serverReason(data) ?? t('sweep.couldNotSubmitGrievance'));
        return;
      }
      setGrievanceTicket(data?.ticketReference ?? "Submitted");
      setGrievanceDescription("");
    } catch (err) {
      setGrievanceError(guestErrorText(err, t('sweep.couldNotSubmitGrievance')));
    } finally {
      setGrievanceSubmitting(false);
    }
  };

  const sectionNav = filteredSections.map((section) => ({ id: section.id, label: section.title }));
  const jumpToSection = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: "start" });
    history.replaceState(null, "", `#${id}`);
  };

  return (
    <LegalLayout
      current="privacy"
      className="privacy-page"
      title={tenantTitle}
      description="How we collect, use, store, and share your personal data — and the rights you have under India's Digital Personal Data Protection Act, 2023."
      lastUpdated={activePrivacyMetadata.effectiveDate}
    >
      <SEO
        title={tenantTitle}
        description={`${pack.legalName} DPDPA 2023 privacy notice: what data we collect, why, and how to exercise your rights as a Data Principal.`}
        url="/privacy"
      />

      <nav className="privacy-actions" aria-label={t('sweep.privacyActions')}>
        <a href="#dpdp-rights" onClick={event => jumpToSection(event, "dpdp-rights")}>{t('sweep.yourRights')}</a>
        <a href="#cookie-consent-revocation" onClick={event => jumpToSection(event, "cookie-consent-revocation")}>{t('sweep.cookieChoices')}</a>
        <a href="#privacy-request" onClick={event => jumpToSection(event, "privacy-request")}>{t('sweep.sendAPrivacyRequest')}</a>
      </nav>
      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6">
        <SectionNav sections={sectionNav} collapsibleOnMobile nativeDisclosure toggleLabel="Browse privacy topics" />

        <div className="space-y-6">
          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-4 sm:p-6 shadow-level1 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <LegalSearch value={search} onChange={setSearch} placeholder={t('sweep.searchPrivacyNotice')} />
              <div className="bg-[color:color-mix(in_srgb,var(--accent-soft)_65%,var(--bg-surface))] text-text-primary border border-border-subtle rounded-xl p-4 text-sm break-words md:max-w-md space-y-1">
                <p className="font-semibold">{t('sweep.dataFiduciary', { legalName: dataFiduciaryDisplay })}</p>
                <p>
                  {pack.contactEmail
                    ? t('sweep.grievanceOfficer', { grievanceName: pack.grievanceName, contactEmail: pack.contactEmail })
                    : t('sweep.grievanceOfficerNoEmail', { grievanceName: pack.grievanceName })}
                </p>
                {isMarketplaceBrowsing && marketplaceLegalName && (
                  <>
                    <p className="text-xs text-text-muted" data-testid="marketplace-privacy-jurisdiction">
                      {marketplaceHeadOffice ? `${t("marketplaceLegal.registeredOffice")}: ${marketplaceHeadOffice}. ` : ""}
                      {t("marketplaceLegal.governingLawPrivacy")}
                    </p>
                    {marketplacePrimaryTel && marketplacePrimaryPhoneLabel && (
                      <p className="text-xs text-text-muted" data-testid="marketplace-privacy-phones">
                        {t("marketplaceLegal.supportLabel")}:{" "}
                        <a href={marketplacePrimaryTel} className="font-semibold text-primary-dark underline max-sm:flex max-sm:min-h-11 max-sm:items-center">
                          {marketplacePrimaryPhoneLabel} ({t("marketplaceLegal.primaryPhoneLabel")})
                        </a>
                        {marketplaceSecondaryTel && marketplaceSecondaryPhoneLabel && (
                          <>
                            <span className="max-sm:hidden">{" · "}</span>
                            <a href={marketplaceSecondaryTel} className="font-semibold text-primary-dark underline max-sm:flex max-sm:min-h-11 max-sm:items-center">
                              {marketplaceSecondaryPhoneLabel} ({t("marketplaceLegal.secondaryPhoneLabel")} / {t("marketplaceLegal.grievanceLabel")})
                            </a>
                          </>
                        )}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>

          <section
            id="dpdp-at-a-glance"
            className="bg-bg-surface border border-border-subtle rounded-2xl p-4 sm:p-6 shadow-level1 space-y-6 sm:space-y-8"
            aria-labelledby="dpdp-glance-heading"
          >
            <div>
              <h2 id="dpdp-glance-heading" className="text-xl font-bold text-text-primary">
                {t('sweep.digitalPersonalDataProtectionActDpdp')}
              </h2>
              <p className="text-text-muted text-sm mt-2">{t('sweep.theSectionsBelowHighlightHowMeets', { legalName: pack.legalName })}</p>
            </div>

            <div id="dpdp-lawful-purposes" className="space-y-2">
              <h3 className="text-lg font-semibold text-text-primary">{t('sweep.lawfulPurposes')}</h3>
              <p className="text-text-primary text-sm leading-relaxed">
                {t('sweep.weProcessYourPersonalDataOnly')}{" "}
                <a className="text-primary-dark font-semibold underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center" href="#purposes-of-processing">
                  {t('sweep.whyWeProcessYourPersonalData')}
                </a>
                .
              </p>
            </div>

            <div id="dpdp-retention" className="space-y-2">
              <h3 className="text-lg font-semibold text-text-primary">{t('sweep.retentionPeriod')}</h3>
              <p className="text-text-primary text-sm leading-relaxed">
                {t('sweep.weRetainPersonalDataOnlyAs')}{" "}
                <a className="text-primary-dark font-semibold underline" href="#retention">
                  {t('sweep.howLongWeKeepYourPersonal')}
                </a>{" "}
                {t('sweep.includingGstAndIncomeTaxRecord')}
              </p>
            </div>

            <div id="dpdp-rights" tabIndex={-1} className="space-y-2">
              <h3 className="text-lg font-semibold text-text-primary">
                {t('sweep.yourRightsAccessCorrectionErasureAnd')}
              </h3>
              <p className="text-text-primary text-sm leading-relaxed">
                {t('sweep.asADataPrincipalYouMay')}{" "}
                <a className="text-primary-dark font-semibold underline" href="#your-rights">
                  {t('sweep.yourRightsAsADataPrincipal')}
                </a>
                .
              </p>
            </div>

            <div id="dpdp-grievance" className="space-y-2">
              <h3 className="text-lg font-semibold text-text-primary">{t('sweep.grievanceContact')}</h3>
              <p className="text-text-primary text-sm leading-relaxed break-words">
                {t('sweep.questionsOrComplaintsAboutPersonalData')}{" "}
                {pack.contactEmail ? (
                  <a className="text-primary-dark font-semibold underline break-all" href={`mailto:${pack.contactEmail}`}>
                    {pack.contactEmail}
                  </a>
                ) : (
                  <span className="font-semibold">{pack.grievanceName}</span>
                )}
                {pack.grievancePhone ? ` (${pack.grievancePhone})` : ""}. {t('sweep.weAcknowledgeGrievancesPromptlyAndWork')}{" "}
                <a className="text-primary-dark font-semibold underline" href="#grievance-redressal">
                  {t('sweep.grievanceOfficerAndHowToComplain')}
                </a>
                . {t('sweep.ifYouRemainDissatisfiedAfterOur')}
              </p>
            </div>
          </section>

          <section
            id="cookie-consent-revocation"
            tabIndex={-1}
            className="bg-bg-surface border border-border-subtle rounded-2xl p-4 sm:p-6 shadow-level1 space-y-3"
          >
            <h2 className="text-xl font-bold text-text-primary">{t('sweep.cookieConsentSettings')}</h2>
            <p className="text-text-muted text-sm">
              {t('sweep.underRuleOfTheDpdpRules')}
            </p>
            <div className="flex items-center gap-3 flex-wrap">
              <button
                type="button"
                onClick={handleRevokeConsent}
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center px-5 py-3 bg-primary text-[var(--text-on-cta)] font-semibold rounded-xl shadow-level1 hover:shadow-level2 transition"
              >
                {t('sweep.resetMyCookieConsent')}
              </button>
              {revoked && (
                <span className="text-sm text-primary-dark font-semibold" role="status" aria-live="polite">
                  {t('sweep.consentResetRefreshThePageTo')}
                </span>
              )}
            </div>
          </section>

          <div className="space-y-4">
            {filteredSections.map((section) => (
              <article
                key={section.id}
                id={section.id}
                className="bg-bg-surface border border-border-subtle rounded-2xl p-4 sm:p-6 shadow-level1"
              >
                <header className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                  <div>
                    <p className="text-xs uppercase tracking-[0.2em] text-primary-dark">{t('footer.privacy')}</p>
                    <h2 className="text-2xl font-bold text-text-primary">{legalize(section.title)}</h2>
                    <p className="text-text-muted mt-1">{legalize(section.summary)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(section.id)}
                    className="inline-flex min-h-[44px] items-center justify-center text-sm sm:text-base font-semibold px-4 py-2.5 rounded-full border border-border-subtle hover:border-cta-primary text-primary-dark self-start transition"
                    aria-expanded={open.has(section.id)}
                    aria-controls={`${section.id}-details`}
                  >
                    {open.has(section.id) ? "Hide details" : "Read details"}
                  </button>
                </header>

                {open.has(section.id) && (
                  <div id={`${section.id}-details`} className="mt-4 space-y-3 text-text-primary">
                    <ul className="list-disc pl-5 space-y-2">
                      {section.details.map((detail, idx) => (
                        <li key={idx}>{legalize(detail)}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </article>
            ))}

            {filteredSections.length === 0 && (
              <div className="bg-bg-surface border border-border-subtle rounded-2xl p-6 text-text-muted shadow-level1">
                {t('sweep.noSectionsMatchYourSearchTry')}
              </div>
            )}
          </div>

          <div className="bg-gradient-to-r from-primary/90 to-primary text-[var(--text-contrast)] rounded-2xl p-4 sm:p-6 shadow-level2">
            <div id="privacy-request" tabIndex={-1} className="flex flex-col gap-6">
              <div>
                <h3 className="text-xl font-bold">{t('sweep.fileADataProtectionGrievance')}</h3>
                <p className="text-[color-mix(in_srgb,var(--text-contrast)_90%,transparent)] mt-1">
                  {t('sweep.weAcknowledgeGrievancesWithinHoursAnd')}
                </p>
              </div>
              <form onSubmit={handleSubmitGrievance} className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-bg-surface/10 rounded-xl p-4">
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-semibold text-[var(--text-contrast)]">{t('searchPage.category')}</span>
                  <select
                    value={grievanceCategory}
                    onChange={(e) => setGrievanceCategory(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-border-subtle px-3 py-2 text-base text-text-primary bg-bg-surface"
                  >
                    <option value="access">{t('sweep.accessMyData')}</option>
                    <option value="correction">{t('sweep.correctMyData')}</option>
                    <option value="erasure">{t('sweep.eraseMyData')}</option>
                    <option value="consent">{t('sweep.consentMarketing')}</option>
                    <option value="other">{t('selfCheckIn.visaOther')}</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1.5 text-sm">
                  <span className="font-semibold text-[var(--text-contrast)]">{t('sweep.yourEmail')}</span>
                  <input
                    type="email"
                    required
                    value={grievanceEmail}
                    onChange={(e) => setGrievanceEmail(e.target.value)}
                    className="min-h-[44px] w-full rounded-xl border border-border-subtle px-3 py-2 text-base text-text-primary bg-bg-surface"
                    placeholder={t('yourBooking.directPassEmailPlaceholder')}
                  />
                </label>
                <label className="flex flex-col gap-1.5 text-sm md:col-span-2">
                  <span className="font-semibold text-[var(--text-contrast)]">{t('sweep.describeYourGrievance')}</span>
                  <textarea
                    required
                    rows={4}
                    value={grievanceDescription}
                    onChange={(e) => setGrievanceDescription(e.target.value)}
                    className="min-h-[112px] w-full rounded-xl border border-border-subtle px-3 py-2.5 text-base text-text-primary bg-bg-surface"
                    placeholder={t('sweep.tellUsWhatHappenedAndWhat')}
                  />
                </label>
                <div className="md:col-span-2 flex flex-wrap items-center gap-3">
                  <button
                    type="submit"
                    disabled={grievanceSubmitting}
                    className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center px-5 py-3 bg-bg-surface text-primary-dark font-semibold rounded-xl shadow-level1 hover:shadow-level2 disabled:opacity-60 transition"
                  >
                    {grievanceSubmitting ? "Submitting…" : "Submit grievance"}
                  </button>
                  {grievanceTicket && (
                    <span className="text-sm font-semibold" role="status" aria-live="polite">{t('sweep.ticketReference2', { grievanceTicket })}</span>
                  )}
                  {grievanceError && (
                    <span className="text-sm font-semibold text-red-100" role="alert">
                      {grievanceError}
                    </span>
                  )}
                </div>
              </form>
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-t border-[color-mix(in_srgb,var(--text-contrast)_25%,transparent)] pt-4">
                <div>
                  <h4 className="text-lg font-bold">{t('sweep.preferEmailOrWhatsapp')}</h4>
                  <p className="text-[color-mix(in_srgb,var(--text-contrast)_90%,transparent)] text-sm">
                    {t('sweep.youCanStillReachOurGrievance')}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row flex-wrap gap-3">
                  {pack.contactEmail && (
                    <a
                      href={`mailto:${pack.contactEmail}`}
                      aria-label={t('sweep.emailGrievanceOfficer', { legalName: pack.legalName, contactEmail: pack.contactEmail })}
                      className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-5 py-3 bg-bg-surface text-primary-dark font-semibold rounded-xl shadow-level1 hover:shadow-level2 transition"
                    >
                      {t('sweep.emailGrievanceOfficer2')}
                    </a>
                  )}
                  {whatsappLink && (
                    <a
                      href={whatsappLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t('sweep.messageOnWhatsappContact', { legalName: pack.legalName })}
                      className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-5 py-3 bg-bg-surface text-primary-dark font-semibold rounded-xl shadow-level1 hover:shadow-level2 transition"
                    >
                      {t('propertyDetails.messageOnWhatsapp')}
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </LegalLayout>
  );
};

export default PrivacyPage;
