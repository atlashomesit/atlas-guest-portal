import React, { useEffect, useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import SEO from '@/components/SEO';
import { loadRazorpayCheckout } from '@/components/qrmenu/payNow';
import { failureDetailsFromRazorpayEvent, reportOrderPaymentFailure } from '@/api/paymentFailureClient';
import { isRazorpayDomainOrBusinessFailure, mapRazorpayFailureCode } from '@/utils/razorpayGuestErrors';
import { getTenantContext } from '@/tenant/tenantContext';
import { getTenantSlug } from '@/tenant/tenantResolver';
import { useTranslation } from '@/hooks/useTranslation';
import { translate } from '@/i18n/i18n';
import { guestErrorText, serverReason } from '@/utils/serverReason';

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

function defaultUnavailableText(): string {
  return translate('r5.gift.unavailableDefault');
}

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
  const [unavailableReason, setUnavailableReason] = useState<string>(defaultUnavailableText());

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
              : defaultUnavailableText(),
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
          setUnavailableReason(defaultUnavailableText());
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
      setError(t('r5.gift.recipientInvalid'));
      return;
    }
    if (cleanBuyerEmail && !cleanBuyerEmail.includes('@')) {
      setError(t('r5.gift.buyerEmailInvalid'));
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
        | Partial<GiftCertificateOrderResponse>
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
        setError(serverReason(orderData) ?? t('r5.gift.startFailed'));
        setSubmitting(false);
        return;
      }

      await loadRazorpayCheckout();
      const RazorpayCtor = (window as unknown as {
        Razorpay?: new (opts: Record<string, unknown>) => {
          open: () => void;
          on?: (event: string, cb: (res: unknown) => void) => void;
        };
      }).Razorpay;

      if (typeof RazorpayCtor !== 'function') {
        setError(t('r5.gift.windowFailed'));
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
        description: t('r5.gift.description', { amount: formatInr(orderAmountInr) }),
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
              | Partial<VerifiedGiftCertificate>
              | null;

            if (!verifyRes.ok || !verified || typeof verified.code !== 'string' || !verified.code.trim()) {
              setError(serverReason(verified) ?? t('r5.gift.verifyPending'));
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
              t('r5.gift.verifyError'),
            );
          } finally {
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
            setError(t('r5.gift.notCompleted'));
          },
        },
      });

      if (typeof checkout.on === 'function') {
        checkout.on('payment.failed', (failRes: unknown) => {
          const details = failureDetailsFromRazorpayEvent(failRes);
          reportOrderPaymentFailure(effectiveSlug, 'gift-certificates', {
            ...details,
            orderId: orderData.orderId || details.orderId,
          });
          setSubmitting(false);
          setError(
            isRazorpayDomainOrBusinessFailure(details)
              ? mapRazorpayFailureCode(details.code ?? undefined, details.description ?? undefined, details.reason, details.source)
              : t('r5.gift.paymentFailed'),
          );
        });
      }

      checkout.open();
    } catch (err) {
      setError(guestErrorText(err, t('r5.gift.checkoutFailed')));
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-bg-page">
      <div className="mx-auto max-w-lg px-4 py-6 sm:py-10" data-testid="gift-certificates-page">
        <SEO title={t('giftCertificates.heading')} description={t('giftCertificates.seoDescription')} />
        <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1">
        <h1 className="text-xl sm:text-2xl font-bold text-text-primary">{t('giftCertificates.heading')}</h1>
      {config?.tenantName && (
        <p className="mt-1 text-sm text-text-secondary">
          {t('giftCertificates.sendForPrefix')}{' '}
          <span className="font-medium text-text-primary">{config.tenantName}</span>.
        </p>
      )}

      {loading ? (
        <div
          className="mt-5 rounded-xl border border-border-subtle bg-bg-page p-5 text-sm text-text-secondary"
          role="status"
          data-testid="gift-certificates-loading"
        >
          {t('giftCertificates.loadingOptions')}
        </div>
      ) : !config ? (
        <div className="mt-5 space-y-4">
          <div
            className="rounded-xl border border-amber-200 bg-amber-50 p-4 sm:p-5 text-sm text-amber-900"
            role="status"
            data-testid="gift-certificates-unavailable"
          >
            {unavailableReason}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <a
              href="/"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-xl border border-border-subtle bg-bg-page px-5 py-2.5 text-sm font-semibold text-text-primary hover:bg-bg-muted transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cta-primary"
            >
              {t('favorites.backToHome')}
            </a>
          </div>
        </div>
      ) : issuedCert ? (
        <section
          className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950"
          role="status"
          data-testid="gift-certificate-confirmation"
        >
          <h2 className="text-lg font-bold text-emerald-900">{t('giftCertificates.issuedHeading')}</h2>
          <p className="mt-1 text-sm text-emerald-800">
            {t('giftCertificates.emailedTo', { email: issuedCert.recipientEmail })}
          </p>
          <div className="mt-4 rounded-xl border border-emerald-300 bg-white p-4 text-center">
            <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{t('giftCertificates.certificateCode')}</p>
            <p className="mt-1 font-mono text-xl font-bold tracking-wider text-text-primary">
              {issuedCert.code}
            </p>
            <p className="mt-2 text-sm text-text-secondary">
              {t('giftCertificates.remainingBalance')}{' '}
              <span className="font-semibold">{formatInr(issuedCert.remainingBalance)}</span>
            </p>
            {issuedCert.expiresOn && (
              <p className="mt-1 text-xs text-text-muted">
                {t('giftCertificates.validUntil', { date: issuedCert.expiresOn })}
              </p>
            )}
          </div>
        </section>
      ) : (
        <form onSubmit={handleSubmit} className="mt-5 space-y-5" noValidate>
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
            <legend className="text-sm font-semibold text-text-primary">{t('giftCertificates.chooseAmount')}</legend>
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
                    className={`min-h-11 rounded-xl border px-3 py-2 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cta-primary focus-visible:ring-offset-2 ${
                      isSelected
                        ? 'border-cta-primary bg-cta-primary text-[var(--text-on-cta)]'
                        : 'border-border-subtle bg-bg-surface text-text-primary hover:border-text-primary'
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
              <label htmlFor="gc-recipient-name" className="block text-sm font-medium text-text-primary">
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
                className="mt-1 block min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary focus:border-cta-primary focus:outline-none focus:ring-2 focus:ring-cta-primary/20"
              />
            </div>

            <div>
              <label htmlFor="gc-recipient-email" className="block text-sm font-medium text-text-primary">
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
                className="mt-1 block min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary focus:border-cta-primary focus:outline-none focus:ring-2 focus:ring-cta-primary/20"
              />
            </div>

            <div>
              <label htmlFor="gc-buyer-name" className="block text-sm font-medium text-text-primary">
                {t('giftCertificates.yourNameOptional')}
              </label>
              <input
                id="gc-buyer-name"
                type="text"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
                disabled={submitting}
                placeholder={t('giftCertificates.buyerNamePlaceholder')}
                className="mt-1 block min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary focus:border-cta-primary focus:outline-none focus:ring-2 focus:ring-cta-primary/20"
              />
            </div>

            <div>
              <label htmlFor="gc-buyer-email" className="block text-sm font-medium text-text-primary">
                {t('giftCertificates.yourEmailOptional')}
              </label>
              <input
                id="gc-buyer-email"
                type="email"
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                disabled={submitting}
                placeholder={t('yourBooking.directPassEmailPlaceholder')}
                className="mt-1 block min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary focus:border-cta-primary focus:outline-none focus:ring-2 focus:ring-cta-primary/20"
              />
            </div>

            <div>
              <label htmlFor="gc-buyer-message" className="block text-sm font-medium text-text-primary">
                {t('giftCertificates.personalMessageOptional')}
              </label>
              <textarea
                id="gc-buyer-message"
                rows={3}
                value={buyerMessage}
                onChange={(e) => setBuyerMessage(e.target.value)}
                disabled={submitting}
                placeholder={t('giftCertificates.personalMessagePlaceholder')}
                className="mt-1 block w-full rounded-xl border border-border-subtle bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary focus:border-cta-primary focus:outline-none focus:ring-2 focus:ring-cta-primary/20"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting || selectedAmount === null}
            data-testid="gift-pay-btn"
            className="min-h-11 w-full rounded-xl bg-cta-primary px-4 py-3 text-sm font-semibold text-[var(--text-on-cta)] transition hover:bg-cta-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cta-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting
              ? t('giftCertificates.processingPayment')
              : selectedAmount !== null
                ? t('giftCertificates.payAmountAndSend', { amount: formatInr(selectedAmount) })
                : t('giftCertificates.payAndSend')}
          </button>
        </form>
      )}
        </div>
      </div>
    </div>
  );
}
