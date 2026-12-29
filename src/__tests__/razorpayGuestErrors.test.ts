import { describe, expect, it } from 'vitest';

import {
  isRazorpayDomainOrBusinessFailure,
  mapRazorpayFailureCode,
  RAZORPAY_DOMAIN_OR_BUSINESS_FALLBACK_COPY,
} from '../utils/razorpayGuestErrors';
import { toSafeRazorpayHostedUrl } from '../api/paymentFailureClient';

describe('mapRazorpayFailureCode (TASK-1469 & PAY-1168)', () => {
  it('maps known Razorpay codes', () => {
    expect(mapRazorpayFailureCode('BAD_REQUEST_ERROR')).toMatch(/declined/i);
    expect(mapRazorpayFailureCode('USER_CANCELLED')).toMatch(/cancelled/i);
    expect(mapRazorpayFailureCode('SERVER_ERROR')).toMatch(/contact .+@/i);
  });

  it('falls back to description then generic', () => {
    expect(mapRazorpayFailureCode(undefined, 'Custom bank message')).toBe('Custom bank message');
    expect(mapRazorpayFailureCode('UNKNOWN_CODE')).toMatch(/could not be completed/i);
  });

  // PAY-004: when the bank or gateway is the problem, the guest is pointed at another way to pay.
  it('suggests a UPI QR code or another bank for SERVER_ERROR, GATEWAY_ERROR and an expired UPI request', () => {
    expect(mapRazorpayFailureCode('SERVER_ERROR')).toMatch(/UPI QR/i);
    expect(mapRazorpayFailureCode('SERVER_ERROR')).toMatch(/another bank/i);
    expect(mapRazorpayFailureCode('SERVER_ERROR')).toMatch(/contact .+@/i);
    expect(mapRazorpayFailureCode('GATEWAY_ERROR')).toMatch(/UPI QR/i);
    expect(mapRazorpayFailureCode('GATEWAY_ERROR')).toMatch(/another bank/i);
    expect(mapRazorpayFailureCode('BAD_REQUEST_ERROR', 'UPI collect request expired')).toMatch(/UPI QR/i);
    expect(mapRazorpayFailureCode('BAD_REQUEST_ERROR', 'Payment expired')).toMatch(/ran out of time/i);
    expect(mapRazorpayFailureCode(undefined, 'Collect request timed out')).toMatch(/UPI QR/i);
  });

  it('leaves other declines and descriptions alone', () => {
    expect(mapRazorpayFailureCode('BAD_REQUEST_ERROR', 'Card declined')).toMatch(/declined/i);
    expect(mapRazorpayFailureCode(undefined, 'Your bank did not approve it.')).toBe('Your bank did not approve it.');
  });

  // PAY-1168: merchant/domain refusals must NEVER blame the guest's bank or UPI app.
  it('PAY-1168: returns honest fallback copy for payment_risk_check_failed + website mismatch instead of bank/UPI decline', () => {
    const msg = mapRazorpayFailureCode(
      'BAD_REQUEST_ERROR',
      'Payment blocked as website does not match registered website(s)',
      'payment_risk_check_failed',
      'business',
    );
    expect(msg).toBe(RAZORPAY_DOMAIN_OR_BUSINESS_FALLBACK_COPY);
    expect(msg).not.toMatch(/bank or UPI app declined/i);
    expect(msg).toMatch(/quick payment pop-up is temporarily unavailable/i);
    expect(msg).toMatch(/room is still held/i);
  });

  it('PAY-1168: detects business/domain refusals across source, reason, and description signals', () => {
    expect(isRazorpayDomainOrBusinessFailure({ source: 'business' })).toBe(true);
    expect(isRazorpayDomainOrBusinessFailure({ source: 'BUSINESS' })).toBe(true);
    expect(isRazorpayDomainOrBusinessFailure({ reason: 'payment_risk_check_failed' })).toBe(true);
    expect(isRazorpayDomainOrBusinessFailure({ reason: 'website_mismatch' })).toBe(true);
    expect(isRazorpayDomainOrBusinessFailure({ reason: 'merchant_not_authorized' })).toBe(true);
    expect(
      isRazorpayDomainOrBusinessFailure({
        description: 'Payment blocked as website does not match registered website(s)',
      }),
    ).toBe(true);
    expect(isRazorpayDomainOrBusinessFailure({ description: 'Origin not in registered website list' })).toBe(true);
    expect(
      isRazorpayDomainOrBusinessFailure({
        code: 'BAD_REQUEST_ERROR',
        description: 'Checkout domain not whitelisted',
      }),
    ).toBe(true);
    // 2-arg backward-compatible call also catches description-level website mismatch
    expect(
      mapRazorpayFailureCode('BAD_REQUEST_ERROR', 'Payment blocked as website does not match registered website(s)'),
    ).toBe(RAZORPAY_DOMAIN_OR_BUSINESS_FALLBACK_COPY);
  });

  it('PAY-1168: keeps normal BAD_REQUEST_ERROR bank/UPI declines classified as non-business failures', () => {
    expect(
      isRazorpayDomainOrBusinessFailure({
        code: 'BAD_REQUEST_ERROR',
        source: 'bank',
        reason: 'payment_failed',
        description: 'Card declined by issuer',
      }),
    ).toBe(false);
    expect(
      mapRazorpayFailureCode('BAD_REQUEST_ERROR', 'Card declined by issuer', 'payment_failed', 'bank'),
    ).toMatch(/Your bank or UPI app declined this attempt/i);
  });
});

describe('toSafeRazorpayHostedUrl (PAY-1168 open-redirect guard)', () => {
  it('accepts strictly https rzp.io and *.razorpay.com links', () => {
    expect(toSafeRazorpayHostedUrl('https://rzp.io/i/abc123')).toBe('https://rzp.io/i/abc123');
    expect(toSafeRazorpayHostedUrl('https://pages.razorpay.com/pl_123')).toBe('https://pages.razorpay.com/pl_123');
    expect(toSafeRazorpayHostedUrl('https://razorpay.com/payment-link/pl_123')).toBe(
      'https://razorpay.com/payment-link/pl_123',
    );
  });

  it('rejects non-https, localhost, lookalike domains, and arbitrary external hosts', () => {
    expect(toSafeRazorpayHostedUrl('http://rzp.io/i/abc123')).toBeNull();
    expect(toSafeRazorpayHostedUrl('http://localhost:5173/pay')).toBeNull();
    expect(toSafeRazorpayHostedUrl('https://evil.example.com/rzp.io')).toBeNull();
    expect(toSafeRazorpayHostedUrl('https://rzp.io.evil.com/i/abc123')).toBeNull();
    expect(toSafeRazorpayHostedUrl('https://notrazorpay.com/pl_123')).toBeNull();
    expect(toSafeRazorpayHostedUrl('https://rzp.io@evil.com/i/abc123')).toBeNull();
    expect(toSafeRazorpayHostedUrl('javascript:alert(1)')).toBeNull();
    expect(toSafeRazorpayHostedUrl('')).toBeNull();
    expect(toSafeRazorpayHostedUrl(null)).toBeNull();
  });
});
