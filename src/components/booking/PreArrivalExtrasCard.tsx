import React, { useState } from 'react';
import { ShoppingBag, Check, Minus, Plus } from 'lucide-react';
import { buildApiUrl, getApiHeaders } from '@/api/client';
import { useTranslation } from '@/i18n';
import { toSafeRedirectUrl } from '@/utils/safeUrl';
import { guestErrorText, serverReason } from '@/utils/serverReason';

export interface PreArrivalAddOn {
  addOnServiceId: number;
  name: string;
  description?: string | null;
  price: number;
  priceType?: string | null;
  /** NEW-GCP-118: Date-scoped remaining stock from GET /listings/{id}/add-ons?checkIn&checkOut. */
  maxQuantity?: number | null;
  availableForDates?: number | null;
  maxPerNight?: number | null;
}

export interface PreArrivalExtrasCardProps {
  bookingId: number | string;
  token?: string | null;
  currency: string;
  addOns: PreArrivalAddOn[];
  nights?: number;
  guests?: number;
  whatsappDigits?: string | null;
  /** NEW-GCP-118: Optional callback when server returns 409 ADD_ON_NOT_ENOUGH so caller can refresh date-scoped stock. */
  onStockConflict?: () => void;
}

const PRE_ARRIVAL_ADD_ON_MAX_QTY = 5;

/** NEW-GCP-118: Resolve finite date-scoped remaining stock for a pre-arrival add-on (null when unlimited). */
export function resolvePreArrivalAddOnStock(addOn: PreArrivalAddOn): number | null {
  const raw = addOn.availableForDates ?? addOn.maxQuantity ?? addOn.maxPerNight;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  return Math.max(0, Math.floor(raw));
}

/**
 * Computes the exact extra total matching ListingAddOnPriceResolver.ComputeTotalPrice on the server.
 */
export function computePreArrivalExtraTotal(
  price: number,
  priceType?: string | null,
  nights = 1,
  guests = 1,
  quantity = 1,
): number {
  const safeNights = Math.max(1, nights || 1);
  const safeGuests = Math.max(1, guests || 1);
  const safeQty = Math.max(1, quantity || 1);
  const mult =
    priceType === 'per_night' ? safeNights : priceType === 'per_guest' ? safeGuests : 1;
  return Math.round(price * mult * safeQty * 100) / 100;
}

/**
 * GUEST-104 / GUEST-124: Pre-arrival one-tap paid extras purchase list.
 * - Shows the exact computed total matching the server price resolver (including listing OverridePrice).
 * - Sends a deterministic idempotencyKey so double taps never add an extra twice.
 * - Never fakes success on 404/405/501.
 */
export const PreArrivalExtrasCard: React.FC<PreArrivalExtrasCardProps> = ({
  bookingId,
  token,
  currency,
  addOns,
  nights = 1,
  guests = 1,
  whatsappDigits,
  onStockConflict,
}) => {
  const { t } = useTranslation();
  const [purchasedTotals, setPurchasedTotals] = useState<Record<number, number>>({});
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [busyId, setBusyId] = useState<number | null>(null);
  const [paymentLinks, setPaymentLinks] = useState<Record<number, string>>({});
  const [error, setError] = useState<string | null>(null);
  // GUEST-143: the first tap only asks; the extra is added from "Yes, add".
  const [confirmingId, setConfirmingId] = useState<number | null>(null);

  if (addOns.length === 0) return null;

  const getSelectedQty = (addOn: PreArrivalAddOn): number => {
    const stock = resolvePreArrivalAddOnStock(addOn);
    if (stock === 0) return 0;
    const cap = stock !== null ? Math.min(PRE_ARRIVAL_ADD_ON_MAX_QTY, stock) : PRE_ARRIVAL_ADD_ON_MAX_QTY;
    return Math.max(1, Math.min(cap, quantities[addOn.addOnServiceId] ?? 1));
  };

  const formatPriceLabel = (priceType?: string | null): string => {
    if (priceType === 'per_night') return ` (${Math.max(1, nights)}n)`;
    if (priceType === 'per_guest') return ` (${Math.max(1, guests)}g)`;
    return '';
  };

  const perGuestLine = (addOn: PreArrivalAddOn, total: number): string =>
    `${currency} ${addOn.price} x ${Math.max(1, guests)} ${t('extras.perGuestLine')} = ${currency} ${total}`;

  const handleOneTapBuy = async (addOn: PreArrivalAddOn) => {
    if (busyId !== null || purchasedTotals[addOn.addOnServiceId] !== undefined) return;
    const qty = getSelectedQty(addOn);
    if (qty < 1) return;
    setConfirmingId(null);
    setError(null);
    setBusyId(addOn.addOnServiceId);

    const expectedTotal = computePreArrivalExtraTotal(addOn.price, addOn.priceType, nights, guests, qty);
    const idempotencyKey = `prearrival-${bookingId}-${addOn.addOnServiceId}-q${qty}`;
    const qs = token ? `?t=${encodeURIComponent(token)}` : '';
    try {
      const res = await fetch(buildApiUrl(`/api/public/bookings/${bookingId}/add-ons${qs}`), {
        method: 'POST',
        headers: {
          ...getApiHeaders(),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          addOnServiceId: addOn.addOnServiceId,
          quantity: qty,
          idempotencyKey,
        }),
      });

      if (!res.ok) {
        const errBody = await res.json().catch(() => null);
        const errCode =
          typeof errBody?.code === 'string'
            ? errBody.code
            : typeof errBody?.error === 'string'
              ? errBody.error
              : '';
        const isNotEnough = res.status === 409 && errCode.trim().toUpperCase() === 'ADD_ON_NOT_ENOUGH';
        if (isNotEnough) {
          onStockConflict?.();
        }
        throw new Error(
          serverReason(errBody) ?? (isNotEnough ? t('extras.notEnoughForDates') : t('extras.couldNotAddNow')),
        );
      }

      const body = await res.json().catch(() => null);
      const serverTotal = typeof body?.totalPrice === 'number' ? body.totalPrice : expectedTotal;
      setPurchasedTotals((prev) => ({ ...prev, [addOn.addOnServiceId]: serverTotal }));
      if (body?.paymentUrl && typeof body.paymentUrl === 'string') {
        setPaymentLinks((prev) => ({ ...prev, [addOn.addOnServiceId]: body.paymentUrl }));
      }
    } catch (err) {
      setError(guestErrorText(err, t('extras.couldNotAdd')));
    } finally {
      setBusyId(null);
    }
  };

  const addedTotal =
    Math.round(Object.values(purchasedTotals).reduce((sum, amt) => sum + amt, 0) * 100) / 100;

  return (
    <section
      className="rounded-2xl border border-brand-primary/30 bg-brand-primary/5 p-5 space-y-3"
      data-testid="pre-arrival-extras-card"
      aria-label={t('extras.title')}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShoppingBag className="w-4 h-4 text-brand-primary shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-text-primary">
            {t('extras.title')}
          </h2>
        </div>
        {addedTotal > 0 && (
          <span
            className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-900"
            data-testid="extras-added-total"
          >
            {t('extras.addedTotal')}: {currency} {addedTotal}
          </span>
        )}
      </div>

      <p className="text-xs text-text-secondary">{t('extras.subtitle')}</p>

      <div className="space-y-2.5">
        {addOns.slice(0, 6).map((addOn) => {
          const isAdded = purchasedTotals[addOn.addOnServiceId] !== undefined;
          const isBusy = busyId === addOn.addOnServiceId;
          const remainingStock = resolvePreArrivalAddOnStock(addOn);
          const isSoldOut = remainingStock === 0;
          const maxQty =
            remainingStock !== null
              ? Math.min(PRE_ARRIVAL_ADD_ON_MAX_QTY, remainingStock)
              : PRE_ARRIVAL_ADD_ON_MAX_QTY;
          const qty = isSoldOut ? 0 : Math.max(1, Math.min(maxQty, quantities[addOn.addOnServiceId] ?? 1));
          const exactTotal = computePreArrivalExtraTotal(addOn.price, addOn.priceType, nights, guests, Math.max(1, qty));
          const priceLabel = formatPriceLabel(addOn.priceType);
          const payUrl = toSafeRedirectUrl(paymentLinks[addOn.addOnServiceId]);

          return (
            <div
              key={addOn.addOnServiceId}
              className="flex flex-wrap items-center justify-between gap-3 bg-bg-surface rounded-xl border border-border-subtle px-4 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium text-text-primary">{addOn.name}</p>
                {addOn.description && (
                  <p className="text-xs text-text-secondary truncate">{addOn.description}</p>
                )}
                {remainingStock !== null && (
                  <p
                    className={`text-xs font-medium ${isSoldOut ? 'text-red-600' : 'text-amber-700'}`}
                    data-testid={`extra-stock-${addOn.addOnServiceId}`}
                  >
                    {isSoldOut
                      ? t('extras.soldOutForDates')
                      : t('extras.onlyLeftForDates', { count: remainingStock })}
                  </p>
                )}
              </div>

              <div className="shrink-0 flex items-center gap-2">
                {!isAdded && !payUrl && !isSoldOut && remainingStock !== null && (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-border-subtle px-1 py-0.5">
                    <button
                      type="button"
                      disabled={isBusy || qty <= 1}
                      onClick={() =>
                        setQuantities((prev) => ({
                          ...prev,
                          [addOn.addOnServiceId]: Math.max(1, (prev[addOn.addOnServiceId] ?? 1) - 1),
                        }))
                      }
                      aria-label={t('extras.decreaseQuantity', { name: addOn.name })}
                      data-testid={`extra-qty-dec-${addOn.addOnServiceId}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded text-text-primary disabled:opacity-40"
                    >
                      <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <span
                      className="min-w-[1.5rem] text-center text-xs font-semibold text-text-primary"
                      data-testid={`extra-qty-val-${addOn.addOnServiceId}`}
                    >
                      {qty}
                    </span>
                    <button
                      type="button"
                      disabled={isBusy || qty >= maxQty}
                      onClick={() =>
                        setQuantities((prev) => ({
                          ...prev,
                          [addOn.addOnServiceId]: Math.min(maxQty, (prev[addOn.addOnServiceId] ?? 1) + 1),
                        }))
                      }
                      aria-label={t('extras.increaseQuantity', { name: addOn.name })}
                      data-testid={`extra-qty-inc-${addOn.addOnServiceId}`}
                      className="inline-flex h-8 w-8 items-center justify-center rounded text-text-primary disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
                {payUrl ? (
                  <a
                    href={payUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid={`extra-pay-${addOn.addOnServiceId}`}
                    className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90"
                  >
                    {t('bookingWidget.payNow')} · {currency}&nbsp;{purchasedTotals[addOn.addOnServiceId] ?? exactTotal}
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled={isAdded || isBusy || isSoldOut}
                    onClick={() => setConfirmingId(addOn.addOnServiceId)}
                    data-testid={`extra-buy-${addOn.addOnServiceId}`}
                    className={`inline-flex min-h-10 items-center gap-1 rounded-lg px-3.5 py-2 text-xs font-semibold transition-opacity ${
                      isAdded
                        ? 'bg-emerald-100 text-emerald-900 cursor-default'
                        : 'bg-brand-primary text-white hover:opacity-90 disabled:opacity-50'
                    }`}
                  >
                    {isAdded ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        {t('extras.added')}
                      </>
                    ) : (
                      <>
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                        {t('extras.add')} · {currency}&nbsp;{exactTotal}
                        {addOn.priceType === 'per_guest' ? '' : priceLabel}
                      </>
                    )}
                  </button>
                )}
              </div>
              {addOn.priceType === 'per_guest' && !isAdded && !payUrl && (
                <p className="basis-full text-xs text-text-secondary" data-testid={`extra-per-guest-line-${addOn.addOnServiceId}`}>
                  {perGuestLine(addOn, exactTotal)}
                </p>
              )}
              {confirmingId === addOn.addOnServiceId && !isAdded && !payUrl && (
                <div className="basis-full flex flex-wrap items-center gap-2" data-testid={`extra-confirm-${addOn.addOnServiceId}`} role="group">
                  <p className="text-xs font-medium text-text-primary">
                    {`${addOn.name}: ${currency} ${exactTotal}. ${t('extras.confirmAdd')}`}
                  </p>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleOneTapBuy(addOn)}
                    data-testid={`extra-confirm-yes-${addOn.addOnServiceId}`}
                    className="inline-flex min-h-10 items-center rounded-lg bg-brand-primary px-3.5 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50"
                  >
                    {t('extras.confirmYes')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingId(null)}
                    data-testid={`extra-confirm-cancel-${addOn.addOnServiceId}`}
                    className="inline-flex min-h-10 items-center rounded-lg border border-border-subtle px-3.5 py-2 text-xs font-semibold text-text-primary"
                  >
                    {t('extras.confirmCancel')}
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {whatsappDigits && (
        <p className="text-[11px] text-text-secondary">
          {t('extras.whatsappFallbackHint')}
        </p>
      )}

      {error && (
        <p className="text-xs text-red-600" role="alert" data-testid="extras-error">
          {error}
        </p>
      )}
    </section>
  );
};
