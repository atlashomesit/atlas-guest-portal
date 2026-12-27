/**
 * NOTIF-208: OTA-clean SelfCheckIn — single consolidated contact section, optional domestic email,
 * hidden marketing/Book-Direct checkboxes on OTA bookings, concise DPDP §5 fiduciary notice naming the Host,
 * statutory registration copy, and optional Damage Waiver when required === false.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, test, vi, type Mock } from "vitest";
import SelfCheckIn from "./SelfCheckIn";
import { settle } from "../test/settle";

vi.mock("../components/SEO", () => ({ default: () => null }));

const otaDetails = {
  bookingId: 2081,
  bookingRef: "ABB-2081",
  listingName: "Anjuna Sunset Villa",
  propertyBrandName: "Goa Palm Retreats",
  hostFiduciaryName: "Goa Palm Retreats",
  propertyAddress: "Anjuna, Goa",
  checkinDate: "2026-12-24",
  checkoutDate: "2026-12-26",
  checkinTime: "14:00",
  checkoutTime: "11:00",
  checkinInstructions: "",
  wifiName: "",
  wifiPassword: "",
  houseRulesText: "No loud music after 10 PM.",
  emergencyContactPhone: "",
  doorCode: "",
  idUploadRequired: false,
  houseRulesSignedAt: "2026-12-20T10:00:00Z",
  guestCount: 2,
  guestName: "Meera Nair",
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

describe("NOTIF-208: OTA-clean SelfCheckIn, consolidated contact card, DPDP §5 notice, and optional OTA DamageWaiver", () => {
  test("OTA booking shows ONE consolidated contact section, hides marketing & Book-Direct checkboxes, renders host DPDP §5 notice, and skips optional damage waiver", async () => {
    fetchMock().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/upgrade-offers")) return json([]);
      if (url.includes("/damage-waiver")) return json({ required: false, signed: false, waiverPdfUrl: null });
      if (url.includes("/complete")) return json({ message: "Check-in complete." });
      return json(otaDetails);
    });

    renderAt("/check-in/ABB-2081?t=tok-2081");
    await settle();

    // 1. Single consolidated contact section (exactly 1 phone input & 1 email input — no stacked duplicate cards)
    expect(screen.getAllByTestId("checkin-contact-section")).toHaveLength(1);
    expect(screen.getAllByLabelText(/whatsapp mobile number/i)).toHaveLength(1);
    expect(screen.getAllByLabelText(/email address/i)).toHaveLength(1);

    // 2. Domestic email is optional
    expect(screen.getByLabelText(/email address/i)).not.toBeRequired();

    // 3. No dark-pattern Wi-Fi/passkey requirement copy
    expect(document.body.textContent ?? "").not.toMatch(/Required to receive your Wi-Fi details/i);

    // 4. All marketing & Book-Direct checkboxes hidden on OTA bookings
    expect(screen.queryByTestId("checkin-marketing-optin")).not.toBeInTheDocument();
    expect(screen.queryByTestId("checkin-direct-pass-optin")).not.toBeInTheDocument();

    // 5. Concise DPDP §5 notice names the Host brand (never "Channex" or "Atlas Homestays"), states 7-year retention, links to /privacy
    const dpdp = screen.getByTestId("checkin-dpdp-notice");
    expect(dpdp.textContent).toContain("Goa Palm Retreats");
    expect(dpdp.textContent).toContain("7 years");
    expect(dpdp.textContent).not.toMatch(/channex|atlas homestays/i);
    expect(screen.getByTestId("checkin-dpdp-notice-privacy-link")).toHaveAttribute("href", "/privacy");

    // 6. Complete flow with damageWaiver { required: false, signed: false } skips signing gate and completes cleanly
    fireEvent.change(screen.getByLabelText(/whatsapp mobile number/i), { target: { value: "9876543210" } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    await settle();
    fireEvent.click(screen.getByTestId("checkin-house-rules-continue"));
    await settle();

    expect(screen.queryByTestId("damage-waiver-step")).not.toBeInTheDocument();
    expect(screen.getByText(/you're checked in/i)).toBeInTheDocument();

    const completeCall = fetchMock().mock.calls.find(([u]) => String(u).includes("/complete"));
    expect(completeCall).toBeDefined();
    const sent = JSON.parse(String((completeCall![1] as RequestInit).body));
    expect(sent.marketingWhatsAppOptIn).toBe(false);
    expect(sent.directRebookConsent).toBe(false);
    expect(sent.guestPhone).toBe("9876543210");
  });

  test("Direct booking still requires DamageWaiver when required === true and shows marketing/Book-Direct checkboxes", async () => {
    fetchMock().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/upgrade-offers")) return json([]);
      if (url.includes("/damage-waiver")) return json({ required: true, signed: false, waiverPdfUrl: null });
      return json({
        ...otaDetails,
        bookingRef: "DIR-2082",
        isOtaBooking: false,
        isOtaMaskedPhone: false,
        isOtaMaskedEmail: false,
        needsContactVerification: false,
        guestHasDeliverablePhone: true,
        guestHasUsableEmail: false,
      });
    });

    renderAt("/check-in/DIR-2082?t=tok-2082");
    await settle();

    expect(screen.getByTestId("checkin-marketing-optin")).toBeInTheDocument();
    expect(screen.getByTestId("checkin-direct-pass-optin")).toBeInTheDocument();
    // TASK-10300080: unregistered / unknown-GST host must NOT promise a GST invoice
    expect(document.body.textContent ?? "").toMatch(/send your booking receipt/i);
    expect(document.body.textContent ?? "").not.toMatch(/send your GST invoice/i);

    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "Skip" }));
    await settle();
    fireEvent.click(screen.getByTestId("checkin-house-rules-continue"));
    await settle();

    expect(screen.getByTestId("damage-waiver-step")).toBeInTheDocument();
  });

  test("TASK-10300080: Direct booking shows GST invoice email hint ONLY when host is GST-registered", async () => {
    fetchMock().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/upgrade-offers")) return json([]);
      if (url.includes("/damage-waiver")) return json({ required: false, signed: true, waiverPdfUrl: null });
      return json({
        ...otaDetails,
        bookingRef: "DIR-2083",
        isOtaBooking: false,
        isOtaMaskedPhone: false,
        isOtaMaskedEmail: false,
        needsContactVerification: false,
        guestHasDeliverablePhone: true,
        guestHasUsableEmail: false,
        canIssueGstInvoice: true,
      });
    });

    renderAt("/check-in/DIR-2083?t=tok-2083");
    await settle();

    expect(document.body.textContent ?? "").toMatch(/send your GST invoice/i);
  });
});
