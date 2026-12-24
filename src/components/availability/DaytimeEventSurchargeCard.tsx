import React, { useEffect, useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { useTranslation } from '@/i18n';
import { formatCurrency } from '@/utils/formatting';
import { clampMin, toEditableInt } from '@/utils/numericInput';

/** Field names are the API's (PublicDaytimeEventPolicyDto). */
export interface DaytimeEventPolicy {
  allowDaytimeEvents: boolean;
  maxDayVisitors: number;
  eventSurchargeInr: number;
  eventExtraDepositInr: number;
  eventTerms?: string | null;
  includedInTotals: boolean;
}

export interface DaytimeEventQuote {
  eventSurchargeInr: number;
}

export interface DaytimeEventSurchargeCardProps {
  listingId?: number | string | null;
  explicitTenant?: string | null;
  baseStayTotalInr?: number | null;
  onQuoteChange?: (selection: {
    enabled: boolean;
    visitorCount: number;
    acceptedTerms: boolean;
    quote: DaytimeEventQuote | null;
  }) => void;
}

/**
 * CLU-154: Live daytime-event surcharge selector & server quote card mounted inside UnitBookingWidget.
 */
export const DaytimeEventSurchargeCard: React.FC<DaytimeEventSurchargeCardProps> = ({
  listingId,
  explicitTenant,
  baseStayTotalInr,
  onQuoteChange,
}) => {
  const { t } = useTranslation();
  const numericId = listingId != null ? Number(listingId) : NaN;
  const [policy, setPolicy] = useState<DaytimeEventPolicy | null>(null);
  const [hostingEvent, setHostingEvent] = useState(false);
  const [visitorCount, setVisitorCount] = useState<number | ''>(10);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [quote, setQuote] = useState<DaytimeEventQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);

  useEffect(() => {
    if (!Number.isFinite(numericId) || numericId <= 0) {
      setPolicy(null);
      return;
    }
    const ctrl = new AbortController();
    fetch(buildApiUrl(`/api/public/clusters/listings/${Math.trunc(numericId)}/daytime-events`), {
      headers: { Accept: 'application/json', ...getApiHeaders(explicitTenant) },
      signal: ctrl.signal,
    })
      .then(async (res) => (res.ok ? ((await res.json()) as DaytimeEventPolicy) : null))
      .then((data) => {
        if (ctrl.signal.aborted) return;
        // Shown only when the server adds the surcharge to what the guest pays.
        if (data?.allowDaytimeEvents && data.includedInTotals && data.maxDayVisitors > 0) {
          setPolicy(data);
          setVisitorCount((prev) => Math.min(clampMin(prev, 1), data.maxDayVisitors));
        } else {
          setPolicy(null);
        }
      })
      .catch(() => {
        if (!ctrl.signal.aborted) setPolicy(null);
      });
    return () => ctrl.abort();
  }, [numericId, explicitTenant]);

  useEffect(() => {
    if (!policy || !hostingEvent || !Number.isFinite(numericId) || numericId <= 0) {
      setQuote(null);
      setQuoteError(null);
      onQuoteChange?.({ enabled: false, visitorCount: 0, acceptedTerms: false, quote: null });
      return;
    }
    if (visitorCount === '') return;
    const clampedCount = Math.min(policy.maxDayVisitors, clampMin(visitorCount, 1));
    // The server refuses a quote until the event rules are agreed to, so ask only then.
    if (policy.eventTerms && !acceptedTerms) {
      setQuote(null);
      setQuoteError(null);
      onQuoteChange?.({ enabled: true, visitorCount: clampedCount, acceptedTerms, quote: null });
      return;
    }
    const ctrl = new AbortController();
    setQuoteError(null);
    fetch(buildApiUrl(`/api/public/clusters/listings/${Math.trunc(numericId)}/daytime-events/quote`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...getApiHeaders(explicitTenant) },
      signal: ctrl.signal,
      body: JSON.stringify({ dayVisitorsCount: clampedCount, acceptEventTerms: acceptedTerms }),
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => null)) as DaytimeEventQuote | null;
        if (!res.ok || typeof body?.eventSurchargeInr !== 'number') {
          throw new Error('QUOTE_FAILED');
        }
        return body;
      })
      .then((q) => {
        if (ctrl.signal.aborted) return;
        setQuote(q);
        onQuoteChange?.({ enabled: true, visitorCount: clampedCount, acceptedTerms, quote: q });
      })
      .catch(() => {
        if (ctrl.signal.aborted) return;
        setQuote(null);
        setQuoteError(t('w4d3.daytimeEventQuoteError'));
        onQuoteChange?.({ enabled: true, visitorCount: clampedCount, acceptedTerms, quote: null });
      });
    return () => ctrl.abort();
  }, [policy, hostingEvent, visitorCount, numericId, explicitTenant, acceptedTerms, onQuoteChange, t]);

  if (!policy) return null;

  const combinedTotal =
    quote && typeof baseStayTotalInr === 'number' && Number.isFinite(baseStayTotalInr)
      ? baseStayTotalInr + quote.eventSurchargeInr
      : null;

  return (
    <section
      className="mt-3 rounded-xl border border-border-subtle bg-bg-page p-3.5 text-sm"
      data-testid="cluster-daytime-event-card"
    >
      <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2">
        <div>
          <span className="block font-semibold text-text-primary">{t('w4d3.daytimeEventToggle')}</span>
          <span className="block text-xs text-text-secondary">
            {t('w4d3.daytimeEventSubtitle', { max: policy.maxDayVisitors })}
          </span>
        </div>
        <input
          type="checkbox"
          checked={hostingEvent}
          onChange={(e) => setHostingEvent(e.target.checked)}
          data-testid="cluster-daytime-event-toggle"
          className="h-5 w-5 shrink-0 rounded border-border-subtle text-brand-primary"
        />
      </label>

      {hostingEvent && (
        <div className="mt-3 space-y-2.5 border-t border-border-subtle pt-3">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="daytime-event-visitors" className="text-xs font-medium text-text-primary">
              {t('w4d3.daytimeEventVisitorsLabel')}
            </label>
            <input
              id="daytime-event-visitors"
              type="number"
              min={1}
              max={policy.maxDayVisitors}
              value={visitorCount}
              onChange={(e) => setVisitorCount(toEditableInt(e.target.value))}
              onBlur={() => setVisitorCount((prev) => Math.min(policy.maxDayVisitors, clampMin(prev, 1)))}
              data-testid="cluster-daytime-event-visitors"
              className="min-h-[44px] w-24 rounded-lg border border-border-subtle bg-bg-surface px-2.5 py-1 text-right text-sm tabular-nums text-text-primary"
            />
          </div>

          {quote && (
            <div className="space-y-1 rounded-lg bg-bg-surface p-2.5 text-xs" data-testid="cluster-daytime-event-quote">
              <div className="flex justify-between gap-2">
                <span className="text-text-secondary">{t('w4d3.daytimeEventSurcharge')}</span>
                <strong className="tabular-nums text-text-primary">{formatCurrency(quote.eventSurchargeInr)}</strong>
              </div>
              {policy.eventExtraDepositInr > 0 && (
                <div className="flex justify-between gap-2">
                  <span className="text-text-secondary">
                    {t('w4d3.daytimeEventExtraDeposit')}
                    <span className="block">{t('w4d3.daytimeEventNotPartOfPayment')}</span>
                  </span>
                  <strong className="tabular-nums text-text-primary">
                    {formatCurrency(policy.eventExtraDepositInr)}
                  </strong>
                </div>
              )}
              {combinedTotal != null && (
                <div className="flex justify-between gap-2 border-t border-border-subtle pt-1 font-semibold">
                  <span className="text-text-primary">{t('w4d3.daytimeEventTotalWithEvent')}</span>
                  <span className="tabular-nums text-text-primary">{formatCurrency(combinedTotal)}</span>
                </div>
              )}
            </div>
          )}

          {policy.eventTerms && (
            <p className="text-xs text-text-secondary">{policy.eventTerms}</p>
          )}

          {policy.eventTerms && !acceptedTerms && (
            <p role="status" className="text-xs font-semibold text-text-primary" data-testid="cluster-daytime-event-not-added">
              {t('w4d3.daytimeEventNotAddedYet')}
            </p>
          )}

          <label className="flex min-h-[44px] cursor-pointer items-start gap-2 text-xs text-text-primary">
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              data-testid="cluster-daytime-event-accept"
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-border-subtle text-brand-primary"
            />
            <span>{t('w4d3.daytimeEventAcceptTerms')}</span>
          </label>

          {quoteError && (
            <p role="alert" className="text-xs text-red-700" data-testid="cluster-daytime-event-error">
              {quoteError}
            </p>
          )}
        </div>
      )}
    </section>
  );
};

export default DaytimeEventSurchargeCard;
