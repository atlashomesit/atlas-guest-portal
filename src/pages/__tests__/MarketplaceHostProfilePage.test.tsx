import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { settle } from "@/test/settle";
import MarketplaceHostProfilePage from "../MarketplaceHostProfilePage";

describe("MarketplaceHostProfilePage — missing slug (FN-011)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows missing state instead of hanging on loading when slug is missing", async () => {
    render(
      <MemoryRouter initialEntries={["/host"]}>
        <Routes>
          <Route path="/host" element={<MarketplaceHostProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.queryByTestId("host-profile-loading")).toBeNull();
    expect(screen.getByTestId("host-profile-missing")).toBeInTheDocument();
  });

  it("HENG-012: renders GuestReadyHostBadge on /host/:slug when host earned the badge", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          slug: "palm-coast",
          displayName: "Palm Coast Homes",
          bio: "Boutique coastal homes.",
          hostingSinceYear: 2024,
          hostIdentityVerified: true,
          isGuestReadyHost: true,
          engagementBadge: {
            code: "guest_ready_host",
            label: "Guest-Ready Host",
            description: "Verified property setup, online checkout ready, and active host communication.",
          },
          spokenLanguages: ["English"],
          averageRating: 4.9,
          reviewCount: 12,
          listings: [
            {
              id: 801,
              tenantSlug: "palm-coast",
              title: "Garden Villa",
              city: "Goa",
              maxGuests: 4,
              isGuestReadyHost: true,
            },
          ],
        }),
      }) as unknown as Response),
    );

    render(
      <MemoryRouter initialEntries={["/host/palm-coast"]}>
        <Routes>
          <Route path="/host/:slug" element={<MarketplaceHostProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const badge = await screen.findByTestId("guest-ready-host-badge");
    expect(badge).toHaveTextContent("Guest-Ready Host");
    expect(badge.textContent).not.toMatch(/atlas/i);
    vi.unstubAllGlobals();
  });
});
