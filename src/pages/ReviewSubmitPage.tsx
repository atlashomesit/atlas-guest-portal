import { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import SEO from "../components/SEO";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { sanitizeGuestImageUrl } from "../utils/guestImageUrl";
import { toSafeHttpsUrl } from "../utils/safeUrl";
import { buildHomeUnitPath, getPropertySlug } from "../utils/navigation";
import { messageFromApiResponse } from "../utils/serverErrorFromResponse";
import { getTenantBrandName } from "../tenant/displayBrand";
import { resolveReviewLinkParams } from "./reviewLinkParams";
import CustomReviewQuestions, { type CustomAnswer, type CustomQuestion } from "../components/CustomReviewQuestions";
import { useRegisterGuestStayMeta } from "@/contexts/GuestStayContext";
import { useTranslation } from "@/hooks/useTranslation";

interface ReviewEligibility {
  bookingId: number;
  guestName: string;
  propertyName: string;
  listingName: string;
  listingId: number;
  checkedOut: boolean;
  alreadyReviewed: boolean;
  checkoutDate: string;
  bookingSource?: string | null;
  sourceChannel?: string | null;
  otaPlatformLabel?: string | null;
  otaReviewUrl?: string | null;
  bookingMealPlan?: string | null;
  mealPlan?: string | null;
  questions?: CustomQuestion[];
}

interface ReviewFunnelConfig {
  hasGoogleReviewLink: boolean;
  googleReviewUrl?: string | null;
}

function StarButton({ value, selected, hovered, category, pressed, onHover, onClick }: {
  value: number; selected: boolean; hovered: boolean; category: string; pressed: boolean;
  onHover: (v: number) => void; onClick: (v: number) => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      aria-label={t("reviewSubmit.starAriaLabel", { category, value, max: 5 })}
      aria-pressed={pressed}
      onClick={() => onClick(value)}
      onMouseEnter={() => onHover(value)}
      onMouseLeave={() => onHover(0)}
      className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg text-4xl leading-none transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus:scale-110"
    >
      <span className={selected || hovered ? "text-amber-400" : "text-gray-300"}>★</span>
    </button>
  );
}

const RATING_LABEL_KEYS: Record<number, string> = {
  1: "reviewSubmit.ratingPoor",
  2: "reviewSubmit.ratingFair",
  3: "reviewSubmit.ratingGood",
  4: "reviewSubmit.ratingVeryGood",
  5: "reviewSubmit.ratingExcellent",
};

type SubKey = "cleanliness" | "value" | "checkin" | "communication";

const SUB_CATEGORY_ROWS: { key: SubKey; labelKey: string }[] = [
  { key: "cleanliness", labelKey: "reviewSubmit.subCleanliness" },
  { key: "value", labelKey: "reviewSubmit.subValue" },
  { key: "checkin", labelKey: "reviewSubmit.subCheckin" },
  { key: "communication", labelKey: "reviewSubmit.subCommunication" },
];

function SubcategoryStars({
  rowKey,
  label,
  value,
  hover,
  required = true,
  onHover,
  onPick,
}: {
  rowKey?: string;
  label: string;
  value: number;
  hover: number;
  required?: boolean;
  onHover: (v: number) => void;
  onPick: (v: number) => void;
}) {
  const { t } = useTranslation();
  const active = hover || value;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-text-primary">{label}{required ? " *" : ""}</p>
      <div
        className="flex flex-wrap items-center gap-1"
        role="group"
        aria-label={required ? t("reviewSubmit.requiredCategoryAria", { label }) : t("reviewSubmit.optionalCategoryAria", { label })}
        data-testid={rowKey ? `subrating-${rowKey}` : undefined}
      >
        {[1, 2, 3, 4, 5].map((v) => (
          <StarButton
            key={v}
            value={v}
            category={label}
            pressed={v === value}
            selected={v <= value}
            hovered={v <= hover}
            onHover={onHover}
            onClick={onPick}
          />
        ))}
      </div>
      <p className="text-xs mt-1.5" aria-live="polite">
        {value ? t("reviewSubmit.selectedRating", { value, max: 5 }) : t("reviewSubmit.noRatingSelected")}
      </p>
      {active > 0 && RATING_LABEL_KEYS[active] && <p className="text-xs font-semibold text-amber-600">{t(RATING_LABEL_KEYS[active])}</p>}
    </div>
  );
}

const emptySubRatings = (): Record<SubKey, number> => ({
  cleanliness: 0,
  value: 0,
  checkin: 0,
  communication: 0,
});

export default function ReviewSubmitPage() {
  const { t } = useTranslation();
  const brandName = getTenantBrandName();
  const { bookingId: rawBookingId } = useParams<{ bookingId: string }>();
  const [searchParams] = useSearchParams();
  // NOTIF-074: the access code may arrive in the query string or, if WhatsApp encoded the button suffix, inside the path tail.
  const { bookingId, token } = resolveReviewLinkParams(rawBookingId, searchParams.get("t"));
  const [missingCode, setMissingCode] = useState(false);

  const [eligibility, setEligibility] = useState<ReviewEligibility | null>(null);
  useRegisterGuestStayMeta(
    eligibility
      ? { hostBrandName: eligibility.propertyName?.trim() || eligibility.listingName?.trim() || null }
      : null,
  );
  const [funnelConfig, setFunnelConfig] = useState<ReviewFunnelConfig | null>(null);
  const [funnelLoaded, setFunnelLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [rating, setRating] = useState(0);
  const [hoveredRating, setHoveredRating] = useState(0);
  const [showDetailedForm, setShowDetailedForm] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [submitted, setSubmitted] = useState(false);
  const [copiedReviewText, setCopiedReviewText] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [subRatings, setSubRatings] = useState<Record<SubKey, number>>(emptySubRatings);
  const [subHover, setSubHover] = useState<Record<SubKey, number>>(emptySubRatings);
  /** TASK-1890: URLs from POST /api/reviews/upload-photo (max 3). */
  const [photoUrls, setPhotoUrls] = useState<string[]>([]);
  const [customAnswers, setCustomAnswers] = useState<Record<string, CustomAnswer>>({});
  const [conditionalQuestions, setConditionalQuestions] = useState<CustomQuestion[]>([]);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  // REV-139: tell the server the guest opened their own review link (stops the reminder). The server records it
  // only for the signed token in that link; send it once per page open and never show a failure.
  const clickSentRef = useRef(false);
  useEffect(() => {
    if (!bookingId || !token || clickSentRef.current) return;
    clickSentRef.current = true;
    try {
      fetch(buildApiUrl(`/api/public/reviews/invite-click/${bookingId}?t=${encodeURIComponent(token)}`), {
        method: "POST",
        headers: { Accept: "application/json", ...getApiHeaders() },
      }).catch(() => undefined);
    } catch {
      /* ignore: tracking must never affect the review form */
    }
  }, [bookingId, token]);

  useEffect(() => {
    if (!bookingId || !token) {
      // NOTIF-074: no dead end. Say what is missing and offer the ways that still work.
      setEligibility(null);
      setMissingCode(true);
      setError(t("reviewSubmit.missingCodeError"));
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    setMissingCode(false);
    setEligibility(null);
    const url = buildApiUrl(`/api/reviews/check/${bookingId}?t=${encodeURIComponent(token)}`);
    fetch(url, { headers: { Accept: "application/json", ...getApiHeaders() } })
      .then(async (res) => {
        if (res.status === 404) throw new Error(t("reviewSubmit.linkNotFoundError"));
        if (!res.ok) throw new Error(await messageFromApiResponse(res));
        return res.json() as Promise<ReviewEligibility>;
      })
      .then((data) => {
        if (!cancelled) setEligibility(data);
      })
      .catch((err: Error) => {
        if (cancelled) return;
        // TASK-2896: never surface raw server strings to the guest.
        console.error("Review form load failed:", err);
        setError(t("reviewSubmit.loadFormError"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bookingId, token, t]);

  useEffect(() => {
    if (!eligibility?.listingId) return;
    let cancelled = false;
    setFunnelLoaded(false);
    const funnelUrl = buildApiUrl("/api/public/review-funnel/" + eligibility.listingId);
    fetch(funnelUrl, { headers: { Accept: "application/json", ...getApiHeaders() } })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as ReviewFunnelConfig;
      })
      .then((cfg) => {
        if (!cancelled && cfg) {
          setFunnelConfig({
            hasGoogleReviewLink: Boolean(cfg.hasGoogleReviewLink ?? (cfg as any).HasGoogleReviewLink),
            googleReviewUrl: cfg.googleReviewUrl ?? (cfg as any).GoogleReviewUrl ?? null,
          });
        }
      })
      .catch((err: unknown) => {
        console.error("Review funnel config fetch failed:", err);
      })
      .finally(() => {
        if (!cancelled) setFunnelLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [eligibility?.listingId]);

  // REV-160 / REV-163: Evaluate conditional post-stay survey skip logic when star rating or booking eligibility changes.
  useEffect(() => {
    if (!eligibility || eligibility.alreadyReviewed || !eligibility.checkedOut) return;
    let cancelled = false;
    const mealPlan = eligibility.bookingMealPlan ?? eligibility.mealPlan ?? null;
    fetch(buildApiUrl("/api/public/reviews/survey-questions/evaluate"), {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...getApiHeaders() },
      body: JSON.stringify({
        selectedStars: rating > 0 ? rating : null,
        bookingMealPlan: mealPlan,
      }),
    })
      .then(async (res) => {
        if (!res.ok) return [];
        const data = (await res.json()) as Array<{
          id?: string;
          label?: string;
          questionType?: string;
        }>;
        return Array.isArray(data)
          ? data
              .filter((q) => Boolean(q?.id && q?.label))
              .map<CustomQuestion>((q) => ({
                id: String(q.id),
                type: q.questionType === "rating" ? "rating" : "text",
                text: String(q.label),
              }))
          : [];
      })
      .then((evaluated) => {
        if (!cancelled) setConditionalQuestions(evaluated);
      })
      .catch(() => {
        if (!cancelled) setConditionalQuestions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [eligibility, rating]);

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    e.target.value = "";
    if (!files?.length || !bookingId || !token) return;
    setPhotoError(null);
    setPhotoBusy(true);
    try {
      const additions: string[] = [];
      for (const file of Array.from(files)) {
        if (photoUrls.length + additions.length >= 3) break;
        if (file.size > 16 * 1024 * 1024) {
          setPhotoError(t("reviewSubmit.photoTooLarge", { name: file.name, sizeMb: (file.size / 1024 / 1024).toFixed(1), maxMb: 16 }));
          continue;
        }
        const fd = new FormData();
        fd.append("bookingId", String(bookingId));
        fd.append("bookingToken", token);
        fd.append("file", file);
        const res = await fetch(buildApiUrl("/api/reviews/upload-photo"), {
          method: "POST",
          headers: { Accept: "application/json", ...getApiHeaders() },
          body: fd,
        });
        if (!res.ok) {
          throw new Error(await messageFromApiResponse(res));
        }
        const data = (await res.json()) as { url?: string };
        if (data.url) additions.push(data.url);
      }
      if (additions.length > 0) {
        setPhotoUrls((prev) => [...prev, ...additions].slice(0, 3));
      }
    } catch (err: unknown) {
      console.error("Review photo upload failed:", err); // TASK-2896
      setPhotoError(t("reviewSubmit.photoUploadError"));
    } finally {
      setPhotoBusy(false);
    }
  };

  const bodyLen = body.trim().length;

  // REV-046 (founder ruling 2026-10-28): catch first, Google open to every guest. The host's Google review link
  // is offered to a 1-3 star guest too, before and after they submit. Only the order differs from 4-5 stars,
  // whose Google/OTA call to action opens immediately on 1 tap and stays on the thank-you screen. Never gate a low rating away from Google.
  const googleReviewUrl =
    funnelConfig?.hasGoogleReviewLink && funnelConfig.googleReviewUrl
      ? toSafeHttpsUrl(funnelConfig.googleReviewUrl)
      : null;
  const otaReviewUrl = toSafeHttpsUrl(eligibility?.otaReviewUrl);
  const otaPlatformLabel = eligibility?.otaPlatformLabel?.trim() || null;
  const isLowRating = rating >= 1 && rating <= 3;
  const isHighRating = rating >= 4;
  const hasInstantPublicShare = Boolean(otaReviewUrl || googleReviewUrl || otaPlatformLabel);
  const bodyTooShort = useMemo(() => !isHighRating && bodyLen > 0 && bodyLen < 20, [isHighRating, bodyLen]);

  const copyReviewTextToClipboard = async (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(clean);
        setCopiedReviewText(true);
      }
    } catch {
      // Clipboard API may be blocked in some browsers; manual fallback button stays visible.
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || submittingRef.current) return;
    if (rating === 0) { setSubmitError(t("reviewSubmit.selectStarError")); return; }
    if (!body.trim()) { setSubmitError(t("reviewSubmit.shareStayError")); return; }
    if (!isHighRating && bodyLen < 20) { setSubmitError(t("reviewSubmit.minCharsError", { min: 20 })); return; }
    if (bodyLen > 500) { setSubmitError(t("reviewSubmit.maxCharsError", { max: 500 })); return; }
    const anySubRated = SUB_CATEGORY_ROWS.some(({ key }) => subRatings[key] > 0);
    const allSubRated = SUB_CATEGORY_ROWS.every(({ key }) => subRatings[key] >= 1);
    if ((!isHighRating && !allSubRated) || (isHighRating && anySubRated && !allSubRated)) {
      setSubmitError(t("reviewSubmit.rateAllSubError"));
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);

    try {
      const url = buildApiUrl("/api/reviews");
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", ...getApiHeaders() },
        body: JSON.stringify({
          bookingId: Number(bookingId),
          rating,
          title: title.trim() || undefined,
          body: body.trim(),
          bookingToken: token,
          ...(allSubRated
            ? {
                ratings: {
                  cleanliness: subRatings.cleanliness,
                  value: subRatings.value,
                  checkin: subRatings.checkin,
                  communication: subRatings.communication,
                },
              }
            : {}),
          ...(photoUrls.length > 0 ? { photoUrls } : {}),
          ...(Object.keys(customAnswers).length > 0 ? { answers: Object.values(customAnswers) } : {}),
        }),
      });

      if (res.status === 409) throw new Error(t("reviewSubmit.alreadyReviewedError"));
      if (!res.ok) throw new Error(await messageFromApiResponse(res));

      // REV-147: On 4★/5★ submit, auto-copy review text so guest can paste on Google/OTA in 1 tap.
      // Never auto-copy or promote external links for < 4★ reviews.
      if (rating >= 4) {
        void copyReviewTextToClipboard(body);
      }
      setSubmitted(true);
    } catch (err: unknown) {
      console.error("Review submit failed:", err); // TASK-2896
      setSubmitError(t("reviewSubmit.submitFailedError"));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4 py-10 pb-28 sm:pb-16">
        <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-surface p-8 shadow-level1 flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-border-subtle border-t-brand-primary rounded-full animate-spin motion-reduce:animate-none" />
          <p className="text-sm text-text-secondary">{t("reviewSubmit.loading")}</p>
        </div>
      </div>
    );
  }

  if (error || !eligibility) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4 py-8 sm:py-12 pb-28 sm:pb-16">
        <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-surface p-6 sm:p-8 shadow-level1 text-center space-y-4">
          <div className="text-4xl" aria-hidden="true">🔍</div>
          <h1 className="text-xl font-bold text-text-primary break-words">{missingCode ? t("reviewSubmit.linkIncompleteTitle") : t("reviewSubmit.linkNotFoundTitle")}</h1>
          <p className="text-sm leading-relaxed text-text-secondary break-words">{error ?? t("reviewSubmit.linkNotFoundFallback")}</p>
          {missingCode && (
            <div className="rounded-xl border border-border-subtle bg-bg-subtle p-4 space-y-2 text-sm text-text-secondary text-left" data-testid="review-link-missing-code">
              <p className="font-medium text-text-primary">{t("reviewSubmit.stillLeaveReview")}</p>
              <ul className="list-disc pl-5 space-y-1.5 leading-relaxed">
                <li>{t("reviewSubmit.openFromEmail")}</li>
                <li>
                  {t("reviewSubmit.signInAndOpen")}{" "}
                  <Link to="/my-bookings" className="font-semibold text-brand-primary underline underline-offset-2">{t("reviewSubmit.myBookingsLink")}</Link>
                  , {t("reviewSubmit.whereStayHasReviewBtn")}
                </li>
              </ul>
            </div>
          )}
          <div className="pt-1">
            <Link
              to="/"
              data-testid="review-error-back-home"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-6 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] no-underline shadow-level1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2"
            >
              {t("reviewSubmit.returnHomepage")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!eligibility.checkedOut) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4 py-8 sm:py-12 pb-28 sm:pb-16">
        <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-surface p-6 sm:p-8 shadow-level1 text-center space-y-4">
          <div className="text-4xl" aria-hidden="true">🏠</div>
          <h1 className="text-xl font-bold text-text-primary break-words">{t("reviewSubmit.notCheckedOutTitle")}</h1>
          <p className="text-sm leading-relaxed text-text-secondary break-words">
            {t("reviewSubmit.notCheckedOutPrefix")} <strong>{eligibility.propertyName}</strong> {t("reviewSubmit.notCheckedOutSuffix", { date: eligibility.checkoutDate })}
          </p>
          <div className="pt-1">
            <Link
              to="/"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-6 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] no-underline shadow-level1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2"
            >
              {t("reviewSubmit.returnHomepage")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (eligibility.alreadyReviewed || submitted) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4 py-8 sm:py-12 pb-28 sm:pb-16">
        <div className="w-full max-w-md rounded-2xl border border-border-subtle bg-bg-surface p-6 sm:p-8 shadow-level1 text-center space-y-4">
          <div className="text-4xl">🙏</div>
          <h1 className="text-xl font-bold text-text-primary">
            {submitted ? t("reviewSubmit.thankYouTitle") : t("reviewSubmit.alreadySubmittedTitle")}
          </h1>
          <p className="text-sm text-text-secondary">
            {submitted
              ? isLowRating
                ? t("reviewSubmit.lowRatingThankYou")
                : t("reviewSubmit.highRatingThankYou", { property: eligibility.propertyName })
              : t("reviewSubmit.alreadySubmittedBody")}
          </p>
          {submitted && isLowRating && googleReviewUrl && (
            // REV-046: the same readable Google link the guest saw while rating. Not a promo card, not greyed out.
            <a
              href={googleReviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="review-success-google-link"
              className="inline-flex min-h-11 items-center justify-center text-base font-medium text-text-primary underline underline-offset-4"
            >
              {t("reviewSubmit.reviewOnGoogleLink")}
            </a>
          )}
          {submitted && rating >= 4 && (otaReviewUrl || googleReviewUrl) && (
            <div className="w-full text-left rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-sm space-y-3 mt-4" data-testid="review-success-amplify-card">
              <div className="flex items-center gap-2">
                <span className="text-xl" aria-hidden="true">⭐</span>
                <h2 className="text-base font-bold text-text-primary">
                  {otaReviewUrl
                    ? t("reviewSubmit.shareOnPlatformTitle", { platform: eligibility.otaPlatformLabel || t("reviewSubmit.yourBookingSite") })
                    : t("reviewSubmit.shareOnGoogleMapsTitle")}
                </h2>
              </div>
              <p className="text-sm text-text-secondary leading-relaxed">
                {otaReviewUrl
                  ? t("reviewSubmit.shareOnOtaBody", { property: eligibility.propertyName, platform: eligibility.otaPlatformLabel || "Airbnb / Booking.com" })
                  : t("reviewSubmit.shareOnGoogleBody", { property: eligibility.propertyName, seconds: 10 })}
              </p>
              {body.trim() && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-amber-200 bg-white/80 px-3 py-2.5">
                  <span className="text-xs font-medium text-emerald-700" data-testid="review-copied-badge">
                    {copiedReviewText ? t("reviewSubmit.reviewCopiedBadge") : t("reviewSubmit.copyReviewHint")}
                  </span>
                  <button
                    type="button"
                    data-testid="review-copy-text-btn"
                    onClick={() => void copyReviewTextToClipboard(body)}
                    className="w-full sm:w-auto shrink-0 min-h-[44px] rounded-lg border border-amber-300 bg-amber-100 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-200 transition-colors"
                  >
                    {copiedReviewText ? t("reviewSubmit.copiedBtn") : t("reviewSubmit.copyReviewBtn")}
                  </button>
                </div>
              )}
              <div className="pt-1 space-y-2">
                {otaReviewUrl && (
                  <a
                    href={otaReviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="review-success-ota-cta"
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 transition-colors shadow-sm w-full"
                  >
                    <span className="text-amber-300">★</span>
                    <span>{t("reviewSubmit.shareOnOtaCta", { platform: eligibility.otaPlatformLabel || "Airbnb / Booking.com", seconds: 5 })}</span>
                  </a>
                )}
                {googleReviewUrl && (
                  <a
                    href={googleReviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="review-success-google-cta"
                    className={
                      otaReviewUrl
                        ? "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-blue-600 bg-white px-5 py-3 text-sm font-semibold text-blue-700 hover:bg-blue-50 transition-colors w-full"
                        : "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 transition-colors shadow-sm w-full"
                    }
                  >
                    <span className={otaReviewUrl ? "text-amber-500" : "text-amber-300"}>★</span>
                    <span>{t("reviewSubmit.postOnGoogleCta", { seconds: 5 })}</span>
                  </a>
                )}
              </div>
            </div>
          )}
          <div className="flex flex-col items-center justify-center gap-3 mt-4">
            <Link
              to={buildHomeUnitPath(getPropertySlug({ property_name: eligibility.propertyName }), eligibility.listingId)}
              data-testid="review-success-book-again"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl bg-brand-primary px-5 py-3 text-sm font-semibold text-white hover:bg-brand-primary/90 transition-colors"
            >
              {t("reviewSubmit.bookAgainCta", { property: eligibility.propertyName })}
            </Link>
            {submitted && (
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`I just stayed at ${eligibility.propertyName} and loved it! Book directly here (no OTA fees): ${typeof window !== 'undefined' ? window.location.origin : ''}${buildHomeUnitPath(getPropertySlug({ property_name: eligibility.propertyName }), eligibility.listingId)}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="review-success-wa-share"
                className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-xl border border-brand-primary px-5 py-3 text-sm font-semibold text-brand-primary hover:bg-brand-primary/5 transition-colors"
              >
                {t("reviewSubmit.shareWithFriendsCta", { property: eligibility.propertyName })}
              </a>
            )}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-3 flex-wrap">
              <Link
                to={buildHomeUnitPath(getPropertySlug({ property_name: eligibility.propertyName }), eligibility.listingId)}
                data-testid="review-success-view-property"
                className="inline-flex min-h-[44px] items-center justify-center px-3 text-sm font-medium text-brand-primary underline underline-offset-2"
              >
                {t("reviewSubmit.viewProperty")}
              </Link>
              <span className="hidden sm:inline text-text-muted text-sm" aria-hidden>
                ·
              </span>
              <Link to="/" className="inline-flex min-h-[44px] items-center justify-center px-3 text-sm text-brand-primary underline underline-offset-2">
                {t("reviewSubmit.returnHomepage")}
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const activeRating = hoveredRating || rating;
  const showInstantShareCard = isHighRating && hasInstantPublicShare;
  const showDetailedFields =
    isLowRating ||
    (isHighRating && (!hasInstantPublicShare || showDetailedForm)) ||
    (rating === 0 && funnelLoaded && !hasInstantPublicShare);

  return (
    <>
      <SEO
        title={t("reviewSubmit.seoTitle", { property: eligibility.propertyName })}
        description={t("reviewSubmit.seoDesc", { property: eligibility.propertyName })}
      />
      <div className="max-w-lg mx-auto px-4 sm:px-6 pt-6 sm:pt-10 pb-28 sm:pb-16 space-y-6 overflow-x-hidden">

        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-text-primary">{t("reviewSubmit.howWasStay")}</h1>
          <p className="text-sm text-text-secondary">
            {eligibility.guestName
              ? t("reviewSubmit.shareWithGuestName", { name: eligibility.guestName.split(" ")[0] })
              : t("reviewSubmit.sharePrompt")}{" "}
            <strong>{eligibility.propertyName}</strong>.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">

          {/* Step 1: 1-tap Overall Star Rating */}
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3">
            <p className="text-sm font-medium text-text-primary">{t("reviewSubmit.overallRating")} *</p>
            <div className="flex flex-wrap items-center gap-1" role="group" aria-label={t("reviewSubmit.overallRatingRequired")} data-testid="overall-rating-stars">
              {[1, 2, 3, 4, 5].map((v) => (
                <StarButton
                  key={v} value={v}
                  category={t("reviewSubmit.overallRating")}
                  pressed={v === rating}
                  selected={v <= rating}
                  hovered={v <= hoveredRating}
                  onHover={setHoveredRating}
                  onClick={setRating}
                />
              ))}
            </div>
            <p className="text-xs mt-1.5" aria-live="polite">
              {rating ? t("reviewSubmit.selectedRating", { value: rating, max: 5 }) : t("reviewSubmit.noRatingSelected")}
            </p>
            {activeRating > 0 && RATING_LABEL_KEYS[activeRating] && (
              <p className="text-sm font-semibold text-amber-600">{t(RATING_LABEL_KEYS[activeRating])}</p>
            )}
            {rating === 0 && hasInstantPublicShare && (
              <p className="text-xs text-text-secondary" data-testid="review-tap-star-hint">
                {t("reviewSubmit.tapStarHint", { seconds: 10 })}
              </p>
            )}
            {isLowRating && googleReviewUrl && (
              // REV-046: visible the moment a 1-3 star rating is chosen, before anything is submitted.
              // Readable text, in the open: not greyed out, not behind a toggle, not behind sending.
              <a
                href={googleReviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="review-low-google-link"
                className="inline-flex min-h-[44px] items-center text-base font-medium text-text-primary underline underline-offset-4 whitespace-normal break-words"
              >
                {t("reviewSubmit.reviewOnGoogleLink")}
              </a>
            )}
          </div>

          {/* Happy Path (4★-5★): Immediate 1-tap public share card — ZERO mandatory wall */}
          {showInstantShareCard && (
            <div
              className="w-full rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-sm space-y-3"
              data-testid="review-instant-share-card"
            >
              <div className="flex items-start gap-2">
                <span className="text-xl leading-none mt-0.5 shrink-0" aria-hidden="true">⭐</span>
                <div className="space-y-1 min-w-0">
                  <h2 className="text-base font-bold text-text-primary break-words">
                    {t("reviewSubmit.instantShareHeading", { property: eligibility.propertyName })}
                  </h2>
                  <p className="text-sm text-text-secondary leading-relaxed">
                    {t("reviewSubmit.instantShareSubtitle")}
                  </p>
                </div>
              </div>

              {!otaReviewUrl && otaPlatformLabel && (
                <p
                  className="rounded-xl border border-amber-200/80 bg-white/80 px-3.5 py-2.5 text-xs text-text-primary leading-relaxed"
                  data-testid="review-instant-ota-tip"
                >
                  {t("reviewSubmit.instantOtaTip", { platform: otaPlatformLabel, stars: 5 })}
                </p>
              )}

              <div className="pt-1 space-y-2.5">
                {otaReviewUrl && (
                  <a
                    href={otaReviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="review-instant-ota-cta"
                    className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-center text-sm font-semibold text-white hover:bg-blue-700 transition-colors shadow-sm whitespace-normal break-words"
                  >
                    <span className="text-amber-300 shrink-0" aria-hidden="true">★</span>
                    <span>{t("reviewSubmit.instantOtaCta", { platform: otaPlatformLabel || t("reviewSubmit.yourBookingSite"), seconds: 10 })}</span>
                  </a>
                )}
                {googleReviewUrl && (
                  <a
                    href={googleReviewUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="review-instant-google-cta"
                    className={
                      otaReviewUrl
                        ? "inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-blue-600 bg-white px-5 py-3 text-center text-sm font-semibold text-blue-700 hover:bg-blue-50 transition-colors whitespace-normal break-words"
                        : "inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-center text-sm font-semibold text-white hover:bg-blue-700 transition-colors shadow-sm whitespace-normal break-words"
                    }
                  >
                    <span className={otaReviewUrl ? "text-amber-500 shrink-0" : "text-amber-300 shrink-0"} aria-hidden="true">★</span>
                    <span>
                      {otaReviewUrl
                        ? t("reviewSubmit.instantAlsoGoogleCta", { seconds: 10 })
                        : t("reviewSubmit.instantGoogleCta", { seconds: 10 })}
                    </span>
                  </a>
                )}
              </div>
            </div>
          )}

          {/* Optional detailed notes toggle for happy 4★-5★ guests */}
          {showInstantShareCard && (
            <button
              type="button"
              data-testid="review-detailed-notes-toggle"
              aria-expanded={showDetailedForm}
              onClick={() => setShowDetailedForm((prev) => !prev)}
              className="flex w-full min-h-[44px] items-center justify-between gap-3 rounded-xl border border-border-subtle bg-bg-surface px-4 py-3 text-left text-sm font-medium text-text-secondary hover:bg-bg-muted transition-colors whitespace-normal break-words"
            >
              <span>{t("reviewSubmit.detailedNotesToggle")}</span>
              <span aria-hidden="true" className="shrink-0 text-base leading-none">{showDetailedForm ? "▴" : "▾"}</span>
            </button>
          )}

          {/* Low-rating (1★-3★) private host recovery header */}
          {isLowRating && (
            <div
              className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 space-y-1"
              data-testid="review-private-recovery-banner"
            >
              <h2 className="text-sm font-bold text-text-primary">
                {t("reviewSubmit.privateRecoveryTitle")}
              </h2>
              <p className="text-xs text-text-secondary leading-relaxed">
                {t("reviewSubmit.privateRecoveryBody")}
              </p>
            </div>
          )}

          {showDetailedFields && (
            <>
              <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-5">
                <p className="text-sm font-medium text-text-primary">
                  {isHighRating ? t("reviewSubmit.rateSpecificAspectsOptional") : t("reviewSubmit.rateSpecificAspects")}
                </p>
                <div className="space-y-5 divide-y divide-border-subtle">
                  {SUB_CATEGORY_ROWS.map(({ key, labelKey }) => (
                    <div key={key} className="pt-5 first:pt-0">
                      <SubcategoryStars
                        rowKey={key}
                        label={t(labelKey)}
                        value={subRatings[key]}
                        hover={subHover[key]}
                        required={!isHighRating}
                        onHover={(v) => setSubHover((h) => ({ ...h, [key]: v }))}
                        onPick={(v) => setSubRatings((s) => ({ ...s, [key]: v }))}
                      />
                    </div>
                  ))}
                </div>
              </div>

              {/* Title */}
              <div className="space-y-1.5">
                <label htmlFor="review-title" className="text-sm font-medium text-text-primary">
                  {t("reviewSubmit.headlineLabel")} <span className="text-text-muted font-normal">{t("reviewSubmit.optionalParen")}</span>
                </label>
                <input
                  id="review-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={t("reviewSubmit.headlinePlaceholder")}
                  maxLength={100}
                  className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-4 py-2.5 text-base text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
                />
              </div>

              {/* Body */}
              <div className="space-y-1.5">
                <label htmlFor="review-body" className="text-sm font-medium text-text-primary">
                  {t("reviewSubmit.yourExperienceLabel")} <span className="text-support-error">*</span>
                </label>
                <textarea
                  id="review-body"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder={t("reviewSubmit.experiencePlaceholder")}
                  rows={5}
                  maxLength={500}
                  required
                  aria-invalid={bodyTooShort || bodyLen > 500}
                  className={`w-full rounded-xl border bg-bg-surface px-4 py-2.5 text-base text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary resize-none ${bodyTooShort ? "border-support-error" : "border-border-subtle"}`}
                />
                <p className="text-xs text-text-muted">
                  {isHighRating
                    ? t("reviewSubmit.charCounterOptional", { total: body.length, max: 500 })
                    : t("reviewSubmit.charCounter", { len: bodyLen, min: 20, total: body.length, max: 500 })}
                </p>
                {bodyTooShort ? (
                  <p className="text-xs text-support-error" role="alert">
                    {t("reviewSubmit.minCharsError", { min: 20 })}
                  </p>
                ) : null}
              </div>

              <CustomReviewQuestions
                questions={[
                  ...(eligibility?.questions ?? []),
                  ...conditionalQuestions.filter(
                    (cq) => !(eligibility?.questions ?? []).some((eq) => eq.id === cq.id),
                  ),
                ]}
                answers={customAnswers}
                onChange={setCustomAnswers}
              />

              <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3">
                <p className="text-sm font-medium text-text-primary">{t("reviewSubmit.photosLabel")} <span className="text-text-muted font-normal">{t("reviewSubmit.photosOptionalMax", { max: 3 })}</span></p>
                {/* TASK-2072: 16 MB photo upload limit */}
                <p className="text-xs text-text-secondary">{t("reviewSubmit.photosHelp", { formats: "JPEG, PNG, WebP, or GIF", maxMb: 16 })}</p>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  disabled={photoBusy || photoUrls.length >= 3}
                  data-testid="review-photo-input"
                  onChange={handlePhotoPick}
                  className="block min-h-[44px] w-full text-sm text-text-secondary file:mr-3 file:min-h-[44px] file:rounded-lg file:border-0 file:bg-brand-primary file:px-4 file:py-2 file:text-sm file:font-medium file:text-white disabled:opacity-50"
                />
                {photoBusy && <p className="text-xs text-text-muted">{t("reviewSubmit.uploading")}</p>}
                {photoError && <p role="alert" className="text-xs text-support-error">{photoError}</p>}
                {photoUrls.length > 0 && (
                  <div className="flex gap-2 flex-wrap">
                    {photoUrls.map((u, idx) => {
                      const safe = sanitizeGuestImageUrl(u);
                      return (
                        <div key={`${u}-${idx}`} className="relative w-20 h-20 rounded-lg overflow-hidden border border-border-subtle bg-bg-muted shrink-0">
                          {safe ? (
                            <img src={safe} alt={t("reviewSubmit.photoAlt")} className="w-full h-full object-cover" loading="lazy" decoding="async" />
                          ) : null}
                          <button
                            type="button"
                            aria-label={t("reviewSubmit.removePhotoAria")}
                            className="absolute top-0 right-0 inline-flex min-h-[44px] min-w-[44px] items-start justify-end p-1"
                            onClick={() => setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))}
                          >
                            <span
                              className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-black/75 text-xs font-bold text-white shadow-sm hover:bg-black/90"
                              aria-hidden="true"
                            >
                              ×
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {submitError && (
                <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
                  {submitError}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                aria-busy={submitting}
                className="w-full min-h-[44px] rounded-xl bg-brand-primary hover:bg-brand-primary/90 text-white font-semibold py-3 text-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                {submitting && (
                  // TASK-837: inline spinner reassures guests on slow connections
                  // that the submission is in-flight (prevents double-taps).
                  <svg
                    className="animate-spin h-4 w-4 text-white"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z"
                    />
                  </svg>
                )}
                <span>{submitting ? t("reviewSubmit.submitting") : t("reviewSubmit.submitBtn")}</span>
              </button>
            </>
          )}
        </form>

        <div className="text-center pt-2">
          <Link
            to="/"
            className="inline-flex min-h-[44px] items-center justify-center px-3 text-sm font-medium text-text-muted underline underline-offset-2 hover:text-text-primary"
          >
            ← {t("reviewSubmit.backToBrand", { brand: brandName })}
          </Link>
        </div>
      </div>
    </>
  );
}
