/**
 * Mobile UX round 2, bundle w203-g1: the phone-only layout rules of the guest booking flow.
 * jsdom has no layout, so these lock the rules themselves; the pictures and measures live with the sprint.
 */
/// <reference types="node" />
import fs from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, describe, expect, test, vi } from "vitest";
import MyBookingsPage from "./MyBookingsPage";
import { GuestAuthProvider } from "../contexts/GuestAuthContext";
import { settle } from "../test/settle";

vi.mock("../components/SEO", () => ({ default: () => null }));

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), "src", rel), "utf8");

describe("w203-g1 checkout rows", () => {
  const page = read("pages/booking/GuestDetailsPage.tsx");

  test("D1: on phones the hint sits under the title and the arrow stays at the right", () => {
    expect(page).toMatch(/\.gd-disclosure-trigger \{ display: grid; grid-template-columns: minmax\(0, 1fr\) auto;/);
    expect(page).toMatch(/\.gd-disc-side \{ display: contents; \}/);
  });

  test("D2: on phones the label covers the whole consent row and links stay on top", () => {
    expect(page).toContain(".gd-consent-row label::after { content: ''; position: absolute; inset: 0; }");
    expect(page).toContain(".gd-consent-row :is(a, button, input, summary) { position: relative; z-index: 1; }");
  });
});

describe("w203-g1 T1: my bookings dates and status read like the booking page", () => {
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
    vi.restoreAllMocks();
  });

  test("dates show as 'Tue, 12 Jan 2027' on the right day, and CheckedOut shows as words", async () => {
    // Pin "today" before both fixture checkout dates so both stays remain in the default Upcoming tab regardless of wall clock.
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 31, 12));

    const stay = (id: number, checkinDate: string, checkoutDate: string) => ({
      id, bookingRef: `ATL-${id}`, propertyName: "Atlas Stay", listingName: `Suite ${id}`,
      checkinDate, checkoutDate, status: "CheckedOut", totalAmount: 4000, token: `tok-${id}`,
    });
    vi.mocked(global.fetch).mockImplementation(async () =>
      new Response(JSON.stringify([stay(1, "2026-12-31", "2027-01-01"), stay(2, "2027-01-12T00:00:00Z", "2027-01-14T23:30:00Z")]), {
        status: 200, headers: { "content-type": "application/json" },
      }));

    render(
      <MemoryRouter initialEntries={["/bookings?guestId=3001&t=magic-token"]}>
        <GuestAuthProvider>
          <Routes><Route path="/bookings" element={<MyBookingsPage />} /></Routes>
        </GuestAuthProvider>
      </MemoryRouter>,
    );
    await settle();

    const text = document.body.textContent ?? "";
    expect(text).toMatch(/Thu, 31 Dec,? 2026 → Fri, 1 Jan,? 2027/);
    expect(text).toMatch(/Tue, 12 Jan,? 2027 → Thu, 14 Jan,? 2027/);
    expect(text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
    expect(screen.getAllByText("Checked Out")).toHaveLength(2);
    expect(screen.queryByText("CheckedOut")).toBeNull();
  });
});
