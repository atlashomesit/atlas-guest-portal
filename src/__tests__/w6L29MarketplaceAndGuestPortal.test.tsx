import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { SaveSearchModal } from "../components/marketplace/SaveSearchModal";
import { PropertyNearbyLandmarks } from "../components/property/PropertyNearbyLandmarks";
import { PropertySafetyAndLanguages } from "../components/property/PropertySafetyAndLanguages";
import { LuggageRequestCard } from "../components/booking/LuggageRequestCard";
import { CustomCheckInQuestions } from "../components/booking/CustomCheckInQuestions";
import { PrivateGuestCheckInLinksCard } from "../components/booking/PrivateGuestCheckInLinksCard";
import { RegisterExtraGuestCard } from "../components/booking/RegisterExtraGuestCard";
import {
  readCheckoutRecoveryPrefill,
  captureAbandonedCheckoutContact,
} from "../utils/abandonedCheckout";

describe("W6-L29 Marketplace & Guest Portal P2 features", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("MKT-097: SaveSearchModal validates consent and submits saved search", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ id: 1 }), { status: 201 })
    );

    render(
      <SaveSearchModal
        open={true}
        onClose={() => {}}
        searchCriteria={{ destination: "Goa", guests: 2, maxPrice: 8000 }}
      />
    );

    fireEvent.change(screen.getByLabelText(/Email address/i), {
      target: { value: "guest@example.com" },
    });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: /Save search & enable alerts/i }));

    await waitFor(() => {
      expect(screen.getByTestId("save-search-success")).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/api/marketplace/saved-searches");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      destination: "Goa",
      contactChannel: "email",
      contactValue: "guest@example.com",
      consentGiven: true,
    });
  });

  it("MKT-098: PropertyNearbyLandmarks sorts by distance and hides when empty", () => {
    const { container } = render(<PropertyNearbyLandmarks landmarks={[]} />);
    expect(container.firstChild).toBeNull();

    render(
      <PropertyNearbyLandmarks
        landmarks={[
          { name: "Dabolim Airport", category: "airport", distanceKm: 18.4 },
          { name: "Baga Beach", category: "beach", distanceKm: 0.6 },
        ]}
      />
    );
    const items = screen.getAllByRole("listitem");
    expect(items[0].textContent).toContain("Baga Beach");
    expect(items[0].textContent).toContain("600 m");
    expect(items[1].textContent).toContain("Dabolim Airport");
    expect(items[1].textContent).toContain("18.4 km");
  });

  it("MKT-099 & MKT-100: PropertySafetyAndLanguages renders spoken languages and structured disclosures", () => {
    render(
      <PropertySafetyAndLanguages
        spokenLanguages={["en", "hi", "ta"]}
        safetyDisclosures={{
          smokeAlarm: true,
          coAlarm: false,
          fireExtinguisher: true,
          firstAidKit: null,
          exteriorSecurityCamera: true,
          exteriorSecurityCameraNote: "Front entrance only",
        }}
      />
    );

    expect(screen.getByTestId("property-spoken-languages").textContent).toContain("English");
    expect(screen.getByTestId("property-spoken-languages").textContent).toContain("Hindi");
    expect(screen.getByTestId("property-spoken-languages").textContent).toContain("Tamil");

    const safety = screen.getByTestId("property-safety-disclosures").textContent ?? "";
    expect(safety).toContain("Smoke alarm");
    expect(safety).toContain("Disclosed");
    expect(safety).toContain("Not available");
    expect(safety).toContain("Not reported");
    expect(safety).toContain("Front entrance only");
  });

  it("GUEST-127: LuggageRequestCard submits drop_off request", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 })
    );

    render(<LuggageRequestCard bookingId={42} bookingToken="tok123" />);
    fireEvent.change(screen.getByLabelText(/Bags/i), { target: { value: "3" } });
    fireEvent.click(screen.getByRole("button", { name: /Request luggage storage/i }));

    await waitFor(() => {
      expect(screen.getByTestId("luggage-request-success")).toBeTruthy();
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/api/public/bookings/42/luggage-request?token=tok123");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      direction: "drop_off",
      bagCount: 3,
    });
  });

  it("GUEST-128: CustomCheckInQuestions renders text and select questions", () => {
    const onChange = vi.fn();
    render(
      <CustomCheckInQuestions
        questions={[
          { id: "q1", label: "Occasion", type: "text", required: true },
          { id: "q2", label: "Meal preference", type: "select", options: ["Veg", "Non-Veg"] },
        ]}
        answers={{ q1: "Anniversary" }}
        onChange={onChange}
      />
    );

    expect(screen.getByLabelText(/Occasion/i)).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Meal preference/i), { target: { value: "Veg" } });
    expect(onChange).toHaveBeenCalledWith("q2", "Veg");
  });

  it("GUEST-129: PrivateGuestCheckInLinksCard renders Verified/Pending chips and copy button", () => {
    render(
      <PrivateGuestCheckInLinksCard
        bookingRef="ATL-999"
        guests={[
          { guestId: 1, name: "Aarav", verified: true, guestToken: "gt1" },
          { guestId: 2, name: "Diya", verified: false, guestToken: "gt2" },
        ]}
      />
    );

    const card = screen.getByTestId("private-checkin-links-card");
    expect(card.textContent).toContain("Aarav");
    expect(card.textContent).toContain("Verified");
    expect(card.textContent).toContain("Diya");
    expect(card.textContent).toContain("Pending");
    expect(screen.getByRole("button", { name: /Copy private link/i })).toBeTruthy();
  });

  it("GUEST-130: RegisterExtraGuestCard submits daytime visitor registration", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ extraGuestFeeInr: 0 }), { status: 201 })
    );

    render(<RegisterExtraGuestCard bookingId={77} bookingToken="bt77" />);
    fireEvent.change(screen.getByLabelText(/Full name/i), { target: { value: "Rohan Mehta" } });
    fireEvent.change(screen.getByLabelText(/Phone number/i), { target: { value: "+919876543210" } });
    fireEvent.click(screen.getByRole("button", { name: /Register daytime visitor/i }));

    await waitFor(() => {
      expect(screen.getByTestId("register-extra-guest-success")).toBeTruthy();
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toContain("/api/public/bookings/77/guests/register?token=bt77");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      guestType: "daytime_visitor",
      name: "Rohan Mehta",
      phone: "+919876543210",
    });
  });

  it("GUEST-131: abandonedCheckout parses prefill params and captures contact", async () => {
    const prefill = readCheckoutRecoveryPrefill("?recoveryToken=rec1&guestName=Priya&guestEmail=p@example.com");
    expect(prefill).toEqual({
      recoveryToken: "rec1",
      name: "Priya",
      email: "p@example.com",
      phone: undefined,
    });

    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 204 })
    );
    const ok = await captureAbandonedCheckoutContact({
      listingId: 12,
      email: "p@example.com",
      name: "Priya",
    });
    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/api/public/checkout/abandon-capture");
  });
});
