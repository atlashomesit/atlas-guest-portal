/**
 * @vitest-environment jsdom
 * POS-201: Guest QR menu language switcher & dish translations on QrMenuPage (393px).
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

describe("QrMenuPage — POS-201 QrMenuLanguageSwitcher & localized dishes", () => {
  beforeEach(() => {
    Object.defineProperty(window, "innerWidth", { value: 393, writable: true });
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("mounts QrMenuLanguageSwitcher, switches dish name/description to Hindi without losing cart/verification/dietary, falls back to English when untranslated, and persists selection", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/repeat-round")) {
        return { ok: true, json: async () => ({ items: [] }) };
      }
      if (url.includes("/table-bill/")) {
        return { ok: true, json: async () => ({ lines: [], balanceDueInr: 0 }) };
      }
      if (url.includes("/api/public/qr-menu/demo")) {
        return {
          ok: true,
          json: async () => ({
            tenantSlug: "demo",
            tenantName: "Cafe Demo",
            currency: "INR",
            listingId: 12,
            roomLabel: "Villa 101",
            isKitchenOpen: true,
            categories: [
              {
                categoryKey: "FNB",
                title: "Food & Beverage",
                items: [
                  {
                    id: 51,
                    name: "Masala Dosa",
                    description: "Crispy South Indian crepe",
                    price: 180,
                    dietary: "VEG",
                    outletCategory: "FNB",
                    isSoldOut86: false,
                    translations: {
                      hi: { name: "मसाला डोसा", description: "कुरकुरा दक्षिण भारतीय डोसा" },
                    },
                  },
                  {
                    id: 52,
                    name: "Filter Coffee",
                    description: "Estate brew",
                    price: 120,
                    dietary: "VEG",
                    outletCategory: "FNB",
                    isSoldOut86: false,
                  },
                ],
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

    // Language switcher is visible
    expect(screen.getByTestId("qr-menu-language-switcher")).toBeTruthy();
    expect(screen.getByText("Masala Dosa")).toBeTruthy();
    expect(screen.getByText("Crispy South Indian crepe")).toBeTruthy();

    // Add an item to cart before switching language so we prove cart is preserved
    fireEvent.click(screen.getByTestId("add-to-cart-51"));
    await settle();
    expect(screen.getByTestId("pos-qr-total").textContent).toContain("180");

    // Enter verification code so we prove room verification input is preserved
    const verifyInput = screen.getByTestId("pos-qr-verification-input") as HTMLInputElement;
    fireEvent.change(verifyInput, { target: { value: "4829" } });
    expect(verifyInput.value).toBe("4829");

    // Switch to Hindi
    fireEvent.click(screen.getByRole("button", { name: "हिन्दी" }));
    await settle();

    expect(localStorage.getItem("atlas_qr_menu_lang")).toBe("hi");
    expect(screen.getAllByText("मसाला डोसा").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("कुरकुरा दक्षिण भारतीय डोसा")).toBeTruthy();
    // Untranslated item gracefully falls back to English
    expect(screen.getByText("Filter Coffee")).toBeTruthy();
    // Cart total and verification code preserved across language change
    expect(screen.getByTestId("pos-qr-total").textContent).toContain("180");
    expect((screen.getByTestId("pos-qr-verification-input") as HTMLInputElement).value).toBe("4829");

    // Switch back to English
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    await settle();
    expect(localStorage.getItem("atlas_qr_menu_lang")).toBe("en");
    expect(screen.getAllByText("Masala Dosa").length).toBeGreaterThanOrEqual(1);
  });
});
