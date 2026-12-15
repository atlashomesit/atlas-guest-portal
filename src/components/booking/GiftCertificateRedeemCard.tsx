import React, { useState } from 'react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { getTenantContext } from '@/tenant/tenantContext';
import { getTenantSlug } from '@/tenant/tenantResolver';
import { useTranslation } from '@/hooks/useTranslation';
import { serverReason } from '@/utils/serverReason';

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
  const { t } = useTranslation();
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
        if (errCode === 'gift_certificate_voided') setError(t('sweep.thisGiftCertificateHasBeenVoided'));
        else if (errCode === 'gift_certificate_expired') setError(t('sweep.thisGiftCertificateHasExpired'));
        else if (errCode === 'gift_certificate_exhausted') setError(t('sweep.thisGiftCertificateHasNoBalance'));
        else if (errCode === 'booking_already_paid') setError(t('sweep.thisBookingHasNoBalanceLeft'));
        else setError(serverReason(data) ?? t('sweep.giftCertificateCodeCouldNotBe'));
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
      setError(t('sweep.couldNotRedeemGiftCertificateRight'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      className="rounded-2xl border border-border-subtle bg-bg-surface p-4 shadow-sm"
      data-testid="guest-gift-certificate-redeem-card"
    >
      <h3 className="text-sm font-bold text-text-primary">{t('sweep.haveAGiftCertificate')}</h3>
      <p className="mt-1 text-xs text-text-muted">
        {t('sweep.applyAGiftCertificateFromThis')}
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
          placeholder={t('sweep.giftXxxxxxxx')}
          aria-label={t('r5.guestDetails.giftCertificateCode')}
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
