import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import "./Terms.css";
import LegalLayout from "../components/legal/LegalLayout";
import SectionNav from "../components/legal/SectionNav";
import SEO from "../components/SEO";
import { paymentDataSharingNote, termsMetadata, termsSections } from "../content/legal/terms";
import {
  marketplacePaymentDataSharingNote,
  marketplaceTermsMetadata,
  marketplaceTermsSections,
} from "../content/legal/marketplaceLegalDraft";
import { isMarketplaceLegalDraftEnabled, MARKETPLACE_LEGAL } from "../config/marketplaceLegal";
import { readStoredGuestStayMeta, useGuestStayMeta } from "../contexts/GuestStayContext";
import { getSiteBrandName, isMarketplaceSite, MARKETPLACE_BRAND_BASELINE } from "../tenant/displayBrand";
import { useTranslation } from '@/hooks/useTranslation';

const Terms = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const activeStayMeta = useGuestStayMeta();
  const { brandName, isStayTermsVisit } = useMemo(() => {
    const params = new URLSearchParams(location.search ?? "");
    const stayHostParam = params.get("stayHost")?.trim() || "";
    const stayFlag = params.get("stay") === "1";
    const storedStay = readStoredGuestStayMeta();
    const inStayContext = Boolean(
      stayHostParam || stayFlag || activeStayMeta?.hostBrandName || storedStay?.isStayContext,
    );
    if (inStayContext) {
      const hostBrand =
        stayHostParam ||
        activeStayMeta?.hostBrandName?.trim() ||
        storedStay?.hostBrandName?.trim() ||
        "Your host";
      return { brandName: hostBrand, isStayTermsVisit: true };
    }
    return { brandName: getSiteBrandName(), isStayTermsVisit: false };
  }, [location.search, activeStayMeta]);

  const rewriteBrandCopy = useMemo(() => {
    const safeDomain = `${brandName.toLowerCase().replace(/[^a-z0-9]+/g, "") || "yourhost"}.com`;
    return (text: string) => {
      let out = text.replaceAll(MARKETPLACE_BRAND_BASELINE, brandName);
      if (isStayTermsVisit) {
        out = out
          .replace(/atlashomestays\.com/gi, safeDomain)
          .replace(/atlastays\.com/gi, safeDomain);
      }
      return out;
    };
  }, [brandName, isStayTermsVisit]);

  const isMarketplace = !isStayTermsVisit && (isMarketplaceSite() || (location.search ?? "").includes("brand=atlastays"));
  const marketplaceLegalName = MARKETPLACE_LEGAL.legalName.trim();
  const marketplaceHeadOffice = MARKETPLACE_LEGAL.headOfficeAddress.trim();
  // GUEST-204: draft marketplace terms behind one default-off flag, on atlastays.com browsing routes only.
  const useMarketplaceDraft = isMarketplace && isMarketplaceLegalDraftEnabled();
  const activeTermsMetadata = useMarketplaceDraft ? marketplaceTermsMetadata : termsMetadata;
  const activeTermsSections = useMarketplaceDraft ? marketplaceTermsSections : termsSections;
  const activePaymentNote = useMarketplaceDraft ? marketplacePaymentDataSharingNote : paymentDataSharingNote;

  const localizedSections = useMemo(
    () =>
      activeTermsSections.map((section) => {
        const body = section.body?.map(rewriteBrandCopy);
        if (isMarketplace && marketplaceLegalName && section.id === "force-majeure-disputes" && body) {
          return {
            ...section,
            body: [
              ...body,
              `${MARKETPLACE_BRAND_BASELINE}, operated by ${marketplaceLegalName}, is governed by the laws of India, with exclusive jurisdiction of the courts in Hyderabad, Telangana, India.`,
            ],
            bullets: section.bullets?.map(rewriteBrandCopy),
          };
        }
        return {
          ...section,
          body,
          bullets: section.bullets?.map(rewriteBrandCopy),
        };
      }),
    [activeTermsSections, isMarketplace, marketplaceLegalName, rewriteBrandCopy],
  );
  const localizedPaymentNote = useMemo(
    () => rewriteBrandCopy(activePaymentNote),
    [activePaymentNote, rewriteBrandCopy],
  );

  const [open, setOpen] = useState<Set<string>>(() => new Set(activeTermsSections.map((section) => section.id)));
  const [desktopTopics, setDesktopTopics] = useState(() => window.matchMedia("(min-width:1024px)").matches);
  const [topicsOpen, setTopicsOpen] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(min-width:1024px)");
    const update = () => { setDesktopTopics(media.matches); setTopicsOpen(false); };
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const sectionNav = useMemo(
    () => localizedSections.map((section) => ({ id: section.id, label: section.title })),
    [localizedSections],
  );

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

  const printPage = () => window.print();

  const pageTitle = `${t('sweep.termsOfService')} | ${brandName}`;
  const headingTitle = isStayTermsVisit ? `${brandName} — ${t('sweep.termsOfService')}` : t('sweep.termsOfService');

  return (
    <LegalLayout
      current="terms"
      className="terms-page"
      title={headingTitle}
      description="The definitive legal contract governing bookings, payments, conduct, and liabilities."
      lastUpdated={activeTermsMetadata.lastUpdated}
    >
      <SEO
        title={pageTitle}
        description={`Review ${brandName} Terms of Service with booking rules, cancellations, conduct, and liability guidance.`}
        siteName={brandName}
        url="/terms"
      />

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6">
        <details className="terms-topics" open={desktopTopics || topicsOpen}
          onToggle={(event) => { if (!desktopTopics) setTopicsOpen(event.currentTarget.open); }}
          onClick={(event) => {
            if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href^="#"]');
            const target = anchor && document.getElementById(anchor.hash.slice(1));
            if (!target) return;
            if (!desktopTopics) setTopicsOpen(false);
            requestAnimationFrame(() => { target.focus({ preventScroll: true }); target.scrollIntoView({ block: "start" }); });
          }}>
          <summary hidden={desktopTopics}>{t('sweep.termsTopics', { length: sectionNav.length })}</summary>
          <SectionNav sections={sectionNav} />
        </details>

        <div className="space-y-6 min-w-0">
          {isMarketplace && marketplaceLegalName && (
            <div
              data-testid="marketplace-terms-operator-notice"
              className="bg-bg-surface border border-border-subtle rounded-2xl p-4 sm:p-5 shadow-level1 text-sm text-text-primary space-y-1"
            >
              <p className="font-semibold">
                {t("marketplaceLegal.operatedBy", { brand: MARKETPLACE_BRAND_BASELINE, legalName: marketplaceLegalName })}
              </p>
              {marketplaceHeadOffice && (
                <p className="text-text-muted">{t("marketplaceLegal.registeredOffice")}: {marketplaceHeadOffice}</p>
              )}
              <p className="text-text-muted">
                {t("marketplaceLegal.governingLawTerms")}
              </p>
            </div>
          )}

          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2.5 items-center" data-testid="terms-actions-bar">
            <button
              type="button"
              onClick={() => setOpen(new Set(localizedSections.map((section) => section.id)))}
              className="inline-flex min-h-[44px] items-center justify-center px-4 sm:px-5 py-2.5 rounded-full border border-border-subtle bg-bg-surface text-sm sm:text-base font-semibold text-primary-dark shadow-level1 hover:border-primary transition"
            >
              {t('sweep.expandAll')}
            </button>
            <button
              type="button"
              onClick={() => setOpen(new Set())}
              className="inline-flex min-h-[44px] items-center justify-center px-4 sm:px-5 py-2.5 rounded-full border border-border-subtle bg-bg-surface text-sm sm:text-base font-semibold text-primary-dark shadow-level1 hover:border-primary transition"
            >
              {t('sweep.collapseAll')}
            </button>
            <button
              type="button"
              onClick={printPage}
              className="col-span-2 sm:col-span-1 inline-flex min-h-[44px] items-center justify-center px-4 sm:px-5 py-2.5 rounded-full border border-border-subtle bg-bg-surface text-sm sm:text-base font-semibold text-text-primary shadow-level1 hover:border-border-strong transition"
            >
              {t('sweep.printFriendlyView')}
            </button>
          </div>

          <div className="space-y-4">
            {localizedSections.map((section) => (
              <article
                key={section.id}
                id={section.id}
                tabIndex={-1}
                className="bg-bg-surface border border-border-subtle rounded-2xl p-4 sm:p-6 shadow-level1"
              >
                <header className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                  <div className="min-w-0">
                    <p className="text-xs uppercase tracking-[0.2em] text-primary-dark">{t('sweep.legal')}</p>
                    <h2 className="text-xl sm:text-2xl font-bold text-text-primary break-words">{section.title}</h2>
                    {section.summary && <p className="text-text-muted mt-1">{section.summary}</p>}
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(section.id)}
                    className="self-start md:self-auto shrink-0 inline-flex min-h-[44px] items-center justify-center text-sm sm:text-base font-semibold px-4 py-2.5 rounded-full border border-border-subtle bg-bg-surface hover:border-cta-primary text-primary-dark transition"
                    aria-expanded={open.has(section.id)}
                    aria-controls={`${section.id}-body`}
                  >
                    {open.has(section.id) ? "Hide" : "Show"}
                  </button>
                </header>

                {open.has(section.id) && (
                  <div id={`${section.id}-body`} className="mt-4 space-y-3 text-text-primary leading-relaxed">
                    {section.body?.map((paragraph, idx) => (
                      <p key={idx}>{paragraph}</p>
                    ))}
                    {section.bullets && (
                      <ul className="list-disc pl-5 space-y-2">
                        {section.bullets.map((bullet, idx) => (
                          <li key={idx}>{bullet}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>

          <div className="bg-bg-surface border border-border-subtle rounded-2xl p-5 sm:p-6 shadow-level1 text-text-primary">
            <p className="text-sm font-semibold uppercase tracking-[0.2em] text-primary-dark">{t('sweep.paymentDataSharing')}</p>
            <p className="mt-2 leading-relaxed">{localizedPaymentNote}</p>
          </div>
        </div>
      </div>
    </LegalLayout>
  );
};

export default Terms;
