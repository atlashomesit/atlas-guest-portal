/**
 * TASK-8055 / TASK-7801 / TASK-10300106:
 *   1. Any module that asserts a 1% or 3% payment-processing fee must consult `hasRazorpayRail`
 *      (or `directBookingPriceClaim`, which delegates to `hasRazorpayRail`).
 *   2. Any UI module that renders "Secured by Razorpay", "Secure payment via Razorpay", or
 *      Visa / RuPay card logos must import `tenant/paymentRail` and gate them via `hasRazorpayRail`
 *      so UPI_QR-only hosts never display Razorpay or card-network claims.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_ROOT = join(__dirname, '..');
const FEE_ASSERTION = /[13]%\s+(?:Razorpay\s+)?payment[- ]processing(?:\s+fee)?/i;
const RAZORPAY_OR_CARD_RAIL =
  /securedByRazorpay|Secure payment via Razorpay|\/icons\/visa\.svg|\/icons\/rupay\.svg|payHostOnlineSub|payHostViaRazorpay|You pay the host directly via Razorpay|secureRazorpayPayments/;
const GATE_IMPORT = /from ['"][^'"]*tenant\/paymentRail['"]/;
const FEE_GATE_USE = /hasRazorpayRail\s*\(|directBookingPriceClaim\s*\(/;
const RAZORPAY_GATE_USE = /hasRazorpayRail\s*\(/;

// Pure catalog module (lists badge definitions consumed by GuestCheckoutPaymentBadges, which is
// itself gated in GuestDetailsPage on the Razorpay card rail).
const CATALOG_EXEMPTIONS = new Set(['components/booking/paymentMethodBadges.ts']);

function walkTsFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === 'coverage') continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      walkTsFiles(full, out);
      continue;
    }
    if (/\.(tsx?|jsx?)$/.test(name) && !/\.test\.(tsx?|jsx?)$/.test(name) && !/\.spec\.(tsx?|jsx?)$/.test(name)) {
      out.push(full);
    }
  }
  return out;
}

describe('TASK-8055 & TASK-10300106: payment-processing fee and Razorpay/card call-site parity', () => {
  it('every 1%/3% fee-asserting module imports and consults hasRazorpayRail or directBookingPriceClaim', () => {
    const offenders: string[] = [];
    for (const file of walkTsFiles(SRC_ROOT)) {
      const content = readFileSync(file, 'utf8');
      if (!FEE_ASSERTION.test(content)) continue;
      if (file.replace(/\\/g, '/').endsWith('/tenant/paymentRail.ts')) continue;
      const ok = GATE_IMPORT.test(content) && FEE_GATE_USE.test(content);
      if (!ok) offenders.push(relative(SRC_ROOT, file).replace(/\\/g, '/'));
    }
    expect(offenders).toEqual([]);
  });

  it('every Razorpay / Visa / RuPay UI call site imports tenant/paymentRail and gates via hasRazorpayRail', () => {
    const offenders: string[] = [];
    for (const file of walkTsFiles(SRC_ROOT)) {
      const rel = relative(SRC_ROOT, file).replace(/\\/g, '/');
      if (rel === 'tenant/paymentRail.ts' || CATALOG_EXEMPTIONS.has(rel)) continue;
      const content = readFileSync(file, 'utf8');
      if (!RAZORPAY_OR_CARD_RAIL.test(content)) continue;
      const ok = GATE_IMPORT.test(content) && RAZORPAY_GATE_USE.test(content);
      if (!ok) offenders.push(rel);
    }
    expect(offenders).toEqual([]);
  });
});
