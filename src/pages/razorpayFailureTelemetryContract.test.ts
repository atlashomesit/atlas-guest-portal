import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/**
 * PAY-1171 — Cross-file source ratchet: EVERY non-test file in `src/` that constructs a
 * Razorpay checkout (`new window.Razorpay(`, `new Razorpay(`, `new RazorpayCtor(`, etc.)
 * MUST:
 *   1. Attach a `payment.failed` handler (`.on('payment.failed', ...)`), AND
 *   2. Import and call one of the guest failure telemetry helpers from `paymentFailureClient`
 *      (`reportPaymentFailure`, `reportPayLinkPaymentFailure`, or `reportOrderPaymentFailure`).
 *
 * Mirrors `src/pages/razorpayCheckoutAmountUnits.test.ts` so no new Razorpay surface can ever
 * ship blind to Merchant / Website-Mismatch refusals again.
 */

const SRC_ROOT = resolve(__dirname, '..');
const CHECKOUT_CONSTRUCTION = /new\s+(?:window\.)?[A-Za-z_$][\w$]*\s*\(/;
const CHECKOUT_CONSTRUCTOR_NAME = /new\s+(?:window\.)?([A-Za-z_$][\w$]*)\s*\(/g;

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry.startsWith('.')) continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...collectSourceFiles(full));
      continue;
    }
    if (!/\.tsx?$/.test(entry)) continue;
    if (/\.test\.tsx?$/.test(entry)) continue;
    out.push(full);
  }
  return out;
}

function isRazorpayCheckoutCallSite(content: string): boolean {
  if (!/Razorpay/i.test(content)) return false;
  if (!CHECKOUT_CONSTRUCTION.test(content)) return false;
  for (const match of content.matchAll(CHECKOUT_CONSTRUCTOR_NAME)) {
    if (/razorpay/i.test(match[1])) return true;
  }
  return false;
}

const checkoutCallSites = collectSourceFiles(SRC_ROOT)
  .map((path) => ({ path, content: readFileSync(path, 'utf-8') }))
  .filter(({ content }) => isRazorpayCheckoutCallSite(content));

const PAYMENT_FAILED_LISTENER = /\.on\s*\(\s*['"]payment\.failed['"]/;
const TELEMETRY_IMPORT =
  /import[\s\S]*?\b(?:reportPaymentFailure|reportPayLinkPaymentFailure|reportOrderPaymentFailure)\b[\s\S]*?from\s+['"][^'"]*paymentFailureClient['"]/;
const TELEMETRY_CALL =
  /\b(?:reportPaymentFailure|reportPayLinkPaymentFailure|reportOrderPaymentFailure)\s*\(/;

describe('PAY-1171: Razorpay payment.failed telemetry contract — every checkout call site', () => {
  it('discovers all Razorpay checkout call sites (guards against regex matching nothing)', () => {
    expect(checkoutCallSites.length).toBeGreaterThanOrEqual(7);
  });

  it.each(checkoutCallSites.map(({ path }) => relative(SRC_ROOT, path)))(
    '%s attaches payment.failed AND reports telemetry via paymentFailureClient',
    (relPath) => {
      const site = checkoutCallSites.find((c) => relative(SRC_ROOT, c.path) === relPath);
      const content = site!.content;

      expect(
        PAYMENT_FAILED_LISTENER.test(content),
        `${relPath} constructs a Razorpay checkout without attaching .on('payment.failed', ...). ` +
          'Every checkout surface must listen to payment.failed so merchant/domain refusals are never silent.',
      ).toBe(true);

      expect(
        TELEMETRY_IMPORT.test(content),
        `${relPath} constructs a Razorpay checkout without importing reportPaymentFailure / ` +
          'reportPayLinkPaymentFailure / reportOrderPaymentFailure from paymentFailureClient.',
      ).toBe(true);

      expect(
        TELEMETRY_CALL.test(content),
        `${relPath} imports a failure telemetry helper but never invokes it on payment.failed.`,
      ).toBe(true);
    },
  );
});
