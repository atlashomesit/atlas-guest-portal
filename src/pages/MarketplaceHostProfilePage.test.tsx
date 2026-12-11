import { render, screen } from "@testing-library/react";
import { settle } from '@/test/settle';
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import MarketplaceHostProfilePage from "./MarketplaceHostProfilePage";

afterEach(() => vi.unstubAllGlobals());

describe("MarketplaceHostProfilePage MKT-121", () => {
  it("shows the host story and links each stay to its listing page", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          slug: "hill-house", displayName: "Hill House", bio: "We grew up here.",
          hostIdentityVerified: true, spokenLanguages: ["English"], reviewCount: 0,
          listings: [{ id: 2, title: "Garden Room" }],
        }),
      }),
    );
    render(
      <MemoryRouter initialEntries={["/host/hill-house"]}>
        <Routes>
          <Route path="/host/:slug" element={<MarketplaceHostProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    const link = screen.getByRole("link", { name: "Garden Room" });
    expect(link.getAttribute("href")).toContain("/2?tenant=hill-house&brand=atlastays");
    expect(screen.getByText("We grew up here.")).toBeTruthy();
  });
});
