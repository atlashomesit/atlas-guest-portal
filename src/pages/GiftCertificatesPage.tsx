import React, { useEffect, useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { getTenantContext } from '@/tenant/tenantContext';
import { getTenantSlug } from '@/tenant/tenantResolver';

interface GiftCertificateConfig {
  tenantSlug: string;
  tenantName: string;
  onlinePurchaseEnabled: boolean;
  allowedAmounts: number[];
  currency: string;
  unavailableReason?: string | null;
}

interface GiftCertificateOrderResponse {
  orderId: string;
  keyId: string;
  amountPaise: number;
  amountInr: number;
  currency: string;
  tenantSlug: string;
  tenantName: string;
  merchantName: string;
}

interface VerifiedGiftCertificate {
  code: string;
  amount: number;
  remainingBalance: number;
  recipientName: string;
  recipientEmail: string;
  buyerEmail?: string | null;
  buyerMessage?: string | null;
  expiresOn?: string | null;
  status: string;
  reused?: boolean;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

async function ensureRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.Razorpay) return true;
  return new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

/**
 * BNB-085: Public website gift certificate purchase page.
 * Resolves the host from the website domain / tenant context (never tenant 1),
 * fetches host-allowed amounts & Razorpay readiness from GET /api/public/gift-certificates/config,
 * takes real Razorpay payment via POST /api/public/gift-certificates/orders + verify,
 * and shows the minted code + receipt confirmation only after verified capture.
 */
export default function GiftCertificatesPage() {
  const tenant = getTenantContext();
  const resolvedSlug = tenant?.slug || getTenantSlug() || '';

  const [config, setConfig] = useState<GiftCertificateConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedAmount, setSelectedAmount] = useState<number>(0);
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [buyerMessage, setBuyerMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issued, setIssued] = useState<VerifiedGiftCertificate | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const qs = resolvedSlug ? `?tenantSlug=${encodeURIComponent(resolvedSlug)}` : '';
    fetch(buildApiUrl(`/api/public/gift-certificates/config${qs}`), { headers: getApiHeaders() })
      .then(async (res) => {
        if (!res.ok) return null;
        return (await res.json()) as GiftCertificateConfig;
      })
      .then((data) => {
        if (cancelled) return;
        setConfig(data);
        if (data?.allowedAmounts?.length) {
          setSelectedAmount(data.allowedAmounts[0]);
        }
      })
      .catch(() => {
        if (!cancelled) setConfig(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [resolvedSlug]);

  const handlePayAndIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config || !config.onlinePurchaseEnabled) return;
    if (!selectedAmount || !recipientName.trim() || !recipientEmail.trim()) {
      setError('Please pick an amount and enter the recipient name and email.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const orderRes = await fetch(buildApiUrl('/api/public/gift-certificates/orders'), {
        method: 'POST',
        headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: selectedAmount,
          recipientName: recipientName.trim(),
          recipientEmail: recipientEmail.trim(),
          buyerName: buyerName.trim() || null,
          buyerEmail: buyerEmail.trim() || null,
          buyerMessage: buyerMessage.trim() || null,
          tenantSlug: config.tenantSlug || resolvedSlug || undefined,
        }),
      });
      if (!orderRes.ok) {
        const errBody = await orderRes.json().catch(() => null);
        setError(errBody?.message || errBody?.error || 'Could not start gift certificate payment.');
        setSubmitting(false);
        return;
      }

      const order = (await orderRes.json()) as GiftCertificateOrderResponse;
      const sdkLoaded = await ensureRazorpayScript();
      if (!sdkLoaded || !window.Razorpay) {
        setError('Could not load Razorpay checkout. Please try again or contact the host.');
        setSubmitting(false);
        return;
      }

      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency || 'INR',
        name: order.merchantName || order.tenantName,
        description: `Gift Certificate — ₹${order.amountInr.toLocaleString('en-IN')}`,
        order_id: order.orderId,
        prefill: {
          name: buyerName.trim() || undefined,
          email: buyerEmail.trim() || undefined,
        },
        handler: async (paymentResponse: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyRes = await fetch(buildApiUrl('/api/public/gift-certificates/verify'), {
              method: 'POST',
              headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpayOrderId: paymentResponse.razorpay_order_id,
                razorpayPaymentId: paymentResponse.razorpay_payment_id,
                razorpaySignature: paymentResponse.razorpay_signature,
                amount: selectedAmount,
                recipientName: recipientName.trim(),
                recipientEmail: recipientEmail.trim(),
                buyerName: buyerName.trim() || null,
                buyerEmail: buyerEmail.trim() || null,
                buyerMessage: buyerMessage.trim() || null,
                tenantSlug: config.tenantSlug || resolvedSlug || undefined,
              }),
            });
            if (!verifyRes.ok) {
              const errBody = await verifyRes.json().catch(() => null);
              setError(errBody?.message || 'Payment verification failed. Please contact the host with your payment reference.');
              return;
            }
            const cert = (await verifyRes.json()) as VerifiedGiftCertificate;
            setIssued(cert);
          } catch {
            setError('Could not confirm payment right now. Please contact the host.');
          } finally {
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => setSubmitting(false),
        },
      });
      rzp.open();
    } catch {
      setError('Could not start payment. Please check your connection and try again.');
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto max-w-lg px-4 py-8" data-testid="gift-certificates-page">
      <h1 className="text-2xl font-bold text-gray-900">
        {config?.tenantName ? `Gift a Stay at ${config.tenantName}` : 'Gift a Stay'}
      </h1>

      {loading ? (
        <div className="mt-6 rounded-xl border border-gray-200 bg-gray-50 p-5 text-sm text-gray-600">
          Loading gift certificate options...
        </div>
      ) : !config || !config.onlinePurchaseEnabled ? (
        <div
          className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"
          role="status"
          data-testid="gift-certificates-unavailable"
        >
          {config?.unavailableReason || "Gift certificates can't be bought online yet. Please ask the host."}
        </div>
      ) : issued ? (
        <section
          className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-emerald-950 space-y-3"
          data-testid="gift-certificate-issued-confirmation"
        >
          <h2 className="text-lg font-bold">Gift certificate sent!</h2>
          <p className="text-sm">
            We emailed your gift certificate worth <strong>₹{issued.amount.toLocaleString('en-IN')}</strong> to{' '}
            <strong>{issued.recipientName}</strong> ({issued.recipientEmail}).
          </p>
          <div className="rounded-xl border border-emerald-300 bg-white px-4 py-3 text-center">
            <div className="text-xs uppercase tracking-wide text-emerald-700">Certificate code</div>
            <div className="mt-1 font-mono text-xl font-bold text-gray-900" data-testid="gift-certificate-code">
              {issued.code}
            </div>
            {issued.expiresOn && (
              <div className="mt-1 text-xs text-gray-500">Valid until {issued.expiresOn}</div>
            )}
          </div>
          {issued.buyerEmail && (
            <p className="text-xs text-emerald-800">A payment receipt was also sent to {issued.buyerEmail}.</p>
          )}
        </section>
      ) : (
        <form onSubmit={handlePayAndIssue} className="mt-6 space-y-4 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm" data-testid="gift-certificate-purchase-form">
          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800" role="alert">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-gray-800 mb-2">Choose amount</label>
            <div className="flex flex-wrap gap-2" data-testid="gift-cert-amount-options">
              {config.allowedAmounts.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setSelectedAmount(amt)}
                  data-testid={`gift-cert-amount-${amt}`}
                  className={`min-h-[44px] rounded-xl border px-4 py-2 text-sm font-semibold transition ${
                    selectedAmount === amt
                      ? 'border-gray-900 bg-gray-900 text-white'
                      : 'border-gray-300 bg-white text-gray-800 hover:bg-gray-50'
                  }`}
                >
                  ₹{amt.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="gc-recipient-name" className="block text-xs font-medium text-gray-700">Recipient name *</label>
              <input
                id="gc-recipient-name"
                type="text"
                required
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                placeholder="Asha Sharma"
              />
            </div>
            <div>
              <label htmlFor="gc-recipient-email" className="block text-xs font-medium text-gray-700">Recipient email *</label>
              <input
                id="gc-recipient-email"
                type="email"
                required
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                placeholder="asha@example.com"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="gc-buyer-name" className="block text-xs font-medium text-gray-700">Your name</label>
              <input
                id="gc-buyer-name"
                type="text"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                placeholder="Ravi"
              />
            </div>
            <div>
              <label htmlFor="gc-buyer-email" className="block text-xs font-medium text-gray-700">Your email (for receipt)</label>
              <input
                id="gc-buyer-email"
                type="email"
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                placeholder="ravi@example.com"
              />
            </div>
          </div>

          <div>
            <label htmlFor="gc-message" className="block text-xs font-medium text-gray-700">Personal message (optional)</label>
            <textarea
              id="gc-message"
              rows={2}
              maxLength={500}
              value={buyerMessage}
              onChange={(e) => setBuyerMessage(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
              placeholder="Happy anniversary! Enjoy your getaway."
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !selectedAmount}
            data-testid="gift-cert-pay-btn"
            className="w-full min-h-[44px] rounded-xl bg-gray-900 px-4 py-3 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-50"
          >
            {submitting
              ? 'Opening payment...'
              : `Pay ₹${selectedAmount.toLocaleString('en-IN')} & Send Gift Certificate`}
          </button>
        </form>
      )}
    </main>
  );
}
