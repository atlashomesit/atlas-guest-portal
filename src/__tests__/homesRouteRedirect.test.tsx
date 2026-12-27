/** @vitest-environment jsdom */

import "@testing-library/jest-dom/vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { settle } from "../test/settle";

const surface = vi.hoisted(() => ({ marketplace: false }));

vi.mock("../tenant/tenantResolver", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../tenant/tenantResolver")>();
  return {
    ...actual,
    isMarketplaceMode: () => surface.marketplace,
    isAtlastaysMarketplaceSurface: () => surface.marketplace,
  };
});

vi.mock("../components/ShortLinkRedirect", () => ({
  default: ({ code }: { code?: string }) => (
    <div data-testid="short-link-route-probe">{code ?? "from-url-param"}</div>
  ),
}));

vi.mock("../themes/registry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../themes/registry")>();
  return {
    ...actual,
    loadLayoutTheme: async () => ({
      Home: () => <div data-testid="tenant-home-probe">home</div>,
      Contact: () => <div />,
      PropertyDetails: () => <div />,
      Gallery: () => <div />,
      About: () => <div />,
    }),
  };
});

vi.mock("../pages/MarketplaceHomepage", () => ({
  default: () => <div data-testid="marketplace-home-probe">marketplace-home</div>,
}));

describe("/homes route redirect regression", () => {
  let fetchSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    surface.marketplace = false;
    vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({}), { status: 200, headers: { "Content-Type": "application/json" } }),
    );
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    window.history.pushState({}, "", "/");
  });

  it("redirects /homes to /#our-homes without invoking ShortLinkRedirect or /tenants/homes/public", async () => {
    window.history.pushState({}, "", "/homes");
    render(<App />);
    await import("../components/ShortLinkRedirect");
    await settle();
    await settle();
    // wall-clock: the first render resolves the app shell's own lazy chunks through real dynamic imports
    await waitFor(() => expect(screen.queryByTestId("lazy-route-fallback")).toBeNull(), { timeout: 10_000 });

    expect(window.location.pathname).toBe("/");
    expect(window.location.hash).toBe("#our-homes");
    expect(screen.queryByTestId("short-link-route-probe")).toBeNull();

    const calledUrls = fetchSpy.mock.calls.map(([input]) =>
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url,
    );
    expect(calledUrls.some((url) => url.includes("/tenants/homes/public"))).toBe(false);
  });
});
