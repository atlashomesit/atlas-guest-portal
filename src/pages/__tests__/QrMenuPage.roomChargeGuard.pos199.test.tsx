/**
 * @vitest-environment jsdom
 * POS-199: Guest QR menu surfaces roomChargeBlocked and 409 ROOM_NO_POST_ACTIVE / ROOM_CREDIT_LIMIT_EXCEEDED
 * and prompts the guest to settle via Pay Now without losing their cart.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { settle } from "@/test/settle";
import QrMenuPage from "../QrMenuPage";

function renderQrMenu(initialUrl: string) {
  return render(
    <MemoryRouter initialEntries={[initialUrl]}>
      <Routes>
        <Route path="/qr-menu/:tenantSlug" element={<QrMenuPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("QrMenuPage — POS-199 No-Post & Room Credit Limit enforcement UX", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { value: 393, writable: true });
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("handles 409 ROOM_CREDIT_LIMIT_EXCEEDED cleanly, switches to Pay Now, and preserves cart", async () => {
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.includes("/repeat-round")) {
        return { ok: true, json: async () => ({ items: [] }) };
      }
      if (url.includes("/api/public/qr-menu/demo/order") && init?.method === "POST") {
        return {
          ok: false,
          status: 409,
          json: async () => ({
            code: "ROOM_CREDIT_LIMIT_EXCEEDED",
            error: "Room credit limit exceeded (remaining ₹100). Please settle via Pay Now.",
            fallbackMethods: ["PAY_NOW_UPI", "PAY_ON_DELIVERY"],
          }),
        };
      }
      if (url.includes("/api/public/qr-menu/demo")) {
        return {
          ok: true,
          json: async () => ({
            tenantSlug: "demo",
            tenantName: "Cafe Demo",
            currency: "INR",
            listingId: 12,
            roomLabel: "Suite 201",
            isKitchenOpen: true,
            categories: [
              {
                categoryKey: "FNB",
                title: "Food",
                items: [{ id: 61, name: "Club Sandwich", price: 450, dietary: "VEG", outletCategory: "FNB" }],
              },
            ],
          }),
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderQrMenu("/qr-menu/demo?room=12");
    await settle();

    fireEvent.click(screen.getByTestId("add-to-cart-61"));
    await settle();

    fireEvent.change(screen.getByTestId("pos-qr-verification-input"), { target: { value: "4829" } });
    fireEvent.click(screen.getByTestId("pos-qr-submit-btn"));
    await settle();

    const notice = screen.getByTestId("pos-qr-room-folio-blocked-notice");
    expect(notice.textContent).toMatch(/credit limit/i);
    expect(notice.textContent).toMatch(/Pay Now/i);
    // Cart preserved so guest can immediately pay via Pay Now
    expect(screen.getByTestId("pos-qr-total").textContent).toContain("450");
  });

  it("blocks Post to Room upfront when menu response returns roomChargeBlocked=true (No-Post)", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/repeat-round")) {
        return { ok: true, json: async () => ({ items: [] }) };
      }
      if (url.includes("/api/public/qr-menu/demo")) {
        return {
          ok: true,
          json: async () => ({
            tenantSlug: "demo",
            tenantName: "Cafe Demo",
            currency: "INR",
            listingId: 12,
            roomLabel: "Suite 201",
            roomChargeBlocked: true,
            roomChargeBlockedReason: "No-Post freeze is active on this stay. Please pay via UPI.",
            roomChargeFallbackMethods: ["PAY_NOW_UPI"],
            isKitchenOpen: true,
            categories: [
              {
                categoryKey: "FNB",
                title: "Food",
                items: [{ id: 62, name: "Espresso", price: 150, dietary: "VEG", outletCategory: "FNB" }],
              },
            ],
          }),
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderQrMenu("/qr-menu/demo?room=12");
    await settle();

    expect(screen.getByTestId("pos-qr-room-folio-blocked-notice").textContent).toMatch(/No-Post/i);
    fireEvent.click(screen.getByTestId("add-to-cart-62"));
    await settle();
    expect(screen.queryByTestId("settle-post-to-room")).toBeNull();
    expect(screen.getByTestId("settle-pay-now-upi")).toBeTruthy();
  });
});
