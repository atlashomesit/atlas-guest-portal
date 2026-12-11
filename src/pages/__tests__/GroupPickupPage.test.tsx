import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { GroupPickupPage } from "../GroupPickupPage";

describe("GroupPickupPage (HSL-084)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("loads group allotment info and shows remaining beds", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        groupName: "IIT Goa Trip",
        checkIn: "2026-12-15",
        checkOut: "2026-12-18",
        bedsHeld: 6,
        bedsPickedUp: 2,
        remainingBeds: 4,
        allotmentStatus: "Tentative",
      }),
    } as Response);

    render(
      <MemoryRouter initialEntries={["/group-pickup/GRP-1234"]}>
        <Routes>
          <Route path="/group-pickup/:code" element={<GroupPickupPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getByText("IIT Goa Trip")).toBeTruthy());
    expect(screen.getByText(/4 bed\(s\) left/)).toBeTruthy();
  });
});
