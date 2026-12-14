import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import ClusterQuotePage from "./ClusterQuotePage";
import { settle } from "@/test/settle";

describe("CLU-118: ClusterQuotePage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("renders itemized villa group quote and confirm button", () => {
    render(
      <MemoryRouter>
        <ClusterQuotePage
          initialQuote={{
            token: "abc123",
            listingId: 53,
            guestName: "Arjun Group",
            checkinDate: "2026-12-20T00:00:00Z",
            checkoutDate: "2026-12-23T00:00:00Z",
            guestsCount: 8,
            roomRentInr: 45000,
            cleaningFeeInr: 3000,
            securityDepositInr: 10000,
            totalAmountInr: 58000,
            holdInventory: true,
            expiresAtUtc: "2026-12-30T00:00:00Z",
            status: "Active",
            isExpired: false,
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByTestId("cluster-quote-page")).toBeInTheDocument();
    expect(screen.getByText(/Arjun Group/)).toBeInTheDocument();
    expect(screen.getByTestId("quote-total")).toHaveTextContent("58,000");
    expect(screen.getByTestId("accept-quote-btn")).toBeEnabled();
  });

  it("uses buildApiUrl (never a bare relative /api/... path) when loading and accepting a quote", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          token: "tok-123",
          listingId: 53,
          guestName: "Meera Group",
          checkinDate: "2026-12-20T00:00:00Z",
          checkoutDate: "2026-12-23T00:00:00Z",
          guestsCount: 6,
          roomRentInr: 30000,
          cleaningFeeInr: 2000,
          securityDepositInr: 5000,
          totalAmountInr: 37000,
          holdInventory: true,
          expiresAtUtc: "2026-12-30T00:00:00Z",
          status: "Active",
          isExpired: false,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ ok: true }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <MemoryRouter initialEntries={["/quote/tok-123"]}>
        <Routes>
          <Route path="/quote/:token" element={<ClusterQuotePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const getUrl = String(fetchMock.mock.calls[0][0]);
    expect(getUrl).toContain("https://api.test/api/public/cluster-quotes/tok-123");

    fireEvent.click(screen.getByTestId("accept-quote-btn"));
    await settle();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const postUrl = String(fetchMock.mock.calls[1][0]);
    expect(postUrl).toContain("https://api.test/api/public/cluster-quotes/tok-123/accept");
    expect(screen.getByTestId("quote-converted-banner")).toBeInTheDocument();
  });

  it("shows an error instead of hanging on loading when token is missing", async () => {
    render(
      <MemoryRouter initialEntries={["/quote"]}>
        <Routes>
          <Route path="/quote" element={<ClusterQuotePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.queryByText(/Loading villa group quote/i)).toBeNull();
    expect(screen.getByText(/Quote not found/i)).toBeInTheDocument();
  });
});
