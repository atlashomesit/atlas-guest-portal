/**
 * TASK-101158: the homepage promo's default subline hardcoded "Pay with UPI or cards via
 * Razorpay" with no rail check. It must resolve through hasOnlinePaymentRail(), and a
 * tenant-authored overrides.directBookingPromo.subline must still win over both variants.
 */

import { describe, it, expect, vi } from "vitest";
import { resolveDirectBookingPromo } from "./directBookingPromo";
import type { TenantInfo } from "../tenant/tenantContext";
import type { TenantOverrides } from "../tenant/tenantOverrides";

vi.mock("@/runtime-config", () => ({
  getGlobalDiscountPercent: () => 0,
}));

const tenant = (over: Partial<TenantInfo>): TenantInfo => ({
  name: "Atlas Homestays",
  slug: "atlas",
  isMarketplaceRoot: true,
  ...over,
});

const noOverrides: TenantOverrides = {};

describe("resolveDirectBookingPromo (TASK-101158)", () => {
  it("WHATSAPP/no-provider tenant: default subline has no Razorpay or UPI claim", () => {
    const resolved = resolveDirectBookingPromo(
      tenant({ paymentProvider: undefined, bookingMode: "WHATSAPP" }),
      noOverrides,
    );
    expect(resolved.sub).not.toMatch(/razorpay/i);
    expect(resolved.sub).not.toMatch(/\bUPI\b/i);
  });

  it("ONLINE Razorpay tenant: default subline keeps the Razorpay/UPI claim", () => {
    const resolved = resolveDirectBookingPromo(
      tenant({ paymentProvider: "RAZORPAY", bookingMode: "ONLINE" }),
      noOverrides,
    );
    expect(resolved.sub).toMatch(/razorpay/i);
    expect(resolved.sub).toMatch(/\bUPI\b/i);
  });

  it("TASK-10300106: UPI_QR-only ONLINE tenant shows UPI QR copy with ZERO Razorpay or card claim", () => {
    const resolved = resolveDirectBookingPromo(
      tenant({ paymentProvider: "UPI_QR", bookingMode: "ONLINE" }),
      noOverrides,
    );
    expect(resolved.sub).toMatch(/UPI QR/i);
    expect(resolved.sub).not.toMatch(/razorpay/i);
    expect(resolved.sub).not.toMatch(/cards/i);
  });

  it("a tenant-authored subline override wins over the WHATSAPP/no-rail default", () => {
    const resolved = resolveDirectBookingPromo(
      tenant({ paymentProvider: undefined, bookingMode: "WHATSAPP" }),
      { directBookingPromo: { subline: "Custom host-authored subline" } } as TenantOverrides,
    );
    expect(resolved.sub).toBe("Custom host-authored subline");
  });

  it("GUEST-037: the strip line never claims a fixed savings percentage", () => {
    for (const t of [
      tenant({ paymentProvider: "RAZORPAY", bookingMode: "ONLINE" }),
      tenant({ paymentProvider: undefined, bookingMode: "WHATSAPP" }),
    ]) {
      const { savingsStripLine } = resolveDirectBookingPromo(t, noOverrides);
      expect(savingsStripLine).not.toMatch(/\d+\s*[–-]\s*\d+\s*%/);
      expect(savingsStripLine).not.toMatch(/18|30|%/);
      expect(savingsStripLine).not.toMatch(/illustrative/i);
    }
  });

  it("a tenant-authored subline override wins over the ONLINE default too", () => {
    const resolved = resolveDirectBookingPromo(
      tenant({ paymentProvider: "RAZORPAY", bookingMode: "ONLINE" }),
      { directBookingPromo: { subline: "Custom host-authored subline" } } as TenantOverrides,
    );
    expect(resolved.sub).toBe("Custom host-authored subline");
  });

  it("TASK-1040653 / GUEST-063: default headline uses factual non-comparative wording (never unmeasured 'best rates')", () => {
    const hostTenant = tenant({ isMarketplaceRoot: false, paymentProvider: "RAZORPAY", bookingMode: "ONLINE" });
    const withFee = resolveDirectBookingPromo(hostTenant, noOverrides, 3);
    const withZeroFee = resolveDirectBookingPromo(hostTenant, noOverrides, 0);
    const withUnknownFee = resolveDirectBookingPromo(hostTenant, noOverrides, null);
    const marketplaceZero = resolveDirectBookingPromo(
      tenant({ isMarketplaceRoot: true, paymentProvider: "RAZORPAY", bookingMode: "ONLINE" }),
      noOverrides,
      0,
    );

    expect(withFee.headline).toBe("Book direct with the host");
    expect(withUnknownFee.headline).toBe("Book direct with the host");
    expect(withZeroFee.headline).toBe("Book direct — transparent direct pricing on our official site");
    expect(withZeroFee.headline).not.toMatch(/best rates?/i);
    expect(marketplaceZero.headline).toBe("Book direct with the host");
  });
});
