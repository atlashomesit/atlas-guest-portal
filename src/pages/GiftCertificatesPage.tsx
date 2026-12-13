import React, { useEffect, useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import SEO from '@/components/SEO';
import { loadRazorpayCheckout } from '@/components/qrmenu/payNow';
import { getTenantContext } from '@/tenant/tenantContext';
import { getTenantSlug } from '@/tenant/tenantResolver';
import { useTranslation } from '@/hooks/useTranslation';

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

interface RazorpayHandlerResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

const DEFAULT_UNAVAILABLE_MESSAGE =
  "Gift certificates can't be bought online yet. Please ask the host.";

function resolveEffectiveTenantSlug(): string | undefined {
  const fromContext = getTenantContext()?.slug?.trim();
  if (fromContext) return fromContext;
  const fromResolver = getTenantSlug()?.trim();
  return fromResolver || undefined;
}

function formatInr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

/**
 * BNB-106: Public gift certificate purchase wired to PublicGiftCertificatesController & host Razorpay checkout.
 * Never invents amounts client-side and never displays a certificate code before server-verified Razorpay capture.
 */
export default function GiftCertificatesPage() {
  const { t } = useTranslation();
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<GiftCertificateConfig | null>(null);
  const [unavailableReason, setUnavailableReason] = useState<string>(DEFAULT_UNAVAILABLE_MESSAGE);

  const [selectedAmount, setSelectedAmount] = useState<number | null>(null);
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [buyerMessage, setBuyerMessage] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [issuedCert, setIssuedCert] = useState<VerifiedGiftCertificate | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadConfig() {
      setLoading(true);
      try {
        const tenantSlug = resolveEffectiveTenantSlug();
        const path = tenantSlug
          ? `/api/public/gift-certificates/config?tenantSlug=${encodeURIComponent(tenantSlug)}`
          : '/api/public/gift-certificates/config';
        const res = await fetch(buildApiUrl(path), {
          method: 'GET',
          headers: getApiHeaders(tenantSlug),
        });
        const data = (await res.json().catch(() => null)) as Partial<GiftCertificateConfig> | null;
        if (cancelled) return;

        const allowed = Array.isArray(data?.allowedAmounts)
          ? data.allowedAmounts.filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0)
          : [];

        if (!res.ok || !data || data.onlinePurchaseEnabled !== true || allowed.length === 0) {
          setConfig(null);
          setUnavailableReason(
            typeof data?.unavailableReason === 'string' && data.unavailableReason.trim()
              ? data.unavailableReason.trim()
              : DEFAULT_UNAVAILABLE_MESSAGE,
          );
          return;
        }

        const resolvedConfig: GiftCertificateConfig = {
          tenantSlug: data.tenantSlug || tenantSlug || '',
          tenantName: data.tenantName || getTenantContext()?.name || 'this host',
          onlinePurchaseEnabled: true,
          allowedAmounts: allowed,
          currency: data.currency || 'INR',
          unavailableReason: data.unavailableReason ?? null,
        };
        setConfig(resolvedConfig);
        setSelectedAmount(allowed[0]);
      } catch {
        if (!cancelled) {
          setConfig(null);
          setUnavailableReason(DEFAULT_UNAVAILABLE_MESSAGE);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadConfig();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config || selectedAmount === null || submitting) return;

    const cleanRecipientName = recipientName.trim();
    const cleanRecipientEmail = recipientEmail.trim();
    const cleanBuyerName = buyerName.trim() || null;
    const cleanBuyerEmail = buyerEmail.trim() || null;
    const cleanBuyerMessage = buyerMessage.trim() || null;

    if (!cleanRecipientName || !cleanRecipientEmail || !cleanRecipientEmail.includes('@')) {
      setError('Please enter the recipient name and a valid recipient email.');
      return;
    }
    if (cleanBuyerEmail && !cleanBuyerEmail.includes('@')) {
      setError('Please enter a valid email address for your receipt.');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const effectiveSlug = config.tenantSlug || resolveEffectiveTenantSlug();
      const headers = {
        ...getApiHeaders(effectiveSlug),
        'Content-Type': 'application/json',
      };

      const orderRes = await fetch(buildApiUrl('/api/public/gift-certificates/orders'), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          amount: selectedAmount,
          recipientName: cleanRecipientName,
          recipientEmail: cleanRecipientEmail,
          buyerName: cleanBuyerName,
          buyerEmail: cleanBuyerEmail,
          buyerMessage: cleanBuyerMessage,
          tenantSlug: effectiveSlug,
        }),
      });
      const orderData = (await orderRes.json().catch(() => null)) as
        | (Partial<GiftCertificateOrderResponse> & { message?: string; error?: string })
        | null;

      if (
        !orderRes.ok ||
        !orderData ||
        typeof orderData.orderId !== 'string' ||
        typeof orderData.keyId !== 'string' ||
        typeof orderData.amountPaise !== 'number' ||
        !Number.isFinite(orderData.amountPaise) ||
        orderData.amountPaise <= 0
      ) {
        setError(
          orderData?.message ||
            'Could not start online gift certificate payment right now. Nothing was charged.',
        );
        setSubmitting(false);
        return;
      }

      await loadRazorpayCheckout();
      const RazorpayCtor = (window as unknown as {
        Razorpay?: new (opts: Record<string, unknown>) => {
          open: () => void;
          on?: (event: string, cb: () => void) => void;
        };
      }).Razorpay;

      if (typeof RazorpayCtor !== 'function') {
        setError('Secure payment window could not be opened. Nothing was charged.');
        setSubmitting(false);
        return;
      }

      const orderAmountInr =
        typeof orderData.amountInr === 'number' ? orderData.amountInr : selectedAmount;

      const checkout = new RazorpayCtor({
        key: orderData.keyId,
        order_id: orderData.orderId,
        amount: orderData.amountPaise,
        currency: orderData.currency || config.currency || 'INR',
        name: orderData.merchantName || orderData.tenantName || config.tenantName,
        description: `Gift Certificate (${formatInr(orderAmountInr)})`,
        prefill: {
          name: cleanBuyerName ?? undefined,
          email: cleanBuyerEmail ?? undefined,
        },
        handler: async (rzpResponse: RazorpayHandlerResponse) => {
          try {
            const verifyRes = await fetch(buildApiUrl('/api/public/gift-certificates/verify'), {
              method: 'POST',
              headers,
              body: JSON.stringify({
                razorpayOrderId: rzpResponse.razorpay_order_id,
                razorpayPaymentId: rzpResponse.razorpay_payment_id,
                razorpaySignature: rzpResponse.razorpay_signature,
                amount: orderAmountInr,
                recipientName: cleanRecipientName,
                recipientEmail: cleanRecipientEmail,
                buyerName: cleanBuyerName,
                buyerEmail: cleanBuyerEmail,
                buyerMessage: cleanBuyerMessage,
                tenantSlug: effectiveSlug,
              }),
            });
            const verified = (await verifyRes.json().catch(() => null)) as
              | (Partial<VerifiedGiftCertificate> & { message?: string; error?: string })
              | null;

            if (!verifyRes.ok || !verified || typeof verified.code !== 'string' || !verified.code.trim()) {
              setError(
                verified?.message ||
                  'Payment could not be verified yet, so no gift certificate was issued. Please contact the host if money was debited.',
              );
              return;
            }

            setIssuedCert({
              code: verified.code,
              amount: typeof verified.amount === 'number' ? verified.amount : orderAmountInr,
              remainingBalance:
                typeof verified.remainingBalance === 'number'
                  ? verified.remainingBalance
                  : orderAmountInr,
              recipientName: verified.recipientName || cleanRecipientName,
              recipientEmail: verified.recipientEmail || cleanRecipientEmail,
              buyerEmail: verified.buyerEmail ?? cleanBuyerEmail,
              buyerMessage: verified.buyerMessage ?? cleanBuyerMessage,
              expiresOn: verified.expiresOn ?? null,
              status: verified.status || 'Active',
              reused: verified.reused,
            });
            setError(null);
          } catch {
            setError(
              'Could not verify payment with the server. Please contact the host before trying again.',
            );
          } finally {
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
            setError('Payment was not completed. No gift certificate was issued.');
          },
        },
      });

      if (typeof checkout.on === 'function') {
        checkout.on('payment.failed', () => {
          setSubmitting(false);
          setError('Payment failed. You have not been charged and no gift certificate was issued.');
        });
      }

      checkout.open();
    } catch (err) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not start gift certificate checkout. Please try again.',
      );
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-bg-page">
      <main className="mx-auto max-w-lg px-4 py-8" data-testid="gift-certificates-page">
        <SEO title={t('giftCertificates.heading')} description={t('giftCertificates.seoDescription')} />
        <h1 className="text-2xl font-bold text-gray-900">{t('giftCertificates.heading')}</h1>
      {config?.tenantName && (
        <p className="mt-1 text-sm text-gray-600">
          {t('giftCertificates.sendForPrefix')}{' '}
          <span className="font-medium text-gray-900">{config.tenantName}</span>.
        </p>
      )}

      {loading ? (
        <div
          className="mt-6 rounded-xl border border-gray-200 bg-gray-50 p-5 text-sm text-gray-700"
          role="status"
          data-testid="gift-certificates-loading"
        >
          {t('giftCertificates.loadingOptions')}
        </div>
      ) : !config ? (
        <div
          className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900"
          role="status"
          data-testid="gift-certificates-unavailable"
        >
          {unavailableReason}
        </div>
      ) : issuedCert ? (
        <section
          className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950"
          role="status"
          data-testid="gift-certificate-confirmation"
        >
          <h2 className="text-lg font-bold text-emerald-900">{t('giftCertificates.issuedHeading')}</h2>
          <p className="mt-1 text-sm text-emerald-800">
            {t('giftCertificates.emailedTo', { email: issuedCert.recipientEmail })}
          </p>
          <div className="mt-4 rounded-xl border border-emerald-300 bg-white p-4 text-center">
            <p className="text-xs font-medium uppercase tracking-wide text-gray-500">{t('giftCertificates.certificateCode')}</p>
            <p className="mt-1 font-mono text-xl font-bold tracking-wider text-gray-900">
              {issuedCert.code}
            </p>
            <p className="mt-2 text-sm text-gray-700">
              {t('giftCertificates.remainingBalance')}{' '}
              <span className="font-semibold">{formatInr(issuedCert.remainingBalance)}</span>
            </p>
            {issuedCert.expiresOn && (
              <p className="mt-1 text-xs text-gray-500">
                {t('giftCertificates.validUntil', { date: issuedCert.expiresOn })}
              </p>
            )}
          </div>
        </section>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
          {error && (
            <div
              className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"
              role="alert"
              data-testid="gift-certificates-error"
            >
              {error}
            </div>
          )}

          <fieldset>
            <legend className="text-sm font-semibold text-gray-900">{t('giftCertificates.chooseAmount')}</legend>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {config.allowedAmounts.map((amt) => {
                const isSelected = selectedAmount === amt;
                return (
                  <button
                    key={amt}
                    type="button"
                    aria-pressed={isSelected}
                    data-testid={`gift-amount-${amt}`}
                    onClick={() => setSelectedAmount(amt)}
                    disabled={submitting}
                    className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-2 ${
                      isSelected
                        ? 'border-gray-900 bg-gray-900 text-white'
                        : 'border-gray-300 bg-white text-gray-900 hover:border-gray-500'
                    }`}
                  >
                    {formatInr(amt)}
                  </button>
                );
              })}
            </div>
          </fieldset>

          <div className="space-y-4">
            <div>
              <label htmlFor="gc-recipient-name" className="block text-sm font-medium text-gray-900">
                {t('giftCertificates.recipientName')}
              </label>
              <input
                id="gc-recipient-name"
                type="text"
                required
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                disabled={submitting}
                placeholder={t('giftCertificates.recipientNamePlaceholder')}
                className="mt-1 block min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/20"
              />
            </div>

            <div>
              <label htmlFor="gc-recipient-email" className="block text-sm font-medium text-gray-900">
                {t('giftCertificates.recipientEmail')}
              </label>
              <input
                id="gc-recipient-email"
                type="email"
                required
                value={recipientEmail}
                onChange={(e) => setRecipientEmail(e.target.value)}
                disabled={submitting}
                placeholder={t('giftCertificates.recipientEmailPlaceholder')}
                className="mt-1 block min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/20"
              />
            </div>

            <div>
              <label htmlFor="gc-buyer-name" className="block text-sm font-medium text-gray-900">
                {t('giftCertificates.yourNameOptional')}
              </label>
              <input
                id="gc-buyer-name"
                type="text"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                disabled={submitting}
                placeholder={t('giftCertificates.buyerNamePlaceholder')}
                className="mt-1 block min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/20"
              />
            </div>

            <div>
              <label htmlFor="gc-buyer-email" className="block text-sm font-medium text-gray-900">
                {t('giftCertificates.yourEmailOptional')}
              </label>
              <input
                id="gc-buyer-email"
                type="email"
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                disabled={submitting}
                placeholder={t('yourBooking.directPassEmailPlaceholder')}
                className="mt-1 block min-h-11 w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/20"
              />
            </div>

            <div>
              <label htmlFor="gc-buyer-message" className="block text-sm font-medium text-gray-900">
                {t('giftCertificates.personalMessageOptional')}
              </label>
              <textarea
                id="gc-buyer-message"
                rows={3}
                value={buyerMessage}
                onChange={(e) => setBuyerMessage(e.target.value)}
                disabled={submitting}
                placeholder={t('giftCertificates.personalMessagePlaceholder')}
                className="mt-1 block w-full rounded-xl border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:border-gray-900 focus:outline-none focus:ring-2 focus:ring-gray-900/20"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || selectedAmount === null}
            data-testid="gift-pay-btn"
            className="min-h-11 w-full rounded-xl bg-gray-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-gray-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gray-900 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting
              ? t('giftCertificates.processingPayment')
              : selectedAmount !== null
                ? t('giftCertificates.payAmountAndSend', { amount: formatInr(selectedAmount) })
                : t('giftCertificates.payAndSend')}
          </button>
        </form>
      )}
      </main>
    </div>
  );
}
