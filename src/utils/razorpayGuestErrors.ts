/** TASK-1469: Map Razorpay `payment.failed` codes to short guest-facing copy. */
// Hardening for BUG-ONBOARD-1 (incident 2026-05-02). See atlas-e2e/docs/incidents/2026-05-02-property-registration-failure.md

import { getTenantContactEmail } from "@/tenant/displayBrand";

const MAP: Record<string, string> = {
  BAD_REQUEST_ERROR: 'Your bank or UPI app declined this attempt. Try another card or UPI ID.',
  GATEWAY_ERROR: 'The bank server is busy right now. Try a UPI QR code or another bank, or try again in a few minutes.',
  NETWORK_ERROR: 'We could not reach the payment network. Check your connection and try again.',
  USER_CANCELLED: 'Payment was cancelled before completion.',
};

/** PAY-004: a UPI collect request nobody approved in time (Razorpay words it in the description, not in a code of its own). */
const UPI_COLLECT_EXPIRED = 'The UPI request ran out of time. Try a UPI QR code, or pay with a card or another bank.';
const UPI_COLLECT_EXPIRY_PATTERN = /(upi|collect|vpa).*(expir|timed? ?out|time out)|(expir|timed? ?out).*(upi|collect|vpa)|payment[ _]expired/i;

/** PAY-1168: Honest copy when Razorpay blocks the in-page checkout for a merchant/domain/website mismatch rather than a bank decline. */
export const RAZORPAY_DOMAIN_OR_BUSINESS_FALLBACK_COPY =
  'The quick payment pop-up is temporarily unavailable on this page. Use the secure Razorpay payment link below or message the host — your room is still held.';

export interface RazorpayFailureClassificationInput {
  code?: string | null;
  reason?: string | null;
  description?: string | null;
  source?: string | null;
}

/**
 * PAY-1168: Returns true when a Razorpay `payment.failed` payload reflects a merchant/business/domain
 * refusal (e.g. website mismatch or risk check) rather than a guest bank/UPI decline.
 */
export function isRazorpayDomainOrBusinessFailure(
  input: RazorpayFailureClassificationInput | null | undefined,
): boolean {
  if (!input) return false;
  const source = (input.source ?? '').trim().toLowerCase();
  if (source === 'business') return true;

  const reason = (input.reason ?? '').trim().toLowerCase();
  if (
    reason.includes('payment_risk_check_failed') ||
    reason.includes('website_mismatch') ||
    reason.includes('merchant')
  ) {
    return true;
  }

  const description = (input.description ?? '').trim().toLowerCase();
  if (
    description.includes('website does not match') ||
    description.includes('registered website')
  ) {
    return true;
  }

  const code = (input.code ?? '').trim().toUpperCase();
  if (
    code === 'BAD_REQUEST_ERROR' &&
    (description.includes('website') || description.includes('domain'))
  ) {
    return true;
  }

  return false;
}

export function mapRazorpayFailureCode(
  code: string | undefined,
  fallbackDescription?: string,
  reason?: string | null,
  source?: string | null,
): string {
  if (
    isRazorpayDomainOrBusinessFailure({
      code: code ?? null,
      description: fallbackDescription ?? null,
      reason: reason ?? null,
      source: source ?? null,
    })
  ) {
    return RAZORPAY_DOMAIN_OR_BUSINESS_FALLBACK_COPY;
  }
  const c = (code ?? '').trim().toUpperCase();
  if (c === "SERVER_ERROR") {
    const support = getTenantContactEmail("support");
    return `The payment service had a problem. Try a UPI QR code or another bank, or contact ${support}.`;
  }
  if (c !== 'GATEWAY_ERROR' && UPI_COLLECT_EXPIRY_PATTERN.test(fallbackDescription ?? '')) return UPI_COLLECT_EXPIRED;
  if (c && MAP[c]) return MAP[c];
  const d = (fallbackDescription ?? '').trim();
  if (d) return d;
  return 'Payment could not be completed. You can try again or pick a different payment method.';
}
