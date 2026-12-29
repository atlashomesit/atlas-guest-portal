import { useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Loader2, Lock, ShieldCheck } from 'lucide-react';
import {
  createCollectOrder, reportCollectUpi, verifyCollect,
  type CollectHost, type CollectKind, type CollectOrder,
} from '../../api/collect';
import type { RazorpayCheckoutResult } from '../../api/payLink';
import { openPayLinkCheckout } from '../../utils/payLinkCheckout';
import { brandButtonStyle } from '../../utils/brandButtonStyle';
import { UpiPaymentPanel } from '../checkout/UpiPaymentPanel';
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText } from '@/utils/serverReason';

export const formatInr = (amount: number) => `₹${amount.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** The pay step shared by payment pages and combined bills: Razorpay Checkout in the page, or the host's UPI. */
export function CollectCheckout({
  kind, id, host, amountInr, description, orderBody, disabled,
}: {
  kind: CollectKind;
  id: string;
  host: CollectHost;
  amountInr: number;
  description: string;
  /** Returns the order request, or null after showing the guest what is missing. */
  orderBody: () => unknown;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [upi, setUpi] = useState<CollectOrder | null>(null);
  const [unconfirmed, setUnconfirmed] = useState<RazorpayCheckoutResult | null>(null);
  const [done, setDone] = useState<{ receiptNumber: string; reported: boolean } | null>(null);

  const confirm = async (result: RazorpayCheckoutResult) => {
    setBusy(true);
    try {
      const verified = await verifyCollect(kind, id, result);
      setUnconfirmed(null);
      setError(null);
      setDone({ receiptNumber: verified.receiptNumber, reported: false });
    } catch (e) {
      setUnconfirmed(result);
      setError(guestErrorText(e, t('sweep.weCouldNotConfirmYourPayment')));
    } finally {
      setBusy(false);
    }
  };

  const pay = async () => {
    if (busy || amountInr <= 0) return;
    const body = orderBody();
    if (!body) return;
    setBusy(true);
    setError(null);
    try {
      const order = await createCollectOrder(kind, id, body);
      if (order.upiUri && order.upiVpa) {
        setUpi(order);
      } else if (order.razorpayOrderId && order.razorpayKeyId && order.amountPaise) {
        const result = await openPayLinkCheckout(
          { keyId: order.razorpayKeyId, orderId: order.razorpayOrderId, amountPaise: order.amountPaise, telemetrySurface: 'collect' },
          host.hostName,
          description,
        );
        await confirm(result);
      } else {
        setError(t('payLink.startPaymentHostError'));
      }
    } catch (e) {
      setError(guestErrorText(e, t('sweep.weCouldNotStartThePayment')));
    } finally {
      setBusy(false);
    }
  };

  const reportPaid = async () => {
    if (!upi) return;
    setBusy(true);
    setError(null);
    try {
      const res = await reportCollectUpi(kind, id, upi.reference);
      setDone({ receiptNumber: res.receiptNumber, reported: true });
    } catch (e) {
      setError(guestErrorText(e, t('sweep.couldNotTellTheHost')));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div
        className={`rounded-2xl border p-5 shadow-level1 ${
          done.reported
            ? 'border-blue-200 bg-blue-50 text-blue-950'
            : 'border-emerald-200 bg-emerald-50 text-emerald-950'
        }`}
        role="status"
        data-testid="collect-done"
      >
        <div className="flex items-start gap-3">
          {done.reported ? (
            <Clock className="mt-0.5 h-5 w-5 shrink-0 text-blue-700" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" aria-hidden="true" />
          )}
          <div className="min-w-0 flex-1">
            <p className="font-semibold">
              {done.reported ? 'Thank you. Your host will confirm the payment.' : 'Payment received. Thank you.'}
            </p>
            <p className="mt-1.5 inline-flex items-center rounded-md bg-white/80 px-2.5 py-1 text-xs font-medium text-stone-800 border border-stone-200/80">{t('sweep.reference', { receiptNumber: done.receiptNumber })}</p>
          </div>
        </div>
      </div>
    );
  }

  if (upi) {
    return (
      <UpiPaymentPanel
        order={{
          provider: upi.mode === 'UPI_DEEPLINK' ? 'UPI_DEEPLINK' : 'UPI_QR',
          upiUri: upi.upiUri ?? '', upiVpa: upi.upiVpa ?? '', qrCodeUrl: upi.qrCodeUrl ?? '', reference: upi.reference,
        }}
        amountInr={upi.amountInr}
        payeeName={host.payeeName}
        countdown={null}
        holdActive
        showHold={false}
        isMobile={typeof window !== 'undefined' && window.matchMedia?.('(max-width: 768px)').matches}
        onIHavePaid={() => void reportPaid()}
        busy={busy}
        error={error}
      />
    );
  }

  return (
    <div>
      {error && (
        <div
          className="mb-3 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
          role="alert"
          data-testid="collect-error"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="leading-relaxed">{error}</p>
            {unconfirmed && (
              <p className="mt-1 text-xs text-red-700">{t('sweep.ifMoneyWasDebitedDoNot')}</p>
            )}
          </div>
        </div>
      )}
      {host.mode === 'UNAVAILABLE' ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
          {t('sweep.onlinePaymentIsNotAvailableRight')}
        </div>
      ) : unconfirmed ? (
        <button
          type="button"
          disabled={busy}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-stone-800 bg-white px-4 py-3 font-semibold text-stone-900 transition-colors hover:bg-stone-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stone-800 focus-visible:ring-offset-2 disabled:opacity-60"
          onClick={() => { if (!busy) void confirm(unconfirmed); }}
          data-testid="collect-check-again"
        >
          {busy && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
          <span>{busy ? 'Checking payment…' : 'Check payment again'}</span>
        </button>
      ) : (
        <button
          type="button"
          disabled={busy || disabled || amountInr <= 0}
          onClick={() => void pay()}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-base font-semibold text-white shadow-level1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-60"
          style={brandButtonStyle(host.brandColor)}
          data-testid="collect-pay"
        >
          {busy ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
              <span>{t('sweep.startingCheckout')}</span>
            </>
          ) : (
            `Pay ${formatInr(amountInr)}`
          )}
        </button>
      )}
      {host.mode !== 'UNAVAILABLE' && (
        <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-stone-500">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
          <span>{t('sweep.securePaymentProcessedDirectlyFor', { hostName: host.hostName })}</span>
        </p>
      )}
    </div>
  );
}

export function CollectHostHeader({ host, title }: { host: CollectHost; title: string }) {
  return (
    <header className="mb-5">
      {host.hostLogoUrl?.startsWith('https://') && (
        <img src={host.hostLogoUrl} alt={`${host.hostName} logo`} className="mb-3 h-12 max-w-full object-contain" />
      )}
      <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-stone-500">
        <Lock className="h-3 w-3 text-emerald-700" aria-hidden="true" />
        <span>{host.hostName}</span>
      </p>
      <h1 className="mt-1 break-words text-xl font-semibold tracking-tight text-stone-900 sm:text-2xl">{title}</h1>
    </header>
  );
}
