/**
 * @vitest-environment jsdom
 * R5 i18n: when the public menu fetch fails, the QR menu renders FALLBACK data. That path must be
 * translated into the guest's app language (not hard-coded English).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { settle } from "@/test/settle";
import QrMenuPage from "../QrMenuPage";
import hi from "../../i18n/locales/hi.json";
import { loadLocale, setLanguage } from "../../i18n";

describe("QrMenuPage — menu fetch failure renders translated fallback menu (R5)", () => {
  beforeEach(async () => {
    Object.defineProperty(window, "innerWidth", { value: 393, writable: true });
    localStorage.clear();
    await loadLocale("hi");
    setLanguage("hi");
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network down"); }));
  });
  afterEach(() => {
    cleanup();
    setLanguage("en");
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("shows Hindi category headings and the Hindi Room / Villa label, and no English fallback strings", async () => {
    render(
      <MemoryRouter initialEntries={["/qr-menu/demo?room=12"]}>
        <Routes>
          <Route path="/qr-menu/:tenantSlug" element={<QrMenuPage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    const q = hi.r5.qrMenu;
    expect(screen.getAllByText(q.fbCatExperience).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(q.fbCatTransport).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(q.fbRoomLabel.replace("{{id}}", "12")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(q.fbItemCoffeeName).length).toBeGreaterThanOrEqual(1);

    expect(screen.queryByText("Experiences & Activities")).toBeNull();
    expect(screen.queryByText("Transport & Pickups")).toBeNull();
    expect(screen.queryByText("Room / Villa 12")).toBeNull();
    expect(screen.queryByText("South Indian Filter Coffee")).toBeNull();
  });
});


