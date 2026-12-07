import React, { useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { getTenantContext } from '@/tenant/tenantContext';
import { getTenantSlug } from '@/tenant/tenantResolver';

export interface GiftCertificateRedeemCardProps {
  bookingId: number;
  payLinkToken?: string | null;
  bookingReference?: string | null;
  guestEmail?: string | null;
  guestPhone?: string | null;
  onRedeemed?: (result: {
    appliedAmount: number;
    remainingBalance: number;
    bookingBalanceDue?: number | null;
    paymentStatus?: string | null;
  }) => void;
}

/**
 * BNB-085: Guest checkout / booking payment redemption card for stay gift certificates.
 * Calls POST /api/public/gift-certificates/redeem for the resolved host only.
 */
export const GiftCertificateRedeemCard: React.FC<GiftCertificateRedeemCardProps> = ({
  bookingId,
  payLinkToken,
  bookingReference,
  guestEmail,
  guestPhone,
  onRedeemed,
}) => {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [appliedMsg, setAppliedMsg] = useState<string | null>(null);

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed || !bookingId) return;
    setBusy(true);
    setError(null);
    setAppliedMsg(null);
    try {
      const tenantSlug = getTenantContext()?.slug || getTenantSlug() || undefined;
      const res = await fetch(buildApiUrl('/api/public/gift-certificates/redeem'), {
        method: 'POST',
        headers: { ...getApiHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: trimmed,
          bookingId,
          payLinkToken: payLinkToken || undefined,
          bookingReference: bookingReference || undefined,
          guestEmail: guestEmail || undefined,
          guestPhone: guestPhone || undefined,
          tenantSlug,
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.redeemed) {
        const errCode = data?.error;
        if (errCode === 'gift_certificate_voided') setError('This gift certificate has been voided.');
        else if (errCode === 'gift_certificate_expired') setError('This gift certificate has expired.');
        else if (errCode === 'gift_certificate_exhausted') setError('This gift certificate has no balance left.');
        else if (errCode === 'booking_already_paid') setError('This booking has no balance left to pay.');
        else setError(data?.message || 'Gift certificate code could not be applied.');
        return;
      }

      const applied = Number(data.appliedAmount ?? 0);
      const left = Number(data.remainingBalance ?? 0);
      setAppliedMsg(
        `Applied ₹${applied.toLocaleString('en-IN')} from ${trimmed.toUpperCase()}.` +
        (left > 0 ? ` Certificate balance left: ₹${left.toLocaleString('en-IN')}.` : ''),
      );
      setCode('');
      onRedeemed?.({
        appliedAmount: applied,
        remainingBalance: left,
        bookingBalanceDue: typeof data.bookingBalanceDue === 'number' ? data.bookingBalanceDue : null,
        paymentStatus: typeof data.paymentStatus === 'string' ? data.paymentStatus : null,
      });
    } catch {
      setError('Could not redeem gift certificate right now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="rounded-2xl border border-border-subtle bg-bg-surface p-4 shadow-sm"
      data-testid="guest-gift-certificate-redeem-card"
    >
      <h3 className="text-sm font-bold text-text-primary">Have a gift certificate?</h3>
      <p className="mt-1 text-xs text-text-muted">
        Apply a gift certificate from this host toward your booking balance.
      </p>
      {error && (
        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700" role="alert">
          {error}
        </p>
      )}
      {appliedMsg && (
        <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800" role="status">
          {appliedMsg}
        </p>
      )}
      <form onSubmit={handleRedeem} className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="text"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="GIFT-XXXXXXXX"
          aria-label="Gift certificate code"
          data-testid="guest-gift-cert-code-input"
          className="min-h-[44px] flex-1 rounded-xl border border-border-subtle px-3 py-2 text-sm font-mono uppercase"
        />
        <button
          type="submit"
          disabled={busy || !code.trim()}
          data-testid="guest-gift-cert-apply-btn"
          className="min-h-[44px] rounded-xl bg-cta-primary px-4 py-2 text-sm font-semibold text-[var(--text-on-cta)] hover:bg-cta-secondary disabled:opacity-50"
        >
          {busy ? 'Applying...' : 'Apply certificate'}
        </button>
      </form>
    </section>
  );
};
