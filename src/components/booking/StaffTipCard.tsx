import React, { useEffect, useState } from 'react';
import { Heart, Smartphone, ExternalLink } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { translate } from '@/i18n/i18n';

export type StaffTipRole = 'caretaker' | 'cook' | 'housekeeping' | 'team';

export interface StaffTipRecord {
  id: string;
  recipientRole: StaffTipRole;
  amountInr: number;
  note?: string;
  upiUri?: string | null;
  qrPayload?: string | null;
  status: 'upi_link_opened' | 'initiated';
  statusLabel?: string;
  createdAtUtc: string;
}

export interface StaffTipCardProps {
  bookingId: number | string;
  token?: string | null;
  propertyName?: string | null;
  /** GUEST-133: When explicitly false, hide card completely (no UPI ID configured). */
  tipEnabled?: boolean;
  allowedRoles?: StaffTipRole[];
  initialTips?: StaffTipRecord[];
}

const STAFF_ROLES: ReadonlyArray<{ id: StaffTipRole; labelKey: string; fallback: string }> = [
  { id: 'caretaker', labelKey: 'staffTip.roleCaretaker', fallback: 'Caretaker' },
  { id: 'cook', labelKey: 'staffTip.roleCook', fallback: 'Cook' },
  { id: 'housekeeping', labelKey: 'staffTip.roleHousekeeping', fallback: 'Housekeeping' },
  { id: 'team', labelKey: 'staffTip.roleTeam', fallback: 'Whole team' },
];

const PRESET_AMOUNTS = [100, 200, 500] as const;

function honestStatusLabel(): string {
  return 'UPI link opened';
}

/**
 * GUEST-108 / GUEST-133: Digital UPI tipping card for stay staff.
 * - Hidden completely when the host has not configured a tip UPI ID (fail safe).
 * - Returns a real upi://pay link and scannable QR straight to the staff UPI ID.
 * - Never claims "paid" or "received"; status honestly reads "UPI link opened".
 */
export const StaffTipCard: React.FC<StaffTipCardProps> = ({
  bookingId,
  token,
  propertyName,
  tipEnabled,
  allowedRoles: initialAllowedRoles,
  initialTips,
}) => {
  const [enabled, setEnabled] = useState<boolean>(tipEnabled ?? true);
  const [allowedRoles, setAllowedRoles] = useState<StaffTipRole[]>(
    initialAllowedRoles && initialAllowedRoles.length > 0
      ? initialAllowedRoles
      : ['caretaker', 'cook', 'housekeeping', 'team'],
  );
  const [tips, setTips] = useState<StaffTipRecord[]>(() => initialTips ?? []);
  const [role, setRole] = useState<StaffTipRole>(
    (initialAllowedRoles && initialAllowedRoles[0]) || 'caretaker',
  );
  const [amountInput, setAmountInput] = useState<string>('200');
  const [note, setNote] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [latestTip, setLatestTip] = useState<StaffTipRecord | null>(null);

  useEffect(() => {
    if (tipEnabled === false) {
      setEnabled(false);
      return;
    }
    if (initialTips) return;
    let cancelled = false;
    const qs = token ? `?t=${encodeURIComponent(token)}` : '';
    fetch(buildApiUrl(`/api/public/bookings/${bookingId}/staff-tips${qs}`), {
      headers: getApiHeaders(),
    })
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 404 || res.status === 405 || res.status === 501) {
          setEnabled(false);
          return;
        }
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (cancelled || !data) return;
        if (Array.isArray(data)) {
          setTips(data);
        } else if (typeof data === 'object') {
          if (typeof data.enabled === 'boolean') {
            setEnabled(data.enabled);
          }
          if (Array.isArray(data.allowedRoles) && data.allowedRoles.length > 0) {
            const validRoles = data.allowedRoles.filter((r: string): r is StaffTipRole =>
              STAFF_ROLES.some((sr) => sr.id === r),
            );
            if (validRoles.length > 0) {
              setAllowedRoles(validRoles);
              setRole((prev) => (validRoles.includes(prev) ? prev : validRoles[0]));
            }
          }
          if (Array.isArray(data.tips)) {
            setTips(data.tips);
          }
        }
      })
      .catch(() => {
        // Non-blocking
      });

    return () => {
      cancelled = true;
    };
  }, [bookingId, token, initialTips, tipEnabled]);

  if (!enabled) return null;

  const visibleRoles = STAFF_ROLES.filter((sr) => allowedRoles.includes(sr.id));
  if (visibleRoles.length === 0) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amountInput);
    if (!Number.isFinite(numericAmount) || numericAmount < 10 || numericAmount > 25000) {
      setError('Enter a tip amount between ₹10 and ₹25,000.');
      return;
    }

    setError(null);
    setSubmitting(true);
    const qs = token ? `?t=${encodeURIComponent(token)}` : '';
    try {
      const res = await fetch(buildApiUrl(`/api/public/bookings/${bookingId}/staff-tips${qs}`), {
        method: 'POST',
        headers: {
          ...getApiHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          recipientRole: role,
          amountInr: Math.round(numericAmount),
          note: note.trim() || undefined,
        }),
      });

      if (res.status === 404 || res.status === 405 || res.status === 501) {
        setEnabled(false);
        return;
      }

      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        setError(errBody?.message || 'Could not start the UPI tip right now. Please try again.');
        return;
      }

      const body = await res.json().catch(() => null);
      const upiUri = typeof body?.upiUri === 'string' && body.upiUri.startsWith('upi://pay') ? body.upiUri : null;
      if (!upiUri) {
        setError('Staff UPI link is not available for this property.');
        return;
      }

      const created: StaffTipRecord = {
        id: String(body?.id ?? `tip-${Date.now()}`),
        recipientRole: (body?.recipientRole as StaffTipRole) ?? role,
        amountInr: Number(body?.amountInr ?? Math.round(numericAmount)),
        note: body?.note ?? (note.trim() || undefined),
        upiUri,
        qrPayload: body?.qrPayload ?? upiUri,
        status: 'upi_link_opened',
        statusLabel: honestStatusLabel(),
        createdAtUtc: body?.createdAtUtc ?? new Date().toISOString(),
      };

      setLatestTip(created);
      setTips((prev) => [created, ...prev]);
      setNote('');
    } catch {
      setError('Could not reach the server. Please check your connection and try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const titleText = translate('staffTip.title');
  const subtitleText = translate('staffTip.subtitle');
  const submitText = translate('staffTip.submit');

  return (
    <section
      data-testid="staff-tip-card"
      className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      aria-label="Tip stay staff via UPI"
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
          <Heart className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-semibold text-slate-900">
            {titleText !== 'staffTip.title' ? titleText : 'Thank the stay team with a UPI tip'}
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            {subtitleText !== 'staffTip.subtitle'
              ? subtitleText
              : `100% optional — goes directly to the staff UPI ID${propertyName ? ` at ${propertyName}` : ''}. Atlas holds nothing.`}
          </p>
        </div>
      </div>

      <form noValidate onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div>
          <span className="block text-xs font-medium uppercase tracking-wide text-slate-500">
            Who would you like to thank?
          </span>
          <div className="mt-2 flex flex-wrap gap-2">
            {visibleRoles.map((item) => {
              const translated = translate(item.labelKey);
              const label = translated !== item.labelKey ? translated : item.fallback;
              const selected = role === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setRole(item.id)}
                  className={`min-h-[44px] rounded-full border px-3.5 py-2 text-sm font-medium transition ${
                    selected
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium uppercase tracking-wide text-slate-500">
            Tip amount (INR)
          </span>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {PRESET_AMOUNTS.map((amt) => {
              const selected = Number(amountInput) === amt;
              return (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setAmountInput(String(amt))}
                  className={`min-h-[44px] rounded-xl border px-4 py-2 text-sm font-semibold transition ${
                    selected
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  ₹{amt}
                </button>
              );
            })}
            <label className="sr-only" htmlFor={`staff-tip-amount-${bookingId}`}>
              Custom amount
            </label>
            <input
              id={`staff-tip-amount-${bookingId}`}
              type="number"
              min={10}
              max={25000}
              inputMode="numeric"
              value={amountInput}
              onChange={(e) => setAmountInput(e.target.value)}
              placeholder="Custom ₹"
              aria-label="Custom amount"
              className="min-h-[44px] w-28 rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="sr-only" htmlFor={`staff-tip-note-${bookingId}`}>
            Optional thank you note
          </label>
          <input
            id={`staff-tip-note-${bookingId}`}
            type="text"
            maxLength={160}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Optional thank you note for the team"
            className="min-h-[44px] w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-800"
          >
            {error}
          </div>
        )}

        <button
          type="submit"
          data-testid="staff-tip-submit"
          disabled={submitting}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-60"
        >
          <Smartphone className="h-4 w-4" aria-hidden="true" />
          {submitting
            ? 'Preparing UPI link...'
            : submitText !== 'staffTip.submit'
              ? submitText
              : 'Open UPI tip link'}
        </button>
      </form>

      {latestTip && latestTip.upiUri && (
        <div
          data-testid="staff-tip-confirmation"
          className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-950 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">
              UPI link ready for ₹{latestTip.amountInr} ({latestTip.recipientRole})
            </span>
            <span
              data-testid="staff-tip-status-badge"
              className="rounded-full bg-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-950"
            >
              UPI link opened
            </span>
          </div>
          <p className="text-xs text-amber-900">
            Complete the payment in your UPI app. Tip goes directly to staff; Atlas does not collect or verify direct UPI tips.
          </p>
          <div className="flex flex-col sm:flex-row items-center gap-3">
            <div className="rounded-lg bg-white p-2 border border-amber-200" data-testid="staff-tip-upi-qr">
              <QRCodeSVG value={latestTip.qrPayload || latestTip.upiUri} size={120} level="M" includeMargin />
            </div>
            <a
              data-testid="staff-tip-upi-link"
              href={latestTip.upiUri}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <span>Open UPI app to tip ₹{latestTip.amountInr}</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      )}

      {tips.length > 0 && (
        <div className="mt-4 border-t border-slate-100 pt-3">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Tip links you opened
          </p>
          <ul className="mt-2 space-y-1.5">
            {tips.map((t) => (
              <li
                key={t.id}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700"
              >
                <span className="capitalize">
                  {t.recipientRole} — ₹{t.amountInr}
                  {t.note ? ` · "${t.note}"` : ''}
                </span>
                <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-900">
                  {honestStatusLabel()}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
};

export default StaffTipCard;
