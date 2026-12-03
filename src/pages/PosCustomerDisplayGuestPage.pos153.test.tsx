import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { settle } from "@/test/settle";
import PosCustomerDisplayGuestPage from "./PosCustomerDisplayGuestPage";

describe("POS-153 PosCustomerDisplayGuestPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("polls /api/pos/customer-display/view/{pairCode}, renders live bill items, and draws a real SVG QR code", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        idle: false,
        outletId: 7,
        outletBrandName: "Atlas Café",
        items: [
          { name: "Filter Coffee", qty: 2, modifiers: "Less sugar", lineTotal: 160 },
          { name: "Masala Dosa", qty: 1, modifiers: null, lineTotal: 140 },
        ],
        subtotal: 300,
        discount: 20,
        gstAmount: 14,
        netPayable: 294,
        upiQrPayload: "upi://pay?pa=atlas@upi&pn=AtlasCafe&am=294.00&cu=INR",
        paymentStatus: "awaiting_payment",
        updatedAtUtc: "2026-11-29T04:00:00Z",
      }),
    } as Response);

    render(
      <MemoryRouter initialEntries={["/pos/display/AB12CD"]}>
        <Routes>
          <Route path="/pos/display/:pairCode" element={<PosCustomerDisplayGuestPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/api/pos/customer-display/view/AB12CD"),
      expect.any(Object),
    );
    expect(screen.getByTestId("pos-cfd-brand")).toHaveTextContent("Atlas Café");
    expect(screen.getByTestId("pos-cfd-item-0")).toHaveTextContent("2 × Filter Coffee");
    expect(screen.getByTestId("pos-cfd-item-1")).toHaveTextContent("1 × Masala Dosa");
    expect(screen.getByTestId("pos-cfd-net-payable")).toHaveTextContent("₹294.00");

    const qrBox = screen.getByTestId("pos-cfd-qr-svg");
    const svg = qrBox.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg?.querySelectorAll("path").length).toBeGreaterThan(0);
  });

  it("shows settled confirmation when paymentStatus is settled", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        idle: false,
        outletId: 7,
        outletBrandName: "Atlas Café",
        items: [],
        netPayable: 294,
        paymentStatus: "settled",
      }),
    } as Response);

    render(
      <MemoryRouter initialEntries={["/pos/display/AB12CD"]}>
        <Routes>
          <Route path="/pos/display/:pairCode" element={<PosCustomerDisplayGuestPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByTestId("pos-cfd-settled")).toHaveTextContent("Payment Received");
    expect(screen.getByTestId("pos-cfd-settled")).toHaveTextContent("₹294.00");
  });

  it("shows expired pairing code alert on 401 DISPLAY_PAIR_EXPIRED", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({ code: "DISPLAY_PAIR_EXPIRED" }),
    } as Response);

    render(
      <MemoryRouter initialEntries={["/pos/display/OLD999"]}>
        <Routes>
          <Route path="/pos/display/:pairCode" element={<PosCustomerDisplayGuestPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.getByTestId("pos-cfd-pair-screen")).toBeInTheDocument();
    expect(screen.getByTestId("pos-cfd-expired-alert")).toHaveTextContent(/invalid or expired/i);
  });
});
