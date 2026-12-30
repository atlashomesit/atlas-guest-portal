/**
 * TASK-7428 (founder-ruled 2026-08-05): "no processor, no fee".
 * TASK-10300106 (P0): Separate online checkout availability (`hasOnlinePaymentRail`) from
 * Razorpay card-gateway branding/fees (`hasRazorpayRail`) and direct UPI QR (`hasDirectUpiQrRail`).
 * `UPI_QR` / `UPI_DEEPLINK` hosts have an online checkout flow (`hasOnlinePaymentRail === true`)
 * with ZERO Razorpay branding, ZERO Visa/RuPay card rails, and ZERO payment-processing fee.
 */

import { describe, it, expect } from 'vitest';
import {
  hasOnlinePaymentRail,
  hasDirectUpiQrRail,
  hasRazorpayRail,
  hasCardGatewayRail,
  directBookingPriceClaim,
} from './paymentRail';
import type { TenantInfo } from './tenantContext';

const tenant = (over: Partial<TenantInfo>): TenantInfo => ({
  name: 'Test Tenant',
  slug: 'test-tenant',
  ...over,
});

describe('TASK-7428 & TASK-10300106: payment rail predicates', () => {
  it('is false for the live staybycf shape (paymentProvider null, bookingMode WHATSAPP)', () => {
    // Verbatim from GET /tenants/from-domain?domain=staybycf.atlastays.com (tenant 45).
    const ctx = tenant({ paymentProvider: undefined, bookingMode: 'WHATSAPP' });
    expect(hasOnlinePaymentRail(ctx)).toBe(false);
    expect(hasDirectUpiQrRail(ctx)).toBe(false);
    expect(hasRazorpayRail(ctx)).toBe(false);
  });

  it('is true for a Razorpay tenant in ONLINE booking mode', () => {
    const ctx = tenant({ paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' });
    expect(hasOnlinePaymentRail(ctx)).toBe(true);
    expect(hasRazorpayRail(ctx)).toBe(true);
    expect(hasCardGatewayRail(ctx)).toBe(true);
    expect(hasDirectUpiQrRail(ctx)).toBe(false);
  });

  it('TASK-10300106: UPI_QR in ONLINE mode has online + direct UPI rails, NEVER Razorpay or % fee', () => {
    const ctx = tenant({ paymentProvider: 'UPI_QR', bookingMode: 'ONLINE' });
    expect(hasOnlinePaymentRail(ctx)).toBe(true);
    expect(hasDirectUpiQrRail(ctx)).toBe(true);
    expect(hasRazorpayRail(ctx)).toBe(false);
    expect(hasCardGatewayRail(ctx)).toBe(false);
    const claim = directBookingPriceClaim(ctx, 1);
    expect(claim).not.toMatch(/\d%/);
    expect(claim).not.toMatch(/razorpay/i);
    expect(claim).toContain('no surprise OTA markups');
  });

  it('TASK-10300106: UPI_DEEPLINK in ONLINE mode has online + direct UPI rails, NEVER Razorpay', () => {
    const ctx = tenant({ paymentProvider: 'UPI_DEEPLINK', bookingMode: 'ONLINE' });
    expect(hasOnlinePaymentRail(ctx)).toBe(true);
    expect(hasDirectUpiQrRail(ctx)).toBe(true);
    expect(hasRazorpayRail(ctx)).toBe(false);
  });

  it('is false for MANUAL / pay-on-arrival — booking captured, no gateway, so no gateway fee', () => {
    const ctx = tenant({ paymentProvider: 'MANUAL', bookingMode: 'MANUAL' });
    expect(hasOnlinePaymentRail(ctx)).toBe(false);
    expect(hasDirectUpiQrRail(ctx)).toBe(false);
    expect(hasRazorpayRail(ctx)).toBe(false);
  });

  it('is false on Trial and Blocked lifecycle stages even when paymentProvider is RAZORPAY or UPI_QR', () => {
    for (const provider of ['RAZORPAY', 'UPI_QR'] as const) {
      const trialCtx = tenant({ paymentProvider: provider, bookingMode: 'ONLINE', lifecycleStage: 'Trial' });
      const blockedCtx = tenant({ paymentProvider: provider, bookingMode: 'ONLINE', lifecycleStage: 'Blocked' });
      expect(hasOnlinePaymentRail(trialCtx)).toBe(false);
      expect(hasRazorpayRail(trialCtx)).toBe(false);
      expect(hasDirectUpiQrRail(trialCtx)).toBe(false);
      expect(hasOnlinePaymentRail(blockedCtx)).toBe(false);
      expect(hasRazorpayRail(blockedCtx)).toBe(false);
      expect(hasDirectUpiQrRail(blockedCtx)).toBe(false);
    }
  });

  it('is false when the tenant has neither a provider nor a phone ("Bookings opening soon")', () => {
    expect(hasOnlinePaymentRail(tenant({}))).toBe(false);
    expect(hasRazorpayRail(tenant({}))).toBe(false);
    expect(hasDirectUpiQrRail(tenant({}))).toBe(false);
  });

  it('is false when no tenant context has resolved at all', () => {
    expect(hasOnlinePaymentRail(null)).toBe(false);
    expect(hasRazorpayRail(null)).toBe(false);
    expect(hasDirectUpiQrRail(null)).toBe(false);
  });

  it('bookingMode wins over a stale provider string — WHATSAPP means routing is Blocked', () => {
    // An ACTIVE-but-uncredentialed Razorpay row resolves to Blocked server-side and would 422 at
    // checkout; the server reports WHATSAPP. Never quote a fee that checkout cannot even reach.
    const ctx = tenant({ paymentProvider: 'RAZORPAY', bookingMode: 'WHATSAPP' });
    expect(hasOnlinePaymentRail(ctx)).toBe(false);
    expect(hasRazorpayRail(ctx)).toBe(false);
  });

  it('falls back to the provider string when bookingMode is absent (legacy validateTenant shape)', () => {
    expect(hasOnlinePaymentRail(tenant({ paymentProvider: 'RAZORPAY' }))).toBe(true);
    expect(hasRazorpayRail(tenant({ paymentProvider: 'RAZORPAY' }))).toBe(true);
    expect(hasDirectUpiQrRail(tenant({ paymentProvider: 'UPI_QR' }))).toBe(true);
    expect(hasRazorpayRail(tenant({ paymentProvider: 'UPI_QR' }))).toBe(false);
    expect(hasOnlinePaymentRail(tenant({ paymentProvider: 'manual' }))).toBe(false);
    expect(hasOnlinePaymentRail(tenant({ paymentProvider: '   ' }))).toBe(false);
  });
});

describe('TASK-8055 & TASK-10300106: directBookingPriceClaim', () => {
  it('Razorpay ONLINE has no numeric fee claim without a confirmed setting', () => {
    const ctx = tenant({ paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' });
    expect(directBookingPriceClaim(ctx)).not.toMatch(/\d%/);
    expect(directBookingPriceClaim(ctx)).toContain('shown before payment');
  });

  it('Razorpay ONLINE preserves the configured percentage, including decimals and zero', () => {
    const ctx = tenant({ paymentProvider: 'RAZORPAY', bookingMode: 'ONLINE' });
    expect(directBookingPriceClaim(ctx, 1.25)).toContain('1.25%');
    expect(directBookingPriceClaim(ctx, 0)).toContain('No payment-processing fee');
  });

  it('UPI_QR and WHATSAPP omit any percentage fee string and Razorpay wording', () => {
    for (const ctx of [
      tenant({ paymentProvider: 'UPI_QR', bookingMode: 'ONLINE' }),
      tenant({ paymentProvider: 'UPI_DEEPLINK', bookingMode: 'ONLINE' }),
      tenant({ bookingMode: 'WHATSAPP' }),
    ]) {
      const claim = directBookingPriceClaim(ctx, 1);
      expect(claim).not.toMatch(/\d%/);
      expect(claim).not.toMatch(/razorpay/i);
      expect(claim).toContain('no surprise OTA markups');
    }
  });
});
