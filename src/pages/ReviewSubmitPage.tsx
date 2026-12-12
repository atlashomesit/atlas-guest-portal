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
  return (
    <button
      type="button"
      aria-label={`${category}: ${value} of 5 stars`}
      aria-pressed={pressed}
      onClick={() => onClick(value)}
      onMouseEnter={() => onHover(value)}
      onMouseLeave={() => onHover(0)}
      className="text-4xl transition-transform hover:scale-110 focus:outline-none focus:scale-110"
    >
      <span className={selected || hovered ? "text-amber-400" : "text-gray-300"}>★</span>
    </button>
  );
}

const ratingLabels: Record<number, string> = {
  1: "Poor",
  2: "Fair",
  3: "Good",
  4: "Very Good",
  5: "Excellent",
};

type SubKey = "cleanliness" | "value" | "checkin" | "communication";

const SUB_CATEGORY_ROWS: { key: SubKey; label: string }[] = [
  { key: "cleanliness", label: "Cleanliness" },
  { key: "value", label: "Value" },
  { key: "checkin", label: "Check-in" },
  { key: "communication", label: "Host communication" },
];

function SubcategoryStars({
  rowKey,
  label,
  value,
  hover,
  onHover,
  onPick,
}: {
  rowKey?: string;
  label: string;
  value: number;
  hover: number;
  onHover: (v: number) => void;
  onPick: (v: number) => void;
}) {
  const active = hover || value;
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-text-primary">{label} *</p>
      <div className="flex gap-1" role="group" aria-label={`${label} (required)`} data-testid={rowKey ? `subrating-${rowKey}` : undefined}>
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
      <p className="text-xs mt-1.5" aria-live="polite">{value ? `Selected: ${value} of 5` : "No rating selected"}</p>
      {active > 0 && <p className="text-xs font-semibold text-amber-600">{ratingLabels[active]}</p>}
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
  const brandName = getTenantBrandName();
  const { bookingId: rawBookingId } = useParams<{ bookingId: string }>();
  const [searchParams] = useSearchParams();
  // NOTIF-074: the access code may arrive in the query string or, if WhatsApp encoded the button suffix, inside the path tail.
  const { bookingId, token } = resolveReviewLinkParams(rawBookingId, searchParams.get("t"));
  const [missingCode, setMissingCode] = useState(false);

  const [eligibility, setEligibility] = useState<ReviewEligibility | null>(null);
  const [funnelConfig, setFunnelConfig] = useState<ReviewFunnelConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [rating, setRating] = useState(0);
  const [hoveredRating, setHoveredRating] = useState(0);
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
      setError("This review link is missing its access code, so we cannot open your review form from it.");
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
        if (res.status === 404) throw new Error("Review link not found. Please use the link from your message.");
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
        setError("We couldn't load your review form. Please use the link from your check-out message again, or try later.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [bookingId, token]);

  useEffect(() => {
    if (!eligibility?.listingId) return;
    const funnelUrl = buildApiUrl("/api/public/review-funnel/" + eligibility.listingId);
    fetch(funnelUrl, { headers: { Accept: "application/json", ...getApiHeaders() } })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as ReviewFunnelConfig;
      })
      .then((cfg) => {
        if (cfg) {
          setFunnelConfig({
            hasGoogleReviewLink: Boolean(cfg.hasGoogleReviewLink ?? (cfg as any).HasGoogleReviewLink),
            googleReviewUrl: cfg.googleReviewUrl ?? (cfg as any).GoogleReviewUrl ?? null,
          });
        }
      })
      .catch((err: unknown) => {
        console.error("Review funnel config fetch failed:", err);
      });
  }, [eligibility?.listingId]);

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
          setPhotoError(`"${file.name}" is too large (${(file.size / 1024 / 1024).toFixed(1)} MB). Please use a photo under 16 MB.`);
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
      setPhotoError("That photo couldn't be uploaded. Please try a different image.");
    } finally {
      setPhotoBusy(false);
    }
  };

  const bodyLen = body.trim().length;
  const bodyTooShort = useMemo(() => bodyLen > 0 && bodyLen < 20, [bodyLen]);

  // REV-046 (founder ruling 2026-10-28): catch first, Google open to every guest. The host's Google review link
  // is offered to a 1-3 star guest too, before and after they submit. Only the order differs from 4-5 stars,
  // whose Google call to action stays the big card on the thank-you screen. Never gate a low rating away from Google.
  const googleReviewUrl =
    funnelConfig?.hasGoogleReviewLink && funnelConfig.googleReviewUrl
      ? toSafeHttpsUrl(funnelConfig.googleReviewUrl)
      : null;
  const otaReviewUrl = toSafeHttpsUrl(eligibility?.otaReviewUrl);
  const isLowRating = rating >= 1 && rating <= 3;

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
    if (rating === 0) { setSubmitError("Please select a star rating."); return; }
    if (!body.trim()) { setSubmitError("Please share a bit about your stay."); return; }
    if (bodyLen < 20) { setSubmitError("Please write at least 20 characters."); return; }
    if (bodyLen > 500) { setSubmitError("Review text must be 500 characters or fewer."); return; }
    if (SUB_CATEGORY_ROWS.some(({ key }) => subRatings[key] < 1)) {
      setSubmitError("Please rate cleanliness, value, check-in, and host communication.");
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
          ratings: {
            cleanliness: subRatings.cleanliness,
            value: subRatings.value,
            checkin: subRatings.checkin,
            communication: subRatings.communication,
          },
          ...(photoUrls.length > 0 ? { photoUrls } : {}),
          ...(Object.keys(customAnswers).length > 0 ? { answers: Object.values(customAnswers) } : {}),
        }),
      });

      if (res.status === 409) throw new Error("You have already submitted a review for this stay.");
      if (!res.ok) throw new Error(await messageFromApiResponse(res));

      // REV-147: On 4★/5★ submit, auto-copy review text so guest can paste on Google/OTA in 1 tap.
      // Never auto-copy or promote external links for < 4★ reviews.
      if (rating >= 4) {
        void copyReviewTextToClipboard(body);
      }
      setSubmitted(true);
    } catch (err: unknown) {
      console.error("Review submit failed:", err); // TASK-2896
      setSubmitError("We couldn't submit your review just now. Please try again in a moment.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-border-subtle border-t-brand-primary rounded-full animate-spin" />
          <p className="text-sm text-text-secondary">Loading&hellip;</p>
        </div>
      </div>
    );
  }

  if (error || !eligibility) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="max-w-md text-center space-y-4">
          <div className="text-4xl">🔍</div>
          <h1 className="text-xl font-bold text-text-primary">{missingCode ? "This review link is incomplete" : "Link not found"}</h1>
          <p className="text-sm text-text-secondary">{error ?? "We could not find this review link."}</p>
          {missingCode && (
            <div className="space-y-2 text-sm text-text-secondary" data-testid="review-link-missing-code">
              <p>You can still leave your review:</p>
              <ul className="space-y-1">
                <li>open the review link in your check-out email, or</li>
                <li>
                  sign in and open{" "}
                  <Link to="/my-bookings" className="text-brand-primary underline underline-offset-2">My bookings</Link>
                  , where your stay has a Review button.
                </li>
              </ul>
            </div>
          )}
          <Link to="/" className="inline-block mt-2 text-sm text-brand-primary underline underline-offset-2">Return to homepage</Link>
        </div>
      </div>
    );
  }

  if (!eligibility.checkedOut) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="max-w-md text-center space-y-4">
          <div className="text-4xl">🏠</div>
          <h1 className="text-xl font-bold text-text-primary">Not checked out yet</h1>
          <p className="text-sm text-text-secondary">
            You can leave a review after your stay at <strong>{eligibility.propertyName}</strong> ends on {eligibility.checkoutDate}.
          </p>
          <Link to="/" className="inline-block mt-2 text-sm text-brand-primary underline underline-offset-2">Return to homepage</Link>
        </div>
      </div>
    );
  }

  if (eligibility.alreadyReviewed || submitted) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center px-4">
        <div className="max-w-md text-center space-y-4">
          <div className="text-4xl">🙏</div>
          <h1 className="text-xl font-bold text-text-primary">
            {submitted ? "Thank you for your review!" : "Review already submitted"}
          </h1>
          <p className="text-sm text-text-secondary">
            {submitted
              ? isLowRating
                ? "Sorry your stay wasn't perfect. The owner has your feedback and will contact you."
                : `Your feedback about ${eligibility.propertyName} means a lot. We hope to welcome you back soon!`
              : "You have already submitted a review for this stay. Thank you!"}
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
              Prefer to post publicly? Review us on Google
            </a>
          )}
          {submitted && rating >= 4 && (otaReviewUrl || googleReviewUrl) && (
            <div className="w-full text-left rounded-2xl border border-amber-200 bg-amber-50/70 p-5 shadow-sm space-y-3 mt-4" data-testid="review-success-amplify-card">
              <div className="flex items-center gap-2">
                <span className="text-xl" aria-hidden="true">⭐</span>
                <h2 className="text-base font-bold text-text-primary">
                  {otaReviewUrl
                    ? `Share your experience on ${eligibility.otaPlatformLabel || "your booking site"}!`
                    : "Share your experience on Google Maps!"}
                </h2>
              </div>
              <p className="text-sm text-text-secondary leading-relaxed">
                {otaReviewUrl
                  ? `Your review helps fellow travelers discover ${eligibility.propertyName}. Paste your review on ${eligibility.otaPlatformLabel || "Airbnb / Booking.com"} in one tap.`
                  : `Your review helps fellow travelers discover ${eligibility.propertyName}. Would you take 10 seconds to share your review on Google?`}
              </p>
              {body.trim() && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-200 bg-white/80 px-3 py-2">
                  <span className="text-xs font-medium text-emerald-700" data-testid="review-copied-badge">
                    {copiedReviewText ? "✓ Review text copied — just paste and submit!" : "Copy your review to paste in one tap"}
                  </span>
                  <button
                    type="button"
                    data-testid="review-copy-text-btn"
                    onClick={() => void copyReviewTextToClipboard(body)}
                    className="shrink-0 rounded-lg border border-amber-300 bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-200 transition-colors"
                  >
                    {copiedReviewText ? "Copied" : "Copy review text"}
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
                    <span>Share on {eligibility.otaPlatformLabel || "Airbnb / Booking.com"} (takes 5 sec)</span>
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
                    <span>Post on Google Reviews (takes 5 sec)</span>
                  </a>
                )}
              </div>
            </div>
          )}
          <div className="flex flex-col items-center justify-center gap-3 mt-4">
            <Link
              to={buildHomeUnitPath(getPropertySlug({ property_name: eligibility.propertyName }), eligibility.listingId)}
              data-testid="review-success-book-again"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand-primary px-5 py-3 text-sm font-semibold text-white hover:bg-brand-primary/90 transition-colors"
            >
              Book {eligibility.propertyName} again
            </Link>
            {submitted && (
              <a
                href={`https://wa.me/?text=${encodeURIComponent(`I just stayed at ${eligibility.propertyName} and loved it! Book directly here (no OTA fees): ${typeof window !== 'undefined' ? window.location.origin : ''}${buildHomeUnitPath(getPropertySlug({ property_name: eligibility.propertyName }), eligibility.listingId)}`)}`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="review-success-wa-share"
                className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-brand-primary px-5 py-3 text-sm font-semibold text-brand-primary hover:bg-brand-primary/5 transition-colors"
              >
                Share {eligibility.propertyName} with friends
              </a>
            )}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 flex-wrap">
              <Link
                to={buildHomeUnitPath(getPropertySlug({ property_name: eligibility.propertyName }), eligibility.listingId)}
                data-testid="review-success-view-property"
                className="inline-block text-sm font-medium text-brand-primary underline underline-offset-2"
              >
                View property
              </Link>
              <span className="hidden sm:inline text-text-muted text-sm" aria-hidden>
                ·
              </span>
              <Link to="/" className="inline-block text-sm text-brand-primary underline underline-offset-2">
                Return to homepage
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const activeRating = hoveredRating || rating;

  return (
    <>
      <SEO
        title={`Leave a review — ${eligibility.propertyName}`}
        description={`Share your experience staying at ${eligibility.propertyName}.`}
      />
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-10 space-y-6">

        <div className="space-y-1">
          <h1 className="text-2xl font-bold text-text-primary">How was your stay?</h1>
          <p className="text-sm text-text-secondary">
            {eligibility.guestName ? `Hi ${eligibility.guestName.split(" ")[0]}, share` : "Share"} your experience at <strong>{eligibility.propertyName}</strong>.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">

          {/* Star rating */}
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3">
            <p className="text-sm font-medium text-text-primary">Overall rating *</p>
            <div className="flex gap-1" role="group" aria-label="Overall rating (required)" data-testid="overall-rating-stars">
              {[1, 2, 3, 4, 5].map((v) => (
                <StarButton
                  key={v} value={v}
                  category="Overall rating"
                  pressed={v === rating}
                  selected={v <= rating}
                  hovered={v <= hoveredRating}
                  onHover={setHoveredRating}
                  onClick={setRating}
                />
              ))}
            </div>
            <p className="text-xs mt-1.5" aria-live="polite">{rating ? `Selected: ${rating} of 5` : "No rating selected"}</p>
            {activeRating > 0 && (
              <p className="text-sm font-semibold text-amber-600">{ratingLabels[activeRating]}</p>
            )}
            {isLowRating && googleReviewUrl && (
              // REV-046: visible the moment a 1-3 star rating is chosen, before anything is submitted.
              // Readable text, in the open: not greyed out, not behind a toggle, not behind sending.
              <a
                href={googleReviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="review-low-google-link"
                className="inline-flex min-h-11 items-center text-base font-medium text-text-primary underline underline-offset-4"
              >
                Prefer to post publicly? Review us on Google
              </a>
            )}
          </div>

          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-5">
            <p className="text-sm font-medium text-text-primary">Rate specific aspects</p>
            <div className="space-y-5 divide-y divide-border-subtle">
              {SUB_CATEGORY_ROWS.map(({ key, label }) => (
                <div key={key} className="pt-5 first:pt-0">
                  <SubcategoryStars
                    rowKey={key}
                    label={label}
                    value={subRatings[key]}
                    hover={subHover[key]}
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
              Headline <span className="text-text-muted font-normal">(optional)</span>
            </label>
            <input
              id="review-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="A few words to sum it up"
              maxLength={100}
              className="w-full rounded-xl border border-border-subtle bg-bg-surface px-4 py-2.5 text-base text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
            />
          </div>

          {/* Body */}
          <div className="space-y-1.5">
            <label htmlFor="review-body" className="text-sm font-medium text-text-primary">
              Your experience <span className="text-support-error">*</span>
            </label>
            <textarea
              id="review-body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Tell us about the property, cleanliness, host responsiveness, check-in experience…"
              rows={5}
              maxLength={500}
              required
              aria-invalid={bodyTooShort || bodyLen > 500}
              className={`w-full rounded-xl border bg-bg-surface px-4 py-2.5 text-base text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary resize-none ${bodyTooShort ? "border-support-error" : "border-border-subtle"}`}
            />
            <p className="text-xs text-text-muted">
              {bodyLen}/20 minimum · {body.length}/500 maximum
            </p>
            {bodyTooShort ? (
              <p className="text-xs text-support-error" role="alert">
                Please write at least 20 characters.
              </p>
            ) : null}
          </div>

          <CustomReviewQuestions questions={eligibility?.questions ?? []} answers={customAnswers} onChange={setCustomAnswers} />

          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3">
            <p className="text-sm font-medium text-text-primary">Photos <span className="text-text-muted font-normal">(optional, max 3)</span></p>
            {/* TASK-2072: 16 MB photo upload limit */}
            <p className="text-xs text-text-secondary">JPEG, PNG, WebP, or GIF — up to 16 MB each. Help future guests see what your stay looked like.</p>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              multiple
              disabled={photoBusy || photoUrls.length >= 3}
              data-testid="review-photo-input"
              onChange={handlePhotoPick}
              className="block w-full text-sm text-text-secondary file:mr-3 file:rounded-lg file:border-0 file:bg-brand-primary file:px-3 file:py-2 file:text-sm file:font-medium file:text-white disabled:opacity-50"
            />
            {photoBusy && <p className="text-xs text-text-muted">Uploading&hellip;</p>}
            {photoError && <p role="alert" className="text-xs text-support-error">{photoError}</p>}
            {photoUrls.length > 0 && (
              <div className="flex gap-2 flex-wrap">
                {photoUrls.map((u, idx) => {
                  const safe = sanitizeGuestImageUrl(u);
                  return (
                    <div key={`${u}-${idx}`} className="relative w-20 h-20 rounded-lg overflow-hidden border border-border-subtle bg-bg-muted shrink-0">
                      {safe ? (
                        <img src={safe} alt="Review photo" className="w-full h-full object-cover" loading="lazy" decoding="async" />
                      ) : null}
                      <button
                        type="button"
                        aria-label="Remove photo"
                        className="absolute top-1 right-1 rounded-full bg-black/60 text-white text-xs px-1.5 py-0.5 hover:bg-black/80"
                        onClick={() => setPhotoUrls((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        ×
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
            className="w-full rounded-xl bg-brand-primary hover:bg-brand-primary/90 text-white font-semibold py-3 text-sm transition-colors disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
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
            <span>{submitting ? "Submitting…" : "Submit Review"}</span>
          </button>
        </form>

        <div className="text-center pt-2">
          <Link to="/" className="text-sm text-text-muted underline underline-offset-2 hover:text-text-primary">
            ← Back to {brandName}
          </Link>
        </div>
      </div>
    </>
  );
}
