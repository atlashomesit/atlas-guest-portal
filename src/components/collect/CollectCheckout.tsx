import { useState } from 'react';
import {
  createCollectOrder, reportCollectUpi, verifyCollect,
  type CollectHost, type CollectKind, type CollectOrder,
} from '../../api/collect';
import type { RazorpayCheckoutResult } from '../../api/payLink';
import { openPayLinkCheckout } from '../../utils/payLinkCheckout';
import { brandButtonStyle } from '../../utils/brandButtonStyle';
import { UpiPaymentPanel } from '../checkout/UpiPaymentPanel';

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
      setError(e instanceof Error ? e.message : 'We could not confirm your payment.');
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
          { keyId: order.razorpayKeyId, orderId: order.razorpayOrderId, amountPaise: order.amountPaise },
          host.hostName,
          description,
        );
        await confirm(result);
      } else {
        setError('We could not start the payment. Please contact the host.');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'We could not start the payment.');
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
      setError(e instanceof Error ? e.message : 'Could not tell the host.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-900" role="status" data-testid="collect-done">
        <p className="font-semibold">{done.reported ? 'Thank you. Your host will confirm the payment.' : 'Payment received. Thank you.'}</p>
        <p className="mt-1 text-sm">Reference {done.receiptNumber}</p>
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
        <p className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800" role="alert" data-testid="collect-error">
          {error}
        </p>
      )}
      {host.mode === 'UNAVAILABLE' ? (
        <p className="text-sm text-stone-600">Online payment is not available right now. Please contact your host.</p>
      ) : unconfirmed ? (
        <button
          type="button"
          disabled={busy}
          className="w-full rounded-lg border border-stone-800 px-4 py-3 font-semibold disabled:opacity-60"
          onClick={() => { if (!busy) void confirm(unconfirmed); }}
          data-testid="collect-check-again"
        >
          {busy ? 'Checking payment…' : 'Check payment again'}
        </button>
      ) : (
        <button
          type="button"
          disabled={busy || disabled || amountInr <= 0}
          onClick={() => void pay()}
          className="w-full rounded-lg bg-emerald-700 px-4 py-3 text-base font-semibold text-white disabled:opacity-60"
          style={brandButtonStyle(host.brandColor)}
          data-testid="collect-pay"
        >
          {busy ? 'Please wait…' : `Pay ${formatInr(amountInr)}`}
        </button>
      )}
    </div>
  );
}

export function CollectHostHeader({ host, title }: { host: CollectHost; title: string }) {
  return (
    <header className="mb-4">
      {host.hostLogoUrl?.startsWith('https://') && (
        <img src={host.hostLogoUrl} alt={`${host.hostName} logo`} className="mb-3 h-12 max-w-full object-contain" />
      )}
      <p className="text-sm text-stone-600">{host.hostName}</p>
      <h1 className="break-words text-xl font-semibold text-stone-900">{title}</h1>
    </header>
  );
}
