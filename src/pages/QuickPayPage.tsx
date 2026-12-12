import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useParams } from 'react-router-dom';
import SEO from '../components/SEO';
import { buildApiUrl, getApiHeaders } from '../api/client';
import { openPayLinkCheckout, PayLinkCheckoutError } from '../utils/payLinkCheckout';
import { brandButtonStyle } from '../utils/brandButtonStyle';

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
          throw new Error(
            typeof data?.message === 'string' && data.message.trim()
              ? data.message
              : 'This Quick-Pay link is unavailable or has expired.',
          );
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
          setLoadError(e instanceof Error ? e.message : 'Unable to load this Quick-Pay link.');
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
        setActionError('Please enter your name.');
        return;
      }
      const digits = guestPhone.replace(/\D/g, '');
      if (digits.length < 10) {
        setActionError('Please enter a valid 10-digit phone number.');
        return;
      }
      if (pkg.datesRequired && (!checkIn || !checkOut)) {
        setActionError('Please select check-in and check-out dates for this package.');
        return;
      }
      if (pkg.datesRequired && checkOut <= checkIn) {
        setActionError('Check-out date must be after check-in date.');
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
        const data = (await res.json().catch(() => ({}))) as QuickPayOrderResponse & { message?: string };
        if (!res.ok) {
          throw new Error(data?.message || 'Unable to start payment. Please try again.');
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
            message?: string;
          };
          if (!verifyRes.ok || !verifyData.verified) {
            throw new Error(
              verifyData.message ||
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
        if (err instanceof PayLinkCheckoutError) {
          setActionError(err.message);
        } else {
          setActionError(err instanceof Error ? err.message : 'Unable to complete payment.');
        }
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
        throw new Error(data?.message || 'Could not report UPI payment. Please try again.');
      }
      setUpiConfirmedMessage(
        data?.message ||
          'Thank you! We have notified the host. Your payment stays pending until the host confirms receipt.',
      );
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Could not report payment.');
    } finally {
      setUpiConfirming(false);
    }
  }, [pkg, upiOrder]);

  return (
    <div
      data-testid="quick-pay-page"
      style={{
        minHeight: '100vh',
        background: '#f8fafc',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'flex-start',
        padding: '32px 16px',
      }}
    >
      <SEO title={pkg ? `${pkg.title} — ${pkg.propertyName}` : 'Quick Pay'} description="Fast direct payment link" />

      <div
        style={{
          width: '100%',
          maxWidth: 460,
          background: '#ffffff',
          borderRadius: 16,
          border: '1px solid #e2e8f0',
          boxShadow: '0 4px 16px rgba(15, 23, 42, 0.06)',
          padding: 24,
        }}
      >
        {loading ? (
          <p data-testid="quick-pay-loading" style={{ textAlign: 'center', color: '#64748b' }}>
            Loading payment details…
          </p>
        ) : loadError || !pkg ? (
          <div role="alert" data-testid="quick-pay-load-error">
            <h1 style={{ margin: '0 0 8px', fontSize: 20, color: '#0f172a' }}>Payment link unavailable</h1>
            <p style={{ margin: 0, color: '#475569', fontSize: 14 }}>
              {loadError || 'This Quick-Pay link is no longer active.'}
            </p>
          </div>
        ) : (
          <>
            <header style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
              {pkg.hostLogoUrl ? (
                <img
                  src={pkg.hostLogoUrl}
                  alt={pkg.propertyName}
                  style={{ width: 44, height: 44, borderRadius: 10, objectFit: 'cover' }}
                />
              ) : null}
              <div>
                <p style={{ margin: 0, fontSize: 13, color: '#64748b', fontWeight: 600 }}>{pkg.propertyName}</p>
                <h1 data-testid="quick-pay-title" style={{ margin: '2px 0 0', fontSize: 20, color: '#0f172a' }}>
                  {pkg.title}
                </h1>
              </div>
            </header>

            <div
              data-testid="quick-pay-amount-banner"
              style={{
                background: '#f1f5f9',
                borderRadius: 12,
                padding: '14px 16px',
                marginBottom: 20,
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span style={{ fontSize: 14, color: '#475569' }}>Fixed package price</span>
              <strong data-testid="quick-pay-fixed-amount" style={{ fontSize: 22, color: '#0f172a' }}>
                {formatInr(pkg.fixedAmountInr, pkg.currency)}
              </strong>
            </div>

            {paidReceipt ? (
              <div
                role="status"
                data-testid="quick-pay-receipt"
                style={{
                  background: '#ecfdf5',
                  border: '1px solid #6ee7b7',
                  borderRadius: 12,
                  padding: 16,
                  color: '#065f46',
                }}
              >
                <h2 style={{ margin: '0 0 6px', fontSize: 18 }}>Payment confirmed</h2>
                <p style={{ margin: '0 0 6px', fontSize: 14 }}>
                  Paid <strong>{formatInr(paidReceipt.amountInr, pkg.currency)}</strong> for {paidReceipt.title}.
                </p>
                {paidReceipt.razorpayPaymentId && (
                  <p style={{ margin: 0, fontSize: 12 }}>Reference: {paidReceipt.razorpayPaymentId}</p>
                )}
              </div>
            ) : upiOrder ? (
              <div data-testid="quick-pay-upi-panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <p style={{ margin: 0, fontSize: 14, color: '#334155' }}>
                  Scan the QR code or tap your UPI app to pay{' '}
                  <strong>{formatInr(upiOrder.amountInr, pkg.currency)}</strong> to{' '}
                  <strong>{upiOrder.payeeName || pkg.propertyName}</strong>.
                </p>
                {upiOrder.qrCodeUrl && (
                  <div style={{ textAlign: 'center' }}>
                    <img
                      src={upiOrder.qrCodeUrl}
                      alt="UPI QR code"
                      data-testid="quick-pay-upi-qr"
                      style={{ width: 200, height: 200, margin: '0 auto' }}
                    />
                  </div>
                )}
                {upiOrder.upiVpa && (
                  <p style={{ margin: 0, fontSize: 13, color: '#475569', textAlign: 'center' }}>
                    UPI ID: <strong data-testid="quick-pay-upi-vpa">{upiOrder.upiVpa}</strong>
                  </p>
                )}
                {upiOrder.upiUri && (
                  <a
                    href={upiOrder.upiUri}
                    data-testid="quick-pay-upi-deeplink"
                    style={{
                      ...brandButtonStyle(pkg.brandColor),
                      display: 'block',
                      textAlign: 'center',
                      textDecoration: 'none',
                      padding: '12px 16px',
                      borderRadius: 10,
                      fontWeight: 600,
                    }}
                  >
                    Open UPI App
                  </a>
                )}
                {upiConfirmedMessage ? (
                  <div
                    role="status"
                    data-testid="quick-pay-upi-confirmed"
                    style={{
                      background: '#eff6ff',
                      border: '1px solid #93c5fd',
                      borderRadius: 10,
                      padding: 12,
                      color: '#1e3a8a',
                      fontSize: 13,
                    }}
                  >
                    {upiConfirmedMessage}
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="quick-pay-upi-confirm-btn"
                    disabled={upiConfirming}
                    onClick={() => { void handleUpiConfirm(); }}
                    style={{
                      width: '100%',
                      padding: '11px 16px',
                      borderRadius: 10,
                      border: '1px solid #cbd5e1',
                      background: '#ffffff',
                      color: '#0f172a',
                      fontWeight: 600,
                      cursor: upiConfirming ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {upiConfirming ? 'Reporting payment…' : 'I have paid'}
                  </button>
                )}
              </div>
            ) : (pkg.mode || '').toUpperCase() === 'UNAVAILABLE' ? (
              <div role="alert" data-testid="quick-pay-unavailable" style={{ color: '#991b1b', fontSize: 14 }}>
                Online payment is not enabled for this host right now. Please contact {pkg.propertyName} directly.
              </div>
            ) : (
              <form onSubmit={(e) => { void handlePaySubmit(e); }} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div>
                  <label htmlFor="qp-name" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                    Full name *
                  </label>
                  <input
                    id="qp-name"
                    data-testid="quick-pay-name"
                    type="text"
                    required
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Your name"
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
                  />
                </div>

                <div>
                  <label htmlFor="qp-phone" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                    Phone number *
                  </label>
                  <input
                    id="qp-phone"
                    data-testid="quick-pay-phone"
                    type="tel"
                    required
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    placeholder="10-digit mobile number"
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
                  />
                </div>

                <div>
                  <label htmlFor="qp-email" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                    Email (optional)
                  </label>
                  <input
                    id="qp-email"
                    data-testid="quick-pay-email"
                    type="email"
                    value={guestEmail}
                    onChange={(e) => setGuestEmail(e.target.value)}
                    placeholder="you@example.com"
                    style={{ width: '100%', padding: '10px 12px', borderRadius: 8, border: '1px solid #cbd5e1' }}
                  />
                </div>

                {pkg.datesRequired && (
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label htmlFor="qp-checkin" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                        Check-in *
                      </label>
                      <input
                        id="qp-checkin"
                        data-testid="quick-pay-checkin"
                        type="date"
                        required
                        value={checkIn}
                        onChange={(e) => setCheckIn(e.target.value)}
                        style={{ width: '100%', padding: '9px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
                      />
                    </div>
                    <div>
                      <label htmlFor="qp-checkout" style={{ display: 'block', fontSize: 13, fontWeight: 600, marginBottom: 4 }}>
                        Check-out *
                      </label>
                      <input
                        id="qp-checkout"
                        data-testid="quick-pay-checkout"
                        type="date"
                        required
                        min={checkIn || undefined}
                        value={checkOut}
                        onChange={(e) => setCheckOut(e.target.value)}
                        style={{ width: '100%', padding: '9px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
                      />
                    </div>
                  </div>
                )}

                {actionError && (
                  <div
                    role="alert"
                    data-testid="quick-pay-error"
                    style={{
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      borderRadius: 8,
                      padding: '10px 12px',
                      color: '#991b1b',
                      fontSize: 13,
                    }}
                  >
                    {actionError}
                  </div>
                )}

                <button
                  type="submit"
                  data-testid="quick-pay-submit-btn"
                  disabled={submitting}
                  style={{
                    ...brandButtonStyle(pkg.brandColor),
                    width: '100%',
                    padding: '12px 16px',
                    borderRadius: 10,
                    border: 'none',
                    fontSize: 15,
                    fontWeight: 600,
                    cursor: submitting ? 'not-allowed' : 'pointer',
                  }}
                >
                  {submitting ? 'Starting payment…' : `Pay ${formatInr(pkg.fixedAmountInr, pkg.currency)}`}
                </button>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
