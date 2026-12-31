import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { settle } from "@/test/settle";

vi.mock("@/api/client", () => ({
  buildApiUrl: (path: string) => `https://api.test${path}`,
  getApiHeaders: () => ({ "X-Tenant-Slug": "host-alpha" }),
  isMarketplacePricingSurface: () => false,
}));
vi.mock("@/hooks/useTenantProcessingFee", () => ({ useTenantProcessingFee: () => 0 }));
vi.mock("@/tenant/tenantContext", () => ({
  getTenantContext: () => ({ slug: "host-alpha", name: "Host Alpha", isMarketplaceRoot: false }),
}));
vi.mock("@/hooks/useTenantListings", () => ({
  useTenantListings: () => ({
    properties: [],
    state: "success",
    fetchErrorMessage: null,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/hooks/useAdvertisedPromoActive", () => ({ useAdvertisedPromoActive: () => "inactive" }));
vi.mock("@/hooks/useAbSuggest", () => ({ useAbSuggest: () => ({ status: "none" }) }));

import OffersPage from "./OffersPage";

describe("OffersPage — tenant header on promo validation (FN-008)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("includes getApiHeaders() (X-Tenant-Slug) when validating a promo code", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ valid: true, message: "5% off applied" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter>
        <OffersPage />
      </MemoryRouter>,
    );

    const input = screen.getByRole("textbox");
    fireEvent.change(input, { target: { value: "SAVE5" } });
    fireEvent.click(screen.getByRole("button", { name: /check/i }));
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://api.test/api/promo-codes/validate");
    expect((init as RequestInit).headers).toMatchObject({
      "Content-Type": "application/json",
      "X-Tenant-Slug": "host-alpha",
    });
  });
});
