import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settle } from "@/test/settle";
import DirectVsOtaComparisonCard from "../DirectVsOtaComparisonCard";

describe("GUEST-154: DirectVsOtaComparisonCard", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders live side-by-side Direct vs connected OTA totals and Save badge when API returns verified channels", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          hasVerifiedComparison: true,
          directTotalInr: 10000,
          maxSavingsInr: 2426,
          channels: [
            {
              channelCode: "airbnb",
              channelName: "Airbnb",
              otaTotalInr: 12426,
              savingsInr: 2426,
              verifiedMarkupPercent: 18.34,
            },
            {
              channelCode: "bookingcom",
              channelName: "Booking.com",
              otaTotalInr: 12075,
              savingsInr: 2075,
              verifiedMarkupPercent: 15,
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <DirectVsOtaComparisonCard
        listingId={42}
        checkIn="2026-12-20"
        checkOut="2026-12-22"
        guests={2}
        ratePlanId={101}
        tenantSlug="hillside"
        allInTotalLabel="₹10,000"
        formatAmount={(n) => `₹${Math.round(n).toLocaleString("en-IN")}`}
      />,
    );

    await settle();
    await settle();

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/pricing/direct-vs-ota?"),
      expect.any(Object),
    );
    const calledUrl = String(fetchMock.mock.calls[0][0]);
    expect(calledUrl).toContain("listingId=42");
    expect(calledUrl).toContain("checkIn=2026-12-20");
    expect(calledUrl).toContain("checkOut=2026-12-22");
    expect(calledUrl).toContain("guests=2");
    expect(calledUrl).toContain("ratePlanId=101");

    expect(screen.getByTestId("direct-vs-ota-comparison-card")).toBeInTheDocument();
    expect(screen.getByTestId("direct-vs-ota-savings-badge")).toHaveTextContent(/Save ₹2,426 by booking direct/i);
    expect(screen.getByTestId("direct-vs-ota-row-airbnb")).toHaveTextContent(/Airbnb/i);
    expect(screen.getByTestId("direct-vs-ota-row-airbnb")).toHaveTextContent("₹12,426");
    expect(screen.getByTestId("direct-vs-ota-row-bookingcom")).toHaveTextContent(/Booking\.com/i);
    expect(screen.getByTestId("direct-vs-ota-row-bookingcom")).toHaveTextContent("₹12,075");
    expect(screen.getByText(/Compared against this host's live connected channel rates/i)).toBeInTheDocument();
  });

  it("falls back cleanly to static DirectBookingTrustCallout when channels is empty (zero fabricated OTA quotes)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            hasVerifiedComparison: false,
            directTotalInr: 10000,
            maxSavingsInr: 0,
            channels: [],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
      ),
    );

    render(
      <DirectVsOtaComparisonCard
        listingId={42}
        checkIn="2026-12-20"
        checkOut="2026-12-22"
        guests={2}
        allInTotalLabel="₹10,000"
        directDiscountLabel="Host direct discount saves ₹500 on this stay"
        formatAmount={(n) => `₹${Math.round(n).toLocaleString("en-IN")}`}
      />,
    );

    await settle();
    await settle();

    expect(screen.queryByTestId("direct-vs-ota-comparison-card")).toBeNull();
    expect(screen.getByTestId("direct-booking-trust-callout")).toBeInTheDocument();
    expect(screen.getByTestId("direct-booking-ota-fee-line")).toHaveTextContent("₹0 OTA guest service fee");
    expect(screen.queryByText(/Airbnb/i)).toBeNull();
  });

  it("falls back cleanly to static DirectBookingTrustCallout when the comparison API fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));

    render(
      <DirectVsOtaComparisonCard
        listingId={42}
        checkIn="2026-12-20"
        checkOut="2026-12-22"
        guests={2}
        allInTotalLabel="₹8,500"
        formatAmount={(n) => `₹${Math.round(n).toLocaleString("en-IN")}`}
      />,
    );

    await settle();
    await settle();

    expect(screen.queryByTestId("direct-vs-ota-comparison-card")).toBeNull();
    expect(screen.getByTestId("direct-booking-trust-callout")).toBeInTheDocument();
  });
});
