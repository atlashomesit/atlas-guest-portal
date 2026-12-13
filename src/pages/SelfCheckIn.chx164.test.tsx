/**
 * CHX-164: Pre-arrival masked OTA phone/email verification card in SelfCheckIn.
 * - Renders "Verify your WhatsApp & email" when needsContactVerification is true
 * - Calls PATCH /api/public/bookings/{bookingId}/verify-contact?t={token}
 * - Surfaces plain-English error on 400 MASKED_CONTACT_NOT_ALLOWED
 * - Marks contact verified and updates details on 200 OK
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, test, vi, type Mock } from "vitest";
import SelfCheckIn from "./SelfCheckIn";
import { settle } from "../test/settle";

vi.mock("../components/SEO", () => ({ default: () => null }));

const otaMaskedDetails = {
  bookingId: 50,
  bookingRef: "BDC-50",
  listingName: "Goa Ocean Suite",
  propertyAddress: "Anjuna, Goa",
  checkinDate: "2026-12-20",
  checkoutDate: "2026-12-22",
  checkinTime: "14:00",
  checkoutTime: "11:00",
  checkinInstructions: "",
  wifiName: "",
  wifiPassword: "",
  houseRulesText: "No smoking.",
  emergencyContactPhone: "",
  doorCode: "",
  idUploadRequired: false,
  houseRulesSignedAt: "2026-12-10T10:00:00Z",
  guestCount: 2,
  guestName: "Priya Sharma",
  guestHasDeliverablePhone: false,
  guestHasUsableEmail: false,
  isOtaBooking: true,
  isOtaMaskedPhone: true,
  isOtaMaskedEmail: true,
  needsContactVerification: true,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/check-in/:bookingRef" element={<SelfCheckIn />} />
      </Routes>
    </MemoryRouter>,
  );
}

const fetchMock = () => global.fetch as Mock;

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("CHX-164: SelfCheckIn pre-arrival masked OTA contact verification", () => {
  test("shows Verify your WhatsApp & email card, surfaces masked-contact 400 error, and saves real contact via PATCH", async () => {
    let patchCount = 0;
    fetchMock().mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes("/verify-contact")) {
        patchCount++;
        const body = JSON.parse(String((init as RequestInit)?.body ?? "{}"));
        if (String(body.email ?? "").includes("guest.booking.com")) {
          return json(
            {
              error: "MASKED_CONTACT_NOT_ALLOWED",
              field: "email",
              message: "Please enter your personal email address rather than a booking-site relay address.",
            },
            400,
          );
        }
        return json({
          verified: true,
          bookingId: 50,
          isOtaBooking: true,
          isOtaMaskedPhone: false,
          isOtaMaskedEmail: false,
          needsContactVerification: false,
          guestHasDeliverablePhone: true,
          guestHasUsableEmail: true,
        });
      }
      if (url.includes("/upgrade-offers")) return json([]);
      if (url.includes("/damage-waiver")) return json({ required: false, signed: true, waiverPdfUrl: null });
      return json(otaMaskedDetails);
    });

    renderAt("/check-in/BDC-50?t=tok-50");
    await settle();

    const card = screen.getByTestId("ota-verify-contact-card");
    expect(card).toHaveTextContent(/Verify your WhatsApp & email/i);
    expect(card.textContent ?? "").not.toMatch(/channex/i);

    // 1. Submitting relay email surfaces plain-English error from server
    fireEvent.change(screen.getByTestId("ota-verify-phone-input"), { target: { value: "9845012345" } });
    fireEvent.change(screen.getByTestId("ota-verify-email-input"), { target: { value: "alias@guest.booking.com" } });
    fireEvent.click(screen.getByTestId("ota-verify-contact-submit"));
    await settle();

    expect(screen.getByTestId("ota-verify-contact-error")).toHaveTextContent(/personal email/i);
    expect(patchCount).toBe(1);

    // 2. Submitting real email succeeds via PATCH /api/public/bookings/50/verify-contact?t=tok-50
    fireEvent.change(screen.getByTestId("ota-verify-email-input"), { target: { value: "priya.sharma@gmail.com" } });
    fireEvent.click(screen.getByTestId("ota-verify-contact-submit"));
    await settle();

    expect(patchCount).toBe(2);
    const verifyCall = fetchMock().mock.calls.filter(([u]) => String(u).includes("/verify-contact")).at(-1);
    expect(String(verifyCall?.[0])).toContain("/api/public/bookings/50/verify-contact");
    expect(String(verifyCall?.[0])).toContain("t=tok-50");
    expect((verifyCall?.[1] as RequestInit)?.method).toBe("PATCH");
    expect(screen.getByTestId("ota-verify-contact-success")).toBeInTheDocument();
  });
});
