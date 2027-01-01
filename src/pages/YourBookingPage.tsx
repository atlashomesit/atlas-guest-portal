import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import SEO from "../components/SEO";
import PoweredByAtlasLink from "../components/PoweredByAtlasLink";
import InStayPulsePrompt from "../components/InStayPulsePrompt";
import GuestGuidebook from "../components/GuestGuidebook";
import DpdpFiduciaryNotice from "../components/compliance/DpdpFiduciaryNotice";
import HostelSocialEventsCard from "../components/booking/HostelSocialEventsCard";
import ListingMismatchClaimDialog from "../components/booking/ListingMismatchClaimDialog";
import {
  fetchYourBooking,
  submitYourBookingDirectPassOptIn,
  submitYourBookingMismatchClaim,
  yourBookingReceiptUrl,
  type YourBookingData,
  type YourBookingResult,
} from "../api/yourBookingClient";
import { parseStructuredHouseRules } from "../utils/houseRules";
import { getPoweredBySlug } from "../tenant/poweredByAtlas";
import { useIsGuestLinkPage } from "@/utils/guestLinkPage";
import { useRegisterGuestStayMeta } from "@/contexts/GuestStayContext";
import { resolveGoogleMapsLink } from "../utils/mapsUrl";
import { useTranslation, type TranslationParams } from "../i18n";

/**
 * TASK-10299444 / TASK-10299437: the ONE "Your booking" page behind the WhatsApp "Your booking" button. Reached by a signed token (the link is the credential),
 * read-only, for every booking source and status. Sections in order: the stay, the payment receipt (a receipt, not a tax invoice), the house rules, any other rules,
 * the cancellation policy. A listing with no saved rules shows no rules section and nothing blocks. Money wording: "Total", never "Paid"; the receipt rows come from the server.
 */

const BOOKING_DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  weekday: "short",
  day: "numeric",
  month: "short",
  year: "numeric",
};

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section data-testid={`your-booking-${id}`} className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1">
      <h2 className="text-lg font-semibold text-text-primary mb-3">{title}</h2>
      {children}
    </section>
  );
}

function Stay({
  data,
  t,
  formatDate,
}: {
  data: YourBookingData;
  t: (key: string, params?: TranslationParams) => string;
  formatDate: (date: string, options?: Intl.DateTimeFormatOptions) => string;
}) {
  const mapsLink = resolveGoogleMapsLink({
    googleMapsUrl: data.directionsUrl ?? data.googleMapsUrl,
    latitude: data.propertyLatitude,
    longitude: data.propertyLongitude,
    propertyName: data.homeName,
    propertyAddress: data.propertyAddress,
  });
  return (
    <div data-testid="your-booking-stay">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">
            {data.homeName}
            {data.brand ? (
              <span className="font-normal text-text-secondary">
                {" "}
                {t("yourBooking.atBrand", { brand: data.brand })}
              </span>
            ) : null}
          </h1>
          {data.guestFirstName ? (
            <p className="text-text-secondary text-sm mt-1">
              {t("yourBooking.greeting", { name: data.guestFirstName })}
            </p>
          ) : null}
        </div>
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
            data.isCancelled
              ? "bg-red-100 text-red-800"
              : "bg-emerald-100 text-emerald-800"
          }`}
        >
          {data.isCancelled ? "Cancelled" : "Confirmed"}
        </span>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <div>
          <dt className="text-text-muted">{t("searchPage.checkIn")}</dt>
          <dd className="font-semibold text-text-primary">
            {formatDate(data.checkInDate, BOOKING_DATE_OPTIONS)}
            {data.checkInTime ? `, ${data.checkInTime}` : ""}
          </dd>
        </div>
        <div>
          <dt className="text-text-muted">{t("searchPage.checkOut")}</dt>
          <dd className="font-semibold text-text-primary">
            {formatDate(data.checkOutDate, BOOKING_DATE_OPTIONS)}
            {data.checkOutTime ? `, ${data.checkOutTime}` : ""}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-text-muted">{t("yourBooking.bookingRef")}</dt>
          <dd className="font-semibold text-text-primary">{data.reference}</dd>
        </div>
      </dl>
      {data.isCancelled && data.statusMessage ? (
        <div data-testid="your-booking-cancelled" role="status" className="mt-4 rounded-lg bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-3 space-y-2">
          <p>{data.statusMessage}</p>
          <a
            data-testid="your-booking-rebooking-assist"
            href={
              data.rebookingAssistUrl ||
              `/rebooking-assist/${encodeURIComponent(data.reference)}?${new URLSearchParams({
                ...(data.rebookingAssistToken ? { t: data.rebookingAssistToken } : {}),
                ...(data.checkInDate ? { checkIn: data.checkInDate } : {}),
                ...(data.checkOutDate ? { checkOut: data.checkOutDate } : {}),
              }).toString()}`
            }
            className="inline-flex min-h-[44px] items-center rounded-lg bg-red-800 px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            {t("yourBooking.findSimilarStay")}
          </a>
        </div>
      ) : null}
      {mapsLink.href ? (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1">
          <a
            data-testid="your-booking-directions"
            data-maps-precision={mapsLink.precision}
            href={mapsLink.href}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-subtle bg-bg-surface px-4 py-2 text-sm font-semibold text-brand transition-colors hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
          >
            {t("guidebook.directions")}
          </a>
          {mapsLink.precision === "approx" ? (
            <span
              data-testid="your-booking-maps-approx-hint"
              className="text-xs text-text-muted"
            >
              {t("confirmation.mapsApproxPinNotSet")}
            </span>
          ) : null}
        </div>
      ) : mapsLink.precision === "approx" ? (
        <p
          data-testid="your-booking-maps-approx-hint"
          className="mt-3 text-xs text-text-muted"
        >
          {t("confirmation.mapsApproxPinNotSet")}
        </p>
      ) : null}
    </div>
  );
}

export default function YourBookingPage() {
  const { token } = useParams<{ token: string }>();
  const { t, formatDate } = useTranslation();
  const isGuestLinkPage = useIsGuestLinkPage();
  const [result, setResult] = useState<YourBookingResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  // BNB-122: optional DPDP-explicit opt-in for post-checkout Book-Direct repeat pass (always unchecked by default)
  const [directPassPhone, setDirectPassPhone] = useState("");
  const [directPassEmail, setDirectPassEmail] = useState("");
  const [directPassConsent, setDirectPassConsent] = useState(false);
  const [directPassSubmitting, setDirectPassSubmitting] = useState(false);
  const [directPassSaved, setDirectPassSaved] = useState(false);
  const [directPassError, setDirectPassError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!token) {
      setResult({ kind: "invalid" });
      return () => {};
    }
    setResult(null);
    void fetchYourBooking(token).then((r) => {
      if (!cancelled) setResult(r);
    });
    return () => {
      cancelled = true;
    };
  }, [token, attempt]);

  const data = result?.kind === "ok" ? result.data : null;
  const chips = data?.otherRules ? parseStructuredHouseRules(data.otherRules.json) : [];
  useRegisterGuestStayMeta(
    data
      ? {
          hostBrandName: data.brand?.trim() || data.homeName?.trim() || null,
          hostPhone: data.supportPhone?.trim() || null,
        }
      : null,
  );

  return (
    <div className="min-h-screen bg-bg-page px-4 py-8">
      <SEO title={t("yourBooking.pageTitle")} robots="noindex, nofollow" />
      <div className="mx-auto max-w-lg space-y-4" data-testid="your-booking-page">
        {result === null ? (
          <div role="status" className="rounded-2xl border border-border-subtle bg-bg-surface p-8 text-center shadow-level1 flex flex-col items-center gap-3">
            <div className="h-7 w-7 rounded-full border-2 border-border-subtle border-t-brand-primary animate-spin" aria-hidden="true" />
            <p className="text-text-secondary text-sm">{t("yourBooking.loading")}</p>
          </div>
        ) : null}

        {result?.kind === "invalid" ? (
          <div data-testid="your-booking-invalid" role="alert" className="rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center">
            <h1 className="text-xl font-bold text-text-primary mb-2">{t("yourBooking.invalidTitle")}</h1>
            <p className="text-sm text-text-secondary">{t("yourBooking.invalidBody")}</p>
          </div>
        ) : null}

        {result?.kind === "error" ? (
          <div data-testid="your-booking-error" role="alert" className="rounded-2xl border border-border-subtle bg-bg-surface p-6 text-center">
            <h1 className="text-xl font-bold text-text-primary mb-2">{t("yourBooking.errorTitle")}</h1>
            <p className="text-sm text-text-secondary">{t("yourBooking.errorBody")}</p>
            <button
              type="button"
              data-testid="your-booking-retry"
              onClick={() => setAttempt((n) => n + 1)}
              className="mt-4 inline-flex min-h-[44px] items-center rounded-lg border border-border-subtle px-4 py-2 text-sm font-semibold text-brand"
            >
              {t("yourBooking.tryAgain")}
            </button>
          </div>
        ) : null}

        {data ? (
          <>
            <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1">
              <Stay data={data} t={t} formatDate={formatDate} />
            </div>

            {!data.isCancelled && token ? (
              <ListingMismatchClaimDialog
                canClaim={
                  data.canClaimListingMismatch ??
                  (data.status === "confirmed" || data.status === "checked_in")
                }
                hasExistingClaim={data.hasListingMismatchClaim}
                existingRebookingAssistUrl={data.rebookingAssistUrl}
                testIdPrefix="your-booking-mismatch"
                onSubmitClaim={(payload) => submitYourBookingMismatchClaim(token, payload)}
              />
            ) : null}

            <InStayPulsePrompt token={token ?? ""} />

            <Section id="receipt" title={data.receipt.title}>
              <dl className="text-sm">
                {data.receipt.rows.map((row) => (
                  <div key={row.label} className="flex justify-between gap-4 border-b border-border-subtle py-2 last:border-b-0">
                    <dt className="text-text-muted">{row.label}</dt>
                    <dd className={`text-right text-text-primary ${row.label === "Total" ? "font-bold" : "font-semibold"}`}>{row.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="text-xs text-text-muted mt-3">{data.receipt.note}</p>
              {token ? (
                <a
                  data-testid="your-booking-receipt-pdf"
                  href={yourBookingReceiptUrl(token)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-flex min-h-[44px] items-center text-sm font-semibold text-brand underline underline-offset-2 hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 rounded"
                >
                  {t("yourBooking.downloadReceiptPdf")}
                </a>
              ) : null}
            </Section>

            {data.houseRules ? (
              <Section id="house-rules" title={t("yourBooking.houseRules")}>
                <p className="text-xs text-text-muted mb-2">{data.agreementLine}</p>
                {data.houseRules.text ? (
                  <div className="whitespace-pre-wrap text-sm text-text-primary">{data.houseRules.text}</div>
                ) : null}
                {data.houseRules.pdfUrl ? (
                  <a href={data.houseRules.pdfUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm text-brand underline">
                    {t("yourBooking.viewFullHouseRules")}
                  </a>
                ) : null}
              </Section>
            ) : null}

            {chips.length > 0 ? (
              <Section id="other-rules" title={t("yourBooking.otherRules")}>
                <p className="text-xs text-text-muted mb-2">{data.agreementLine}</p>
                <ul className="flex flex-wrap gap-2">
                  {chips.map((chip) => (
                    <li key={chip.key} className="rounded-full border border-border-subtle px-3 py-1 text-sm text-text-primary">
                      {chip.label}
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}

            <Section id="cancellation" title={t("yourBooking.cancellationPolicy")}>
              <p className="text-xs text-text-muted mb-2">{data.agreementLine}</p>
              <p className="text-sm font-semibold text-text-primary">{data.cancellationPolicy.headline}</p>
              <p className="text-sm text-text-secondary mt-1">{data.cancellationPolicy.detail}</p>
            </Section>

            {!data.isCancelled && (
              <GuestGuidebook
                bookingRef={data.reference}
                token={token ?? null}
                guestHasDeliverablePhone={data.guestHasDeliverablePhone}
                marketingWhatsAppOptIn={data.marketingWhatsAppOptIn}
                isOtaBooking={data.isOtaBooking}
                hostBrandName={data.brand ?? data.homeName}
              />
            )}

            {!data.isCancelled && token && (
              <HostelSocialEventsCard token={token} />
            )}

            {!data.isCancelled && token && !data.directRebookConsentGranted && !(isGuestLinkPage && data.isOtaBooking !== true) && (
              <section
                data-testid="your-booking-direct-pass-card"
                className="rounded-2xl border border-border-subtle bg-bg-surface p-5 shadow-level1 space-y-3"
              >
                <div>
                  <h2 className="text-base font-semibold text-text-primary">
                    {data.isOtaBooking === true
                      ? "Share your contact details for stay updates"
                      : t("yourBooking.directPassTitle")}
                  </h2>
                  <p className="text-xs text-text-secondary mt-1">
                    {data.isOtaBooking === true
                      ? "Share your mobile number and optional email for mandatory guest registration and stay updates."
                      : t("yourBooking.directPassBody")}
                  </p>
                </div>

                {directPassSaved ? (
                  <p role="status" data-testid="your-booking-direct-pass-saved" className="text-xs font-medium text-emerald-700">
                    {t("yourBooking.directPassSaved")}
                  </p>
                ) : (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (directPassSubmitting) return;
                      const trimmedPhone = directPassPhone.trim();
                      if (!trimmedPhone) {
                        setDirectPassError(t("r5.yourBooking.personalMobileRequired"));
                        return;
                      }
                      setDirectPassSubmitting(true);
                      setDirectPassError(null);
                      const outcome = await submitYourBookingDirectPassOptIn(token, {
                        phone: trimmedPhone,
                        ...(directPassEmail.trim() ? { email: directPassEmail.trim() } : {}),
                        directRebookConsent: data.isOtaBooking === true ? false : directPassConsent,
                      });
                      setDirectPassSubmitting(false);
                      if (!outcome.ok) {
                        setDirectPassError(outcome.message ?? t("r5.yourBooking.contactSaveFailed"));
                        return;
                      }
                      setDirectPassSaved(true);
                    }}
                    className="space-y-2.5"
                  >
                    <div>
                      <label htmlFor="yb-direct-pass-phone" className="block text-xs font-medium text-text-primary mb-1">
                        {t("yourBooking.directPassPhoneLabel")}
                      </label>
                      <input
                        id="yb-direct-pass-phone"
                        data-testid="your-booking-direct-pass-phone"
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        value={directPassPhone}
                        onChange={(e) => {
                          setDirectPassPhone(e.target.value);
                          if (directPassError) setDirectPassError(null);
                        }}
                        placeholder="+91 98765 43210"
                        className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                      />
                    </div>
                    <div>
                      <label htmlFor="yb-direct-pass-email" className="block text-xs font-medium text-text-primary mb-1">
                        {t("yourBooking.directPassEmailLabel")}
                      </label>
                      <input
                        id="yb-direct-pass-email"
                        data-testid="your-booking-direct-pass-email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        value={directPassEmail}
                        onChange={(e) => {
                          setDirectPassEmail(e.target.value);
                          if (directPassError) setDirectPassError(null);
                        }}
                        placeholder={t("yourBooking.directPassEmailPlaceholder")}
                        className="w-full min-h-[44px] rounded-lg border border-border-subtle bg-bg-surface px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
                      />
                    </div>
                    {data.isOtaBooking !== true && (
                      <label
                        htmlFor="yb-direct-pass-consent"
                        className="flex items-start gap-2.5 min-h-[44px] py-1 cursor-pointer select-none"
                      >
                        <input
                          id="yb-direct-pass-consent"
                          data-testid="your-booking-direct-pass-consent"
                          type="checkbox"
                          checked={directPassConsent}
                          onChange={(e) => setDirectPassConsent(e.target.checked)}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-border-subtle text-brand-primary"
                        />
                        <span className="text-xs text-text-secondary leading-relaxed">
                          {t("yourBooking.directPassConsentLabel")}
                        </span>
                      </label>
                    )}
                    {directPassError && (
                      <p role="alert" data-testid="your-booking-direct-pass-error" className="text-xs text-red-700">
                        {directPassError}
                      </p>
                    )}
                    <DpdpFiduciaryNotice
                      hostName={data.brand ?? data.homeName}
                      includesIdRetention={false}
                      testId="your-booking-dpdp-notice"
                    />
                    <button
                      type="submit"
                      data-testid="your-booking-direct-pass-submit"
                      disabled={directPassSubmitting}
                      className="min-h-[44px] rounded-lg bg-brand-primary px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-60"
                    >
                      {directPassSubmitting ? "Saving…" : "Save preferences"}
                    </button>
                  </form>
                )}
              </section>
            )}

            {data.supportPhone ? (
              <p className="text-center text-sm text-text-secondary">
                {t("yourBooking.questionsCall")}{" "}
                <a href={`tel:${data.supportPhone.replace(/[^\d+]/g, "")}`} className="underline">
                  {data.supportPhone}
                </a>
              </p>
            ) : null}
          </>
        ) : null}

        <p className="pt-2 text-center text-xs text-text-muted">
          <PoweredByAtlasLink slug={getPoweredBySlug()} medium="your-booking" className="underline-offset-2 hover:underline" />
        </p>
      </div>
    </div>
  );
}
