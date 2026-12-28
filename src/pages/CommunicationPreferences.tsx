import React from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import { buildApiUrl, getApiHeaders } from "@/api/client";
import { formatDisplayNumber, getContactEmail, getWhatsAppLink } from "@/config/contact";
import SEO from "@/components/SEO";
import { LoadingState } from "@/components/LoadingState";
import { getTenantBrandName } from "@/tenant/displayBrand";
import { messageFromApiResponse } from "@/utils/serverErrorFromResponse";
import { normalizeCommunicationPreferences } from "@/utils/communicationPreferencesMapping";
import { useTranslation } from '@/hooks/useTranslation';

type PurposeRow = {
  purpose: string;
  label: string;
  displayText: string;
  isGranted: boolean;
  canWithdraw: boolean;
};

/**
 * Landing page after one-click unsubscribe from marketing email (API redirects here).
 * TASK-5138: also lists itemized DPDP consent purposes with one-tap withdrawal.
 */
export default function CommunicationPreferences() {
  const { t } = useTranslation();
  const brandName = getTenantBrandName();
  const { guestToken } = useParams();
  const [params] = useSearchParams();
  const unsubscribed = params.get("unsubscribed");
  const channel = params.get("channel");
  const [loading, setLoading] = React.useState(true);
  const [loadedToken, setLoadedToken] = React.useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = React.useState(0);
  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const retryRef = React.useRef<HTMLButtonElement>(null);
  const recoveryFocus = React.useRef(false);
  const preferencesLoaded = loadedToken === guestToken;
  const [saved, setSaved] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [consentLoading, setConsentLoading] = React.useState(false);
  const [consentError, setConsentError] = React.useState<string | null>(null);
  const [consentSaved, setConsentSaved] = React.useState<string | null>(null);
  const [purposes, setPurposes] = React.useState<PurposeRow[]>([]);
  const [form, setForm] = React.useState({
    transactional: true,
    checkInCheckoutReminders: true,
    postStayReviewRequest: true,
    promotionalOffers: false,
    marketingWhatsApp: false,
    marketingEmail: false,
    marketingSms: false,
    isErased: false,
  });
  const [initialChannels, setInitialChannels] = React.useState({
    marketingWhatsApp: false,
    marketingEmail: false,
    marketingSms: false,
  });
  const [touchedChannels, setTouchedChannels] = React.useState({
    marketingWhatsApp: false,
    marketingEmail: false,
    marketingSms: false,
  });

  React.useEffect(() => {
    if (!guestToken) return;
    let cancelled = false;
    setLoading(true);
    setLoadedToken(null);
    setError(null);
    fetch(buildApiUrl(`/api/public/communication-preferences/preferences/${encodeURIComponent(guestToken)}`), {
      headers: { Accept: "application/json", ...getApiHeaders() },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(await messageFromApiResponse(res));
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const normalized = normalizeCommunicationPreferences(data as Record<string, unknown>);
        setForm({ ...normalized, isErased: Boolean(normalized.isErased) });
        setInitialChannels({
          marketingWhatsApp: normalized.marketingWhatsApp,
          marketingEmail: normalized.marketingEmail,
          marketingSms: normalized.marketingSms,
        });
        setTouchedChannels({
          marketingWhatsApp: false,
          marketingEmail: false,
          marketingSms: false,
        });
        setLoadedToken(guestToken);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        console.error("Communication preferences load failed:", e);
        setError(loadAttempt > 0
          ? t('sweep.yourSavedPreferencesAreStillUnavailable')
          : t('sweep.yourSavedPreferencesAreTemporarilyUnavai'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => { cancelled = true; };
  }, [guestToken, loadAttempt]);

  React.useEffect(() => {
    if (loading || !recoveryFocus.current) return;
    recoveryFocus.current = false;
    const target = preferencesLoaded ? headingRef.current : retryRef.current;
    target?.focus();
  }, [loading, preferencesLoaded]);

  React.useEffect(() => {
    if (!guestToken) return;
    let cancelled = false;
    setConsentLoading(true);
    setConsentError(null);
    fetch(buildApiUrl(`/api/public/guest-consent/${encodeURIComponent(guestToken)}`), {
      headers: { Accept: "application/json", ...getApiHeaders() },
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(await messageFromApiResponse(res));
        return res.json();
      })
      .then((data) => {
        if (cancelled) return;
        const rows = Array.isArray(data?.purposes) ? data.purposes : [];
        setPurposes(rows.filter((p: PurposeRow) => p.purpose !== "id_scan"));
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        console.error("Consent status load failed:", e);
        setConsentError(t('sweep.weCouldnTLoadYourConsent'));
      })
      .finally(() => {
        if (!cancelled) setConsentLoading(false);
      });
    return () => { cancelled = true; };
  }, [guestToken]);

  const onSave = async () => {
    if (!guestToken || !preferencesLoaded || loading) return;
    setLoading(true);
    setError(null);
    setSaved(false);
    try {
      const payload: Record<string, unknown> = {
        transactional: form.transactional,
        checkInCheckoutReminders: form.checkInCheckoutReminders,
        postStayReviewRequest: form.postStayReviewRequest,
        promotionalOffers: form.marketingWhatsApp || form.marketingEmail || form.marketingSms,
      };
      // NOTIF-143: send each marketing channel ONLY when explicitly switched on/off on this page
      // so a STOP / unsubscribe / erasure stop on another channel is never reversed by saving.
      if (touchedChannels.marketingWhatsApp) {
        payload.marketingWhatsApp = form.marketingWhatsApp;
      }
      if (touchedChannels.marketingEmail) {
        payload.marketingEmail = form.marketingEmail;
      }
      if (touchedChannels.marketingSms) {
        payload.marketingSms = form.marketingSms;
      }

      const res = await fetch(buildApiUrl(`/api/public/communication-preferences/preferences/${encodeURIComponent(guestToken)}`), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", ...getApiHeaders() },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(await messageFromApiResponse(res));
      setInitialChannels({
        marketingWhatsApp: form.marketingWhatsApp,
        marketingEmail: form.marketingEmail,
        marketingSms: form.marketingSms,
      });
      setTouchedChannels({
        marketingWhatsApp: false,
        marketingEmail: false,
        marketingSms: false,
      });
      setSaved(true);
    } catch (e: unknown) {
      console.error("Communication preferences save failed:", e);
      setError(t('sweep.weCouldnTSaveYourPreferences'));
    } finally {
      setLoading(false);
    }
  };

  const withdrawPurpose = async (purpose: string) => {
    if (!guestToken) return;
    setConsentError(null);
    setConsentSaved(null);
    try {
      const res = await fetch(buildApiUrl(`/api/public/guest-consent/${encodeURIComponent(guestToken)}/withdraw`), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", ...getApiHeaders() },
        body: JSON.stringify({ purpose }),
      });
      if (!res.ok) throw new Error(await messageFromApiResponse(res));
      setPurposes((prev) =>
        prev.map((p) => (p.purpose === purpose ? { ...p, isGranted: false } : p))
      );
      setConsentSaved(purpose);
    } catch (e: unknown) {
      console.error("Consent withdrawal failed:", e);
      setConsentError(t('sweep.weCouldnTWithdrawThatConsent'));
    }
  };

  if (unsubscribed === "1") {
    const channelLabel =
      channel === "whatsapp"
        ? "WhatsApp"
        : channel === "sms"
          ? "SMS"
          : channel === "email"
            ? "email"
            : channel ?? "";
    return (
      <>
      <SEO title={t('sweep.preferencesUpdated', { brandName })} description={`Marketing preferences for ${brandName} guests.`} />
      <div className="max-w-xl mx-auto px-4 py-6 sm:py-12">
        <div className="rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-5">
          <h1 className="text-xl font-bold text-text-primary mb-3">{t('sweep.preferencesUpdated2')}</h1>
          <p className="text-text-secondary leading-relaxed">
            {t('sweep.youHaveBeenUnsubscribedFromMarketing')}
            {channelLabel ? ` on ${channelLabel}` : ""}. {t('sweep.transactionalMessagesAboutYourBookingsMa')}
          </p>
          {channel === "whatsapp" && (
            <p className="text-text-muted text-sm mt-3 leading-relaxed">
              {t('sweep.thisAlsoStopsPromotionalWhatsappMessages')}
            </p>
          )}
        </div>
      </div>
      </>
    );
  }

  if (guestToken) {
    return (
      <>
      <SEO title={t('sweep.communicationPreferences', { brandName })} description={`Manage email and WhatsApp preferences for ${brandName}.`} />
      <div className="max-w-xl mx-auto px-4 py-6 sm:py-12 space-y-6">
        <div className="rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-5">
          <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-text-primary mb-4">{t('sweep.communicationPreferences2')}</h1>
          {error && <p role="alert" className="text-support-error text-sm mb-3">{error}</p>}
          {saved && <p className="text-support-success text-sm mb-3">{t('sweep.preferencesUpdated3')}</p>}
          {loading ? (
            <LoadingState kind="skeleton-form" message="Loading preferences…" />
          ) : (
            <div className="flex flex-col gap-3">
              <label className="flex items-center gap-3 min-h-11 cursor-pointer text-sm text-text-secondary py-1 -my-1">
                <input type="checkbox" checked disabled className="h-5 w-5 min-h-[24px] min-w-[24px] shrink-0 accent-[color:var(--cta-primary)]" />
                <span>{t('sweep.transactionalMessagesRequired')}</span>
              </label>
              <label className="flex items-center gap-3 min-h-11 cursor-pointer text-sm text-text-secondary py-1 -my-1">
                {preferencesLoaded ? <input
                  type="checkbox"
                  checked={form.checkInCheckoutReminders}
                  onChange={(e) => setForm((f) => ({ ...f, checkInCheckoutReminders: e.target.checked }))}
                  className="h-5 w-5 min-h-[24px] min-w-[24px] shrink-0 accent-[color:var(--cta-primary)]"
                /> : <span className="text-[11px] min-w-[68px] font-semibold text-text-muted">{t('bookingWidget.unavailable')}</span>}
                <span>{t('sweep.checkInCheckOutReminders')}</span>
              </label>
              <label className="flex items-start gap-3 min-h-11 cursor-pointer text-sm text-text-secondary py-1 -my-1">
                {preferencesLoaded ? <input
                  type="checkbox"
                  checked={form.postStayReviewRequest}
                  onChange={(e) => setForm((f) => ({ ...f, postStayReviewRequest: e.target.checked }))}
                  className="h-5 w-5 min-h-[24px] min-w-[24px] shrink-0 accent-[color:var(--cta-primary)] mt-0.5"
                  data-testid="review-request-toggle"
                /> : <span className="text-[11px] min-w-[68px] font-semibold text-text-muted">{t('bookingWidget.unavailable')}</span>}
                <span>
                  {t('sweep.postStayReviewRequests')}
                  <span className="block text-text-muted text-xs mt-0.5 leading-snug">
                    {t('sweep.invitationsToReviewYourStayAfter')}
                  </span>
                </span>
              </label>

              <div className="pt-2 border-t border-border-subtle space-y-3" data-testid="marketing-channels-group">
                <p className="text-xs font-semibold uppercase tracking-wide text-text-muted">
                  {t('sweep.promotionalOffersByChannel')}
                </p>
                {form.isErased && (
                  <p className="text-xs text-text-muted">
                    {t('sweep.marketingChannelsArePermanentlyStoppedAf')}
                  </p>
                )}

                <label className="flex items-start gap-3 min-h-11 cursor-pointer text-sm text-text-secondary py-1 -my-1">
                  {preferencesLoaded ? <input
                    type="checkbox"
                    disabled={form.isErased}
                    checked={form.marketingWhatsApp}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setForm((f) => ({ ...f, marketingWhatsApp: next, promotionalOffers: next || f.marketingEmail || f.marketingSms }));
                      setTouchedChannels((t) => ({ ...t, marketingWhatsApp: true }));
                    }}
                    className="h-5 w-5 min-h-[24px] min-w-[24px] shrink-0 accent-[color:var(--cta-primary)] mt-0.5"
                    data-testid="marketing-whatsapp-toggle"
                  /> : <span className="text-[11px] min-w-[68px] font-semibold text-text-muted">{t('bookingWidget.unavailable')}</span>}
                  <span>
                    {t('sweep.whatsappPromotionalOffers')}
                    <span className="block text-text-muted text-xs mt-0.5 leading-snug">
                      {!initialChannels.marketingWhatsApp
                        ? `Stopped (for example via STOP or unsubscribe). Turn this switch on only if you explicitly want promotional WhatsApp messages from ${brandName} again.`
                        : `Deals and seasonal offers on WhatsApp from ${brandName}.`}
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-3 min-h-11 cursor-pointer text-sm text-text-secondary py-1 -my-1">
                  {preferencesLoaded ? <input
                    type="checkbox"
                    disabled={form.isErased}
                    checked={form.marketingEmail}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setForm((f) => ({ ...f, marketingEmail: next, promotionalOffers: f.marketingWhatsApp || next || f.marketingSms }));
                      setTouchedChannels((t) => ({ ...t, marketingEmail: true }));
                    }}
                    className="h-5 w-5 min-h-[24px] min-w-[24px] shrink-0 accent-[color:var(--cta-primary)] mt-0.5"
                    data-testid="marketing-email-toggle"
                  /> : <span className="text-[11px] min-w-[68px] font-semibold text-text-muted">{t('bookingWidget.unavailable')}</span>}
                  <span>
                    {t('sweep.emailPromotionalOffers')}
                    <span className="block text-text-muted text-xs mt-0.5 leading-snug">
                      {!initialChannels.marketingEmail
                        ? `Stopped. Turn this switch on only if you explicitly want promotional emails from ${brandName} again.`
                        : `Deals and seasonal offers by email from ${brandName}.`}
                    </span>
                  </span>
                </label>

                <label className="flex items-start gap-3 min-h-11 cursor-pointer text-sm text-text-secondary py-1 -my-1">
                  {preferencesLoaded ? <input
                    type="checkbox"
                    disabled={form.isErased}
                    checked={form.marketingSms}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setForm((f) => ({ ...f, marketingSms: next, promotionalOffers: f.marketingWhatsApp || f.marketingEmail || next }));
                      setTouchedChannels((t) => ({ ...t, marketingSms: true }));
                    }}
                    className="h-5 w-5 min-h-[24px] min-w-[24px] shrink-0 accent-[color:var(--cta-primary)] mt-0.5"
                    data-testid="marketing-sms-toggle"
                  /> : <span className="text-[11px] min-w-[68px] font-semibold text-text-muted">{t('bookingWidget.unavailable')}</span>}
                  <span>
                    {t('sweep.smsPromotionalOffers')}
                    <span className="block text-text-muted text-xs mt-0.5 leading-snug">
                      {!initialChannels.marketingSms
                        ? `Stopped. Turn this switch on only if you explicitly want promotional SMS from ${brandName} again.`
                        : `Deals and seasonal offers by SMS from ${brandName}.`}
                    </span>
                  </span>
                </label>
              </div>
              {preferencesLoaded ? <button
                onClick={onSave}
                disabled={loading}
                className="mt-2 inline-flex min-h-[44px] w-full sm:w-fit items-center justify-center rounded-full bg-[color:var(--cta-primary)] px-5 py-3 text-sm font-semibold text-[var(--text-on-cta)] shadow-level1 transition hover:opacity-90 disabled:opacity-60"
              >
                {t('sweep.savePreferences')}
              </button> : (
                <button
                  type="button"
                  ref={retryRef}
                  onClick={() => {
                    recoveryFocus.current = true;
                    setLoading(true);
                    setLoadAttempt((attempt) => attempt + 1);
                  }}
                  disabled={loading}
                  className="mt-2 inline-flex min-h-[44px] w-full sm:w-fit items-center justify-center rounded-full bg-[color:var(--cta-primary)] px-5 py-3 text-sm font-semibold text-[var(--text-on-cta)] shadow-level1 transition hover:opacity-90 disabled:opacity-60"
                >
                  {t('sweep.retryLoadingPreferences')}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-5" data-testid="dpdp-consent-purposes">
          <h2 className="text-lg font-bold text-text-primary mb-2">{t('sweep.yourConsentChoicesDpdp')}</h2>
          <p className="text-text-secondary text-sm mb-4 leading-relaxed">
            {t('sweep.withdrawingAPurposeStopsFutureProcessing')}
          </p>
          {consentError && <p className="text-support-error text-sm mb-3">{consentError}</p>}
          {consentSaved && (
            <p className="text-support-success text-sm mb-3">{t('sweep.consentWithdrawnItWillApplyTo')}</p>
          )}
          {consentLoading ? (
            <LoadingState kind="skeleton-form" message="Loading consent status…" />
          ) : (
            <ul className="flex flex-col gap-3">
              {purposes.map((p) => (
                <li key={p.purpose} className="rounded-xl border border-border-subtle p-3 text-sm">
                  <div className="font-medium text-text-primary">{p.label}</div>
                  <p className="text-text-muted text-xs mt-1 leading-snug">{p.displayText}</p>
                  <div className="mt-2 flex items-center gap-2 flex-wrap">
                    <span className={`text-xs font-semibold ${p.isGranted ? "text-support-success" : "text-text-muted"}`}>
                      {p.isGranted ? "Granted" : "Withdrawn"}
                    </span>
                    {p.isGranted && p.canWithdraw && (
                      <button
                        type="button"
                        onClick={() => void withdrawPurpose(p.purpose)}
                        className="inline-flex min-h-[44px] items-center px-2 -mx-2 text-xs font-semibold text-brand-primary underline underline-offset-2"
                        data-testid={`withdraw-consent-${p.purpose}`}
                      >
                        {t('sweep.withdraw')}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
          <p className="text-text-muted text-xs mt-3">
            <Link to={`/my-data/${guestToken}`} className="inline-flex min-h-[44px] items-center text-brand-primary underline underline-offset-2">
              {t('sweep.viewOrCorrectYourData')}
            </Link>
          </p>
        </div>
      </div>
      </>
    );
  }

  return (
    <>
    <SEO title={t('sweep.communicationPreferences', { brandName })} description={`Manage how ${brandName} contacts you about bookings and offers.`} />
    <div className="max-w-xl mx-auto px-4 py-6 sm:py-12">
      <div className="rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-5 space-y-4">
        <h1 className="text-xl font-bold text-text-primary">{t('sweep.communicationPreferences2')}</h1>
        <p className="text-text-secondary text-sm leading-relaxed">
          {t('sweep.openTheSecureLinkFromYour')}{' '}
          <Link to="/my-bookings" className="inline-flex items-center min-h-[44px] text-brand-primary underline underline-offset-2">
            {t('nav.myBookings')}
          </Link>
          ,{' '}
          <Link to="/favorites" className="inline-flex items-center min-h-[44px] text-brand-primary underline underline-offset-2">
            {t('favorites.savedHomesHeading')}
          </Link>
          , {t('sweep.orYourBookingConfirmationAfterYou')}
        </p>
        <p className="text-text-secondary text-sm leading-relaxed">
          {t('sweep.needHelpOptingOutWhatsappUs')}{' '}
          <a
            href={getWhatsAppLink()}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center min-h-[44px] whitespace-nowrap text-brand-primary underline underline-offset-2"
          >
            {formatDisplayNumber()}
          </a>{' '}
          {t('confirmation.orEmail')}{' '}
          <a
            href={`mailto:${getContactEmail()}`}
            className="inline-flex items-center min-h-[44px] break-all text-brand-primary underline underline-offset-2"
          >
            {getContactEmail()}
          </a>
          .
        </p>
      </div>
    </div>
    </>
  );
}
