import { describe, expect, it, vi, beforeEach } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { render } from "@testing-library/react";

import AtlasOnlyCityLanding from "./AtlasOnlyCityLanding";

vi.mock("./CityLandingPage", () => ({
  default: ({ citySlug }: { citySlug: string }) => <div data-testid="city-landing">{citySlug}</div>,
}));

vi.mock("@/tenant/tenantContext", () => ({
  getTenantContext: vi.fn(),
}));

vi.mock("@/tenant/tenantOverrides", () => ({
  getTenantOverrides: vi.fn(() => ({})),
  shouldHideAtlasBranding: vi.fn(),
}));

import { getTenantContext } from "@/tenant/tenantContext";
import { shouldHideAtlasBranding } from "@/tenant/tenantOverrides";

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="current-path">{loc.pathname}</div>;
}

describe("AtlasOnlyCityLanding (GUEST-217)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders CityLandingPage instead of silently redirecting white-label or showcase tenants to /", () => {
    vi.mocked(getTenantContext).mockReturnValue({ slug: "atlas-showcase", name: "Atlas Showcase" });
    vi.mocked(shouldHideAtlasBranding).mockReturnValue(true);

    const { getByTestId } = render(
      <MemoryRouter initialEntries={["/homestays-in-hyderabad"]}>
        <LocationProbe />
        <Routes>
          <Route path="/homestays-in-hyderabad" element={<AtlasOnlyCityLanding citySlug="hyderabad" />} />
          <Route path="/" element={<div data-testid="home-fallback">Home</div>} />
        </Routes>
      </MemoryRouter>,
    );

    expect(getByTestId("current-path")).toHaveTextContent("/homestays-in-hyderabad");
    expect(getByTestId("city-landing")).toHaveTextContent("hyderabad");
  });

  it("renders city landing for atlas marketplace surfaces", () => {
    vi.mocked(getTenantContext).mockReturnValue({ slug: "atlas", name: "Atlas Homes", isMarketplaceRoot: true });
    vi.mocked(shouldHideAtlasBranding).mockReturnValue(false);

    const { getByTestId } = render(
      <MemoryRouter initialEntries={["/homestays-in-hyderabad"]}>
        <AtlasOnlyCityLanding citySlug="hyderabad" />
      </MemoryRouter>,
    );

    expect(getByTestId("city-landing")).toHaveTextContent("hyderabad");
  });
});
