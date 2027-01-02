import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import ShortBookingLinkFallbackPage from "./ShortBookingLinkFallbackPage";
import { settle } from "../test/settle";

describe("ShortBookingLinkFallbackPage (local-dev SPA fallback)", () => {
  const originalLocation = window.location;

  afterEach(() => {
    Object.defineProperty(window, "location", {
      configurable: true,
      value: originalLocation,
    });
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("calls window.location.replace for a validated safe targetUrl", async () => {
    const replaceSpy = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        ...originalLocation,
        host: "localhost:5174",
        hostname: "localhost",
        origin: "http://localhost:5174",
        replace: replaceSpy,
      },
    });

    const expectedTarget = "https://starguesthouse.atlastays.com/homes/villa/12?src=ai_receptionist";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ targetUrl: expectedTarget }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    render(
      <MemoryRouter initialEntries={["/b/x9K2mP"]}>
        <Routes>
          <Route path="/b/:code" element={<ShortBookingLinkFallbackPage />} />
          <Route path="/" element={<div data-testid="home-landing">Home</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();

    expect(replaceSpy).toHaveBeenCalledTimes(1);
    expect(replaceSpy).toHaveBeenCalledWith(expectedTarget);
  });

  it("navigates to / on 404 from /api/public/b/:code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "not_found" }), { status: 404 })),
    );

    render(
      <MemoryRouter initialEntries={["/b/unknown99"]}>
        <Routes>
          <Route path="/b/:code" element={<ShortBookingLinkFallbackPage />} />
          <Route path="/" element={<div data-testid="home-landing">Home</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();

    expect(screen.getByTestId("home-landing")).toBeInTheDocument();
  });

  it("fails closed to / when API returns an unsafe external targetUrl", async () => {
    const replaceSpy = vi.fn();
    Object.defineProperty(window, "location", {
      configurable: true,
      value: {
        ...originalLocation,
        host: "atlastays.com",
        hostname: "atlastays.com",
        origin: "https://atlastays.com",
        replace: replaceSpy,
      },
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ targetUrl: "https://evil.com/phish" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    render(
      <MemoryRouter initialEntries={["/b/malicious1"]}>
        <Routes>
          <Route path="/b/:code" element={<ShortBookingLinkFallbackPage />} />
          <Route path="/" element={<div data-testid="home-landing">Home</div>} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();

    expect(replaceSpy).not.toHaveBeenCalled();
    expect(screen.getByTestId("home-landing")).toBeInTheDocument();
  });
});
