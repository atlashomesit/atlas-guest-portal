import { fireEvent, render, screen } from "@testing-library/react";
import { settle } from '@/test/settle';
import { afterEach, describe, expect, it, vi } from "vitest";
import ReportListingModal from "./ReportListingModal";
import VerifiedLocationBadge from "./VerifiedLocationBadge";

afterEach(() => vi.unstubAllGlobals());

describe("ReportListingModal MKT-118", () => {
  it("posts the reason to the listing report route", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ status: 202 });
    vi.stubGlobal("fetch", fetchMock);
    render(<ReportListingModal listingId={2} open onClose={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Submit report" }));
    await settle();
    expect(screen.getByRole("status")).toBeTruthy();
    expect(fetchMock.mock.calls[0][0]).toContain("/marketplace/listings/2/report");
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
  });
});

describe("VerifiedLocationBadge MKT-122", () => {
  it("shows only when verified", () => {
    const { rerender } = render(<VerifiedLocationBadge verified={false} />);
    expect(screen.queryByTestId("verified-location-badge")).toBeNull();
    rerender(<VerifiedLocationBadge verified />);
    expect(screen.getByTestId("verified-location-badge")).toBeTruthy();
  });
});
