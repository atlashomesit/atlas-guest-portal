import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import BookingConfirmationPage from "../BookingConfirmationPage";
import GuestGuidebookPage from "../GuestGuidebookPage";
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

const baseNonT1Summary = {
  bookingId: 50304,
  bookingRef: "BK-50304",
  listingId: 404,
  guestId: 8001,
  guestName: "Kavya Nair",
  propertyName: "Coorg Mist Retreat",
  listingName: "Coffee Estate Cottage",
  hostBrandName: "Coorg Mist Hospitality",
  checkinDate: "2099-03-10",
  checkoutDate: "2099-03-12",
  checkinDateIso: "2099-03-10",
  checkoutDateIso: "2099-03-12",
  nights: 2,
  status: "Confirmed",
  propertyAddress: "Madikeri, Karnataka",
  propertyPhone: "+919876543210",
  checkinInstructions: "Keys at reception.",
  currency: "INR",
  totalAmount: 9600,
  wifiVisible: false,
  canEditB2bGst: false,
  canIssueGstInvoice: false,
  hasGstInvoice: false,
};

function mockConfirmationFetch(overrides: Record<string, unknown> = {}) {
  window.sessionStorage.setItem("booking_50304_payment_status", "success");
  vi.mocked(global.fetch).mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/api/guest/bookings/50304/summary")) {
      return jsonResponse({ ...baseNonT1Summary, ...overrides });
    }
    if (url.includes("/modification-requests")) return jsonResponse([]);
    if (url.includes("/add-ons")) return jsonResponse([]);
    if (url.includes("/payment-status")) return jsonResponse({ status: "Paid" });
    return jsonResponse({});
  });
}

describe("STAY-003-FE & STAY-004-FE: Guidebook PDF & tokenized guest documents", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("STAY-003-FE: renders Download Guidebook PDF button on /booking/:id wired to /api/public/bookings/{id}/guidebook/pdf?t={token}", async () => {
    mockConfirmationFetch();
    render(
      <MemoryRouter initialEntries={["/booking/50304?t=tok-guide-3"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const btn = screen.getByTestId("download-guidebook-pdf-btn");
    expect(btn).toBeInTheDocument();
    expect(btn.getAttribute("href")).toContain("/api/public/bookings/50304/guidebook/pdf?t=tok-guide-3");
    expect(btn.getAttribute("download")).not.toMatch(/atlas/i);
  });

  it("STAY-003-FE: renders Download Guidebook PDF button on /guide/:tenantSlug/:listingId when bookingId and t query params are present", async () => {
    vi.mocked(global.fetch).mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/public/guide/coorg-mist/404")) {
        return jsonResponse({
          tenantSlug: "coorg-mist",
          listingId: 404,
          roomName: "Coffee Estate Cottage",
          propertyName: "Coorg Mist Retreat",
          hostBrandName: "Coorg Mist Hospitality",
          propertyAddress: "Madikeri, Karnataka",
          houseRules: "Quiet hours after 10 PM.",
        });
      }
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={["/guide/coorg-mist/404?bookingId=50304&t=tok-guide-3"]}>
        <Routes>
          <Route path="/guide/:tenantSlug/:listingId" element={<GuestGuidebookPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const btn = screen.getByTestId("guidebook-download-pdf-btn");
    expect(btn).toBeInTheDocument();
    expect(btn.getAttribute("href")).toContain("/api/public/bookings/50304/guidebook/pdf?t=tok-guide-3");
  });

  it("STAY-004-FE: renders Bill of Supply (never GST Tax Invoice) for GSTIN-less host, plus POS receipt & Sleeper Split Bill PDFs when present", async () => {
    mockConfirmationFetch({
      hasProformaInvoice: true,
      canIssueGstInvoice: false,
      canEditB2bGst: false,
      hasGstInvoice: false,
      posOrderCount: 2,
      splitFolioSlots: [
        { slotIndex: 1, sleeperName: "Kavya", bedLabel: "Bunk A1" },
        { slotIndex: 2, sleeperName: "Rohan", bedLabel: "Bunk A2" },
      ],
    });

    render(
      <MemoryRouter initialEntries={["/booking/50304?t=tok-docs-4"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const proformaBtn = screen.getByTestId("download-proforma-pdf-btn");
    expect(proformaBtn.getAttribute("href")).toContain("/api/public/bookings/50304/proforma.pdf?t=tok-docs-4");
    expect(proformaBtn.textContent ?? "").toMatch(/Bill of Supply/i);
    expect(proformaBtn.textContent ?? "").not.toMatch(/GST Tax Invoice/i);

    const posBtn = screen.getByTestId("download-pos-receipt-pdf-btn");
    expect(posBtn.getAttribute("href")).toContain("/api/public/bookings/50304/pos-receipt.pdf?t=tok-docs-4");

    const split1 = screen.getByTestId("download-split-bill-pdf-btn-1");
    expect(split1.getAttribute("href")).toContain("/api/public/bookings/50304/split-folio/1/bill.pdf?t=tok-docs-4");
    expect(split1.textContent ?? "").toContain("Kavya");

    const split2 = screen.getByTestId("download-split-bill-pdf-btn-2");
    expect(split2.getAttribute("href")).toContain("/api/public/bookings/50304/split-folio/2/bill.pdf?t=tok-docs-4");
    expect(split2.textContent ?? "").toContain("Rohan");
  });

  it("STAY-004-FE: hides Proforma button when hasProformaInvoice is false or absent, and shows Proforma Invoice label when true + canIssueGstInvoice", async () => {
    mockConfirmationFetch({
      canIssueGstInvoice: true,
      canEditB2bGst: true,
      posOrderCount: 0,
      splitFolioSlots: [],
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={["/booking/50304?t=tok-docs-no-pf"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.queryByTestId("download-proforma-pdf-btn")).not.toBeInTheDocument();
    expect(screen.queryByTestId("download-pos-receipt-pdf-btn")).not.toBeInTheDocument();
    expect(screen.queryByTestId("download-split-bill-pdf-btn-1")).not.toBeInTheDocument();
    unmount();

    mockConfirmationFetch({
      hasProformaInvoice: true,
      canIssueGstInvoice: true,
      canEditB2bGst: true,
      posOrderCount: 0,
      splitFolioSlots: [],
    });
    render(
      <MemoryRouter initialEntries={["/booking/50304?t=tok-docs-gst"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const proformaBtn = screen.getByTestId("download-proforma-pdf-btn");
    expect(proformaBtn.textContent ?? "").toMatch(/Proforma Invoice/i);
  });

  it("STAY-004-FE: non-POS add-ons (category 'extra') never render dead POS receipt button; only category 'pos' does", async () => {
    mockConfirmationFetch({
      posOrderCount: 0,
      hasPosOrders: false,
      expressCheckoutItems: [
        { id: "room", label: "Room stay", amountInr: 9600, category: "room" },
        { id: "extra-1", label: "Early check-in", amountInr: 500, category: "extra" },
      ],
    });
    const first = render(
      <MemoryRouter initialEntries={["/booking/50304?t=tok-extra-only"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.queryByTestId("download-pos-receipt-pdf-btn")).not.toBeInTheDocument();
    first.unmount();

    mockConfirmationFetch({
      posOrderCount: 0,
      hasPosOrders: false,
      expressCheckoutItems: [
        { id: "room", label: "Room stay", amountInr: 9600, category: "room" },
        { id: "pos-9", label: "Food / POS #POS-9", amountInr: 650, category: "pos" },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/booking/50304?t=tok-pos-item"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    expect(screen.getByTestId("download-pos-receipt-pdf-btn")).toBeInTheDocument();
  });

  it("STAY-004-FE: renders distinct ?orderId= receipt download buttons when multiple POS orders exist while preserving primary testid", async () => {
    mockConfirmationFetch({
      posOrderCount: 2,
      hasPosOrders: true,
      expressCheckoutItems: [
        { id: "room", label: "Room stay", amountInr: 9600, category: "room" },
        { id: "pos-101", label: "Food / POS #POS-101", amountInr: 650, category: "pos" },
        { id: "pos-102", label: "Food / POS #POS-102", amountInr: 420, category: "pos" },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/booking/50304?t=tok-multi-pos"]}>
        <Routes>
          <Route path="/booking/:bookingId" element={<BookingConfirmationPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const firstBtn = screen.getByTestId("download-pos-receipt-pdf-btn");
    expect(firstBtn.getAttribute("href")).toContain("/api/public/bookings/50304/pos-receipt.pdf?t=tok-multi-pos&orderId=101");
    expect(firstBtn.textContent ?? "").toContain("#POS-101");

    const secondBtn = screen.getByTestId("download-pos-receipt-pdf-btn-102");
    expect(secondBtn.getAttribute("href")).toContain("/api/public/bookings/50304/pos-receipt.pdf?t=tok-multi-pos&orderId=102");
    expect(secondBtn.textContent ?? "").toContain("#POS-102");
  });
});
