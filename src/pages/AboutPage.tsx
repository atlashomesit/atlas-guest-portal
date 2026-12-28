import { CheckCircle2, HeartHandshake, ShieldCheck, Sparkles, Users, MapPin, Clock4, BedDouble, Medal } from "lucide-react";
import SEO from "../components/SEO";
import { HostFrontPageStoryCard } from "../components/bnb/HostFrontPageStoryCard";
import { getPublicSiteOrigin } from "../config/siteOrigin";
import { getSiteBrandName, isMarketplaceSite } from "../tenant/displayBrand";
import { getTenantContext } from "../tenant/tenantContext";
import { getTenantSlug } from "../tenant/tenantResolver";
import { useLocalizedWebsiteStory } from "@/utils/localizedWebsiteStory";
import { useTranslation } from "@/hooks/useTranslation";
import "./AboutPage.css";
import { translate } from '@/i18n/i18n';

const stayIllustration = `data:image/svg+xml;utf8,${encodeURIComponent(`
  <svg width="640" height="360" viewBox="0 0 640 360" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="title desc">
    <title id="title">Modern homestay illustration</title>
    <desc id="desc">Abstract illustration of a modern apartment with warm lighting.</desc>
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fde0c8" />
        <stop offset="100%" stop-color="#e8c8e0" />
      </linearGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#d4724e" stop-opacity="0.95" />
        <stop offset="100%" stop-color="#c04528" stop-opacity="0.95" />
      </linearGradient>
    </defs>
    <rect width="640" height="360" rx="28" fill="url(#bg)" />
    <rect x="60" y="80" width="520" height="200" rx="22" fill="#fefcf9" stroke="#f0d5c4" stroke-width="4" />
    <rect x="100" y="120" width="220" height="120" rx="16" fill="url(#accent)" />
    <rect x="340" y="120" width="180" height="40" rx="12" fill="#f5c8b0" />
    <rect x="340" y="180" width="140" height="28" rx="10" fill="#fde0c8" />
    <rect x="340" y="220" width="110" height="20" rx="8" fill="#d8c0e8" />
    <circle cx="170" cy="150" r="38" fill="#fefcf9" stroke="#fde0c8" stroke-width="6" />
    <path d="M148 152c12 12 24 12 36 0" stroke="url(#accent)" stroke-width="8" stroke-linecap="round" fill="none" />
    <rect x="120" y="210" width="180" height="12" rx="6" fill="#fde0c8" />
    <rect x="120" y="230" width="120" height="12" rx="6" fill="#f5c8b0" />
    <path d="M520 260c-24 32-192 46-240 34-48-12-76-34-120-26" stroke="#d8c0e8" stroke-width="8" stroke-linecap="round" fill="none" />
  </svg>
`)}
`;

const serviceIllustration = `data:image/svg+xml;utf8,${encodeURIComponent(`
  <svg width="640" height="360" viewBox="0 0 640 360" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="serviceTitle serviceDesc">
    <title id="serviceTitle">Guest services illustration</title>
    <desc id="serviceDesc">Illustration of concierge support and guided stays.</desc>
    <defs>
      <linearGradient id="serviceBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#fde0c8" />
        <stop offset="100%" stop-color="#efe8f8" />
      </linearGradient>
      <linearGradient id="serviceAccent" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#d4724e" stop-opacity="0.95" />
        <stop offset="100%" stop-color="#6f5aa8" stop-opacity="0.92" />
      </linearGradient>
    </defs>
    <rect width="640" height="360" rx="28" fill="url(#serviceBg)" />
    <rect x="80" y="90" width="480" height="200" rx="24" fill="#fefcf9" stroke="#f0d5c4" stroke-width="4" />
    <circle cx="200" cy="180" r="70" fill="url(#serviceAccent)" />
    <path d="M180 172c10-16 30-16 40 0" stroke="#fefcf9" stroke-width="10" stroke-linecap="round" fill="none" />
    <circle cx="180" cy="168" r="6" fill="#fefcf9" />
    <circle cx="220" cy="168" r="6" fill="#fefcf9" />
    <rect x="290" y="130" width="210" height="26" rx="10" fill="#d8c0e8" />
    <rect x="290" y="170" width="150" height="20" rx="10" fill="#f5c8b0" />
    <rect x="290" y="210" width="180" height="30" rx="12" fill="#fde0c8" />
    <path d="M150 250c30 18 120 46 200 26 80-20 80-56 134-52" stroke="#e8c8e0" stroke-width="8" stroke-linecap="round" fill="none" />
  </svg>
`)}
`;

const hospitalityStandards = [
  {
    get title() { return translate('sweep.thoughtfulArrivals'); },
    get description() { return translate('sweep.clearCheckInInstructionsAndHost'); },
    icon: Clock4,
  },
  {
    get title() { return translate('sweep.comfortFirstStays'); },
    get description() { return translate('sweep.spacesPreparedByTheHostWith'); },
    icon: BedDouble,
  },
  {
    get title() { return translate('sweep.directHostSupport'); },
    get description() { return translate('sweep.reachYourHostDirectlyForArrival'); },
    icon: MapPin,
  },
  {
    get title() { return translate('sweep.clearHouseStandards'); },
    get description() { return translate('sweep.houseRulesCheckInTimesAnd'); },
    icon: CheckCircle2,
  },
];

const trustBadges = [
  {
    get title() { return translate('sweep.directBookings'); },
    get description() { return translate('sweep.bookStraightWithThePropertyHost'); },
    icon: ShieldCheck,
  },
  {
    get title() { return translate('sweep.guestFirstPolicies'); },
    get description() { return translate('sweep.clearCancellationTransparentPricingAndFu'); },
    icon: HeartHandshake,
  },
  {
    get title() { return translate('sweep.ownerRunHosts'); },
    get description() { return translate('sweep.everyHomeIsManagedByIts'); },
    icon: Medal,
  },
  {
    get title() { return translate('sweep.protectedCheckout'); },
    get description() { return translate('sweep.instantBookingConfirmationsAndEncryptedP'); },
    icon: Sparkles,
  },
];

const missionHighlights = [
  "Pair the reliability of boutique hotels with the character of privately hosted homes.",
  "Champion hospitality careers by training local teams and celebrating their craft.",
  "Design calm, tech-enabled spaces that help guests feel grounded—whether for a night or a month.",
];

const AboutPage = () => {
  const { t, language } = useTranslation();
  const brandName = getSiteBrandName();
  // GUEST-204: "who you are booking with" is one host's story, so atlastays.com does not tell it.
  const onMarketplace = isMarketplaceSite();
  const tenant = getTenantContext() as (ReturnType<typeof getTenantContext> & {
    hostName?: string;
    heroPhotoUrl?: string | null;
    aboutStory?: string | null;
    city?: string;
  }) | null;
  const localizedStory = useLocalizedWebsiteStory(tenant?.slug || getTenantSlug() || "", language);

  const effectiveHeadline = localizedStory?.welcomeHeadline?.trim() || tenant?.websiteWelcomeHeadline?.trim() || null;
  const effectiveAboutStory = localizedStory?.aboutStory?.trim() || tenant?.aboutStory || tenant?.tagline || null;

  const origin = getPublicSiteOrigin();
  const aboutUrl = origin ? `${origin}/about` : "/about";

  return (
  <div className="bg-bg-muted text-text-primary min-h-screen">
    <SEO
      title={t('sweep.aboutMissionTeamHospitalityStandards', { brandName })}
      description={`Discover the mission behind ${brandName}, meet the team that powers guest experiences, and explore the hospitality standards and trust badges that guide every stay.`}
      jsonLd={{
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: brandName,
        description:
          t('sweep.servicedApartmentsDesignedForModernTrave'),
        url: aboutUrl,
        brand: brandName,
      }}
    />

    <div className="about-page px-4 md:px-10 lg:px-20 py-8 sm:py-14 lg:py-20 space-y-10 sm:space-y-14">
      <section className="about-intro bg-bg-surface border border-border-subtle shadow-level2 rounded-3xl p-5 sm:p-8 md:p-12 grid gap-8 lg:gap-10 lg:grid-cols-[1.1fr_0.9fr] items-center" data-testid="mission-section">
        <div className="space-y-6">
          <p className="uppercase tracking-[0.2em] text-primary-dark font-semibold">{brandName}</p>
          <h1 className="text-3xl md:text-4xl font-bold leading-tight">
            {effectiveHeadline || "Where dependable stays meet human hospitality"}
          </h1>
          <nav className="about-topic-links" aria-label={t('sweep.aboutPageTopics')}>
            {[["about-standards", "Standards"], ["about-host", "Your host"], ["about-promises", "Booking promises"]].filter(([id]) => !(onMarketplace && id === "about-host")).map(([id, label]) => (
              <a key={id} href={`#${id}`} onClick={(event) => {
                if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                const target = document.getElementById(id);
                if (!target) return;
                event.preventDefault();
                target.focus({ preventScroll: true });
                target.scrollIntoView({ block: "start" });
              }}>{label}</a>
            ))}
          </nav>
          <p className="text-lg text-text-muted max-w-2xl">
            {t('sweep.weBelieveEveryStayShouldFeel')}
          </p>
          <ul className="space-y-3 text-base text-text-muted leading-relaxed">
            {missionHighlights.map((highlight) => (
              <li key={highlight} className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 shrink-0 text-primary-dark mt-1" />
                <span>{highlight}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 text-primary-dark font-semibold">
              <HeartHandshake className="w-4 h-4 shrink-0" />
              {t('sweep.guestFirstByDesign')}
            </span>
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[var(--lavender-soft,#efe8f8)] text-[var(--lavender-text,#6f5aa8)] font-semibold">
              <Sparkles className="w-4 h-4 shrink-0" />
              {t('sweep.detailObsessedSpaces')}
            </span>
          </div>
        </div>
        <figure className="bg-primary/10 rounded-2xl p-4 border border-border-subtle">
          <img src={stayIllustration} alt={t('sweep.apartmentInteriorWithWarmLighting')} className="w-full rounded-xl shadow-level2" loading="lazy" decoding="async" />
          <figcaption className="sr-only">{t('sweep.illustrationOfAModernHomestayWith')}</figcaption>
        </figure>
      </section>

      <section id="about-standards" tabIndex={-1} className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] items-center" data-testid="hospitality-section">
        <div className="space-y-4">
          <p className="text-base uppercase tracking-[0.18em] text-primary-dark font-semibold">{t('sweep.hospitalityStandards')}</p>
          <h2 className="text-2xl md:text-3xl font-bold">{t('sweep.standardsThatTravelWithYou')}</h2>
          <p className="text-base text-text-muted max-w-3xl leading-relaxed">{t('sweep.everyHomeIsAuditedOnThe', { brandName })}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {hospitalityStandards.map(({ title, description, icon: Icon }) => (
              <article key={title} className="bg-bg-surface border border-border-subtle rounded-2xl p-4 shadow-level1 flex gap-3">
                <div className="w-11 h-11 shrink-0 rounded-xl bg-primary/10 text-primary-dark flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0 space-y-1">
                  <h3 className="font-semibold text-text-primary">{title}</h3>
                  <p className="text-base text-text-muted leading-relaxed">{description}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
        <figure className="bg-bg-surface border border-border-subtle rounded-2xl p-4 shadow-level1">
          <img src={serviceIllustration} alt={t('sweep.conciergeIllustration')} className="w-full rounded-xl" loading="lazy" decoding="async" />
          <figcaption className="sr-only">{t('sweep.illustrationOfConciergeStyleSupportMessa')}</figcaption>
        </figure>
      </section>

      {/* TASK-4301: replaces a fabricated "Meet the team" section (three invented names and
          bios, one of which falsely claimed multi-city coverage) with an honest, tenant-neutral
          owner-run statement. No headcounts, city names, or department titles are hardcoded here
          — this component is shared across every tenant's guest portal, so the copy is written to
          stay true regardless of which {brandName} is resolved at render time. */}
      {!onMarketplace && (
      <section id="about-host" tabIndex={-1} className="bg-bg-surface border border-border-subtle rounded-3xl p-5 sm:p-8 shadow-level1 space-y-6" data-testid="team-section">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <p className="text-base uppercase tracking-[0.18em] text-primary-dark font-semibold">{t('sweep.whoYouReBookingWith')}</p>
            <h2 className="text-2xl md:text-3xl font-bold">{t('sweep.isOwnerRun', { brandName })}</h2>
            <p className="text-base text-text-muted max-w-2xl mt-2 leading-relaxed">{t('sweep.thereSNoDistantCallCenter', { brandName })}</p>
          </div>
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-cta-primary text-[var(--text-on-cta)] font-semibold shadow-level1">
            <Users className="w-4 h-4" />
            {t('sweep.ownerRunNotOutsourced')}
          </div>
        </div>
        <HostFrontPageStoryCard
          hostName={tenant?.hostName?.trim() || brandName}
          propertyName={brandName}
          heroPhotoUrl={tenant?.heroPhotoUrl ?? tenant?.logoUrl ?? null}
          aboutStory={effectiveAboutStory}
          city={tenant?.city ?? tenant?.legalContactPack?.city}
        />
        {tenant?.websiteAboutPhotoUrls && tenant.websiteAboutPhotoUrls.length > 0 && (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="about-saved-photos">
            {tenant.websiteAboutPhotoUrls.map((url, idx) => (
              <img
                key={`${url}-${idx}`}
                src={url}
                alt={`${brandName} photo ${idx + 1}`}
                className="h-48 w-full rounded-2xl object-cover shadow-level1"
                loading="lazy"
                decoding="async"
              />
            ))}
          </div>
        )}
      </section>
      )}

      <section id="about-promises" tabIndex={-1} className="bg-bg-surface border border-border-subtle rounded-3xl p-5 sm:p-8 shadow-level1" data-testid="trust-section">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <p className="text-base uppercase tracking-[0.18em] text-primary-dark font-semibold">{t('sweep.trustBadges')}</p>
            <h2 className="text-2xl md:text-3xl font-bold">{t('sweep.confidenceBuiltIntoEveryBooking')}</h2>
            <p className="text-base text-text-muted max-w-3xl mt-2 leading-relaxed">
              {t('sweep.wePublishThePromisesThatGuide')}
            </p>
          </div>
          <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 text-primary-dark font-semibold">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            {t('sweep.directHostBooking')}
          </span>
        </div>
        <div className="grid gap-4 mt-6 sm:grid-cols-2 lg:grid-cols-4">
          {trustBadges.map(({ title, description, icon: Icon }) => (
            <article key={title} className="border border-border-subtle rounded-2xl p-4 bg-bg-muted/60">
              <div className="w-10 h-10 rounded-xl bg-[var(--lavender-soft,#efe8f8)] text-[var(--lavender-text,#6f5aa8)] flex items-center justify-center mb-3">
                <Icon className="w-5 h-5" />
              </div>
              <h3 className="font-semibold text-text-primary mb-1">{title}</h3>
              <p className="text-base text-text-muted leading-relaxed">{description}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  </div>
  );
};

export default AboutPage;
