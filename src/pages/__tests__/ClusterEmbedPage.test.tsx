import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ClusterEmbedPage from "../ClusterEmbedPage";

vi.mock("@/api/client", () => ({
  buildApiUrl: (path: string) => path,
}));

describe("CLU-131 ClusterEmbedPage", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          clusterId: 10,
          clusterName: "Sunset Villa Cluster",
          checkInDate: "2026-12-20",
          checkOutDate: "2026-12-22",
          nights: 2,
          wholeVilla: {
            listingId: 100,
            name: "Whole Sunset Villa",
            clusterRole: "PARENT",
            maxGuests: 8,
            nightlyRateInr: 15000,
            totalPriceInr: 30000,
            nights: 2,
            isAvailable: false,
          },
          childRooms: [
            {
              listingId: 101,
              name: "Master Suite",
              clusterRole: "CHILD",
              maxGuests: 2,
              nightlyRateInr: 5000,
              totalPriceInr: 10000,
              nights: 2,
              isAvailable: true,
            },
          ],
        }),
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders coupled Whole Villa and Child room availability with exact price parity", async () => {
    render(
      <MemoryRouter initialEntries={["/embed/cluster/10"]}>
        <Routes>
          <Route path="/embed/cluster/:clusterId" element={<ClusterEmbedPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByText("Sunset Villa Cluster")).toBeTruthy();
    const wholeBtn = await screen.findByTestId("cluster-embed-book-100");
    expect((wholeBtn as HTMLButtonElement).disabled).toBe(true);
    expect(wholeBtn.textContent).toContain("Unavailable");

    const childBtn = await screen.findByTestId("cluster-embed-book-101");
    expect((childBtn as HTMLButtonElement).disabled).toBe(false);
    expect(childBtn.textContent).toContain("Book Room");
    expect(screen.getByTestId("cluster-embed-child-101").textContent).toContain("10,000");
  });
});
