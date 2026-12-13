import { settle } from '@/test/settle';
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ClusterEmbedPage from "../ClusterEmbedPage";

vi.mock("@/api/client", () => ({
  buildApiUrl: (path: string) => path,
  getApiHeaders: () => ({ "X-Tenant-Slug": "sunset-tenant" }),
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

    expect((await settle(), screen.getByText("Sunset Villa Cluster"))).toBeTruthy();
    const wholeBtn = (await settle(), screen.getByTestId("cluster-embed-book-100"));
    expect((wholeBtn as HTMLButtonElement).disabled).toBe(true);
    expect(wholeBtn.textContent).toContain("Unavailable");

    const childBtn = (await settle(), screen.getByTestId("cluster-embed-book-101"));
    expect((childBtn as HTMLButtonElement).disabled).toBe(false);
    expect(childBtn.textContent).toContain("Book Room");
    expect(screen.getByTestId("cluster-embed-child-101").textContent).toContain("10,000");

    const calls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect((calls[0][1] as RequestInit)?.headers).toEqual({
      Accept: "application/json",
      "X-Tenant-Slug": "sunset-tenant",
    });
  });

  it("shows an error instead of hanging on loading when clusterId is missing", async () => {
    render(
      <MemoryRouter initialEntries={["/embed/cluster"]}>
        <Routes>
          <Route path="/embed/cluster" element={<ClusterEmbedPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect((await settle(), screen.getByRole("alert"))).toHaveTextContent("Invalid cluster embed link.");
    expect(screen.queryByTestId("cluster-embed-loading")).not.toBeInTheDocument();
  });

  it("aborts superseded requests when dates change so stale data cannot overwrite newer results", async () => {
    let resolveFirst!: (val: Response) => void;
    let firstAborted = false;
    const firstPromise = new Promise<Response>((resolve) => {
      resolveFirst = resolve;
    });

    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation((input: string, init?: RequestInit) => {
        if (input.includes("2027-01-10")) {
          return Promise.resolve({
            ok: true,
            json: async () => ({
              clusterId: 10,
              clusterName: "Fresh Date Cluster",
              checkInDate: "2027-01-10",
              checkOutDate: "2027-01-12",
              nights: 2,
              wholeVilla: null,
              childRooms: [],
            }),
          } as Response);
        }
        init?.signal?.addEventListener("abort", () => {
          firstAborted = true;
        });
        return firstPromise;
      }),
    );

    render(
      <MemoryRouter initialEntries={["/embed/cluster/10"]}>
        <Routes>
          <Route path="/embed/cluster/:clusterId" element={<ClusterEmbedPage />} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.change(screen.getByTestId("cluster-embed-checkin"), {
      target: { value: "2027-01-10" },
    });

    expect((await settle(), screen.getByText("Fresh Date Cluster"))).toBeTruthy();

    resolveFirst({
      ok: true,
      json: async () => ({
        clusterId: 10,
        clusterName: "Stale Date Cluster",
        checkInDate: "2026-12-20",
        checkOutDate: "2026-12-22",
        nights: 2,
        wholeVilla: null,
        childRooms: [],
      }),
    } as Response);

    expect((await settle(), screen.getByText("Fresh Date Cluster"))).toBeTruthy();
    expect(screen.queryByText("Stale Date Cluster")).not.toBeInTheDocument();
    expect(firstAborted).toBe(true);
  });
});
