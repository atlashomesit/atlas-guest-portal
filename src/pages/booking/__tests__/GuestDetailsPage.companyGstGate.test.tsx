import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingProvider } from "@/contexts/BookingContext";
import GuestDetailsPage from "../GuestDetailsPage";
import {
  _resetTenantContextForTests,
  _setTenantContextForTests,
  canTenantIssueGstInvoice,
  type TenantInfo,
} from "@/tenant/tenantContext";
import { _resetTenantResolutionForTests } from "@/tenant/tenantResolver";
import { settle } from "@/test/settle";

vi.mock("@/lib/events", () => ({ track: vi.fn() }));

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const CHECKOUT_HOLD_KEY = "atlas_guest_checkout_hold";

function seedCheckoutHold() {
  window.sessionStorage.setItem(
    CHECKOUT_HOLD_KEY,
    JSON.stringify({
      holdId: 901,
      holdExpiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
      holdPropertySlug: "destiny-prop",
      holdUnitSlug: "destiny-villa",
      holdListingName: "Destiny Villa",
      checkIn: "2026-12-28",
      checkOut: "2026-12-30",
      guests: 2,
      holdPriceBreakdown: {
        baseAmount: 8000,
        discountAmount: 0,
        gstAmount: 0,
        convenienceFeeAmount: 0,
        touristTaxAmount: 0,
        finalAmount: 8000,
        nights: 2,
      },
    }),
  );
}

function renderCheckout() {
  return render(
    <MemoryRouter initialEntries={["/homes/destiny-prop/destiny-villa/checkout"]}>
      <BookingProvider>
        <GuestDetailsPage />
      </BookingProvider>
    </MemoryRouter>,
  );
}

describe("TASK-10300080: Checkout CompanyGstFields CGST §32 gate", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    _resetTenantResolutionForTests();
    _resetTenantContextForTests();
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    _resetTenantResolutionForTests();
    _resetTenantContextForTests();
    vi.restoreAllMocks();
  });

  describe("canTenantIssueGstInvoice fallback matrix", () => {
    it("defaults to false when tenant is null, marketplace root, or has no GSTIN", () => {
      expect(canTenantIssueGstInvoice(null)).toBe(false);
      expect(canTenantIssueGstInvoice(undefined)).toBe(false);
      expect(canTenantIssueGstInvoice({ slug: "destiny", name: "Destiny Leisure" })).toBe(false);
      expect(
        canTenantIssueGstInvoice({
          slug: "atlas",
          name: "Atlastays",
          isMarketplaceRoot: true,
          canIssueGstInvoice: true,
          gstin: "36ABCDE1234F1Z5",
        }),
      ).toBe(false);
    });

    it("honors explicit canIssueGstInvoice boolean over fallback fields", () => {
      expect(
        canTenantIssueGstInvoice({
          slug: "destiny",
          name: "Destiny Leisure",
          canIssueGstInvoice: false,
          gstin: "36ABCDE1234F1Z5",
        }),
      ).toBe(false);

      expect(
        canTenantIssueGstInvoice({
          slug: "registered-host",
          name: "Registered Host",
          canIssueGstInvoice: true,
        }),
      ).toBe(true);
    });

    it("allows non-empty gstin only when gstRegistrationStatus is not Unregistered", () => {
      expect(
        canTenantIssueGstInvoice({
          slug: "unreg",
          name: "Unregistered Host",
          gstin: "36ABCDE1234F1Z5",
          gstRegistrationStatus: "Unregistered",
        }),
      ).toBe(false);

      expect(
        canTenantIssueGstInvoice({
          slug: "reg",
          name: "Registered Host",
          gstin: "36ABCDE1234F1Z5",
          gstRegistrationStatus: "Registered",
        }),
      ).toBe(true);

      expect(
        canTenantIssueGstInvoice({
          slug: "pack-reg",
          name: "Pack Registered Host",
          legalContactPack: {
            gstin: "29ABCDE1234F1Z5",
            showAtlasFooterCredit: false,
            isCustomDomain: true,
          },
        }),
      ).toBe(true);
    });
  });

  it("hides CompanyGstFields when canIssueGstInvoice is undefined (GSTIN-less host)", async () => {
    _setTenantContextForTests({
      slug: "destiny-leisure",
      name: "Destiny Leisure",
      bookingMode: "ONLINE",
    } as TenantInfo);
    seedCheckoutHold();

    renderCheckout();
    await settle();

    expect(screen.queryByTestId("checkout-company-gst-section")).not.toBeInTheDocument();
  });

  it("hides CompanyGstFields when canIssueGstInvoice is explicitly false", async () => {
    _setTenantContextForTests({
      slug: "destiny-leisure",
      name: "Destiny Leisure",
      bookingMode: "ONLINE",
      canIssueGstInvoice: false,
      gstin: "36ABCDE1234F1Z5",
    } as TenantInfo);
    seedCheckoutHold();

    renderCheckout();
    await settle();

    expect(screen.queryByTestId("checkout-company-gst-section")).not.toBeInTheDocument();
  });

  it("shows CompanyGstFields when canIssueGstInvoice is true", async () => {
    _setTenantContextForTests({
      slug: "gst-registered-hotel",
      name: "GST Registered Hotel",
      bookingMode: "ONLINE",
      canIssueGstInvoice: true,
    } as TenantInfo);
    seedCheckoutHold();

    renderCheckout();
    await settle();

    expect(screen.getByTestId("checkout-company-gst-section")).toBeInTheDocument();
    expect(screen.getByTestId("checkout-gst-toggle")).toBeInTheDocument();
  });

  it("static source guard: prevents any un-gated <CompanyGstFields mount in non-test src files", () => {
    const srcRoot = resolve(__dirname, "../../..");
    const violations: string[] = [];

    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const full = resolve(dir, name);
        const rel = full.slice(srcRoot.length + 1).replace(/\\/g, "/");
        if (statSync(full).isDirectory()) {
          if (name === "__tests__" || name === "__mocks__" || name === "test") continue;
          walk(full);
          continue;
        }
        if (!/\.[tj]sx?$/.test(name) || /\.(test|spec|stories)\.[tj]sx?$/.test(name)) continue;
        if (rel === "components/checkout/CompanyGstFields.tsx") continue;

        const source = readFileSync(full, "utf8");
        const matches = [...source.matchAll(/<CompanyGstFields\b/g)];
        for (const match of matches) {
          const idx = match.index ?? 0;
          const preceding = source.slice(Math.max(0, idx - 220), idx);
          const isGated = /canIssueGstInvoice\s*&&\s*\(?\s*$/m.test(preceding);
          if (!isGated) {
            const line = source.slice(0, idx).split("\n").length;
            violations.push(`src/${rel}:${line} mounts <CompanyGstFields> without a canIssueGstInvoice gate`);
          }
        }
      }
    };

    walk(srcRoot);
    expect(violations).toEqual([]);
  });
});
