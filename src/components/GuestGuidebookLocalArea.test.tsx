import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import GuestGuidebookLocalArea, { type GuidebookLocalPin } from "./GuestGuidebookLocalArea";

const SAMPLE_PINS: GuidebookLocalPin[] = [
  { id: "p1", category: "ATM", name: "HDFC ATM", latitude: 17.44, longitude: 78.38, distanceKm: 0.4 },
  { id: "p2", category: "Pharmacy", name: "Apollo Pharmacy", latitude: 17.445, longitude: 78.385, distanceKm: 0.8 },
  { id: "p3", category: "Dining", name: "Bawarchi", mapsUrl: "javascript:alert(1)", distanceKm: 1.2 },
];

describe("GUEST-144: GuestGuidebookLocalArea interactive map pin view & sanitization", () => {
  it("switches between list and interactive map pin view and sanitizes unsafe mapsUrl", () => {
    render(<GuestGuidebookLocalArea pins={SAMPLE_PINS} propertyLatitude={17.442} propertyLongitude={78.382} />);
    expect(screen.getByText("HDFC ATM")).toBeTruthy();

    fireEvent.click(screen.getByTestId("guidebook-view-map"));
    expect(screen.getByTestId("guidebook-map-view")).toBeTruthy();
    expect(screen.getByTestId("guidebook-map-pin-p1")).toBeTruthy();

    fireEvent.click(screen.getByTestId("guidebook-map-pin-p3"));
    expect(screen.getByTestId("guidebook-map-pin-p3")).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("guidebook-map-pin-p1")).toHaveAttribute("aria-pressed", "false");
    const card = screen.getByTestId("guidebook-map-selected-card");
    expect(card.textContent).toContain("Bawarchi");
    const link = card.querySelector("a");
    expect(link?.getAttribute("href")).not.toContain("javascript:");
    expect(link?.getAttribute("href")).toContain("google.com/maps");
  });

  it("filters by category cleanly", () => {
    render(<GuestGuidebookLocalArea pins={SAMPLE_PINS} />);
    const pharmacyBtn = screen.getByRole("button", { name: "Pharmacy" });
    expect(pharmacyBtn).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(pharmacyBtn);
    expect(pharmacyBtn).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("Apollo Pharmacy")).toBeTruthy();
    expect(screen.queryByText("HDFC ATM")).toBeNull();
  });
});
