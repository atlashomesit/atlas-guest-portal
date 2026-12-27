/**
 * GCP-050: after check-in the guest is told the extra-guest charge, payable at the property once the host confirms.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, test, vi, type Mock } from "vitest";
import SelfCheckIn from "./SelfCheckIn";
import { settle } from "../test/settle";

vi.mock("../components/SEO", () => ({ default: () => null }));

const details = {
  bookingRef: "ATL-4243",
  listingName: "Lake View Loft",
  propertyAddress: "Udaipur",
  checkinDate: "2026-11-02",
  checkoutDate: "2026-11-04",
  checkinTime: "14:00",
  checkoutTime: "11:00",
  checkinInstructions: "",
  wifiName: "",
  wifiPassword: "",
  houseRulesText: "Quiet hours.",
  emergencyContactPhone: "",
  doorCode: "",
  idUploadRequired: false,
  houseRulesSignedAt: "2026-10-20T10:00:00Z",
  guestCount: 2,
  guestName: "Priya Sharma",
  guestHasDeliverablePhone: true,
  guestHasUsableEmail: true,
};

function json(body: unknown) {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

async function checkIn(completeBody: unknown) {
  (global.fetch as Mock).mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/upgrade-offers")) return json([]);
    if (url.includes("/damage-waiver")) return json({ required: false, signed: true, waiverPdfUrl: null });
    if (url.includes("/complete")) return json(completeBody);
    return json(details);
  });
  render(
    <MemoryRouter initialEntries={["/check-in/ATL-4243?t=tok-123"]}>
      <Routes>
        <Route path="/check-in/:bookingRef" element={<SelfCheckIn />} />
      </Routes>
    </MemoryRouter>,
  );
  await settle();
  fireEvent.click(screen.getByRole("button", { name: /continue/i }));
  await settle();
  fireEvent.click(screen.getByRole("button", { name: "Skip" }));
  await settle();
  fireEvent.click(screen.getByTestId("checkin-house-rules-continue"));
  await settle();
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("SelfCheckIn extra-guest charge (GCP-050)", () => {
  test("says the charge is payable at the property once the host confirms", async () => {
    await checkIn({ extraGuestChargeInr: 1000, extraGuestsPendingApproval: 1 });

    expect(screen.getByTestId("checkin-extra-guest-charge")).toHaveTextContent(
      "Extra guest charge ₹1,000, payable at the property once your host confirms.",
    );
  });

  test("says nothing when there is nothing to pay", async () => {
    await checkIn({ extraGuestChargeInr: null, extraGuestsPendingApproval: null });

    expect(screen.queryByTestId("checkin-extra-guest-charge")).toBeNull();
  });
});
