import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import OffersPage from "../src/pages/OffersPage";
import DirectDiscountBanner from "../src/components/DirectDiscountBanner";
import { settle } from "../src/test/settle";

const refetchMock = vi.fn(async () => {});

vi.mock("../src/hooks/useTenantListings", () => ({
  useTenantListings: () => ({
    listings: [],
    properties: [],
    state: "success" as const,
    fetchErrorMessage: null,
    refetch: refetchMock,
  }),
}));

vi.mock("@/api/client", () => ({
  buildApiUrl: (path: string) => `https://api.test${path}`,
  getApiHeaders: () => ({ "X-Tenant-Slug": "atlas" }),
  isMarketplacePricingSurface: () => false,
}));

describe("TASK-8016 advertised promo choke-point", () => {
  beforeEach(() => {
    refetchMock.mockClear();
    try {
      sessionStorage.removeItem("directDiscountBannerDismissed");
    } catch {
      /* ignore */
    }
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("OffersPage hides DIRECT5 card when validate returns valid:false", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ valid: false, message: "Promo code not found or inactive." }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    render(<OffersPage />);

    await settle();
    expect(screen.queryByTestId("offers-direct5-card")).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/DIRECT5 copy promo code/i)).not.toBeInTheDocument();
  });

  it("OffersPage shows DIRECT5 card when validate returns valid:true", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ valid: true, message: "ok", discountType: "Percent", discountValue: 5 }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      ),
    );

    render(<OffersPage />);

    await settle();
    expect(screen.getByTestId("offers-direct5-card")).toBeInTheDocument();
    expect(screen.getByLabelText(/DIRECT5 copy promo code/i)).toBeInTheDocument();
  });

  it("DirectDiscountBanner renders nothing when validate returns valid:false", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ valid: false, message: "Promo code not found or inactive." }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    render(<DirectDiscountBanner />);

    await settle();
    expect(screen.queryByTestId("direct-discount-banner")).not.toBeInTheDocument();
  });
});
