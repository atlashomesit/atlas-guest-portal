/**
 * PAY-016: opens Razorpay Checkout inside the first-party pay page (`/pay/:token`) for the order the API created. This file does no money maths: the order, its
 * amount (paise) and the host's public key id all come from `POST .../order`. What Checkout returns is handed to `POST .../verify`, where the SERVER verifies the
 * signature and the captured payment; nothing here marks anything paid.
 */
import { loadRazorpayCheckout } from '../components/qrmenu/payNow';
import type { RazorpayCheckoutResult } from '../api/payLink';
import { buildRazorpayMethodFilter, type AllowedCheckoutMethods } from './razorpayCheckoutOptions';
import { guestErrorText } from '@/utils/serverReason';
import {
  failureDetailsFromRazorpayEvent,
  reportOrderPaymentFailure,
  reportPayLinkPaymentFailure,
  type PaymentFailureDetails,
} from '@/api/paymentFailureClient';
import { isRazorpayDomainOrBusinessFailure, mapRazorpayFailureCode } from '@/utils/razorpayGuestErrors';

export type PayLinkCheckoutErrorCode = 'UNAVAILABLE' | 'DISMISSED' | 'PAYMENT_FAILED';

/** A refusal with a sentence the guest can read. `UNAVAILABLE` = the checkout window could not open at all (the page may fall back to the hosted link). */
export class PayLinkCheckoutError extends Error {
  readonly code: PayLinkCheckoutErrorCode;
  readonly details?: PaymentFailureDetails;
  readonly isBusinessFailure?: boolean;
  readonly telemetryReported?: boolean;
  constructor(
    message: string,
    code: PayLinkCheckoutErrorCode,
    options?: {
      details?: PaymentFailureDetails;
      isBusinessFailure?: boolean;
      telemetryReported?: boolean;
    },
  ) {
    super(message);
    this.name = 'PayLinkCheckoutError';
    this.code = code;
    this.details = options?.details;
    this.isBusinessFailure = options?.isBusinessFailure;
    this.telemetryReported = options?.telemetryReported;
  }
}

export interface PayLinkCheckoutOrder {
  keyId: string;
  orderId: string;
  amountPaise: number;
  /** PAY-054: per-property allowed Razorpay checkout methods. */
  allowedCheckoutMethods?: AllowedCheckoutMethods | null;
  /** PAY-073: the guest's saved UPI ID, prefilled in Checkout. */
  upiVpa?: string | null;
  /** PAY-1169: when provided, reports `payment.failed` and init failures to the pay-link telemetry endpoint. */
  payLinkToken?: string | null;
  /** PAY-1169: optional tenant slug for telemetry headers. */
  tenantSlug?: string | null;
  /** PAY-1169: surface name for generic order failure telemetry when no payLinkToken is present. */
  telemetrySurface?: string | null;
}

function emitPayLinkCheckoutFailure(order: PayLinkCheckoutOrder, details: PaymentFailureDetails): void {
  const payload: PaymentFailureDetails = {
    ...details,
    orderId: order.orderId || details.orderId,
  };
  if (order.payLinkToken) {
    reportPayLinkPaymentFailure(order.payLinkToken, order.tenantSlug ?? null, payload);
  } else {
    reportOrderPaymentFailure(order.tenantSlug ?? null, order.telemetrySurface ?? 'pay-link-checkout', payload);
  }
}

export async function openPayLinkCheckout(order: PayLinkCheckoutOrder, hostName: string, description: string): Promise<RazorpayCheckoutResult> {
  try {
    await loadRazorpayCheckout();
  } catch (e) {
    const details: PaymentFailureDetails = {
      code: 'CHECKOUT_SDK_LOAD_FAILED',
      description: e instanceof Error ? e.message : 'Failed to load Razorpay Checkout SDK',
      orderId: order.orderId,
    };
    emitPayLinkCheckoutFailure(order, details);
    throw new PayLinkCheckoutError(
      guestErrorText(e, 'The secure payment window could not open. Please try again.'),
      'UNAVAILABLE',
      { details, isBusinessFailure: false, telemetryReported: true },
    );
  }

  const methodFilter = buildRazorpayMethodFilter(order.allowedCheckoutMethods);

  return new Promise<RazorpayCheckoutResult>((resolve, reject) => {
    try {
      const checkout = new window.Razorpay({
        key: order.keyId,
        order_id: order.orderId,
        amount: order.amountPaise,
        currency: 'INR',
        name: hostName,
        description,
        ...(methodFilter ? { method: methodFilter } : {}),
        ...(order.upiVpa ? { prefill: { vpa: order.upiVpa } } : {}),
        handler: (result: RazorpayCheckoutResult) => resolve(result),
        modal: {
          ondismiss: () =>
            reject(new PayLinkCheckoutError('Payment was not completed. You have not been charged. You can try again.', 'DISMISSED')),
        },
        theme: { color: '#047857' },
      });
      checkout.on('payment.failed', (failRes: unknown) => {
        const rawDetails = failureDetailsFromRazorpayEvent(failRes);
        const details: PaymentFailureDetails = {
          ...rawDetails,
          orderId: order.orderId || rawDetails.orderId,
        };
        const isBusinessFailure = isRazorpayDomainOrBusinessFailure(details);
        emitPayLinkCheckoutFailure(order, details);
        const message = isBusinessFailure
          ? mapRazorpayFailureCode(details.code ?? undefined, details.description ?? undefined, details.reason, details.source)
          : 'The payment did not go through. You have not been charged. Please try again.';
        reject(
          new PayLinkCheckoutError(message, 'PAYMENT_FAILED', {
            details,
            isBusinessFailure,
            telemetryReported: true,
          }),
        );
      });
      checkout.open();
    } catch (err) {
      const details: PaymentFailureDetails = {
        code: 'CHECKOUT_INIT_ERROR',
        description: err instanceof Error ? err.message : 'Razorpay checkout failed to initialize',
        orderId: order.orderId,
      };
      emitPayLinkCheckoutFailure(order, details);
      reject(
        new PayLinkCheckoutError('The secure payment window could not open. Please try again.', 'UNAVAILABLE', {
          details,
          isBusinessFailure: false,
          telemetryReported: true,
        }),
      );
    }
  });
}
