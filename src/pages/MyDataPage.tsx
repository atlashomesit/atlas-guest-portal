import React from "react";
import { Link, useParams } from "react-router-dom";
import { buildApiUrl, getApiHeaders } from "@/api/client";
import SEO from "@/components/SEO";
import { LoadingState } from "@/components/LoadingState";
import { getTenantBrandName, getTenantContactEmail } from "@/tenant/displayBrand";
import { messageFromApiResponse } from "@/utils/serverErrorFromResponse";
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText } from "@/utils/serverReason";

type ExportPayload = {
  guest: { name?: string; email?: string; phone?: string };
  bookings: Array<{ id: number; checkinDate: string; checkoutDate: string; bookingStatus: string }>;
  communicationLogs: Array<{ channel: string; eventType: string; createdAtUtc: string }>;
  reviews: Array<{ id: number; rating: number; title?: string }>;
};

export default function MyDataPage() {
  const { t } = useTranslation();
  const brandName = getTenantBrandName();
  const privacyEmail = getTenantContactEmail("privacy");
  const { guestToken } = useParams();
  const [loading, setLoading] = React.useState(true);
  const [exportData, setExportData] = React.useState<ExportPayload | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [email, setEmail] = React.useState("");
  const [correctionText, setCorrectionText] = React.useState("");
  const [ticket, setTicket] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    const trimmedToken = guestToken?.trim() ?? "";
    if (!trimmedToken) {
      setExportData(null);
      setTicket(null);
      setError(t('sweep.thisDataLinkIsInvalidOr'));
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setExportData(null);
    setTicket(null);
    void (async () => {
      try {
        const res = await fetch(buildApiUrl(`/api/public/guest-data/${encodeURIComponent(trimmedToken)}`), {
          headers: { Accept: "application/json", ...getApiHeaders() },
        });
        if (!res.ok) throw new Error(await messageFromApiResponse(res));
        const data = await res.json();
        if (!cancelled) setExportData(data);
      } catch (e) {
        if (!cancelled) setError(guestErrorText(e, t('sweep.couldNotLoadYourData')));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [guestToken]);

  const downloadJson = () => {
    if (!exportData) return;
    const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `my-data-${guestToken ?? "export"}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const submitCorrection = async () => {
    if (!guestToken || submitting) return;
    const trimmedEmail = email.trim();
    const trimmedDetails = correctionText.trim();
    if (!trimmedEmail || !trimmedDetails) {
      setError(t('sweep.pleaseEnterBothYourEmailAnd'));
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(buildApiUrl(`/api/public/guest-data/${encodeURIComponent(guestToken)}/correction`), {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json", ...getApiHeaders() },
        body: JSON.stringify({ submitterEmail: trimmedEmail, correctionText: trimmedDetails }),
      });
      if (!res.ok) throw new Error(await messageFromApiResponse(res));
      const body = await res.json();
      setTicket(body.ticketReference ?? null);
    } catch (e) {
      setError(guestErrorText(e, t('sweep.couldNotSubmitCorrectionRequest')));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <LoadingState kind="spinner" message="Loading your data…" />;

  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 py-10 space-y-6">
      <SEO title={t('sweep.myData', { brandName })} description="View and request correction of your personal data." />
      <header className="space-y-1.5">
        <h1 className="text-2xl font-bold tracking-tight text-text-primary">{t('sweep.myPersonalData')}</h1>
        <p className="text-sm text-text-secondary">
          {t('sweep.underTheDpdpActYouCan')}
        </p>
      </header>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 border-l-4 border-l-red-600 bg-red-50 px-4 py-3 text-sm text-red-900"
        >
          {error}
        </div>
      )}

      {exportData && (
        <section
          className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1 space-y-5"
          data-testid="my-data-export"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4">
            <div>
              <h2 className="text-lg font-semibold text-text-primary">{t('nav.profile')}</h2>
              <p className="text-xs text-text-muted">{t('sweep.personalDetailsStoredWith', { brandName })}</p>
            </div>
            <button
              type="button"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-border-subtle bg-bg-surface px-4 py-2 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40"
              data-testid="my-data-download"
              onClick={downloadJson}
            >
              {t('sweep.downloadAllMyDataJson')}
            </button>
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div className="rounded-xl bg-bg-muted/60 px-3.5 py-2.5">
              <dt className="text-xs font-medium text-text-muted">{t('contactUs.nameLabel')}</dt>
              <dd className="mt-0.5 font-medium text-text-primary">{exportData.guest.name ?? "—"}</dd>
            </div>
            <div className="rounded-xl bg-bg-muted/60 px-3.5 py-2.5">
              <dt className="text-xs font-medium text-text-muted">{t('checkout.email')}</dt>
              <dd className="mt-0.5 break-all font-medium text-text-primary">{exportData.guest.email ?? "—"}</dd>
            </div>
            <div className="rounded-xl bg-bg-muted/60 px-3.5 py-2.5">
              <dt className="text-xs font-medium text-text-muted">{t('checkout.phone')}</dt>
              <dd className="mt-0.5 font-medium text-text-primary">{exportData.guest.phone ?? "—"}</dd>
            </div>
          </dl>

          <div className="space-y-2 border-t border-border-subtle pt-4">
            <h3 className="text-sm font-semibold text-text-primary" data-testid="my-data-bookings">{t('sweep.bookings', { length: exportData.bookings.length })}</h3>
            {exportData.bookings.length === 0 ? (
              <p className="text-sm text-text-muted">{t('sweep.noBookingsOnFile')}</p>
            ) : (
              <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle text-sm">
                {exportData.bookings.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-text-primary">
                    <span className="font-mono text-xs text-text-muted">#{b.id}</span>
                    <span className="flex-1 text-text-secondary">
                      {b.checkinDate} → {b.checkoutDate}
                    </span>
                    <span className="rounded-full bg-bg-muted px-2.5 py-0.5 text-xs font-medium text-text-primary">
                      {b.bookingStatus}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2 border-t border-border-subtle pt-4">
            <h3 className="text-sm font-semibold text-text-primary" data-testid="my-data-communication-logs">{t('sweep.communicationLogs', { length: exportData.communicationLogs.length })}</h3>
            {exportData.communicationLogs.length === 0 ? (
              <p className="text-sm text-text-muted">{t('sweep.noCommunicationLogsRecorded')}</p>
            ) : (
              <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle text-sm">
                {exportData.communicationLogs.map((log, i) => (
                  <li
                    key={`${log.channel}-${log.eventType}-${log.createdAtUtc}-${i}`}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <span className="rounded-full bg-bg-muted px-2.5 py-0.5 text-xs font-medium capitalize text-text-primary">
                      {log.channel}
                    </span>
                    <span className="flex-1 text-text-primary">{log.eventType}</span>
                    <span className="font-mono text-xs text-text-muted">{log.createdAtUtc}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-2 border-t border-border-subtle pt-4">
            <h3 className="text-sm font-semibold text-text-primary" data-testid="my-data-reviews">{t('sweep.reviews', { length: exportData.reviews.length })}</h3>
            {exportData.reviews.length === 0 ? (
              <p className="text-sm text-text-muted">{t('sweep.noReviewsSubmitted')}</p>
            ) : (
              <ul className="divide-y divide-border-subtle rounded-xl border border-border-subtle text-sm">
                {exportData.reviews.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 text-text-primary">
                    <span className="font-mono text-xs text-text-muted">#{r.id}</span>
                    <span className="font-semibold text-amber-700">{r.rating}/5</span>
                    {r.title ? <span className="text-text-secondary">· {r.title}</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      )}

      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1 space-y-2" data-testid="my-data-erasure">
        <h2 className="text-lg font-semibold text-text-primary">{t('sweep.rightToErasure')}</h2>
        <p className="text-sm text-text-secondary leading-relaxed">
          {t('sweep.toAskUsToDeleteYour')}
          {privacyEmail ? (
            <>
              , {t('sweep.email')}{" "}
              <a className="font-medium text-brand-primary underline underline-offset-2 hover:opacity-80" href={`mailto:${privacyEmail}`}>
                {privacyEmail}
              </a>
            </>
          ) : (
            ", contact the host"
          )}
          . {t('sweep.seeOur')}{" "}
          <Link className="font-medium text-brand-primary underline underline-offset-2 hover:opacity-80" to="/privacy">
            {t('footer.privacyPolicyTitle')}
          </Link>{" "}
          {t('sweep.forRetentionLimitsAndHowWe')}
        </p>
      </section>

      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1 space-y-4" data-testid="my-data-correction-form">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-text-primary">{t('sweep.requestACorrection')}</h2>
          <p className="text-sm text-text-secondary">
            {t('sweep.describeWhatShouldBeUpdatedA')}
          </p>
        </div>
        <div className="space-y-1.5">
          <label htmlFor="correction-email" className="block text-sm font-medium text-text-primary">
            {t('sweep.yourEmail')}
          </label>
          <input
            id="correction-email"
            autoComplete="email"
            className="w-full min-h-[44px] rounded-xl border border-border-subtle bg-bg-surface px-4 py-2.5 text-base text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 focus-visible:border-brand-primary"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="correction-details" className="block text-sm font-medium text-text-primary">
            {t('sweep.correctionDetails')}
          </label>
          <textarea
            id="correction-details"
            className="w-full rounded-xl border border-border-subtle bg-bg-surface px-4 py-2.5 text-base text-text-primary placeholder:text-text-muted min-h-[110px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 focus-visible:border-brand-primary"
            value={correctionText}
            onChange={(e) => setCorrectionText(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="inline-flex min-h-[48px] items-center justify-center rounded-xl bg-brand-primary px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/50 focus-visible:ring-offset-2 disabled:opacity-50"
          disabled={submitting}
          onClick={() => void submitCorrection()}
        >
          {submitting ? "Submitting…" : "Submit correction request"}
        </button>
        {ticket && (
          <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">{t('sweep.ticketReference', { ticket })}</p>
        )}
      </section>
    </div>
  );
}
