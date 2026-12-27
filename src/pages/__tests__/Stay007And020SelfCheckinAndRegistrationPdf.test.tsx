import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi, type Mock } from "vitest";
import SelfCheckIn from "../SelfCheckIn";
import BookingConfirmationPage from "../BookingConfirmationPage";
import { SignedRegistrationPdfButton } from "../../components/booking/GuestPortalWave20Cards";
import { _resetTenantContextForTests, _setTenantContextForTests, type TenantInfo } from "../../tenant/tenantContext";
import { settle } from "../../test/settle";

vi.mock("../../lib/events", () => ({ track: vi.fn() }));
vi.mock("../../components/SEO", () => ({ default: () => null }));
vi.mock("../../components/WeatherWidget", () => ({ default: () => null }));
vi.mock("../../config/contact", () => ({
  getContactEmail: () => "",
  getContactPhone: () => "",
  hasHostContact: () => false,
}));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const fetchMock = () => global.fetch as Mock;

describe("STAY-007-FE & STAY-020-FE: SelfCheckIn GST gating & Signed Registration Agreement PDF", () => {
  afterEach(() => {
    cleanup();
    _resetTenantContextForTests();
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.restoreAllMocks();
  });

  it("STAY-007-FE: OTA-prepaid stay of a GST-registered host NEVER shows GST invoice or stay invoice email copy", async () => {
    _setTenantContextForTests({
      id: 229,
      slug: "gst-registered-host",
      name: "Malabar Estates",
      gstin: "29ABCDE1234F1Z5",
      gstRegistrationStatus: "Registered",
    } as TenantInfo);

    fetchMock().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/upgrade-offers")) return jsonResponse([]);
      if (url.includes("/damage-waiver")) return jsonResponse({ required: false, signed: false });
      return jsonResponse({
        bookingId: 7071,
        bookingRef: "ABB-7071",
        listingName: "Spice Garden Villa",
        propertyBrandName: "Malabar Estates",
        hostFiduciaryName: "Malabar Estates",
        propertyAddress: "Wayanad, Kerala",
        checkinDate: "2099-06-01",
        checkoutDate: "2099-06-03",
        checkinTime: "14:00",
        checkoutTime: "11:00",
        checkinInstructions: "",
        wifiName: "",
        wifiPassword: "",
        houseRulesText: "No smoking indoors.",
        emergencyContactPhone: "+919876543210",
        doorCode: "",
        idUploadRequired: false,
        guestCount: 2,
        guestName: "Meera Nair",
        guestHasDeliverablePhone: true,
        guestHasUsableEmail: true,
        isOtaBooking: true,
        canIssueGstInvoice: false,
        canEditB2bGst: false,
      });
    });

    render(
      <MemoryRouter initialEntries={["/check-in/ABB-7071?t=tok-ota-7071"]}>
        <Routes>
          <Route path="/check-in/:bookingRef" element={<SelfCheckIn />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const emailHelp = document.getElementById("checkin-contact-email-help")?.textContent ?? "";
    expect(emailHelp).not.toMatch(/gst/i);
    expect(emailHelp).not.toMatch(/invoice/i);
    expect(emailHelp).toMatch(/confirmation|updates|receipt/i);
  });

  it("STAY-007-FE: GSTIN-less direct stay with email on file shows neutral updates copy instead of stay invoice", async () => {
    fetchMock().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/upgrade-offers")) return jsonResponse([]);
      if (url.includes("/damage-waiver")) return jsonResponse({ required: false, signed: false });
      return jsonResponse({
        bookingId: 7072,
        bookingRef: "BK-7072",
        listingName: "Pine Cabin",
        propertyBrandName: "Pine Hills",
        hostFiduciaryName: "Pine Hills",
        propertyAddress: "Ooty, Tamil Nadu",
        checkinDate: "2099-06-01",
        checkoutDate: "2099-06-03",
        checkinTime: "14:00",
        checkoutTime: "11:00",
        checkinInstructions: "",
        wifiName: "",
        wifiPassword: "",
        houseRulesText: "No parties.",
        emergencyContactPhone: "",
        doorCode: "",
        idUploadRequired: false,
        guestCount: 2,
        guestName: "Meera Nair",
        guestHasDeliverablePhone: true,
        guestHasUsableEmail: true,
        isOtaBooking: false,
        canIssueGstInvoice: false,
        canEditB2bGst: false,
      });
    });

    render(
      <MemoryRouter initialEntries={["/check-in/BK-7072?t=tok-dir-7072"]}>
        <Routes>
          <Route path="/check-in/:bookingRef" element={<SelfCheckIn />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const emailHelp = document.getElementById("checkin-contact-email-help")?.textContent ?? "";
    expect(emailHelp.length).toBeGreaterThan(0);
    expect(emailHelp).not.toMatch(/invoice|gst/i);
    expect(emailHelp).toMatch(/confirmation|updates|receipt/i);
  });

  it("STAY-020-FE: SignedRegistrationPdfButton appends ?t={token} cleanly when given bookingRef + token or tokenless pdfUrl", () => {
    const { rerender } = render(
      <SignedRegistrationPdfButton isSigned bookingRef="BK-2020" token="tok-reg-20" />,
    );
    const link1 = screen.getByTestId("signed-registration-pdf-btn");
    expect(link1.getAttribute("href")).toContain("/api/public/bookings/BK-2020/registration-agreement.pdf?t=tok-reg-20");

    rerender(
      <SignedRegistrationPdfButton
        isSigned
        pdfUrl="/api/public/bookings/BK-2020/registration-agreement.pdf"
        token="tok-reg-20"
      />,
    );
    const link2 = screen.getByTestId("signed-registration-pdf-btn");
    expect(link2.getAttribute("href")).toBe("/api/public/bookings/BK-2020/registration-agreement.pdf?t=tok-reg-20");
  });

  it("STAY-020-FE: SelfCheckIn completion screen exposes tokenized signed registration agreement PDF link", async () => {
    fetchMock().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/upgrade-offers")) return jsonResponse([]);
      if (url.includes("/damage-waiver")) return jsonResponse({ required: false, signed: false });
      if (url.includes("/complete")) return jsonResponse({ message: "Check-in complete." });
      return jsonResponse({
        bookingId: 2020,
        bookingRef: "BK-2020",
        listingName: "Lotus Villa",
        propertyBrandName: "Lotus Hospitality",
        hostFiduciaryName: "Lotus Hospitality",
        propertyAddress: "Goa",
        checkinDate: "2099-06-01",
        checkoutDate: "2099-06-03",
        checkinTime: "14:00",
        checkoutTime: "11:00",
        checkinInstructions: "",
        wifiName: "",
        wifiPassword: "",
        houseRulesText: "Respect quiet hours.",
        emergencyContactPhone: "",
        doorCode: "",
        idUploadRequired: false,
        houseRulesSignedAt: "2099-05-30T10:00:00Z",
        guestCount: 2,
        guestName: "Rohan Verma",
        guestHasDeliverablePhone: true,
        guestHasUsableEmail: true,
        canIssueGstInvoice: false,
      });
    });

    render(
      <MemoryRouter initialEntries={["/check-in/BK-2020?t=tok-reg-20"]}>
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

    const regBtn = screen.getByTestId("checkin-signed-registration-pdf-btn");
    expect(regBtn).toBeInTheDocument();
    expect(regBtn.getAttribute("href")).toContain("/api/public/bookings/BK-2020/registration-agreement.pdf?t=tok-reg-20");
  });

  it("STAY-020-FE: BookingConfirmationPage gates SignedRegistrationPdfButton strictly on hasRegistrationSignature === true (never bare houseRulesPending === false)", async () => {
    window.sessionStorage.setItem("booking_2020_payment_status", "success");
    // 1. Listing without custom house rules BEFORE check-in has houseRulesPending=false but hasRegistrationSignature=false -> MUST NOT show broken 409 PDF button!
    fetchMock().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/guest/bookings/2020/summary")) {
        return jsonResponse({
          bookingId: 2020,
          bookingRef: "BK-2020",
          listingId: 80,
          guestId: 90,
          guestName: "Rohan",
          propertyName: "Lotus Villa",
          listingName: "Lotus Villa",
          hostBrandName: "Lotus Hospitality",
          checkinDate: "2099-06-01",
          checkoutDate: "2099-06-03",
          checkinDateIso: "2099-06-01",
          checkoutDateIso: "2099-06-03",
          nights: 2,
          status: "Confirmed",
          propertyAddress: "Goa",
          propertyPhone: "",
          checkinInstructions: "",
          currency: "INR",
          totalAmount: 10000,
          wifiVisible: false,
          houseRulesPending: false,
          hasRegistrationSignature: false,
          canEditB2bGst: false,
        });
      }
      if (url.includes("/modification-requests")) return jsonResponse([]);
      if (url.includes("/add-ons")) return jsonResponse([]);
      if (url.includes("/payment-status")) return jsonResponse({ status: "Paid" });
      return jsonResponse({});
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/booking/2020?t=tok-reg-20"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.queryByTestId("download-registration-agreement-pdf-btn")).not.toBeInTheDocument();
    unmount();

    // 2. Once hasRegistrationSignature === true, SignedRegistrationPdfButton appears with tokenized URL!
    fetchMock().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/guest/bookings/2020/summary")) {
        return jsonResponse({
          bookingId: 2020,
          bookingRef: "BK-2020",
          listingId: 80,
          guestId: 90,
          guestName: "Rohan",
          propertyName: "Lotus Villa",
          listingName: "Lotus Villa",
          hostBrandName: "Lotus Hospitality",
          checkinDate: "2099-06-01",
          checkoutDate: "2099-06-03",
          checkinDateIso: "2099-06-01",
          checkoutDateIso: "2099-06-03",
          nights: 2,
          status: "CheckedIn",
          propertyAddress: "Goa",
          propertyPhone: "",
          checkinInstructions: "",
          currency: "INR",
          totalAmount: 10000,
          wifiVisible: false,
          houseRulesPending: false,
          hasRegistrationSignature: true,
          canEditB2bGst: false,
        });
      }
      if (url.includes("/modification-requests")) return jsonResponse([]);
      if (url.includes("/add-ons")) return jsonResponse([]);
      if (url.includes("/payment-status")) return jsonResponse({ status: "Paid" });
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={["/booking/2020?t=tok-reg-20"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const regBtn = screen.getByTestId("download-registration-agreement-pdf-btn");
    expect(regBtn).toBeInTheDocument();
    expect(regBtn.getAttribute("href")).toContain("/api/public/bookings/BK-2020/registration-agreement.pdf?t=tok-reg-20");

    // Stay Tools (GuestPortalWave20Section) also uses canonical bookingRef (BK-2020, NOT raw numeric 2020)
    fireEvent.click(screen.getByTestId("toggle-guest-wave20-tools"));
    await settle();
    const wave20RegBtn = screen.getByTestId("wave20-signed-registration-pdf-btn");
    expect(wave20RegBtn.getAttribute("href")).toContain("/api/public/bookings/BK-2020/registration-agreement.pdf?t=tok-reg-20");
    expect(wave20RegBtn.getAttribute("href")).not.toContain("/api/public/bookings/2020/");
  });

  it("STAY-020-FE: SelfCheckIn hides dead 409 SignedRegistrationPdfButton when staff checked in (isCompleted=true, hasRegistrationSignature=false) and shows it when hasRegistrationSignature=true", async () => {
    fetchMock().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/upgrade-offers")) return jsonResponse([]);
      if (url.includes("/damage-waiver")) return jsonResponse({ required: false, signed: false });
      return jsonResponse({
        bookingId: 2021,
        bookingRef: "BK-2021",
        listingName: "Lotus Villa",
        propertyBrandName: "Lotus Hospitality",
        hostFiduciaryName: "Lotus Hospitality",
        propertyAddress: "Goa",
        checkinDate: "2099-06-01",
        checkoutDate: "2099-06-03",
        checkinTime: "14:00",
        checkoutTime: "11:00",
        checkinInstructions: "",
        wifiName: "",
        wifiPassword: "",
        houseRulesText: "Respect quiet hours.",
        emergencyContactPhone: "",
        doorCode: "",
        idUploadRequired: false,
        houseRulesSignedAt: null,
        checkInSubmittedAtUtc: null,
        isCompleted: true,
        hasRegistrationSignature: false,
        guestCount: 2,
        guestName: "Rohan Verma",
        guestHasDeliverablePhone: true,
        guestHasUsableEmail: true,
        canIssueGstInvoice: false,
      });
    });

    const first = render(
      <MemoryRouter initialEntries={["/check-in/BK-2021?t=tok-staff-checkedin"]}>
        <Routes>
          <Route path="/check-in/:bookingRef" element={<SelfCheckIn />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.queryByTestId("checkin-signed-registration-pdf-btn")).not.toBeInTheDocument();
    first.unmount();

    fetchMock().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/upgrade-offers")) return jsonResponse([]);
      if (url.includes("/damage-waiver")) return jsonResponse({ required: false, signed: false });
      return jsonResponse({
        bookingId: 2022,
        bookingRef: "BK-2022",
        listingName: "Lotus Villa",
        propertyBrandName: "Lotus Hospitality",
        hostFiduciaryName: "Lotus Hospitality",
        propertyAddress: "Goa",
        checkinDate: "2099-06-01",
        checkoutDate: "2099-06-03",
        checkinTime: "14:00",
        checkoutTime: "11:00",
        checkinInstructions: "",
        wifiName: "",
        wifiPassword: "",
        houseRulesText: "Respect quiet hours.",
        emergencyContactPhone: "",
        doorCode: "",
        idUploadRequired: false,
        houseRulesSignedAt: null,
        checkInSubmittedAtUtc: "2099-05-30T10:00:00Z",
        isCompleted: true,
        hasRegistrationSignature: true,
        guestCount: 2,
        guestName: "Rohan Verma",
        guestHasDeliverablePhone: true,
        guestHasUsableEmail: true,
        canIssueGstInvoice: false,
      });
    });

    render(
      <MemoryRouter initialEntries={["/check-in/BK-2022?t=tok-guest-signed"]}>
        <Routes>
          <Route path="/check-in/:bookingRef" element={<SelfCheckIn />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.getByTestId("checkin-signed-registration-pdf-btn")).toBeInTheDocument();
  });

  it("STAY-020-FE: ref+lastName check-in with NO ?t= in URL uses server-issued registrationPdfToken to show SignedRegistrationPdfButton", async () => {
    fetchMock().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/upgrade-offers")) return jsonResponse([]);
      if (url.includes("/damage-waiver")) return jsonResponse({ required: false, signed: false });
      if (url.includes("/complete")) {
        return jsonResponse({
          message: "Check-in complete.",
          registrationPdfToken: "tok-issued-on-complete",
        });
      }
      return jsonResponse({
        bookingId: 2023,
        bookingRef: "BK-2023",
        listingName: "Lotus Villa",
        propertyBrandName: "Lotus Hospitality",
        hostFiduciaryName: "Lotus Hospitality",
        propertyAddress: "Goa",
        checkinDate: "2099-06-01",
        checkoutDate: "2099-06-03",
        checkinTime: "14:00",
        checkoutTime: "11:00",
        checkinInstructions: "",
        wifiName: "",
        wifiPassword: "",
        houseRulesText: "Respect quiet hours.",
        emergencyContactPhone: "",
        doorCode: "",
        idUploadRequired: false,
        houseRulesSignedAt: "2099-05-30T10:00:00Z",
        isCompleted: true,
        hasRegistrationSignature: true,
        registrationPdfToken: "tok-from-ref-auth",
        guestCount: 2,
        guestName: "Rohan Verma",
        guestHasDeliverablePhone: true,
        guestHasUsableEmail: true,
        canIssueGstInvoice: false,
      });
    });

    render(
      <MemoryRouter initialEntries={["/check-in/BK-2023"]}>
        <Routes>
          <Route path="/check-in/:bookingRef" element={<SelfCheckIn />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    // Authenticate with last name (no ?t= token in URL)
    const lastNameInput = screen.getByLabelText(/last name/i) as HTMLInputElement;
    fireEvent.change(lastNameInput, { target: { value: "Verma" } });
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    await settle();

    const regBtn = screen.getByTestId("checkin-signed-registration-pdf-btn");
    expect(regBtn).toBeInTheDocument();
    expect(regBtn.getAttribute("href")).toContain("/api/public/bookings/BK-2023/registration-agreement.pdf?t=tok-from-ref-auth");
  });
});
