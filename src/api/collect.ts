import { buildApiUrl, getApiHeaders } from './client';
import type { RazorpayCheckoutResult } from './payLink';
import { serverReason } from '@/utils/serverReason';

/**
 * PAY-100 / PAY-101: hosted payment pages (`/collect/:slug`) and combined payment pages (`/pay-batch/:token`).
 * Every amount comes from the API; these pages send only who is paying and, on a payment page, which amount tier.
 */
export type CollectKind = 'collect' | 'pay-batch';

export interface CollectHost {
  hostName: string;
  hostLogoUrl?: string | null;
  brandColor?: string | null;
  mode: string;
  upiVpa?: string | null;
  payeeName?: string | null;
}

export interface CollectPageSummary extends CollectHost {
  title: string;
  description?: string | null;
  propertyName?: string | null;
  amounts: { label: string; amountInr: number }[];
}

export interface PayBatchSummary extends CollectHost {
  payerName: string;
  items: { bookingId: number; guestFirstName: string; listingName: string; checkIn: string; checkOut: string; amountInr: number }[];
  totalInr: number;
  alreadyPaid: boolean;
}

export interface CollectOrder {
  mode: string;
  amountInr: number;
  receiptNumber: string;
  reference: string;
  razorpayKeyId?: string | null;
  razorpayOrderId?: string | null;
  amountPaise?: number | null;
  upiUri?: string | null;
  upiVpa?: string | null;
  qrCodeUrl?: string | null;
}

export class CollectError extends Error {
  constructor(message: string, public readonly status: number) {
    super(message);
  }
}

const url = (kind: CollectKind, key: string, suffix = '') =>
  buildApiUrl(`/api/public/${kind}/${encodeURIComponent(key)}${suffix}`);

async function request<T>(target: string, body: unknown, fallback: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(target, body === undefined
      ? { headers: getApiHeaders() }
      : { method: 'POST', headers: { ...getApiHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new CollectError(fallback, 0);
  }
  if (!res.ok) {
    const reason = serverReason(await res.json().catch(() => null));
    throw new CollectError(
      reason ?? (res.status === 404 ? 'This payment page is not available. Please ask your host for a new link.' : fallback),
      res.status,
    );
  }
  return res.json() as Promise<T>;
}

export const getCollect = <T>(kind: CollectKind, key: string) =>
  request<T>(url(kind, key), undefined, 'We could not load this payment page. Please try again.');

export const createCollectOrder = (kind: CollectKind, key: string, body: unknown) =>
  request<CollectOrder>(url(kind, key, '/order'), body, 'We could not start the payment. Please try again.');

export const verifyCollect = (kind: CollectKind, key: string, result: RazorpayCheckoutResult) =>
  request<{ success: boolean; receiptNumber: string }>(
    url(kind, key, '/verify'),
    {
      razorpayOrderId: result.razorpay_order_id,
      razorpayPaymentId: result.razorpay_payment_id,
      razorpaySignature: result.razorpay_signature,
    },
    'We could not confirm your payment yet. If money was taken, do not pay again - contact your host.',
  );

export const reportCollectUpi = (kind: CollectKind, key: string, reference: string) =>
  request<{ receiptNumber: string }>(url(kind, key, '/upi-report'), { reference }, 'Could not tell the host. Please try again.');
