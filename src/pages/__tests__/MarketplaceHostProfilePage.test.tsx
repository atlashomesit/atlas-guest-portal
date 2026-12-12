import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { settle } from "@/test/settle";
import MarketplaceHostProfilePage from "../MarketplaceHostProfilePage";

describe("MarketplaceHostProfilePage — missing slug (FN-011)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows missing state instead of hanging on loading when slug is missing", async () => {
    render(
      <MemoryRouter initialEntries={["/host"]}>
        <Routes>
          <Route path="/host" element={<MarketplaceHostProfilePage />} />
        </Routes>
      </MemoryRouter>,
    );
    await settle();

    expect(screen.queryByTestId("host-profile-loading")).toBeNull();
    expect(screen.getByTestId("host-profile-missing")).toBeInTheDocument();
  });
});
