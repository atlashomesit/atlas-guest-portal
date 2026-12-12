import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import SEO from '../components/SEO';
import { getCollect, type PayBatchSummary } from '../api/collect';
import { CollectCheckout, CollectHostHeader, formatInr } from '../components/collect/CollectCheckout';

/** PAY-101: one payment for several stays. The list and the total are the API's current balances. */
export default function PayBatchPage() {
  const { token = '' } = useParams<{ token: string }>();
  const [batch, setBatch] = useState<PayBatchSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const trimmedToken = token.trim();
    if (!trimmedToken) {
      setBatch(null);
      setLoadError('This payment link is invalid or incomplete.');
      return;
    }
    let live = true;
    setBatch(null);
    setLoadError(null);
    getCollect<PayBatchSummary>('pay-batch', trimmedToken)
      .then((b) => live && setBatch(b))
      .catch((e: Error) => live && setLoadError(e.message));
    return () => { live = false; };
  }, [token]);

  return (
    <main className="mx-auto max-w-lg px-4 py-8" data-testid="pay-batch-page">
      <SEO title="Pay for your stays" description="Pay your host securely." robots="noindex, nofollow" />
      {!batch && !loadError && <p className="text-stone-600">Loading…</p>}
      {loadError && <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800" role="alert">{loadError}</p>}
      {batch && (
        <>
          <CollectHostHeader host={batch} title={`Stays to pay for, ${batch.payerName}`} />
          <ul className="mb-4 divide-y divide-stone-200 rounded-xl border border-stone-200">
            {batch.items.map((i) => (
              <li key={i.bookingId} className="flex items-start justify-between gap-3 p-3">
                <div className="min-w-0">
                  <p className="break-words font-medium">{i.listingName}</p>
                  <p className="text-sm text-stone-600">{i.guestFirstName} · {i.checkIn} to {i.checkOut} · #{i.bookingId}</p>
                </div>
                <span className="shrink-0 font-semibold">{i.amountInr > 0 ? formatInr(i.amountInr) : 'Nothing due'}</span>
              </li>
            ))}
          </ul>
          <p className="mb-4 flex justify-between text-lg font-semibold">
            <span>Total</span>
            <span data-testid="pay-batch-total">{formatInr(batch.totalInr)}</span>
          </p>
          {batch.alreadyPaid || batch.totalInr <= 0 ? (
            <p className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900" role="status">Nothing is left to pay.</p>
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
