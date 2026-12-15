import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import SEO from '../components/SEO';
import { getCollect, type PayBatchSummary } from '../api/collect';
import { CollectCheckout, CollectHostHeader, formatInr } from '../components/collect/CollectCheckout';
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText } from '@/utils/serverReason';

/** PAY-101: one payment for several stays. The list and the total are the API's current balances. */
export default function PayBatchPage() {
  const { t } = useTranslation();
  const { token = '' } = useParams<{ token: string }>();
  const [batch, setBatch] = useState<PayBatchSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const trimmedToken = token.trim();
    if (!trimmedToken) {
      setBatch(null);
      setLoadError(t('sweep.thisPaymentLinkIsInvalidOr'));
      return;
    }
    let live = true;
    setBatch(null);
    setLoadError(null);
    getCollect<PayBatchSummary>('pay-batch', trimmedToken)
      .then((b) => live && setBatch(b))
      .catch((e: unknown) => live && setLoadError(guestErrorText(e, t('sweep.weCouldNotLoadThisCombined'))));
    return () => { live = false; };
  }, [token]);

  return (
    <main className="mx-auto max-w-lg px-4 py-8 sm:py-10" data-testid="pay-batch-page">
      <SEO title={t('sweep.payForYourStays')} description="Pay your host securely." robots="noindex, nofollow" />
      {!batch && !loadError && (
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-level1" role="status">
          <div className="flex items-center gap-2.5 text-sm font-medium text-text-secondary">
            <Loader2 className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none" aria-hidden="true" />
            <span>{t('sweep.loadingYourStays')}</span>
          </div>
          <div className="mt-4 space-y-3 animate-pulse motion-reduce:animate-none" aria-hidden="true">
            <div className="h-6 w-2/3 rounded-md bg-bg-muted" />
            <div className="h-14 w-full rounded-xl bg-bg-muted" />
            <div className="h-14 w-full rounded-xl bg-bg-muted" />
          </div>
        </div>
      )}
      {loadError && (
        <div className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-red-800 shadow-level1" role="alert">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-red-900">{t('payLink.unableToLoad')}</p>
            <p className="mt-1 text-sm leading-relaxed">{loadError}</p>
          </div>
        </div>
      )}
      {batch && (
        <>
          <CollectHostHeader host={batch} title={t('sweep.staysToPayFor', { payerName: batch.payerName })} />
          <section className="mb-4 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-level1">
            <div className="flex items-center justify-between border-b border-stone-100 bg-stone-50/70 px-4 py-2.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-stone-600">{t('sweep.summary')}</span>
              <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-stone-700 border border-stone-200">
                {batch.items.length} {batch.items.length === 1 ? 'stay' : 'stays'}
              </span>
            </div>
            <ul className="divide-y divide-stone-100">
              {batch.items.map((i) => (
                <li key={i.bookingId} className="flex items-start justify-between gap-3 px-4 py-3.5">
                  <div className="min-w-0">
                    <p className="break-words font-medium text-stone-900">{i.listingName}</p>
                    <p className="mt-0.5 text-xs text-stone-600">{i.guestFirstName} · {i.checkIn} to {i.checkOut} · #{i.bookingId}</p>
                  </div>
                  <span className={`shrink-0 text-sm font-semibold tabular-nums ${i.amountInr > 0 ? 'text-stone-900' : 'text-emerald-700'}`}>
                    {i.amountInr > 0 ? formatInr(i.amountInr) : 'Nothing due'}
                  </span>
                </li>
              ))}
            </ul>
            <div className="flex items-center justify-between border-t border-stone-200 bg-stone-50/60 px-4 py-3.5 text-lg font-bold text-stone-900">
              <span>{t('bookingWidget.total')}</span>
              <span className="tabular-nums" data-testid="pay-batch-total">{formatInr(batch.totalInr)}</span>
            </div>
          </section>
          {batch.alreadyPaid || batch.totalInr <= 0 ? (
            <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950 shadow-level1" role="status">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
              <div>
                <p className="font-semibold">{t('sweep.nothingIsLeftToPay')}</p>
                <p className="mt-1 text-xs text-emerald-900/90">{t('sweep.allStaysInThisCombinedBill')}</p>
              </div>
            </div>
          ) : (
            <CollectCheckout
              kind="pay-batch"
              id={token}
              host={batch}
              amountInr={batch.totalInr}
              description={`${batch.items.length} stays`}
              orderBody={() => ({})}
            />
          )}
        </>
      )}
    </main>
  );
}
