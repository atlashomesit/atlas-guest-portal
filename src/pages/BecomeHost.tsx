 
import React, { useState, useEffect } from "react";
import { Link, useLocation } from "react-router-dom";
import { Card } from "../components/ui/Card";
import { Typography } from "../components/ui/Typography";
import { Input } from "../components/ui/Input";
import { Button } from "../components/ui/Button";
import { toast } from "react-toastify";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { getAdminPortalBaseUrl, getAdminPortalLoginUrl } from "../config/adminPortal";
import { getTenantBrandNameLong, getTenantContactEmail } from "../tenant/displayBrand";
import { messageFromApiResponse } from "../utils/serverErrorFromResponse";
import { logUserAction, reportError } from "../lib/monitoring";
import { useTranslation } from '@/hooks/useTranslation';
import { translate } from '@/i18n/i18n';
import { guestErrorText } from "@/utils/serverReason";
import "./BecomeHost.css";

const PROPERTY_TYPES = [
  "Apartment",
  "Villa",
  "Homestay",
  "Farm Stay",
  "Cottage",
  "Bungalow",
  "Guest House",
  "Studio",
  "Hotel",
  "Service Apartment",
] as const;

const TOTAL_STEPS = 3;

// 2026-11-17: every product claim on this public page was checked against the API and the admin
// portal, and the ones that did not hold were reworded. Keep them true; BecomeHost.test.tsx guards
// the wording. What the product does today, and so what this page may say:
//   - New hosts get a 7-day free trial (founder ruling 2026-10-07). Nothing here is "free".
//   - A trial account's listing is not public: its booking site and the marketplace need a paid plan.
//   - The channel manager is a paid add-on and is not part of the trial.
//   - Packages have no setup fee; own-number WhatsApp has a one-time setup fee, so never "zero setup fee".
//   - Pricing suggestions come from fixed rules (day, occupancy, season, lead time), not an AI model.
//   - Guests get automated messages; nobody answers guests round the clock, so never "24/7 support".
//   - No one at Atlas lists a property for the host, so never promise "listed within N hours".
// Left as it was, for the founder: the hero line "so you earn more while staying in control" (no data
// behind "earn more") and "Get started in under 5 minutes" (nobody has measured it).
const HERO_BADGES = [
  { icon: "🌐", get label() { return translate('sweep.multiPlatformListingPaidAddOn'); } },
  { icon: "📈", get label() { return translate('sweep.dynamicPricing'); } },
  { icon: "💬", get label() { return translate('sweep.automatedGuestMessages'); } },
  { icon: "₹0", get label() { return translate('sweep.noSetupFeeOnPackages'); } },
];

const COMPARISON_FEATURES = [
  { feature: "Channel distribution", self: "1–2 platforms", atlas: "Airbnb, Booking.com, MakeMyTrip & more (paid add-on)" },
  { feature: "Pricing optimization", self: "Manual guesswork", atlas: "Auto-pricing & pricing rules" },
  { feature: "Guest communication", self: "You handle 24/7", atlas: "Automated messaging templates" },
  { feature: "Payment collection", self: "Per-platform payouts", atlas: "One dashboard for earnings & payouts" },
  { feature: "Reviews management", self: "Manual follow-ups", atlas: "Automated review requests" },
  { feature: "Listing photos", self: "DIY", atlas: "Photo upload step in setup" },
  { feature: "Listing optimization", self: "Trial & error", atlas: "SEO title & description for each listing" },
];

interface ContactInfo {
  displayName: string;
  email: string;
  phone: string;
  password: string;
}

interface PropertyInfo {
  propertyType: string;
  city: string;
  pincode: string;
  address: string;
  roomCount: number;
}

interface AirbnbPrefill {
  url: string;
  pastedText: string;
  prefilled: Partial<PropertyInfo> | null;
  loading: boolean;
}

type SubmitStatus = "idle" | "submitting" | "success" | "error";

const stepLabels = ["Contact", "Property", "Import & Confirm"];

const styles = {
  page: {
    minHeight: "100vh",
    background: "var(--gradient-hero, linear-gradient(145deg, #fde0c8 0%, #f5c8b0 18%, #f0c0c0 35%, #e8c8e0 52%, #d8c0e8 72%, #ccc0ee 100%))",
    paddingTop: 24,
    paddingBottom: 48,
  } as React.CSSProperties,
  container: {
    maxWidth: 620,
    margin: "0 auto",
    padding: "0 16px",
  } as React.CSSProperties,
  header: {
    textAlign: "center" as const,
    marginBottom: 24,
  } as React.CSSProperties,
  dot: (active: boolean, completed: boolean): React.CSSProperties => ({
    width: 32,
    height: 32,
    flexShrink: 0,
    borderRadius: "50%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontWeight: 700,
    fontSize: 14,
    color: active || completed ? "#fff" : "var(--text-muted, #6b4a48)",
    background: active
      ? "var(--cta-primary, #c04528)"
      : completed
        ? "#157046"
        : "#f0e6dc",
    transition: "all 0.3s ease",
  }),
  stepLabel: (active: boolean): React.CSSProperties => ({
    fontSize: 12,
    fontWeight: active ? 600 : 400,
    color: active ? "var(--text-primary, #3b1f1e)" : "var(--text-muted, #6b4a48)",
    textAlign: "center",
    lineHeight: 1.25,
  }),
  fieldGroup: {
    marginBottom: 16,
  } as React.CSSProperties,
  label: {
    display: "block",
    fontSize: 14,
    fontWeight: 600,
    color: "var(--text-primary, #3b1f1e)",
    marginBottom: 4,
  } as React.CSSProperties,
  buttonRow: {
    display: "flex",
    flexWrap: "wrap" as const,
    gap: 12,
    marginTop: 24,
  } as React.CSSProperties,
  prefillBox: {
    background: "var(--bg-muted, #fde0c8)",
    border: "1px dashed var(--cta-primary, #c04528)",
    borderRadius: 12,
    padding: 16,
    marginTop: 16,
  } as React.CSSProperties,
  prefillItem: {
    display: "flex",
    justifyContent: "space-between",
    padding: "6px 0",
    borderBottom: "1px solid var(--border-subtle, #f0ddd0)",
    fontSize: 14,
  } as React.CSSProperties,
  successBox: {
    textAlign: "center" as const,
    padding: "32px 16px",
  } as React.CSSProperties,
  successIcon: {
    width: 64,
    height: 64,
    borderRadius: "50%",
    background: "#dcfce7",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    margin: "0 auto 16px",
    fontSize: 32,
  } as React.CSSProperties,
  adminLink: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: 48,
    marginTop: 16,
    padding: "12px 24px",
    background: "var(--cta-primary, #c04528)",
    color: "var(--text-on-cta, #fff)",
    borderRadius: 9999,
    fontWeight: 600,
    textDecoration: "none",
    transition: "opacity 0.2s",
  } as React.CSSProperties,
  hint: {
    fontSize: 14,
    color: "var(--text-muted, #6b4a48)",
    marginTop: 4,
  } as React.CSSProperties,
};

function StepIndicator({ current }: { current: number }) {
  return (
    <div className="become-host-stepper">
      {stepLabels.map((label, i) => (
        <React.Fragment key={label}>
          {i > 0 && (
            <div
              className="become-host-step-line"
              style={{ background: i <= current ? "#157046" : "#f0e6dc" }}
            />
          )}
          <div className="become-host-step">
            <div style={styles.dot(i === current, i < current)}>
              {i < current ? "✓" : i + 1}
            </div>
            <span style={styles.stepLabel(i === current)}>{label}</span>
          </div>
        </React.Fragment>
      ))}
    </div>
  );
}

const DRAFT_KEY = "becomehost_draft";

const BecomeHost = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const pmsLabel = `${getTenantBrandNameLong()} PMS`;
  const partnerBrand = getTenantBrandNameLong();

  const [step, setStep] = useState(0);
  const [submitStatus, setSubmitStatus] = useState<SubmitStatus>("idle");
  const [adminPortalUrl, setAdminPortalUrl] = useState<string | null>(null);
  const [showResumeBanner, setShowResumeBanner] = useState(false);
  // TASK-2609 / LAND-100: partner referral code from ?ref= (read router search first so client-side redirect aliases preserve it)
  const [referralCode, setReferralCode] = useState(() => {
    try {
      const search = location.search || window.location.search;
      return (new URLSearchParams(search).get("ref") || "").toUpperCase().slice(0, 32);
    }
    catch { return ""; }
  });
  // SALES-136 / LAND-100: partner named sub-link code from ?sub= (optional; persisted on TenantSalesAttribution)
  const [referralSubCode] = useState(() => {
    try {
      const search = location.search || window.location.search;
      const raw = new URLSearchParams(search).get("sub") || "";
      return raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
    } catch { return ""; }
  });

  const [contact, setContact] = useState<ContactInfo>({
    displayName: "",
    email: "",
    phone: "",
    password: "",
  });

  const [property, setProperty] = useState<PropertyInfo>({
    propertyType: "",
    city: "",
    pincode: "",
    address: "",
    roomCount: 1,
  });

  // On mount, restore draft if exists (password is excluded for security)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const draft = JSON.parse(raw);
      if (draft.contact) setContact((prev) => ({ ...prev, ...draft.contact, password: prev.password }));
      if (draft.property) setProperty((prev) => ({ ...prev, ...draft.property }));
      if (typeof draft.step === "number") setStep(draft.step);
      setShowResumeBanner(true);
    } catch {
      // Ignore malformed drafts
    }
  }, []);

  // Save draft on every state change (password excluded)
  useEffect(() => {
    if (submitStatus === "success") return;
    try {
      localStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({ step, contact: { ...contact, password: "" }, property }),
      );
    } catch {
      // Ignore storage errors (e.g. private browsing quota)
    }
  }, [step, contact, property, submitStatus]);

  const clearDraft = () => {
    localStorage.removeItem(DRAFT_KEY);
    setShowResumeBanner(false);
  };

  const resetForm = () => {
    clearDraft();
    setStep(0);
    setContact({ displayName: "", email: "", phone: "", password: "" });
    setProperty({ propertyType: "", city: "", pincode: "", address: "", roomCount: 1 });
  };

  const [airbnb, setAirbnb] = useState<AirbnbPrefill>({
    url: "",
    pastedText: "",
    prefilled: null,
    loading: false,
  });

  const updateContact =(e: React.ChangeEvent<HTMLInputElement>) => {
    setContact((prev) => ({ ...prev, [e.target.name]: e.target.value }));
  };

  const updateProperty = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>,
  ) => {
    const { name, value } = e.target;
    setProperty((prev) => ({
      ...prev,
      [name]: name === "roomCount" ? Math.max(1, Number(value) || 1) : value,
    }));
  };

  const validateStep = (s: number): string | null => {
    if (s === 0) {
      if (!contact.displayName.trim()) return "Display name is required.";
      if (!contact.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.email))
        return "A valid email is required.";
      if (!contact.phone.trim() || contact.phone.replace(/\D/g, "").length < 10)
        return "A valid phone number is required.";
      if (contact.password.length < 8)
        return "Password must be at least 8 characters.";
    }
    if (s === 1) {
      if (!property.propertyType) return "Please select a property type.";
      if (!property.city.trim()) return "City is required.";
      if (!property.pincode.trim() || !/^\d{5,6}$/.test(property.pincode.trim()))
        return "A valid 5-6 digit pincode is required.";
      if (!property.address.trim()) return "Address is required.";
      if (property.roomCount < 1) return "At least 1 room is required.";
    }
    return null;
  };

  const goNext = () => {
    const error = validateStep(step);
    if (error) {
      toast.error(error);
      return;
    }
    setStep((s) => Math.min(s + 1, TOTAL_STEPS - 1));
  };

  const goBack = () => setStep((s) => Math.max(s - 1, 0));

  const handleAirbnbPrefill = async () => {
    const input = airbnb.url.trim() || airbnb.pastedText.trim();
    if (!input) {
      toast.info(t('sweep.pasteAnAirbnbListingUrlOr'));
      return;
    }

    setAirbnb((prev) => ({ ...prev, loading: true, prefilled: null }));
    try {
      const res = await fetch(buildApiUrl("/onboarding/airbnb/prefill"), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({
          // TASK-7490: field names must match the backend's AirbnbPrefillRequestDto
          // (Atlas.Api/DTOs/OnboardingDtos.cs) — AirbnbUrl/PastedText, camelCase over the wire
          // (ASP.NET Core's default JSON policy; no PropertyNamingPolicy override in Program.cs).
          // The old {url, text} shape matched neither field, so both always arrived null server-side.
          airbnbUrl: airbnb.url.trim() || undefined,
          pastedText: airbnb.pastedText.trim() || undefined,
        }),
      });

      if (!res.ok) {
        throw new Error(await messageFromApiResponse(res));
      }

      // TASK-7490: AirbnbPrefillResponseDto only returns
      // title/locationText/propertyType/amenities/photoUrls/houseRules/maxGuests/description/
      // source/warnings — it has no city/pincode/address/roomCount. Reading those (as this used
      // to) always produced undefined; only propertyType maps onto a PropertyInfo field.
      const data = await res.json();
      const prefilled: Partial<PropertyInfo> = {};
      if (data.propertyType) prefilled.propertyType = data.propertyType;
      const warnings: string[] = Array.isArray(data.warnings)
        ? data.warnings.filter((w: unknown): w is string => typeof w === "string" && w.trim().length > 0)
        : [];

      setAirbnb((prev) => ({ ...prev, prefilled, loading: false }));
      setProperty((prev) => ({ ...prev, ...prefilled }));
      // TASK-7490: only celebrate an import that actually prefilled something — a 200 response
      // with no usable fields (e.g. an unparseable listing) is not a success from the host's
      // point of view. Surface API warnings either way so hosts see why extraction was thin.
      if (Object.keys(prefilled).length > 0) {
        toast.success(t('sweep.listingDetailsImported'));
        for (const w of warnings) toast.info(w);
      } else {
        const warnText = warnings.length > 0 ? warnings.join(" ") : "";
        toast.info(
          warnText
            ? t('sweep.couldNotExtractListingDetailsYou', { warnText })
            : t('sweep.couldNotExtractListingDetailsFrom'),
        );
      }
      logUserAction("onboarding_airbnb_prefill", { status: "success", feature: "become-host" });
    } catch (err) {
      reportError(err, { feature: "become-host-airbnb-prefill" });
      const message = guestErrorText(err, "Could not import listing. You can still fill in details manually.");
      toast.error(message);
      setAirbnb((prev) => ({ ...prev, loading: false }));
    }
  };

  const handleSubmit = async () => {
    for (let s = 0; s < TOTAL_STEPS; s += 1) {
      const error = validateStep(s);
      if (error) {
        setStep(s);
        toast.error(error);
        return;
      }
    }

    setSubmitStatus("submitting");
    try {
      const payload = {
        displayName: contact.displayName.trim(),
        email: contact.email.trim(),
        phone: contact.phone.trim(),
        password: contact.password,
        propertyType: property.propertyType,
        city: property.city.trim(),
        pincode: property.pincode.trim(),
        address: property.address.trim(),
        roomCount: property.roomCount,
        airbnbUrl: airbnb.url.trim() || undefined,
        referralCode: referralCode.trim() || undefined,
        referralSubCode: referralSubCode.trim() || undefined,
      };

      const res = await fetch(buildApiUrl("/onboarding/start"), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        // BUG-ONBOARD-1: surface server ProblemDetails / ModelState via messageFromApiResponse.
        throw new Error(await messageFromApiResponse(res));
      }

      // TASK-764: store propertyId so SetupWizard can PUT the existing draft
      // property instead of POSTing a second one (which would trigger PLAN_LIMIT_REACHED).
      const data = await res.json().catch(() => null);
      if (data?.propertyId) {
        localStorage.setItem('onboarding_property_id', String(data.propertyId));
      }
      if (data?.listingId) {
        localStorage.setItem('onboarding_listing_id', String(data.listingId));
      }

      const adminBase = getAdminPortalBaseUrl();
      const setupParams = new URLSearchParams({ auto_login: "1" });
      if (data?.token) setupParams.set("setup_token", String(data.token));
      if (data?.tenantSlug) setupParams.set("tenant_slug", String(data.tenantSlug));
      if (data?.tenantId) setupParams.set("tenant_id", String(data.tenantId));
      if (data?.propertyId) setupParams.set("property_id", String(data.propertyId));
      if (data?.listingId) setupParams.set("listing_id", String(data.listingId));
      setupParams.set("email", contact.email.trim());
      setAdminPortalUrl(`${adminBase}/onboarding/setup?${setupParams.toString()}`);

      setSubmitStatus("success");
      localStorage.removeItem(DRAFT_KEY);
      toast.success(t('sweep.yourPropertyHasBeenRegistered'));
      logUserAction("onboarding_started", { status: "success", feature: "become-host", propertyId: data?.propertyId });
    } catch (err) {
      reportError(err, { feature: "become-host-submit" });
      // Surface the real reason so the user can act on it (vs. "Something went wrong").
      const support = getTenantContactEmail("support");
      const message = guestErrorText(err, `We could not complete registration. Try again or contact ${support}.`);
      toast.error(message);
      setSubmitStatus("error");
    }
  };

  if (submitStatus === "success") {
    return (
      <section style={styles.page} data-testid="become-host-page">
        <div style={styles.container}>
          <Card>
            <div style={styles.successBox}>
              <div style={styles.successIcon} aria-hidden>
                ✓
              </div>
              <Typography variant="h2">{t('sweep.welcomeAboard')}</Typography>
              <Typography variant="subtitle" className="mt-2">
                {t('sweep.yourPropertyHasBeenRegisteredHead')}
              </Typography>
              <a
                href={adminPortalUrl ?? `${getAdminPortalBaseUrl()}/onboarding/setup?auto_login=1`}
                style={styles.adminLink}
              >
                {t('sweep.openAdminPortal')}
              </a>
              <div className="mt-4">
                <Link
                  to="/"
                  className="inline-flex items-center justify-center min-h-[44px] px-3 text-sm font-medium"
                  style={{ color: "var(--brand-primary-dark, #9e351d)" }}
                >
                  {t('selfCheckIn.backToHomepage')}
                </Link>
              </div>
            </div>
          </Card>
        </div>
      </section>
    );
  }

  return (
    <section style={styles.page} data-testid="become-host-page">
      {/* ── Hero Section ── */}
      <div className="max-w-3xl mx-auto px-4 text-center mb-8 sm:mb-10">
        <h1
          className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-tight"
          style={{ color: "var(--text-primary, #3b1f1e)" }}
        >
          {t('sweep.turnYourPropertyIntoA')}{" "}
          <span style={{ color: "var(--cta-primary, #c04528)" }}>{t('sweep.thrivingHomestay')}</span>
        </h1>
        <p
          className="mt-3 sm:mt-4 text-base sm:text-lg"
          style={{ color: "var(--text-muted, #6b4a48)", maxWidth: 560, margin: "12px auto 0" }}
        >{t('sweep.givesYouTheToolsToManage', { pmsLabel })}</p>
        <a
          href="#host-signup-form"
          className="inline-flex items-center justify-center min-h-[48px] mt-5 sm:mt-6 px-7 sm:px-8 py-3 rounded-full text-[var(--text-on-cta,#fff)] font-semibold text-base sm:text-lg shadow-lg hover:shadow-xl transition-all"
          style={{ background: "var(--cta-primary, #c04528)" }}
        >
          {t('sweep.startYourDayFreeTrial')}
        </a>
        <div className="mt-6 sm:mt-10 grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          {HERO_BADGES.map((b) => (
            <div
              key={b.label}
              className="flex flex-col items-center gap-1 p-3 rounded-xl"
              style={{ background: "rgba(255,255,255,0.78)" }}
            >
              <span className="text-2xl">{b.icon}</span>
              <span
                className="text-xs sm:text-sm font-medium"
                style={{ color: "var(--text-primary, #3b1f1e)" }}
              >
                {b.label}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* No earnings estimate on this page. The estimator that sat here showed fixed rupee ranges,
          presented as local earnings and as an occupancy-based estimate, with no area and no data
          behind them, so it was removed on 2026-11-17. Show earnings figures again only from real,
          sourced numbers or from the host's own inputs. BecomeHost.test.tsx guards this. */}

      {/* ── Comparison Table: Self-managed vs Atlas Managed ── */}
      <div className="max-w-2xl mx-auto px-4 mb-10 sm:mb-12">
        <div
          className="rounded-2xl overflow-hidden"
          style={{
            background: "rgba(255,255,255,0.88)",
            boxShadow: "0 1px 3px rgba(59,31,30,0.08)",
          }}
        >
          <div className="p-4 sm:p-6 pb-2 text-center">
            <h2
              className="text-xl sm:text-2xl font-bold"
              style={{ color: "var(--text-primary, #3b1f1e)" }}
            >{t('sweep.diyVsSoftware', { pmsLabel })}</h2>
            <p className="text-sm mt-1" style={{ color: "var(--text-muted, #6b4a48)" }}>{t('sweep.seeWhatYouGetWithSoftware', { pmsLabel })}</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs sm:text-sm">
              <thead>
                <tr style={{ borderBottom: "2px solid var(--border-strong, #e5cfc0)" }}>
                  <th
                    className="text-left px-2.5 py-2.5 sm:px-5 sm:py-3 font-semibold"
                    style={{ color: "var(--text-muted, #6b4a48)" }}
                  >
                    {t('sweep.feature')}
                  </th>
                  <th
                    className="px-2 py-2.5 sm:px-4 sm:py-3 text-center font-semibold"
                    style={{ color: "var(--text-muted, #6b4a48)" }}
                  >
                    {t('sweep.selfManaged')}
                  </th>
                  <th
                    className="px-2.5 py-2.5 sm:px-5 sm:py-3 text-left sm:text-center font-semibold"
                    style={{ color: "var(--brand-primary-dark, #9e351d)" }}
                  >
                    {pmsLabel}
                  </th>
                </tr>
              </thead>
              <tbody>
                {COMPARISON_FEATURES.map((row, i) => (
                  <tr
                    key={row.feature}
                    style={{
                      borderBottom:
                        i < COMPARISON_FEATURES.length - 1
                          ? "1px solid var(--border-subtle, #f0ddd0)"
                          : "none",
                    }}
                  >
                    <td
                      className="px-2.5 py-2.5 sm:px-5 sm:py-3 font-medium break-words"
                      style={{ color: "var(--text-primary, #3b1f1e)" }}
                    >
                      {row.feature}
                    </td>
                    <td
                      className="px-2 py-2.5 sm:px-4 sm:py-3 text-center break-words"
                      style={{ color: "var(--text-muted, #6b4a48)" }}
                    >
                      {row.self}
                    </td>
                    <td
                      className="px-2.5 py-2.5 sm:px-5 sm:py-3 text-left sm:text-center font-semibold break-words"
                      style={{ color: "#157046" }}
                    >
                      ✓ {row.atlas}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* No host testimonials on this page. The three named host quotes that sat here, with
          occupancy and revenue growth figures, were placeholder copy with no record of a real host
          who agreed to be quoted, so they were removed on 2026-11-17. Add a quote back only from a
          real host who has agreed to it, with figures we can source. BecomeHost.test.tsx guards this. */}

      {/* ── Registration Form ── */}
      <div style={styles.container} id="host-signup-form">
        {/* Draft resume banner */}
        {showResumeBanner && (
          <div
            className="mb-4 rounded-xl border px-4 py-3 flex items-center justify-between gap-3 flex-wrap"
            style={{ background: "#f0fdf4", borderColor: "#4ade80" }}
          >
            <span style={{ fontSize: 14, color: "#166534", fontWeight: 600 }}>
              {t('sweep.welcomeBackContinueWhereYouLeft')}
            </span>
            <button
              type="button"
              onClick={resetForm}
              style={{ fontSize: 13, color: "#6b7280", background: "none", border: "none", cursor: "pointer", textDecoration: "underline", minHeight: 44, padding: "0 8px" }}
            >
              {t('sweep.clearAndStartOver')}
            </button>
          </div>
        )}

        <div style={styles.header}>
          <Typography variant="h2">{t('sweep.getStartedInUnderMinutes')}</Typography>
          <Typography variant="subtitle" className="mt-2">
            {t('sweep.firstDaysFreeNoCreditCard')}
          </Typography>
          <p style={{ ...styles.hint, marginTop: 8 }} data-testid="host-signup-go-live-note">
            {t('sweep.yourListingGoesLiveForGuests')}
          </p>
        </div>

        <StepIndicator current={step} />

        <Card className="space-y-4">
          {/* ── Step 1: Contact Info ── */}
          {step === 0 && (
            <>
              <Typography variant="h3">{t('selfCheckIn.yourContactDetails')}</Typography>
              <p style={{ ...styles.hint, marginBottom: 12 }}>
                {t('sweep.useTheEmailAndPhoneYou')}
              </p>
              <div style={styles.fieldGroup}>
                <label htmlFor="displayName" style={styles.label}>
                  {t('sweep.displayName')}
                </label>
                <Input
                  id="displayName"
                  name="displayName"
                  type="text"
                  placeholder={t('sweep.eGPriyaSGetaway')}
                  value={contact.displayName}
                  onChange={updateContact}
                  required
                  data-testid="host-onboard-name"
                />
              </div>
              <div style={styles.fieldGroup}>
                <label htmlFor="email" style={styles.label}>
                  {t('checkout.email')}
                </label>
                <Input
                  id="email"
                  name="email"
                  type="email"
                  placeholder={t('yourBooking.directPassEmailPlaceholder')}
                  value={contact.email}
                  onChange={updateContact}
                  required
                  data-testid="host-onboard-email"
                />
              </div>
              <div style={styles.fieldGroup}>
                <label htmlFor="phone" style={styles.label}>
                  {t('checkout.phone')}
                </label>
                <Input
                  id="phone"
                  name="phone"
                  type="tel"
                  placeholder="+91 98765 43210"
                  value={contact.phone}
                  onChange={updateContact}
                  required
                  data-testid="host-onboard-phone"
                />
              </div>
              <div style={styles.fieldGroup}>
                <label htmlFor="password" style={styles.label}>
                  {t('stayPage.password')}
                </label>
                <Input
                  id="password"
                  name="password"
                  type="password"
                  placeholder={t('sweep.minCharacters')}
                  value={contact.password}
                  onChange={updateContact}
                  required
                  minLength={8}
                  data-testid="host-onboard-password"
                />
                <p style={styles.hint}>
                  {t('sweep.youLlUseThisToLog')}
                </p>
              </div>
              <div style={styles.fieldGroup}>
                <label htmlFor="referralCode" style={styles.label}>
                  {t('sweep.referralCodeOptional')}
                </label>
                <Input
                  id="referralCode"
                  name="referralCode"
                  type="text"
                  placeholder={t('sweep.partnerCodeIfYouHaveOne')}
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value.toUpperCase().slice(0, 32))}
                  data-testid="host-onboard-referral-code"
                />
                <p style={styles.hint}>{t('sweep.referredByAPartnerEnterTheir', { partnerBrand })}</p>
              </div>
            </>
          )}

          {/* ── Step 2: Property Basics ── */}
          {step === 1 && (
            <>
              <Typography variant="h3">{t('sweep.propertyDetails')}</Typography>
              <p style={{ ...styles.hint, marginBottom: 12 }}>
                {t('sweep.youCanRefinePhotosAndPricing')}
              </p>
              <div style={styles.fieldGroup}>
                <label htmlFor="propertyType" style={styles.label}>
                  {t('sweep.propertyType')}
                </label>
                <Input
                  as="select"
                  id="propertyType"
                  name="propertyType"
                  value={property.propertyType}
                  onChange={updateProperty}
                  required
                >
                  <option value="">{t('sweep.selectType')}</option>
                  {PROPERTY_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </Input>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div style={styles.fieldGroup}>
                  <label htmlFor="city" style={styles.label}>
                    {t('sweep.city')}
                  </label>
                  <Input
                    id="city"
                    name="city"
                    type="text"
                    placeholder={t('sweep.egLonavala')}
                    value={property.city}
                    onChange={updateProperty}
                    required
                  />
                </div>
                <div style={styles.fieldGroup}>
                  <label htmlFor="pincode" style={styles.label}>
                    {t('sweep.pincode')}
                  </label>
                  <Input
                    id="pincode"
                    name="pincode"
                    type="text"
                    inputMode="numeric"
                    placeholder={t('sweep.egPincode')}
                    value={property.pincode}
                    onChange={updateProperty}
                    required
                    maxLength={6}
                  />
                </div>
              </div>
              <div style={styles.fieldGroup}>
                <label htmlFor="address" style={styles.label}>
                  {t('sweep.fullAddress')}
                </label>
                <Input
                  as="textarea"
                  id="address"
                  name="address"
                  placeholder={t('sweep.houseNoStreetLandmark')}
                  value={property.address}
                  onChange={updateProperty}
                  required
                  rows={3}
                />
              </div>
              <div style={styles.fieldGroup}>
                <label htmlFor="roomCount" style={styles.label}>
                  {t('sweep.numberOfRooms')}
                </label>
                <Input
                  id="roomCount"
                  name="roomCount"
                  type="number"
                  min={1}
                  max={50}
                  value={String(property.roomCount)}
                  onChange={updateProperty}
                  required
                />
              </div>
            </>
          )}

          {/* ── Step 3: Airbnb Import + Confirm ── */}
          {step === 2 && (
            <>
              <Typography variant="h3">
                {t('sweep.importFromAirbnb')}{" "}
                <span style={{ fontSize: 13, fontWeight: 400, color: "var(--text-muted, #475569)" }}>
                  {t('reviewSubmit.optionalParen')}
                </span>
              </Typography>
              <Typography variant="muted">
                {t('sweep.alreadyHaveAnAirbnbListingPaste')}
              </Typography>

              <div style={styles.fieldGroup}>
                <label htmlFor="airbnbUrl" style={styles.label}>
                  {t('sweep.airbnbListingUrl')}
                </label>
                <Input
                  id="airbnbUrl"
                  name="airbnbUrl"
                  type="url"
                  placeholder={t('sweep.httpsWwwAirbnbComRooms')}
                  value={airbnb.url}
                  onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
                    setAirbnb((prev) => ({ ...prev, url: e.target.value }))
                  }
                />
              </div>
              <div style={styles.fieldGroup}>
                <label htmlFor="airbnbText" style={styles.label}>
                  {t('sweep.orPasteListingText')}
                </label>
                <Input
                  as="textarea"
                  id="airbnbText"
                  name="airbnbText"
                  placeholder={t('sweep.copyPasteYourAirbnbListingDescription')}
                  value={airbnb.pastedText}
                  onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
                    setAirbnb((prev) => ({ ...prev, pastedText: e.target.value }))
                  }
                  rows={4}
                />
              </div>

              <Button
                variant="secondary"
                onClick={handleAirbnbPrefill}
                disabled={
                  airbnb.loading ||
                  (!airbnb.url.trim() && !airbnb.pastedText.trim())
                }
              >
                {airbnb.loading ? "Importing..." : "Import listing"}
              </Button>

              {/* TASK-7490: an empty extraction (prefilled = {}) is still truthy — gate on having
                  at least one real field so this box doesn't render empty alongside a toast that
                  now correctly stays silent for the same case. */}
              {airbnb.prefilled && Object.keys(airbnb.prefilled).length > 0 && (
                <div style={styles.prefillBox}>
                  <Typography
                    variant="muted"
                    className="mb-2"
                    style={{ fontWeight: 600 }}
                  >
                    {t('sweep.importedFieldsAppliedToStep')}
                  </Typography>
                  {Object.entries(airbnb.prefilled).map(([key, val]) => (
                    <div key={key} style={styles.prefillItem}>
                      <span style={{ color: "var(--text-muted, #6b5a55)", textTransform: "capitalize" }}>
                        {key.replace(/([A-Z])/g, " $1")}
                      </span>
                      <span style={{ fontWeight: 600 }}>{String(val)}</span>
                    </div>
                  ))}
                </div>
              )}

              <hr
                style={{
                  border: "none",
                  borderTop: "1px solid var(--border-subtle, #f0ddd0)",
                  margin: "20px 0",
                }}
              />

              <Typography variant="h3">{t('checkout.confirmYourDetails')}</Typography>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2.5 text-sm">
                <div className="min-w-0 break-words">
                  <span style={{ color: "var(--text-muted, #6b4a48)" }}>{t('contactUs.nameLabel')}</span>
                  <p style={{ fontWeight: 600 }}>{contact.displayName}</p>
                </div>
                <div className="min-w-0 break-words">
                  <span style={{ color: "var(--text-muted, #6b4a48)" }}>{t('checkout.email')}</span>
                  <p style={{ fontWeight: 600 }}>{contact.email}</p>
                </div>
                <div className="min-w-0 break-words">
                  <span style={{ color: "var(--text-muted, #6b4a48)" }}>{t('checkout.phone')}</span>
                  <p style={{ fontWeight: 600 }}>{contact.phone}</p>
                </div>
                <div className="min-w-0 break-words">
                  <span style={{ color: "var(--text-muted, #6b4a48)" }}>{t('sweep.type')}</span>
                  <p style={{ fontWeight: 600 }}>{property.propertyType}</p>
                </div>
                <div className="min-w-0 break-words">
                  <span style={{ color: "var(--text-muted, #6b4a48)" }}>{t('sweep.city')}</span>
                  <p style={{ fontWeight: 600 }}>{property.city}</p>
                </div>
                <div className="min-w-0 break-words">
                  <span style={{ color: "var(--text-muted, #6b4a48)" }}>{t('sweep.pincode')}</span>
                  <p style={{ fontWeight: 600 }}>{property.pincode}</p>
                </div>
                <div className="sm:col-span-2 min-w-0 break-words">
                  <span style={{ color: "var(--text-muted, #6b4a48)" }}>{t('sweep.address')}</span>
                  <p style={{ fontWeight: 600 }}>{property.address}</p>
                </div>
                <div className="min-w-0 break-words">
                  <span style={{ color: "var(--text-muted, #6b4a48)" }}>{t('searchPage.rooms')}</span>
                  <p style={{ fontWeight: 600 }}>{property.roomCount}</p>
                </div>
              </div>
            </>
          )}

          {/* ── Navigation Buttons ── */}
          <div style={styles.buttonRow}>
            {step > 0 && (
              <Button
                variant="ghost"
                onClick={goBack}
                disabled={submitStatus === "submitting"}
              >
                {t('common.back')}
              </Button>
            )}
            <div style={{ flex: 1 }} />
            {step < TOTAL_STEPS - 1 ? (
              <Button onClick={goNext} data-testid="host-onboard-continue">{t('selfCheckIn.continueAction')}</Button>
            ) : (
              <Button
                onClick={handleSubmit}
                disabled={submitStatus === "submitting"}
                data-testid="host-onboard-submit"
              >
                {submitStatus === "submitting"
                  ? "Submitting..."
                  : "Register property"}
              </Button>
            )}
          </div>
        </Card>

        <Typography
          variant="muted"
          className="text-center mt-4"
          style={{ fontSize: 14 }}
        >
          {t('sweep.alreadyAHost')}{" "}
          <a
            href={getAdminPortalLoginUrl()}
            className="inline-flex items-center min-h-[44px] px-1 underline-offset-4 hover:underline"
            style={{ color: "var(--brand-primary-dark, #9e351d)", fontWeight: 600 }}
          >
            {t('sweep.signInToTheAdminPortal')}
          </a>
        </Typography>
      </div>
    </section>
  );
};

class BecomeHostErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error?: Error }
> {
  state = { hasError: false, error: undefined as Error | undefined };

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error("[BecomeHost] render crash:", error, info);
    (window as any).__atlasErrorLog = true;
    reportError(error, { boundary: "become-host-page", componentStack: info.componentStack });
  }

  render() {
    if (this.state.hasError) {
      return (
        <section style={styles.page} data-testid="become-host-page">
          <div style={styles.container}>
            <Card>
              <div style={{ textAlign: "center", padding: "40px 20px" }}>
                <Typography variant="h2">{translate('sweep.weCouldnTLoadHostOnboarding')}</Typography>
                <Typography variant="subtitle" className="mt-2">
                  {this.state.error?.message?.trim()
                    ? this.state.error.message
                    : "We hit an unexpected error. Try again or return home."}
                </Typography>
                <div style={{ marginTop: 24, display: "flex", gap: 12, justifyContent: "center" }}>
                  <Button onClick={() => window.location.reload()}>{translate('yourBooking.tryAgain')}</Button>
                  <Button variant="ghost" onClick={() => (window.location.href = "/")}>
                    {translate('favorites.backToHome')}
                  </Button>
                </div>
              </div>
            </Card>
          </div>
        </section>
      );
    }
    return this.props.children;
  }
}

const BecomeHostWithErrorBoundary = () => (
  <BecomeHostErrorBoundary>
    <BecomeHost />
  </BecomeHostErrorBoundary>
);

export default BecomeHostWithErrorBoundary;
