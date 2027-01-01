import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AlertCircle, CheckCircle2, Clock, Loader2, Lock, ShieldCheck } from 'lucide-react';
import SEO from '../components/SEO';
import { buildApiUrl, getApiHeaders } from '../api/client';
import { openPayLinkCheckout } from '../utils/payLinkCheckout';
import { brandButtonStyle } from '../utils/brandButtonStyle';
import { useTranslation } from '@/hooks/useTranslation';
import { guestErrorText, serverReason } from '@/utils/serverReason';

export interface QuickPayPackageInfo {
  packageCode: string;
  title: string;
  fixedAmountInr: number;
  currency: string;
  datesRequired: boolean;
  listingId?: number | null;
  listingName?: string | null;
  propertyName: string;
  hostLogoUrl?: string | null;
  brandColor?: string | null;
  mode: 'RAZORPAY' | 'UPI_QR' | 'UPI_DEEPLINK' | 'UNAVAILABLE' | string;
  razorpayKeyId?: string | null;
  upiVpa?: string | null;
  payeeName?: string | null;
}

interface QuickPayOrderResponse {
  mode: string;
  paymentId: number;
  amountInr: number;
  currency?: string;
  title?: string;
  propertyName?: string;
  orderId?: string | null;
  keyId?: string | null;
  amountPaise?: number | null;
  upiUri?: string | null;
  upiVpa?: string | null;
  payeeName?: string | null;
  txnRef?: string | null;
  qrCodeUrl?: string | null;
}

function formatInr(amount: number, currency = 'INR'): string {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(amount);
  } catch {
    return `₹${amount}`;
  }
}

/**
 * PAY-078: Standalone public Quick-Pay checkout (`/quick-pay/:packageCode`) reached from
 * a host's copy-paste "Pay Now" button on Instagram/WhatsApp/blog. The server always enforces
 * the fixed package price (`fixedAmountInr`) — the client never accepts an editable amount.
 */
export default function QuickPayPage() {
  const { t } = useTranslation();
  const { packageCode = '' } = useParams<{ packageCode: string }>();

  const [pkg, setPkg] = useState<QuickPayPackageInfo | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestEmail, setGuestEmail] = useState('');
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [upiOrder, setUpiOrder] = useState<QuickPayOrderResponse | null>(null);
  const [upiConfirming, setUpiConfirming] = useState(false);
  const [upiConfirmedMessage, setUpiConfirmedMessage] = useState<string | null>(null);

  const [paidReceipt, setPaidReceipt] = useState<{
    paymentId: number;
    amountInr: number;
    title: string;
    razorpayPaymentId?: string;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    fetch(buildApiUrl(`/api/guest/quick-pay/${encodeURIComponent(packageCode)}`), {
      headers: getApiHeaders(),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(serverReason(data) ?? 'This Quick-Pay link is unavailable or has expired.');
        }
        return data as QuickPayPackageInfo;
      })
      .then((info) => {
        if (!cancelled) {
          setPkg(info);
          setLoading(false);
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setLoadError(guestErrorText(e, t('r5.quickPay.loadLinkFailed')));
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [packageCode]);

  const handlePaySubmit = useCallback(
    async (e: FormEvent) => {
      e.preventDefault();
      if (!pkg || submitting) return;

      setActionError(null);
      if (!guestName.trim()) {
        setActionError(t('r5.quickPay.enterName'));
        return;
      }
      const digits = guestPhone.replace(/\D/g, '');
      if (digits.length < 10) {
        setActionError(t('r5.quickPay.invalidPhone'));
        return;
      }
      if (pkg.datesRequired && (!checkIn || !checkOut)) {
        setActionError(t('r5.quickPay.selectDates'));
        return;
      }
      if (pkg.datesRequired && checkOut <= checkIn) {
        setActionError(t('r5.quickPay.checkoutAfterCheckin'));
        return;
      }

      setSubmitting(true);
      try {
        const res = await fetch(buildApiUrl(`/api/guest/quick-pay/${encodeURIComponent(pkg.packageCode)}/order`), {
          method: 'POST',
          headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({
            guestName: guestName.trim(),
            guestPhone: guestPhone.trim(),
            ...(guestEmail.trim() ? { guestEmail: guestEmail.trim() } : {}),
            ...(pkg.datesRequired ? { checkIn, checkOut } : {}),
          }),
        });
        const data = (await res.json().catch(() => ({}))) as QuickPayOrderResponse;
        if (!res.ok) {
          throw new Error(serverReason(data) ?? 'Unable to start payment. Please try again.');
        }

        const mode = (data.mode || '').toUpperCase();
        if (mode === 'UPI_QR' || mode === 'UPI_DEEPLINK') {
          setUpiOrder(data);
          return;
        }

        if (mode === 'RAZORPAY' && data.orderId && data.keyId && typeof data.amountPaise === 'number' && data.amountPaise > 0) {
          const checkoutRes = await openPayLinkCheckout(
            {
              keyId: data.keyId,
              orderId: data.orderId,
              amountPaise: data.amountPaise,
              telemetrySurface: 'quick-pay',
            },
            data.propertyName || pkg.propertyName,
            data.title || pkg.title,
          );

          const verifyRes = await fetch(
            buildApiUrl(`/api/guest/quick-pay/${encodeURIComponent(pkg.packageCode)}/verify`),
            {
              method: 'POST',
              headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpayOrderId: checkoutRes.razorpay_order_id,
                razorpayPaymentId: checkoutRes.razorpay_payment_id,
                razorpaySignature: checkoutRes.razorpay_signature,
              }),
            },
          );
          const verifyData = (await verifyRes.json().catch(() => ({}))) as {
            verified?: boolean;
            paymentId?: number;
            amountInr?: number;
            title?: string;
            razorpayPaymentId?: string;
          };
          if (!verifyRes.ok || !verifyData.verified) {
            throw new Error(
              serverReason(verifyData) ??
                'Payment verification failed. If money was debited, contact the host with your payment reference.',
            );
          }

          setPaidReceipt({
            paymentId: verifyData.paymentId ?? data.paymentId,
            amountInr: verifyData.amountInr ?? pkg.fixedAmountInr,
            title: verifyData.title ?? pkg.title,
            razorpayPaymentId: verifyData.razorpayPaymentId ?? checkoutRes.razorpay_payment_id,
          });
          return;
        }

        throw new Error('Online payment is currently unavailable for this link. Please contact the host.');
      } catch (err: unknown) {
        setActionError(guestErrorText(err, t('r5.quickPay.paymentFailed')));
      } finally {
        setSubmitting(false);
      }
    },
    [pkg, submitting, guestName, guestPhone, guestEmail, checkIn, checkOut],
  );

  const handleUpiConfirm = useCallback(async () => {
    if (!pkg || !upiOrder) return;
    setUpiConfirming(true);
    setActionError(null);
    try {
      const res = await fetch(
        buildApiUrl(`/api/guest/quick-pay/${encodeURIComponent(pkg.packageCode)}/upi-confirm`),
        {
          method: 'POST',
          headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
          body: JSON.stringify({ paymentId: upiOrder.paymentId }),
        },
      );
      const data = (await res.json().catch(() => ({}))) as { message?: string };
      if (!res.ok) {
        throw new Error(serverReason(data) ?? 'Could not report UPI payment. Please try again.');
      }
      setUpiConfirmedMessage(
        data?.message ||
          t('r5.quickPay.reportThanks'),
      );
    } catch (err: unknown) {
      setActionError(guestErrorText(err, t('r5.quickPay.reportFailed')));
    } finally {
      setUpiConfirming(false);
    }
  }, [pkg, upiOrder]);

  return (
    <div
      data-testid="quick-pay-page"
      className="flex min-h-screen items-start justify-center bg-bg-page px-4 py-8 sm:py-12 pb-24 sm:pb-12"
    >
      <SEO title={pkg ? `${pkg.title} — ${pkg.propertyName}` : t('r5.quickPay.seoTitle')} description="Fast direct payment link" />

      <div className="w-full max-w-[460px] rounded-2xl border border-border-subtle bg-bg-surface p-5 sm:p-6 shadow-level1">
        {loading ? (
          <div data-testid="quick-pay-loading" role="status">
            <div className="flex items-center justify-center gap-2 text-sm font-medium text-text-secondary">
              <Loader2 className="h-4 w-4 animate-spin text-brand motion-reduce:animate-none" aria-hidden="true" />
              <span>{t('quickPay.loadingPaymentDetails')}</span>
            </div>
            <div className="mt-5 space-y-3 animate-pulse motion-reduce:animate-none" aria-hidden="true">
              <div className="h-6 w-3/5 rounded-md bg-bg-muted" />
              <div className="h-14 w-full rounded-xl bg-bg-muted" />
              <div className="h-11 w-full rounded-lg bg-bg-muted" />
              <div className="h-11 w-full rounded-lg bg-bg-muted" />
              <div className="h-12 w-full rounded-xl bg-bg-muted" />
            </div>
          </div>
        ) : loadError || !pkg ? (
          <div className="space-y-4">
            <div
              role="alert"
              data-testid="quick-pay-load-error"
              className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-red-900"
            >
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
              <div className="min-w-0">
                <h1 className="text-lg font-semibold text-red-950 break-words">{t('quickPay.linkUnavailable')}</h1>
                <p className="mt-1 text-sm leading-relaxed text-red-800 break-words">
                  {loadError || t('quickPay.linkNoLongerActive')}
                </p>
              </div>
            </div>
            <div data-testid="quick-pay-recovery-actions" className="pt-1">
              <Link
                to="/"
                data-testid="quick-pay-back-home"
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[color:var(--cta-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--text-on-cta)] no-underline shadow-level1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2"
              >
                {t('reviewSubmit.returnHomepage')}
              </Link>
            </div>
          </div>
        ) : (
          <>
            <header className="mb-5 flex items-center gap-3">
              {pkg.hostLogoUrl ? (
                <img
                  src={pkg.hostLogoUrl}
                  alt={pkg.propertyName}
                  className="h-11 w-11 shrink-0 rounded-xl border border-border-subtle object-cover"
                />
              ) : null}
              <div className="min-w-0">
                <p className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-text-muted">
                  <Lock className="h-3 w-3 text-emerald-700" aria-hidden="true" />
                  <span className="truncate">{pkg.propertyName}</span>
                </p>
                <h1 data-testid="quick-pay-title" className="mt-0.5 text-xl font-semibold tracking-tight text-text-primary">
                  {pkg.title}
                </h1>
              </div>
            </header>

            <div
              data-testid="quick-pay-amount-banner"
              className="mb-5 flex items-center justify-between rounded-xl border border-border-subtle bg-bg-subtle px-4 py-3.5"
            >
              <span className="text-sm font-medium text-text-secondary">{t('quickPay.fixedPackagePrice')}</span>
              <strong data-testid="quick-pay-fixed-amount" className="text-2xl font-bold tabular-nums text-text-primary">
                {formatInr(pkg.fixedAmountInr, pkg.currency)}
              </strong>
            </div>

            {paidReceipt ? (
              <div
                role="status"
                data-testid="quick-pay-receipt"
                className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950"
              >
                <div className="flex items-start gap-3">
                  <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg font-semibold">{t('quickPay.paymentConfirmed')}</h2>
                    <p className="mt-1 text-sm text-emerald-900">
                      {t('quickPay.paidPrefix')}{' '}
                      <strong className="tabular-nums">{formatInr(paidReceipt.amountInr, pkg.currency)}</strong>{' '}
                      {t('quickPay.paidForTitle', { title: paidReceipt.title })}
                    </p>
                    {paidReceipt.razorpayPaymentId && (
                      <p className="mt-2 inline-flex rounded-md border border-emerald-200 bg-white/80 px-2.5 py-1 text-xs font-medium text-stone-800">
                        {t('guestLogin.reference', { id: paidReceipt.razorpayPaymentId })}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ) : upiOrder ? (
              <div data-testid="quick-pay-upi-panel" className="flex flex-col gap-3.5">
                <p className="text-sm leading-relaxed text-text-secondary">
                  {t('quickPay.scanOrTapToPay')}{' '}
                  <strong className="tabular-nums text-text-primary">{formatInr(upiOrder.amountInr, pkg.currency)}</strong>{' '}
                  {t('quickPay.toConnector')}{' '}
                  <strong className="text-text-primary">{upiOrder.payeeName || pkg.propertyName}</strong>.
                </p>
                {upiOrder.qrCodeUrl && (
                  <div className="flex justify-center">
                    <img
                      src={upiOrder.qrCodeUrl}
                      alt="UPI QR code"
                      data-testid="quick-pay-upi-qr"
                      className="h-48 w-48 rounded-xl border border-border-subtle bg-white p-2 object-contain"
                    />
                  </div>
                )}
                {upiOrder.upiVpa && (
                  <p className="text-center text-sm text-text-secondary">
                    {t('quickPay.upiIdLabel')}{' '}
                    <strong data-testid="quick-pay-upi-vpa" className="text-text-primary break-all">{upiOrder.upiVpa}</strong>
                  </p>
                )}
                {upiOrder.upiUri && (
                  <a
                    href={upiOrder.upiUri}
                    data-testid="quick-pay-upi-deeplink"
                    className="inline-flex min-h-[48px] w-full items-center justify-center rounded-xl bg-emerald-700 px-4 py-3 text-center text-base font-semibold text-white no-underline shadow-level1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2"
                    style={brandButtonStyle(pkg.brandColor)}
                  >
                    {t('quickPay.openUpiApp')}
                  </a>
                )}
                {upiConfirmedMessage ? (
                  <div
                    role="status"
                    data-testid="quick-pay-upi-confirmed"
                    className="flex items-start gap-2.5 rounded-xl border border-blue-200 bg-blue-50 p-3.5 text-sm text-blue-950"
                  >
                    <Clock className="mt-0.5 h-4 w-4 shrink-0 text-blue-700" aria-hidden="true" />
                    <span>{upiConfirmedMessage}</span>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="quick-pay-upi-confirm-btn"
                    disabled={upiConfirming}
                    onClick={() => { void handleUpiConfirm(); }}
                    className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-border-default bg-bg-surface px-4 py-3 text-sm font-semibold text-text-primary transition-colors hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:opacity-60"
                  >
                    {upiConfirming && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                    <span>{upiConfirming ? t('quickPay.reportingPayment') : t('quickPay.iHavePaid')}</span>
                  </button>
                )}
                {actionError && (
                  <div
                    role="alert"
                    data-testid="quick-pay-error"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                    <span>{actionError}</span>
                  </div>
                )}
              </div>
            ) : (pkg.mode || '').toUpperCase() === 'UNAVAILABLE' ? (
              <div className="space-y-4">
                <div
                  role="alert"
                  data-testid="quick-pay-unavailable"
                  className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                  <span>{t('quickPay.onlinePaymentNotEnabled', { property: pkg.propertyName })}</span>
                </div>
                <Link
                  to="/"
                  data-testid="quick-pay-unavailable-back-home"
                  className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-border-subtle bg-bg-surface px-5 py-2.5 text-sm font-semibold text-text-primary no-underline transition-colors hover:bg-bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2"
                >
                  {t('reviewSubmit.returnHomepage')}
                </Link>
              </div>
            ) : (
              <form onSubmit={(e) => { void handlePaySubmit(e); }} className="flex flex-col gap-3.5">
                <div>
                  <label htmlFor="qp-name" className="mb-1 block text-xs font-semibold text-text-primary">
                    {t('checkout.fullName')} *
                  </label>
                  <input
                    id="qp-name"
                    data-testid="quick-pay-name"
                    type="text"
                    required
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder={t('quickPay.yourNamePlaceholder')}
                    className="min-h-[44px] w-full rounded-lg border border-border-input bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  />
                </div>

                <div>
                  <label htmlFor="qp-phone" className="mb-1 block text-xs font-semibold text-text-primary">
                    {t('checkout.phoneNumber')} *
                  </label>
                  <input
                    id="qp-phone"
                    data-testid="quick-pay-phone"
                    type="tel"
                    inputMode="tel"
                    required
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder={t('quickPay.mobilePlaceholder')}
                    className="min-h-[44px] w-full rounded-lg border border-border-input bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  />
                </div>

                <div>
                  <label htmlFor="qp-email" className="mb-1 block text-xs font-semibold text-text-primary">
                    {t('checkout.email')} <span className="font-normal text-text-muted">{t('reviewSubmit.optionalParen')}</span>
                  </label>
                  <input
                    id="qp-email"
                    data-testid="quick-pay-email"
                    type="email"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    placeholder={t('yourBooking.directPassEmailPlaceholder')}
                    className="min-h-[44px] w-full rounded-lg border border-border-input bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary placeholder:text-text-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  />
                </div>

                {pkg.datesRequired && (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="qp-checkin" className="mb-1 block text-xs font-semibold text-text-primary">
                        {t('searchPage.checkIn')} *
                      </label>
                      <input
                        id="qp-checkin"
                        data-testid="quick-pay-checkin"
                        type="date"
                        required
                        value={checkIn}
                        onChange={(e) => setCheckIn(e.target.value)}
                        className="min-h-[44px] w-full rounded-lg border border-border-input bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      />
                    </div>
                    <div>
                      <label htmlFor="qp-checkout" className="mb-1 block text-xs font-semibold text-text-primary">
                        {t('searchPage.checkOut')} *
                      </label>
                      <input
                        id="qp-checkout"
                        data-testid="quick-pay-checkout"
                        type="date"
                        required
                        min={checkIn || undefined}
                        value={checkOut}
                        onChange={(e) => setCheckOut(e.target.value)}
                        className="min-h-[44px] w-full rounded-lg border border-border-input bg-bg-surface px-3 py-2 text-base sm:text-sm text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      />
                    </div>
                  </div>
                )}

                {actionError && (
                  <div
                    role="alert"
                    data-testid="quick-pay-error"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                    <span>{actionError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  data-testid="quick-pay-submit-btn"
                  disabled={submitting}
                  className="mt-1 inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-base font-semibold text-white shadow-level1 transition-opacity hover:opacity-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-700 focus-visible:ring-offset-2 disabled:opacity-60"
                  style={brandButtonStyle(pkg.brandColor)}
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
                  <span>
                    {submitting
                      ? t('quickPay.startingPayment')
                      : t('quickPay.payAmount', { amount: formatInr(pkg.fixedAmountInr, pkg.currency) })}
                  </span>
                </button>

                <p className="flex items-center justify-center gap-1.5 text-center text-xs text-text-muted" data-testid="quick-pay-trust-badge">
                  <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
                  <span>{t('quickPay.protectedDirectPayment')}</span>
                </p>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
