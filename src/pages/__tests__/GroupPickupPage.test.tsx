import { settle } from '@/test/settle';
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { GroupPickupPage } from "../GroupPickupPage";

vi.mock("@/api/client", () => ({
  buildApiUrl: (path: string) => `https://api.atlas.test${path}`,
  getApiHeaders: () => ({ "X-Tenant-Slug": "goa-hostel" }),
}));

describe("GroupPickupPage (HSL-084 / HSL-115)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("loads group allotment info via buildApiUrl + getApiHeaders and shows remaining beds", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        groupName: "IIT Goa Trip",
        listingName: "8-Bed Mixed Dorm",
        checkIn: "2026-12-15",
        checkOut: "2026-12-18",
        nights: 3,
        bedNightlyRateInr: 700,
        bedsHeld: 6,
        bedsPickedUp: 2,
        remainingBeds: 4,
        allotmentStatus: "Tentative",
        isClosed: false,
      }),
    } as Response);

    render(
      <MemoryRouter initialEntries={["/group-pickup/GRP-1234"]}>
        <Routes>
          <Route path="/group-pickup/:code" element={<GroupPickupPage />} />
        </Routes>
      </MemoryRouter>
    );

    await settle(); expect(screen.getByText("IIT Goa Trip")).toBeTruthy();
    expect(screen.getByText(/4 bed\(s\) left/)).toBeTruthy();
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://api.atlas.test/api/hostel/group-pickup/GRP-1234",
      expect.objectContaining({
        headers: expect.objectContaining({ "X-Tenant-Slug": "goa-hostel" }),
      })
    );
  });

  it("HSL-115: renders closed banner when allotment is expired or released", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        groupName: "Expired Trek",
        listingName: "6-Bed Dorm",
        checkIn: "2026-12-15",
        checkOut: "2026-12-17",
        nights: 2,
        bedNightlyRateInr: 600,
        bedsHeld: 6,
        bedsPickedUp: 2,
        remainingBeds: 0,
        allotmentStatus: "Released",
        isClosed: true,
      }),
    } as Response);

    render(
      <MemoryRouter initialEntries={["/group-pickup/GRP-EXPIRED"]}>
        <Routes>
          <Route path="/group-pickup/:code" element={<GroupPickupPage />} />
        </Routes>
      </MemoryRouter>
    );

    await settle(); expect(screen.getByTestId("group-pickup-closed-banner")).toBeTruthy();
  });

  it("HSL-115: submits pickup via buildApiUrl and shows booking confirmation + Pay now link", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          groupName: "IIT Goa Trip",
          listingName: "8-Bed Mixed Dorm",
          checkIn: "2026-12-15",
          checkOut: "2026-12-18",
          nights: 3,
          bedNightlyRateInr: 700,
          bedsHeld: 6,
          bedsPickedUp: 2,
          remainingBeds: 4,
          allotmentStatus: "Tentative",
          isClosed: false,
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          bookingId: 501,
          bookingRef: "ATL-501",
          pickupCode: "GRP-1234",
          bedsBooked: 2,
          remainingBeds: 2,
          totalAmountInr: 4200,
          payUrl: "/pay/signed-token-501",
        }),
      } as Response);

    render(
      <MemoryRouter initialEntries={["/group-pickup/GRP-1234"]}>
        <Routes>
          <Route path="/group-pickup/:code" element={<GroupPickupPage />} />
        </Routes>
      </MemoryRouter>
    );

    await settle(); expect(screen.getByText("IIT Goa Trip")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Your full name"), { target: { value: "Asha Rao" } });
    fireEvent.change(screen.getByPlaceholderText("Phone"), { target: { value: "+919876543210" } });
    fireEvent.change(screen.getByPlaceholderText("Email"), { target: { value: "asha@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Book bed from group/i }));

    await settle(); expect(screen.getByTestId("group-pickup-pay-link")).toBeTruthy();
    expect(screen.getByTestId("group-pickup-pay-link").getAttribute("href")).toBe("/pay/signed-token-501");
    expect(screen.getByRole("status").textContent).toContain("ATL-501");
    expect(fetchSpy).toHaveBeenNthCalledWith(
      2,
      "https://api.atlas.test/api/hostel/group-pickup/GRP-1234/book",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "Content-Type": "application/json",
          "X-Tenant-Slug": "goa-hostel",
        }),
      })
    );
  });

  it("clamps beds input to remainingBeds and guards invalid dates against NaN totals", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        groupName: "Clamp Test",
        listingName: "4-Bed Dorm",
        checkIn: "invalid-date",
        checkOut: "also-invalid",
        bedNightlyRateInr: 500,
        bedsHeld: 4,
        bedsPickedUp: 2,
        remainingBeds: 2,
        allotmentStatus: "Tentative",
        isClosed: false,
      }),
    } as Response);

    render(
      <MemoryRouter initialEntries={["/group-pickup/GRP-CLAMP"]}>
        <Routes>
          <Route path="/group-pickup/:code" element={<GroupPickupPage />} />
        </Routes>
      </MemoryRouter>
    );

    await settle(); expect(screen.getByText("Clamp Test")).toBeTruthy();
    expect(screen.getByTestId("group-pickup-pricing").textContent).not.toContain("NaN");

    const bedsInput = screen.getByRole("spinbutton") as HTMLInputElement;
    fireEvent.change(bedsInput, { target: { value: "9" } });
    fireEvent.blur(bedsInput);
    expect(bedsInput.value).toBe("2");
  });
});
