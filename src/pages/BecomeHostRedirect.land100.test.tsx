import { describe, expect, it, vi, afterEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import fs from "node:fs";
import path from "node:path";

vi.mock("react-toastify", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));

import BecomeHost from "./BecomeHost";
import { BecomeHostAliasRedirect } from "../App";

function LocationEcho() {
  const loc = useLocation();
  return <div data-testid="resolved-location">{`${loc.pathname}${loc.search}${loc.hash}`}</div>;
}

describe("LAND-100 — /become-host query-preserving redirect alias -> /become-a-host", () => {
  afterEach(() => {
    localStorage.clear();
  });

  it("redirects /become-host?ref=HOST42&sub=whatsapp#top to /become-a-host preserving query and hash and populates referral input", () => {
    render(
      <MemoryRouter initialEntries={["/become-host?ref=HOST42&sub=whatsapp#top"]}>
        <Routes>
          <Route path="/become-host" element={<BecomeHostAliasRedirect />} />
          <Route
            path="/become-a-host"
            element={
              <>
                <LocationEcho />
                <BecomeHost />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByTestId("resolved-location")).toHaveTextContent("/become-a-host?ref=HOST42&sub=whatsapp#top");
    expect(screen.getByTestId("become-host-page")).toBeInTheDocument();
    expect(screen.getByTestId("host-onboard-referral-code")).toHaveValue("HOST42");
  });

  it("mounts /become-host BEFORE /:shortCode in App.tsx so legacy referral links never 404", () => {
    const appSrc = fs.readFileSync(path.resolve(__dirname, "../App.tsx"), "utf8");
    const aliasIdx = appSrc.indexOf('path="/become-host"');
    const canonicalIdx = appSrc.indexOf('path="/become-a-host"');
    const shortCodeIdx = appSrc.indexOf('path="/:shortCode"');
    expect(aliasIdx).toBeGreaterThan(-1);
    expect(canonicalIdx).toBeGreaterThan(-1);
    expect(shortCodeIdx).toBeGreaterThan(-1);
    expect(aliasIdx).toBeLessThan(shortCodeIdx);
    expect(canonicalIdx).toBeLessThan(shortCodeIdx);
  });
});
