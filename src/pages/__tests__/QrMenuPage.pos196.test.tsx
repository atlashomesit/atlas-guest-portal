/**
 * @vitest-environment jsdom
 * POS-196: 393px Vitest tests covering:
 * 1. Live re-check of 86'd availability before "Order again" adds to cart.
 * 2. Live re-check of kitchen hours before "Order again" adds to cart.
 * 3. Verified room QR session passing listingId + verificationCode to repeat-round.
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
    </MemoryRouter>
  );
}

describe("QrMenuPage — POS-196 Order again live re-check & room QR repeat-round (393px)", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { value: 393, writable: true });
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("re-checks live 86'd status on Order again and refuses to add sold-out item", async () => {
    let menuCalls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/repeat-round")) {
        return {
          ok: true,
          json: async () => ({
            items: [{ addOnServiceId: 7, itemName: "Cold Brew", unitPriceInr: 180, lastQty: 1, isAvailable: true }],
          }),
        };
      }
      if (url.includes("/table-bill/")) {
        return {
          ok: true,
          json: async () => ({ tenantSlug: "demo", tableCode: "T4", subtotalInr: 180, taxInr: 0, paidInr: 0, balanceDueInr: 180, lines: [] }),
        };
      }
      if (url.includes("/api/public/qr-menu/demo")) {
        menuCalls++;
        // First load: item is present; Second load (live re-check on Order again): item was 86'd!
        return {
          ok: true,
          json: async () => ({
            tenantSlug: "demo",
            tenantName: "Cafe Demo",
            tableCode: "T4",
            isKitchenOpen: true,
            categories: [
              {
                categoryKey: "FNB",
                title: "F&B",
                items: menuCalls === 1
                  ? [{ id: 7, name: "Cold Brew", category: "FNB", price: 180, isAvailableNow: true, isSoldOut86: false }]
                  : [{ id: 7, name: "Cold Brew", category: "FNB", price: 180, isAvailableNow: true, isSoldOut86: true }],
              },
            ],
          }),
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderQrMenu("/qr-menu/demo?table=T4");
    await settle();

    const repeatBtn = screen.getByRole("button", { name: /Cold Brew/i });
    fireEvent.click(repeatBtn);
    await settle();

    expect(menuCalls).toBeGreaterThanOrEqual(2);
    expect(screen.getByTestId("qr-order-again-blocked-notice").textContent).toMatch(/sold out/i);
  });

  it("re-checks kitchen hours on Order again and blocks when kitchen closed", async () => {
    let menuCalls = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/repeat-round")) {
        return {
          ok: true,
          json: async () => ({
            items: [{ addOnServiceId: 8, itemName: "Filter Coffee", unitPriceInr: 120, lastQty: 1, isAvailable: true }],
          }),
        };
      }
      if (url.includes("/table-bill/")) {
        return {
          ok: true,
          json: async () => ({ tenantSlug: "demo", tableCode: "T4", subtotalInr: 120, taxInr: 0, paidInr: 0, balanceDueInr: 120, lines: [] }),
        };
      }
      if (url.includes("/api/public/qr-menu/demo")) {
        menuCalls++;
        return {
          ok: true,
          json: async () => ({
            tenantSlug: "demo",
            tenantName: "Cafe Demo",
            tableCode: "T4",
            isKitchenOpen: menuCalls === 1,
            categories: [
              {
                categoryKey: "FNB",
                title: "F&B",
                items: [{ id: 8, name: "Filter Coffee", category: "FNB", price: 120, isAvailableNow: true }],
              },
            ],
          }),
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderQrMenu("/qr-menu/demo?table=T4");
    await settle();

    fireEvent.click(screen.getByRole("button", { name: /Filter Coffee/i }));
    await settle();

    expect(menuCalls).toBeGreaterThanOrEqual(2);
    expect(screen.getByTestId("qr-order-again-blocked-notice").textContent).toMatch(/kitchen is currently closed/i);
  });

  it("loads room QR repeat-round items once guest enters 4-digit Phone Last-4 / Stay PIN", async () => {
    const requestedUrls: string[] = [];
    const fetchMock = vi.fn(async (url: string) => {
      requestedUrls.push(url);
      if (url.includes("/repeat-round")) {
        if (url.includes("verificationCode=4829")) {
          return {
            ok: true,
            json: async () => ({
              requiresRoomVerification: false,
              items: [{ addOnServiceId: 9, itemName: "Masala Chai", unitPriceInr: 90, lastQty: 2, isAvailable: true }],
            }),
          };
        }
        return { ok: true, json: async () => ({ requiresRoomVerification: true, items: [] }) };
      }
      if (url.includes("/api/public/qr-menu/demo")) {
        return {
          ok: true,
          json: async () => ({
            tenantSlug: "demo",
            tenantName: "Cafe Demo",
            listingId: 71,
            roomLabel: "Villa 101",
            isKitchenOpen: true,
            categories: [
              {
                categoryKey: "FNB",
                title: "F&B",
                items: [{ id: 9, name: "Masala Chai", category: "FNB", price: 90, isAvailableNow: true }],
              },
            ],
          }),
        };
      }
      return { ok: false, json: async () => ({}) };
    });
    vi.stubGlobal("fetch", fetchMock);

    renderQrMenu("/qr-menu/demo?room=71");
    await settle();

    // Before verification code, repeat-round panel has no room items
    expect(screen.queryByRole("button", { name: /Masala Chai/i })).toBeNull();

    const codeInput = screen.getByPlaceholderText(/4829 or Stay PIN/i);
    fireEvent.change(codeInput, { target: { value: "4829" } });
    await settle();

    expect(requestedUrls.some((u) => u.includes("/repeat-round") && u.includes("listingId=71") && u.includes("verificationCode=4829"))).toBe(true);
    expect(screen.getByRole("button", { name: /Masala Chai/i })).toBeTruthy();
  });
});
