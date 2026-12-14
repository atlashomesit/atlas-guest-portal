/** @vitest-environment jsdom */

/**
 * MKTG-119: `/links` and `/links/:tenantSlug` mount LinkInBioPage inside the app router
 * before the `/:shortCode` catch-all, without navbar/footer chrome, and track per-button clicks.
 */

import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import App from "../App";
import LinkInBioRoutePage from "../pages/LinkInBioPage";
import { settle } from "../test/settle";

vi.mock("@/tenant/tenantContext", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/tenant/tenantContext")>();
  return {
    ...actual,
    getTenantContext: vi.fn(() => ({ slug: "atlas-homes", name: "Atlas Homes" })),
  };
});

beforeEach(() => {
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  window.history.pushState({}, "", "/");
});

const SAMPLE_CONFIG = {
  tenantSlug: "coorg-villa",
  brandName: "Coorg Mist Villa",
  links: [
    { key: "book_direct", label: "Book Direct", url: "https://coorg-villa.atlastays.com" },
    { key: "offers", label: "Direct Offers", url: "https://coorg-villa.atlastays.com/offers" },
    { key: "whatsapp", label: "Chat on WhatsApp", url: "https://coorg-villa.atlastays.com/#contact" },
    { key: "directions", label: "Google Maps Directions", url: "https://coorg-villa.atlastays.com/#location" },
  ],
};

describe("MKTG-119 link-in-bio routes", () => {
  it("renders /links/:tenantSlug without navbar or footer and tracks button clicks", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.endsWith("/click")) {
        return { ok: true, json: async () => ({ ok: true }) } as Response;
      }
      return { ok: true, json: async () => SAMPLE_CONFIG } as Response;
    });

    window.history.pushState({}, "", "/links/coorg-villa");
    render(<App />);
    await import("../pages/LinkInBioPage");
    await settle();
    await settle();
    await settle();

    expect(screen.getByTestId("link-in-bio-page")).toBeInTheDocument();
    expect(screen.getByText("Coorg Mist Villa")).toBeInTheDocument();
    expect(document.getElementById("navbar_container")).toBeNull();
    expect(document.querySelector("footer")).toBeNull();
    expect((document.getElementById("main-content") as HTMLElement).style.paddingTop).toBe("0px");

    const bookBtn = screen.getByTestId("link-bio-btn-book_direct");
    expect(bookBtn.className).toContain("min-h-[48px]");
    fireEvent.click(bookBtn);
    await settle();

    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/api/marketing/public/link-in-bio/coorg-villa/click"),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ buttonKey: "book_direct" }),
      }),
    );
  });

  it("renders /links using the active tenant context slug and shows an error on 404", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({ error: "Tenant not found." }),
    } as Response);

    render(
      <MemoryRouter initialEntries={["/links"]}>
        <Routes>
          <Route path="/links" element={<LinkInBioRoutePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();
    await settle();

    expect(screen.getByTestId("link-in-bio-error")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/api/marketing/public/link-in-bio/atlas-homes"),
    );
  });
});
