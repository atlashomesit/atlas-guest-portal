import { useEffect, useState } from "react";
import { CheckCircle2, HeartHandshake, ShieldCheck, Sparkles, Users, MapPin, Clock4, BedDouble, Medal } from "lucide-react";
import SEO from "../components/SEO";
import { HostFrontPageStoryCard } from "../components/bnb/HostFrontPageStoryCard";
import { getPublicSiteOrigin } from "../config/siteOrigin";
import { getTenantBrandName } from "../tenant/displayBrand";
import { getTenantContext } from "../tenant/tenantContext";
import { getTenantSlug } from "../tenant/tenantResolver";
import { buildApiUrl, getApiHeaders } from "@/api/client";
import { useTranslation } from "@/hooks/useTranslation";
import "./AboutPage.css";

const stayIllustration = `data:image/svg+xml;utf8,${encodeURIComponent(`
  <svg width="640" height="360" viewBox="0 0 640 360" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="title desc">
    <title id="title">Modern homestay illustration</title>
    <desc id="desc">Abstract illustration of a modern apartment with warm lighting.</desc>
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#eef2ff" />
        <stop offset="100%" stop-color="#dbeafe" />
      </linearGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#6366f1" stop-opacity="0.9" />
        <stop offset="100%" stop-color="#22d3ee" stop-opacity="0.9" />
      </linearGradient>
    </defs>
    <rect width="640" height="360" rx="28" fill="url(#bg)" />
    <rect x="60" y="80" width="520" height="200" rx="22" fill="white" stroke="#e2e8f0" stroke-width="4" />
    <rect x="100" y="120" width="220" height="120" rx="16" fill="url(#accent)" />
    <rect x="340" y="120" width="180" height="40" rx="12" fill="#c7d2fe" />
    <rect x="340" y="180" width="140" height="28" rx="10" fill="#e0f2fe" />
    <rect x="340" y="220" width="110" height="20" rx="8" fill="#c4b5fd" />
    <circle cx="170" cy="150" r="38" fill="white" stroke="#eef2ff" stroke-width="6" />
    <path d="M148 152c12 12 24 12 36 0" stroke="url(#accent)" stroke-width="8" stroke-linecap="round" fill="none" />
    <rect x="120" y="210" width="180" height="12" rx="6" fill="#a5b4fc" />
    <rect x="120" y="230" width="120" height="12" rx="6" fill="#c7d2fe" />
    <path d="M520 260c-24 32-192 46-240 34-48-12-76-34-120-26" stroke="#c7d2fe" stroke-width="8" stroke-linecap="round" fill="none" />
  </svg>
`)}
`;

const serviceIllustration = `data:image/svg+xml;utf8,${encodeURIComponent(`
  <svg width="640" height="360" viewBox="0 0 640 360" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="serviceTitle serviceDesc">
    <title id="serviceTitle">Guest services illustration</title>
    <desc id="serviceDesc">Illustration of concierge support and guided stays.</desc>
    <defs>
      <linearGradient id="serviceBg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#ecfeff" />
        <stop offset="100%" stop-color="#f5f3ff" />
      </linearGradient>
      <linearGradient id="serviceAccent" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#22d3ee" stop-opacity="0.9" />
        <stop offset="100%" stop-color="#8b5cf6" stop-opacity="0.9" />
      </linearGradient>
    </defs>
    <rect width="640" height="360" rx="28" fill="url(#serviceBg)" />
    <rect x="80" y="90" width="480" height="200" rx="24" fill="white" stroke="#e5e7eb" stroke-width="4" />
    <circle cx="200" cy="180" r="70" fill="url(#serviceAccent)" />
    <path d="M180 172c10-16 30-16 40 0" stroke="white" stroke-width="10" stroke-linecap="round" fill="none" />
    <circle cx="180" cy="168" r="6" fill="white" />
    <circle cx="220" cy="168" r="6" fill="white" />
    <rect x="290" y="130" width="210" height="26" rx="10" fill="#c4b5fd" />
    <rect x="290" y="170" width="150" height="20" rx="10" fill="#a5f3fc" />
    <rect x="290" y="210" width="180" height="30" rx="12" fill="#bfdbfe" />
    <path d="M150 250c30 18 120 46 200 26 80-20 80-56 134-52" stroke="#cbd5e1" stroke-width="8" stroke-linecap="round" fill="none" />
  </svg>
`)}
`;

const hospitalityStandards = [
  {
    title: "Thoughtful arrivals",
    description: "Clear check-in instructions and host contact details shared before your stay begins.",
    icon: Clock4,
  },
  {
    title: "Comfort-first stays",
    description: "Spaces prepared by the host with amenities listed clearly on each room page before you book.",
    icon: BedDouble,
  },
  {
    title: "Direct host support",
    description: "Reach your host directly for arrival questions, local tips, or anything you need during your stay.",
    icon: MapPin,
  },
  {
    title: "Clear house standards",
    description: "House rules, check-in times, and cancellation terms are shown upfront before you confirm.",
    icon: CheckCircle2,
  },
];

const trustBadges = [
  {
    title: "Direct bookings",
    description: "Book straight with the property host — your reservation and payment details stay transparent from start to finish.",
    icon: ShieldCheck,
  },
  {
    title: "Guest-first policies",
    description: "Clear cancellation, transparent pricing, and full price breakdowns before you pay.",
    icon: HeartHandshake,
  },
  {
    title: "Owner-run hosts",
    description: "Every home is managed by its host, with direct communication before and during your stay.",
    icon: Medal,
  },
  {
    title: "Protected checkout",
    description: "Instant booking confirmations and encrypted payment processing keep your reservation details safe.",
    icon: Sparkles,
  },
];

const missionHighlights = [
  "Pair the reliability of boutique hotels with the character of privately hosted homes.",
  "Champion hospitality careers by training local teams and celebrating their craft.",
  "Design calm, tech-enabled spaces that help guests feel grounded—whether for a night or a month.",
];

const AboutPage = () => {
  const { language } = useTranslation();
  const activeLocale = language && language !== "en" ? language : undefined;
  const brandName = getTenantBrandName();
  const tenant = getTenantContext() as (ReturnType<typeof getTenantContext> & {
    hostName?: string;
    heroPhotoUrl?: string | null;
    aboutStory?: string | null;
    city?: string;
  }) | null;
  const [localizedStory, setLocalizedStory] = useState<{
    welcomeHeadline?: string | null;
    welcomeSubline?: string | null;
    aboutStory?: string | null;
  } | null>(null);

  useEffect(() => {
    if (!activeLocale) {
      setLocalizedStory(null);
      return;
    }
    const slug = tenant?.slug || getTenantSlug() || "";
    const qs = new URLSearchParams();
    if (slug) qs.set("tenantSlug", slug);
    qs.set("locale", activeLocale);

    let cancelled = false;
    void fetch(buildApiUrl(`/api/public/website-story?${qs.toString()}`), {
      headers: getApiHeaders(slug || undefined),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || typeof data !== "object") return;
        const d = data as Record<string, unknown>;
        setLocalizedStory({
          welcomeHeadline: typeof d.welcomeHeadline === "string"
            ? d.welcomeHeadline
            : typeof d.websiteWelcomeHeadline === "string"
              ? d.websiteWelcomeHeadline
              : null,
          welcomeSubline: typeof d.welcomeSubline === "string"
            ? d.welcomeSubline
            : typeof d.websiteWelcomeSubline === "string"
              ? d.websiteWelcomeSubline
              : null,
          aboutStory: typeof d.aboutStory === "string"
            ? d.aboutStory
            : typeof d.websiteStoryText === "string"
              ? d.websiteStoryText
              : null,
        });
      })
      .catch(() => {
        if (!cancelled) setLocalizedStory(null);
      });

    return () => {
      cancelled = true;
    };
  }, [activeLocale, tenant?.slug]);

  const effectiveHeadline = localizedStory?.welcomeHeadline?.trim() || tenant?.websiteWelcomeHeadline?.trim() || null;
  const effectiveAboutStory = localizedStory?.aboutStory?.trim() || tenant?.aboutStory || tenant?.tagline || null;

  const origin = getPublicSiteOrigin();
  const aboutUrl = origin ? `${origin}/about` : "/about";

  return (
  <div className="bg-bg-muted text-text-primary min-h-screen">
    <SEO
      title={`About ${brandName} | Mission, Team & Hospitality Standards`}
      description={`Discover the mission behind ${brandName}, meet the team that powers guest experiences, and explore the hospitality standards and trust badges that guide every stay.`}
      jsonLd={{
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: brandName,
        description:
          'Serviced apartments designed for modern travelers with verified hosts, trusted standards, and responsive local teams.',
        url: aboutUrl,
        brand: brandName,
      }}
    />

    <div className="about-page px-4 md:px-10 lg:px-20 py-20 space-y-16">
      <section className="about-intro bg-bg-surface border border-border-subtle shadow-level2 rounded-3xl p-8 md:p-12 grid gap-10 lg:grid-cols-[1.1fr_0.9fr] items-center" data-testid="mission-section">
        <div className="space-y-6">
          <p className="uppercase tracking-[0.2em] text-primary-dark font-semibold">{brandName}</p>
          <h1 className="text-3xl md:text-4xl font-bold leading-tight">
            {effectiveHeadline || "Where dependable stays meet human hospitality"}
          </h1>
          <nav className="about-topic-links" aria-label="About page topics">
            {[["about-standards", "Standards"], ["about-host", "Your host"], ["about-promises", "Booking promises"]].map(([id, label]) => (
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
            We believe every stay should feel personal and straightforward. From your first question to checkout, our goal is to make booking directly with the host simple and transparent.
          </p>
          <ul className="space-y-3 text-base text-text-muted leading-relaxed">
            {missionHighlights.map((highlight) => (
              <li key={highlight} className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-primary-dark mt-1" />
                <span>{highlight}</span>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-3">
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 text-primary-dark font-semibold">
              <HeartHandshake className="w-4 h-4" />
              Guest-first by design
            </span>
            <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-secondary/10 text-secondary font-semibold">
              <Sparkles className="w-4 h-4" />
              Detail-obsessed spaces
            </span>
          </div>
        </div>
        <figure className="bg-primary/10 rounded-2xl p-4 border border-border-subtle">
          <img src={stayIllustration} alt="Apartment interior with warm lighting" className="w-full rounded-xl shadow-level2" loading="lazy" decoding="async" />
          <figcaption className="sr-only">Illustration of a modern homestay with warm lighting and layered textures.</figcaption>
        </figure>
      </section>

      <section id="about-standards" tabIndex={-1} className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] items-center" data-testid="hospitality-section">
        <div className="space-y-4">
          <p className="text-base uppercase tracking-[0.18em] text-primary-dark font-semibold">Hospitality standards</p>
          <h2 className="text-2xl md:text-3xl font-bold">Standards that travel with you</h2>
          <p className="text-base text-text-muted max-w-3xl leading-relaxed">
            Every {brandName} home is audited on the same quality framework. We match hotel-grade consistency with the warmth of local hosts so travelers never have to choose between comfort and character.
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            {hospitalityStandards.map(({ title, description, icon: Icon }) => (
              <article key={title} className="bg-bg-surface border border-border-subtle rounded-2xl p-4 shadow-level1 flex gap-3">
                <div className="w-11 h-11 rounded-xl bg-primary/10 text-primary-dark flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-semibold text-text-primary">{title}</h3>
                  <p className="text-base text-text-muted leading-relaxed">{description}</p>
                </div>
              </article>
            ))}
          </div>
        </div>
        <figure className="bg-bg-surface border border-border-subtle rounded-2xl p-4 shadow-level1">
          <img src={serviceIllustration} alt="Concierge illustration" className="w-full rounded-xl" loading="lazy" decoding="async" />
          <figcaption className="sr-only">Illustration of concierge-style support, messaging, and guided stays.</figcaption>
        </figure>
      </section>

      {/* TASK-4301: replaces a fabricated "Meet the team" section (three invented names and
          bios, one of which falsely claimed multi-city coverage) with an honest, tenant-neutral
          owner-run statement. No headcounts, city names, or department titles are hardcoded here
          — this component is shared across every tenant's guest portal, so the copy is written to
          stay true regardless of which {brandName} is resolved at render time. */}
      <section id="about-host" tabIndex={-1} className="bg-bg-surface border border-border-subtle rounded-3xl p-8 shadow-level1 space-y-6" data-testid="team-section">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <p className="text-base uppercase tracking-[0.18em] text-primary-dark font-semibold">Who you're booking with</p>
            <h2 className="text-2xl md:text-3xl font-bold">{brandName} is owner-run</h2>
            <p className="text-base text-text-muted max-w-2xl mt-2 leading-relaxed">
              There's no distant call center and no cast of department heads here. Every {brandName} home is looked after by the people who actually own it — the same person who checks the linens is the one who'll reply to your message.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-cta-primary text-[var(--text-on-cta)] font-semibold shadow-level1">
            <Users className="w-4 h-4" />
            Owner-run, not outsourced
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

      <section id="about-promises" tabIndex={-1} className="bg-bg-surface border border-border-subtle rounded-3xl p-8 shadow-level1" data-testid="trust-section">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <p className="text-base uppercase tracking-[0.18em] text-primary-dark font-semibold">Trust badges</p>
            <h2 className="text-2xl md:text-3xl font-bold">Confidence built into every booking</h2>
            <p className="text-base text-text-muted max-w-3xl mt-2 leading-relaxed">
              We publish the promises that guide our team, so guests know exactly how we operate before they arrive.
            </p>
          </div>
          <span className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary/10 text-primary-dark font-semibold">
            <ShieldCheck className="w-4 h-4" />
            Direct host booking
          </span>
        </div>
        <div className="grid gap-4 mt-6 sm:grid-cols-2 lg:grid-cols-4">
          {trustBadges.map(({ title, description, icon: Icon }) => (
            <article key={title} className="border border-border-subtle rounded-2xl p-4 bg-bg-muted/60">
              <div className="w-10 h-10 rounded-xl bg-secondary/10 text-secondary flex items-center justify-center mb-3">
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
