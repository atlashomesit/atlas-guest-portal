import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { vi, describe, it, expect, beforeEach } from "vitest";

import type { GuestListingHistoryItem } from "../utils/guestHistory";

// Controlled history — the strip reads via getRecentlyViewed().
const mockItems: GuestListingHistoryItem[] = [];
vi.mock("../utils/guestHistory", () => ({
  getRecentlyViewed: () => mockItems,
  removeRecentlyViewed: vi.fn(),
}));

// Render OptimizedImage as a plain <img> so we can assert on its src.
vi.mock("./ui/OptimizedImage", () => ({
  default: ({ src, alt }: { src: string; alt?: string }) => <img data-testid="rv-img" src={src} alt={alt} />,
}));

import RecentlyViewedStrip from "./RecentlyViewedStrip";

const ALLOWED = "https://atlashomestorage.blob.core.windows.net/listing-images/hero.jpg";
const BLOCKED = "https://someprivatetenant.blob.core.windows.net/private/1.jpg";

function setItems(items: GuestListingHistoryItem[]) {
  mockItems.length = 0;
  mockItems.push(...items);
}

const renderStrip = () =>
  render(
    <MemoryRouter>
      <RecentlyViewedStrip />
    </MemoryRouter>,
  );

describe("RecentlyViewedStrip (TASK-4289)", () => {
  beforeEach(() => setItems([]));

  it("renders the canonical listing image", () => {
    setItems([
      { listingId: 1, path: "/homes/a/1", name: "Studio 101", coverPhotoUrl: ALLOWED, viewedAtUtc: "2026-07-01T00:00:00Z" },
    ]);
    renderStrip();
    const imgs = screen.getAllByTestId("rv-img");
    expect(imgs).toHaveLength(1);
    expect(imgs[0]).toHaveAttribute("src", ALLOWED);
  });

  it("falls back to the placeholder for a blocked or empty cover URL (no broken img)", () => {
    setItems([
      { listingId: 2, path: "/homes/a/2", name: "Blocked", coverPhotoUrl: BLOCKED, viewedAtUtc: "2026-07-01T00:00:00Z" },
      { listingId: 3, path: "/homes/a/3", name: "Empty", coverPhotoUrl: "", viewedAtUtc: "2026-07-01T00:00:00Z" },
    ]);
    renderStrip();
    // Neither a blocked nor an empty URL should ever reach the <img> src.
    expect(screen.queryAllByTestId("rv-img")).toHaveLength(0);
    expect(screen.getByTestId("recently-viewed-strip")).toBeInTheDocument();
  });

  it("shows the image only for valid covers in a mixed list", () => {
    setItems([
      { listingId: 4, path: "/homes/a/4", name: "Good", coverPhotoUrl: ALLOWED, viewedAtUtc: "2026-07-01T00:00:00Z" },
      { listingId: 5, path: "/homes/a/5", name: "Bad", coverPhotoUrl: BLOCKED, viewedAtUtc: "2026-07-01T00:00:00Z" },
    ]);
    renderStrip();
    const imgs = screen.getAllByTestId("rv-img");
    expect(imgs).toHaveLength(1);
    expect(imgs[0]).toHaveAttribute("src", ALLOWED);
  });

  it("uses neutral 'View Details' CTA (never 'Still available?') when availability is unconfirmed", () => {
    setItems([
      { listingId: 10, path: "/homes/a/10", name: "Studio 10", coverPhotoUrl: ALLOWED, viewedAtUtc: "2026-12-28T00:00:00Z" },
    ]);
    renderStrip();
    const strip = screen.getByTestId("recently-viewed-strip");
    expect(strip).toHaveTextContent("View Details →");
    expect(strip).not.toHaveTextContent(/still available\?/i);
  });

  it("omits unavailable/booked units and carries querySuffix when active search availability is confirmed", () => {
    setItems([
      { listingId: 101, path: "/homes/a/101", name: "Booked Studio 101", coverPhotoUrl: ALLOWED, viewedAtUtc: "2026-12-28T08:00:00Z" },
      { listingId: 102, path: "/homes/a/102", name: "Open Studio 102", coverPhotoUrl: ALLOWED, viewedAtUtc: "2026-12-28T07:55:00Z" },
    ]);
    render(
      <MemoryRouter>
        <RecentlyViewedStrip
          availableListingIds={new Set([102])}
          availabilityConfirmed
          querySuffix="?checkIn=2027-01-15&checkOut=2027-01-17&guests=2"
        />
      </MemoryRouter>,
    );
    const strip = screen.getByTestId("recently-viewed-strip");
    expect(strip).not.toHaveTextContent("Booked Studio 101");
    expect(strip).toHaveTextContent("Open Studio 102");
    expect(strip).toHaveTextContent("Available · Book now →");
    expect(strip).not.toHaveTextContent(/still available\?/i);
    const link = screen.getByRole("link", { name: /Open Studio 102/i });
    expect(link).toHaveAttribute("href", "/homes/a/102?checkIn=2027-01-15&checkOut=2027-01-17&guests=2");
  });

  it("returns null when no recently viewed listings are available for the confirmed search dates", () => {
    setItems([
      { listingId: 101, path: "/homes/a/101", name: "Booked Studio 101", coverPhotoUrl: ALLOWED, viewedAtUtc: "2026-12-28T08:00:00Z" },
    ]);
    render(
      <MemoryRouter>
        <RecentlyViewedStrip availableListingIds={new Set([999])} availabilityConfirmed />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId("recently-viewed-strip")).not.toBeInTheDocument();
  });
});
