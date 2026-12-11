import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ClusterQuotePage from "./ClusterQuotePage";

describe("CLU-118: ClusterQuotePage", () => {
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
      </MemoryRouter>
    );

    expect(screen.getByTestId("cluster-quote-page")).toBeInTheDocument();
    expect(screen.getByText(/Arjun Group/)).toBeInTheDocument();
    expect(screen.getByTestId("quote-total")).toHaveTextContent("58,000");
    expect(screen.getByTestId("accept-quote-btn")).toBeEnabled();
  });
});
