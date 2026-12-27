import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import GuestGuidebookPage from "../GuestGuidebookPage";
import { settle } from "@/test/settle";

vi.mock("@/components/SEO", () => ({ default: () => null }));

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function renderGuidebook() {
  return render(
    <MemoryRouter initialEntries={["/guide/oak-bnb/42"]}>
      <Routes>
        <Route path="/guide/:tenantSlug/:listingId" element={<GuestGuidebookPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe("TASK-10300079: Public GuestGuidebookPage Wi-Fi password redaction handling", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders a clean non-secret hint and zero copy buttons when wifiPassword is absent", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        tenantSlug: "oak-bnb",
        listingId: 42,
        roomName: "Cedar Attic",
        propertyName: "Oak Tree Inn",
        wifiNetwork: "OakWifi",
        wifiPassword: null,
      }),
    );

    renderGuidebook();
    await settle();

    expect(screen.getByTestId("guidebook-wifi-card")).toBeInTheDocument();
    expect(screen.getByText("OakWifi")).toBeInTheDocument();
    expect(screen.getByTestId("guidebook-wifi-unlock-hint")).toHaveTextContent(
      /Wi-Fi credentials unlock on check-in day in your personal booking link/i,
    );
    expect(screen.queryByTestId("guidebook-copy-wifi-btn")).not.toBeInTheDocument();
  });

  it("renders the non-secret hint with zero copy buttons when both wifiNetwork and wifiPassword are omitted or blank", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        tenantSlug: "oak-bnb",
        listingId: 42,
        roomName: "Cedar Attic",
        propertyName: "Oak Tree Inn",
        wifiNetwork: "   ",
        wifiPassword: "   ",
      }),
    );

    renderGuidebook();
    await settle();

    expect(screen.getByTestId("guidebook-wifi-card")).toBeInTheDocument();
    expect(screen.getByTestId("guidebook-wifi-unlock-hint")).toHaveTextContent(
      /Wi-Fi credentials unlock on check-in day in your personal booking link/i,
    );
    expect(screen.queryByTestId("guidebook-copy-wifi-btn")).not.toBeInTheDocument();
  });

  it("renders password and copy button when wifiPassword is explicitly returned", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      jsonResponse({
        tenantSlug: "oak-bnb",
        listingId: 42,
        roomName: "Cedar Attic",
        propertyName: "Oak Tree Inn",
        wifiNetwork: "OakWifi",
        wifiPassword: "cedar-pass",
      }),
    );

    renderGuidebook();
    await settle();

    expect(screen.getByText("cedar-pass")).toBeInTheDocument();
    expect(screen.getByTestId("guidebook-copy-wifi-btn")).toBeInTheDocument();
    expect(screen.queryByTestId("guidebook-wifi-unlock-hint")).not.toBeInTheDocument();
  });
});
