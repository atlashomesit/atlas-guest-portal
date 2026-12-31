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

describe("OffersPage: a refused promo check tells the guest why", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function check(status: number, body: unknown): Promise<string> {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ ok: false, status, json: async () => body }));
    render(
      <MemoryRouter>
        <OffersPage />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "SAVE5" } });
    fireEvent.click(screen.getByRole("button", { name: /check/i }));
    await settle();
    return document.body.textContent ?? "";
  }

  it("shows a reason the server sent only under error", async () => {
    expect(await check(400, { error: "That code has expired." })).toContain("That code has expired.");
  });

  it("shows the guest's own wording when the reply is a bare code or a server fault", async () => {
    for (const [status, body] of [
      [400, { error: "PROMO_INVALID" }],
      [500, { error: "An error occurred while processing your request. Contact support@atlaspms.in" }],
      [400, { title: "Bad Request", status: 400 }],
    ] as const) {
      const text = await check(status, body);
      expect(text).toContain("Could not check code. Please try at checkout.");
      expect(text).not.toMatch(/PROMO_INVALID|atlaspms|Bad Request/);
      cleanup();
    }
  });
});
