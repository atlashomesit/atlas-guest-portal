import { useEffect, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import SEO from "../components/SEO";
import { getTenantBrandName } from "../tenant/displayBrand";
import StateMessage from "../components/StateMessage";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { toast } from "react-toastify";
import { messageFromApiResponse } from "../utils/serverErrorFromResponse";
import { isValidPhoneNumber } from "libphonenumber-js";
import { normalizeGstin, validateCompanyGstInput } from "../utils/gstin";
import { useTranslation } from '@/hooks/useTranslation';

interface GuestProfile {
  id: number;
  name: string;
  email?: string | null;
  phone?: string | null;
  photoUrl?: string | null;
  defaultCompanyName?: string | null;
  defaultGstin?: string | null;
}

/**
 * TASK-5370 / ADR-0088: widened from the India-only /^[6-9]\d{9}$/ block to any E.164-valid
 * number, with bare digits still defaulting to India — mirrors the server contract in
 * GuestPhoneNormalizer and the checkout picker's libphonenumber-js validation.
 */
function isValidGuestPhone(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  return trimmed.startsWith("+")
    ? isValidPhoneNumber(trimmed)
    : isValidPhoneNumber(trimmed, "IN");
}
const MAX_AVATAR_BYTES = 512_000;

function initialsFromName(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const a = parts[0][0];
  const b = parts[parts.length - 1][0];
  return (a + b).toUpperCase();
}

export default function ProfilePage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const bookingId = searchParams.get("bookingId");
  const token = searchParams.get("t");

  const [profile, setProfile] = useState<GuestProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneError, setPhoneError] = useState("");
  const [defaultCompanyName, setDefaultCompanyName] = useState("");
  const [defaultGstin, setDefaultGstin] = useState("");
  const [companyNameError, setCompanyNameError] = useState("");
  const [gstinError, setGstinError] = useState("");
  const [saving, setSaving] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarError, setAvatarError] = useState("");
  const [avatarUploading, setAvatarUploading] = useState(false);

  const profileQuery = bookingId && token
    ? `?t=${encodeURIComponent(token)}`
    : "";

  const handleAvatarChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setAvatarError("");
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !bookingId || !token) return;
    if (!file.type.startsWith("image/")) {
      setAvatarError(t('sweep.pleaseChooseAJpgPngOr'));
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError(t('sweep.photoMustBeUnderKb'));
      return;
    }

    setAvatarUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const url = buildApiUrl(`/api/public/bookings/${bookingId}/guest-profile/photo${profileQuery}`);
      const res = await fetch(url, {
        method: "POST",
        headers: { Accept: "application/json", ...getApiHeaders() },
        body: form,
      });
      if (res.status === 503) {
        setAvatarError(t('sweep.weCouldnTUploadYourPhoto'));
        return;
      }
      if (!res.ok) throw new Error(await messageFromApiResponse(res));
      const data = await res.json() as { photoUrl?: string; url?: string };
      const nextUrl = data.photoUrl ?? data.url ?? null;
      setAvatarUrl(nextUrl);
      setProfile((prev) => (prev ? { ...prev, photoUrl: nextUrl } : prev));
      toast.success(t('sweep.profilePhotoUpdated'));
    } catch (err: unknown) {
      console.error("Profile photo upload failed:", err);
      setAvatarError(t('sweep.weCouldnTUploadYourPhoto2'));
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleAvatarRemove = async () => {
    if (!bookingId || !token) return;
    setAvatarError("");
    setAvatarUploading(true);
    try {
      const url = buildApiUrl(`/api/public/bookings/${bookingId}/guest-profile/photo${profileQuery}`);
      const res = await fetch(url, {
        method: "DELETE",
        headers: { Accept: "application/json", ...getApiHeaders() },
      });
      if (!res.ok) throw new Error(await messageFromApiResponse(res));
      setAvatarUrl(null);
      setProfile((prev) => (prev ? { ...prev, photoUrl: null } : prev));
      toast.success(t('sweep.profilePhotoRemoved'));
    } catch (err: unknown) {
      console.error("Profile photo remove failed:", err);
      setAvatarError(t('sweep.weCouldnTRemoveYourPhoto'));
    } finally {
      setAvatarUploading(false);
    }
  };

  useEffect(() => {
    if (!bookingId || !token) {
      setError(t('sweep.profileLinkIsMissingBookingDetails'));
      setLoading(false);
      return;
    }
    const url = buildApiUrl(`/api/public/bookings/${bookingId}/guest-profile${profileQuery}`);
    fetch(url, { headers: { Accept: "application/json", ...getApiHeaders() } })
      .then(async (res) => {
        if (res.status === 404) throw new Error("Profile link not found. Please use the link from your booking confirmation.");
        if (!res.ok) throw new Error(await messageFromApiResponse(res));
        return res.json() as Promise<GuestProfile>;
      })
      .then((p) => {
        setProfile(p);
        setName(p.name ?? "");
        setEmail(p.email ?? "");
        setPhone(p.phone ?? "");
        setAvatarUrl(p.photoUrl ?? null);
        setDefaultCompanyName(p.defaultCompanyName ?? "");
        setDefaultGstin(p.defaultGstin ?? "");
      })
      .catch((err: Error) => {
        console.error(err);
        setError(t('sweep.weCouldnTLoadYourProfile'));
      })
      .finally(() => setLoading(false));
  }, [bookingId, token, profileQuery]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError("");
    setCompanyNameError("");
    setGstinError("");

    const trimPhone = phone.trim();
    if (trimPhone && !isValidGuestPhone(trimPhone)) {
      setPhoneError(t('sweep.enterAValidPhoneNumberInclude'));
      return;
    }

    const trimCompany = defaultCompanyName.trim();
    const trimGstin = defaultGstin.trim();
    if (trimCompany || trimGstin) {
      const gstValidation = validateCompanyGstInput({ companyName: trimCompany, guestGstin: trimGstin });
      if (gstValidation.companyNameError || gstValidation.gstinError) {
        setCompanyNameError(gstValidation.companyNameError ?? "");
        setGstinError(gstValidation.gstinError ?? "");
        return;
      }
    }

    setSaving(true);
    try {
      const url = buildApiUrl(`/api/public/bookings/${bookingId}/guest-profile${profileQuery}`);
      const res = await fetch(url, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Accept: "application/json", ...getApiHeaders() },
        body: JSON.stringify({
          name: name.trim() || undefined,
          email: email.trim() || undefined,
          phone: trimPhone || undefined,
          defaultCompanyName: trimCompany || null,
          defaultGstin: trimGstin ? normalizeGstin(trimGstin) : null,
        }),
      });
      if (res.status === 400) {
        throw new Error(await messageFromApiResponse(res));
      }
      if (!res.ok) throw new Error(await messageFromApiResponse(res));
      const updated = await res.json() as GuestProfile;
      setProfile(updated);
      setAvatarUrl(updated.photoUrl ?? null);
      toast.success(t('sweep.profileUpdated'));
    } catch (err: unknown) {
      console.error("Profile update failed:", err);
      toast.error(t('sweep.weCouldnTSaveYourProfile'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <div role="status" className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-border-subtle border-t-brand-primary rounded-full animate-spin" aria-hidden="true" />
          <p className="text-sm text-text-secondary">{t('reviewSubmit.loading')}</p>
        </div>
      </div>
    );
  }

  if (!bookingId || !token) {
    return (
      <StateMessage
        data-testid="profile-missing-token-state"
        icon="👤"
        title={t('sweep.openYourBookingProfile')}
        message="Your profile is linked to a booking. Open it from your booking confirmation email or My Bookings."
        primaryAction={{ label: t('nav.myBookings'), to: "/my-bookings" }}
        secondaryActions={[{ label: t('myBookings.returnHomepage'), to: "/" }]}
      />
    );
  }

  if (error || !profile) {
    return (
      <StateMessage
        data-testid="profile-error-state"
        icon="👤"
        title={t('sweep.profileNotFound')}
        message={error ?? "We couldn’t load your profile right now. Please try again in a moment."}
        primaryAction={{ label: t('yourBooking.tryAgain'), onClick: () => window.location.reload() }}
        secondaryActions={[
          { label: t('nav.myBookings'), to: "/my-bookings" },
          { label: t('myBookings.returnHomepage'), to: "/" },
        ]}
      />
    );
  }

  return (
    <>
      <SEO title={t('sweep.myProfile', { getTenantBrandName: getTenantBrandName() })} description={`Update your contact information for ${getTenantBrandName()} bookings.`} />
      <div className="max-w-lg mx-auto px-4 sm:px-6 py-6 sm:py-10 pb-28 sm:pb-16 space-y-6">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">{t('sweep.myProfile2')}</h1>
          <p className="text-sm text-text-secondary">{t('sweep.updateYourContactDetailsBelow')}</p>
        </div>

        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1 space-y-6">
        <div className="flex flex-col items-center gap-3 pb-5 border-b border-border-subtle" id="profile-photo" data-testid="profile-photo-section">
          <div
            className="relative flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-primary/15 text-xl font-semibold tracking-tight text-brand-primary"
            title={avatarUrl ? t('sweep.yourProfilePhoto') : t('sweep.fromYourName')}
            aria-label={
              avatarUrl
                ? t('sweep.yourProfilePhoto')
                : t('sweep.profileInitials', { initialsFromName: initialsFromName((name || profile?.name || "").trim() || "Guest") })
            }
          >
            {avatarUrl ? (
              <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
            ) : (
              initialsFromName((name || profile?.name || "").trim() || "Guest")
            )}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <label className={`inline-flex min-h-11 cursor-pointer items-center justify-center rounded-full border border-border-subtle bg-bg-surface px-4 py-2.5 text-sm font-semibold text-text-primary hover:bg-bg-muted transition-colors ${avatarUploading ? "pointer-events-none opacity-60" : ""}`}>
              {avatarUploading ? "Uploading…" : avatarUrl ? "Change photo" : "Upload photo"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={avatarUploading}
                onChange={handleAvatarChange}
              />
            </label>
            {avatarUrl ? (
              <button
                type="button"
                onClick={handleAvatarRemove}
                disabled={avatarUploading}
                className="inline-flex min-h-11 items-center justify-center rounded-full px-4 py-2.5 text-sm font-semibold text-text-muted hover:text-text-primary disabled:opacity-60"
              >
                {t('payLink.remove')}
              </button>
            ) : null}
          </div>
          <p className="text-center text-xs text-text-muted max-w-xs">
            {t('sweep.optionalJpgOrPngUpTo')}
          </p>
          {avatarError ? <p className="text-xs text-red-600" role="alert">{avatarError}</p> : null}
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="profile-name" className="text-sm font-medium text-text-primary">{t('sweep.fullName')}</label>
            <input
              id="profile-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
              className="w-full min-h-[44px] rounded-xl border border-border-subtle bg-bg-surface px-4 py-3 text-base text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-email" className="text-sm font-medium text-text-primary">
              {t('checkout.email')} <span className="text-text-muted font-normal">{t('reviewSubmit.optionalParen')}</span>
            </label>
            <input
              id="profile-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              maxLength={200}
              className="w-full min-h-[44px] rounded-xl border border-border-subtle bg-bg-surface px-4 py-3 text-base text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="profile-phone" className="text-sm font-medium text-text-primary">{t('checkout.phone')}</label>
            <input
              id="profile-phone"
              type="tel"
              value={phone}
              onChange={(e) => { setPhone(e.target.value); setPhoneError(""); }}
              maxLength={20}
              inputMode="tel"
              aria-invalid={Boolean(phoneError)}
              aria-describedby={phoneError ? "profile-phone-error" : undefined}
              placeholder={t('sweep.phoneExampleIntl')}
              className={`w-full min-h-[44px] rounded-xl border bg-bg-surface px-4 py-3 text-base text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/30 focus-visible:border-brand-primary ${phoneError ? "border-red-400" : "border-border-subtle"}`}
            />
            {phoneError && <p id="profile-phone-error" className="text-xs text-red-600" role="alert">{phoneError}</p>}
          </div>

          <div className="pt-4 border-t border-border-subtle space-y-4" data-testid="profile-company-gst-section">
            <div>
              <h2 className="text-sm font-semibold text-text-primary">{t('sweep.companyGstInvoiceDetailsOptional')}</h2>
              <p className="text-xs text-text-muted mt-0.5">
                {t('sweep.savedForAutomaticPreFillOn')}
              </p>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="profile-company-name" className="text-sm font-medium text-text-primary">
                {t('sweep.companyName')}
              </label>
              <input
                id="profile-company-name"
                type="text"
                value={defaultCompanyName}
                onChange={(e) => { setDefaultCompanyName(e.target.value); setCompanyNameError(""); }}
                maxLength={120}
                aria-invalid={Boolean(companyNameError)}
                aria-describedby={companyNameError ? "profile-company-name-error" : undefined}
                placeholder={t('sweep.eGAcmeTravelsPvtLtd')}
                data-testid="profile-company-name-input"
                className={`w-full min-h-[44px] rounded-xl border bg-bg-surface px-4 py-3 text-base text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/30 focus-visible:border-brand-primary ${companyNameError ? "border-red-400" : "border-border-subtle"}`}
              />
              {companyNameError && <p id="profile-company-name-error" className="text-xs text-red-600" role="alert">{companyNameError}</p>}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="profile-gstin" className="text-sm font-medium text-text-primary">
                {t('sweep.companyGstin')}
              </label>
              <input
                id="profile-gstin"
                type="text"
                value={defaultGstin}
                onChange={(e) => { setDefaultGstin(e.target.value.toUpperCase()); setGstinError(""); }}
                maxLength={15}
                aria-invalid={Boolean(gstinError)}
                aria-describedby={gstinError ? "profile-gstin-error" : undefined}
                placeholder={t('sweep.egGstin')}
                data-testid="profile-gstin-input"
                className={`w-full min-h-[44px] rounded-xl border bg-bg-surface px-4 py-3 text-base text-text-primary uppercase placeholder:normal-case placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/30 focus-visible:border-brand-primary ${gstinError ? "border-red-400" : "border-border-subtle"}`}
              />
              {gstinError && <p id="profile-gstin-error" className="text-xs text-red-600" role="alert">{gstinError}</p>}
            </div>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] rounded-xl bg-[color:var(--cta-primary)] hover:opacity-95 text-[var(--text-on-cta)] font-semibold py-3 text-base transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50 focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {saving ? t('sweep.savingEllipsis') : t('sweep.saveChangesBtn')}
          </button>
        </form>
        </div>

        {bookingId && token && (
          <div className="text-center pt-1">
            <Link
              to={`/booking/${bookingId}?t=${encodeURIComponent(token)}`}
              className="inline-flex min-h-[44px] items-center px-3 text-sm text-text-muted underline underline-offset-2 hover:text-text-primary"
            >
              {t('sweep.backToBooking')}
            </Link>
          </div>
        )}
      </div>
    </>
  );
}
