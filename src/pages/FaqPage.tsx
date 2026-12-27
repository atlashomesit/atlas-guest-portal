import { useMemo, useState } from "react";
import LegalLayout from "../components/legal/LegalLayout";
import LegalSearch from "../components/legal/LegalSearch";
import SectionNav from "../components/legal/SectionNav";
import SEO from "../components/SEO";
import { faqItems } from "../content/legal/faqs";
import { policySections } from "../content/legal/policies";
import { termsSections } from "../content/legal/terms";
import { useScrollToHash } from "../hooks/useScrollToHash";
import { CONTACT } from "../config/contact";
import { buildWaLink, defaultPrefill } from "../utils/whatsapp";
import FaqHighlights from "../components/faq/FaqHighlights";
import { getFaqHighlights } from "../content/faqHighlights";
import { getSiteBrandName } from "../tenant/displayBrand";
import "./FaqPage.css";
import { useTranslation } from '@/hooks/useTranslation';

const FaqPage = () => {
  const { t } = useTranslation();
  const brandName = getSiteBrandName();
  useScrollToHash();
  const [search, setSearch] = useState("");
  const whatsappLink = useMemo(() => {
    const href = typeof window !== "undefined" ? window.location.href : "";
    const prefill = defaultPrefill({ href, context: "FAQs", brandName });
    return buildWaLink({ phoneE164: CONTACT.business.whatsapp, text: prefill });
  }, [brandName]);

  const grouped = useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = query
      ? faqItems.filter((item) =>
          `${item.question} ${item.answer} ${(item.tags || []).join(" ")}`
            .toLowerCase()
            .includes(query)
        )
      : faqItems;

    const byCategory = filtered.reduce<Record<string, typeof filtered>>((acc, item) => {
      acc[item.category] = acc[item.category] ? [...acc[item.category], item] : [item];
      return acc;
    }, {});

    return Object.entries(byCategory).map(([category, items]) => ({ category, items }));
  }, [search]);

  const sectionNav = grouped.map(({ category }) => ({ id: category.toLowerCase().replace(/\s+/g, "-"), label: category }));

  const faqHighlights = getFaqHighlights();
  const query = search.trim().toLowerCase();
  const matchingHighlights = query
    ? faqHighlights.filter(item => `${item.question} ${item.answer}`.toLowerCase().includes(query))
    : faqHighlights;
  const faqStructuredData = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqHighlights.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  } as const;

  const resolveTitle = (link: { type: "policy" | "terms"; id: string }) => {
    if (link.type === "policy") {
      return policySections.find((p) => p.id === link.id)?.title ?? link.id;
    }
    return termsSections.find((t) => t.id === link.id)?.title ?? link.id;
  };

  return (
    <LegalLayout
      className="faq-page"
      current="faq"
      title={t('sweep.frequentlyAskedQuestions2')}
      description="Quick answers that link directly to the underlying policy and terms sections."
    >
      <SEO
        title={`FAQs | ${brandName}`}
        description="Common questions about bookings, payments, check-in, guests, amenities, and deposits."
        url="/faq"
        jsonLd={faqStructuredData}
      />

      <div className={`faq-grid grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6 ${sectionNav.length ? "" : "faq-grid--no-topics"}`}>
        <SectionNav sections={sectionNav} collapsibleOnMobile />

        <div className="faq-answers space-y-6">
          <div className="faq-search bg-bg-surface border border-border-subtle rounded-2xl p-4 sm:p-6 shadow-level1 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <LegalSearch value={search} onChange={setSearch} placeholder={t('sweep.searchFaqs')} />
              <div className="bg-[color:color-mix(in_srgb,var(--accent-soft)_65%,var(--bg-surface))] text-text-primary border border-border-subtle rounded-xl p-4 text-sm">
                <p className="font-semibold">{t('policiesPage.termsConflictNotice')}</p>
              </div>
            </div>
          </div>

          <FaqHighlights items={matchingHighlights} compact />

          <div className="space-y-6">
            {grouped.map(({ category, items }) => (
              <section
                key={category}
                id={category.toLowerCase().replace(/\s+/g, "-")}
                className="bg-bg-surface border border-border-subtle rounded-2xl p-4 sm:p-6 shadow-level1 space-y-4"
              >
                <div className="space-y-1">
                  <h2 className="text-2xl font-bold text-text-primary">{category}</h2>
                  <p className="text-sm text-text-muted">{t('sweep.searchWithinThisCategoryOrExpand')}</p>
                </div>

                <div className="divide-y divide-border-subtle">
                  {items.map((item) => (
                    <details key={item.id} className="py-2 sm:py-3 group" id={item.id} open>
                      <summary className="flex min-h-[44px] items-center justify-between gap-3 py-1 cursor-pointer">
                        <h3 className="text-base sm:text-lg font-semibold leading-snug text-text-primary">{item.question}</h3>
                        <span className="shrink-0 text-primary-dark text-sm font-medium">{t('sweep.toggle')}</span>
                      </summary>
                      <div className="mt-2 space-y-3 text-text-primary">
                        <p>{item.answer}</p>
                        <div className="flex flex-wrap gap-2">
                          {item.linksTo.map((link) => (
                            <a
                              key={`${item.id}-${link.id}`}
                              className="inline-flex min-h-[44px] items-center text-xs uppercase tracking-[0.08em] px-3.5 py-2 rounded-full bg-bg-muted text-primary-dark font-semibold leading-snug"
                              href={`/${link.type === "policy" ? "policies" : "terms"}#${link.id}`}
                            >
                              Related: {link.type === "policy" ? "Policy" : "Terms"} – {resolveTitle(link)}
                            </a>
                          ))}
                        </div>
                      </div>
                    </details>
                  ))}
                </div>
              </section>
            ))}

            {grouped.length === 0 && matchingHighlights.length === 0 && (
              <div className="bg-bg-surface border border-border-subtle rounded-2xl p-5 sm:p-6 text-text-muted shadow-level1">
                {t('sweep.noFaqsMatchYourSearchYet')}
              </div>
            )}
          </div>

          <div className="bg-gradient-to-r from-primary/90 to-primary text-[var(--text-contrast)] rounded-2xl p-5 sm:p-6 shadow-level2">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div>
                <h3 className="text-xl font-bold">{t('stayPage.needHelp')}</h3>
                <p className="text-[color-mix(in_srgb,var(--text-contrast)_90%,transparent)]">{t('sweep.messageUsWithYourQuestionAnd')}</p>
              </div>
              <a
                href={whatsappLink}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 px-4 py-3 bg-bg-surface text-primary-dark font-semibold rounded-xl shadow-level1 hover:shadow-level2"
              >
                {t('propertyDetails.messageOnWhatsapp')}
              </a>
            </div>
          </div>
        </div>
      </div>
    </LegalLayout>
  );
};

export default FaqPage;
