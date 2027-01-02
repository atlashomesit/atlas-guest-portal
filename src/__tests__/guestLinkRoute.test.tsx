/** @vitest-environment jsdom */

/**
 * A booking page opened from a message link on atlastays.com carries no marketplace selling: the guest may have booked
 * on Booking.com or Airbnb and came for their own stay. The real app shell and the real pages are rendered here; only
 * the API is mocked.
 */

import "@testing-library/jest-dom/vitest";
import { act, cleanup, render, screen } from "@testing-library/react";
import { toast } from "react-toastify";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { _resetTenantResolutionForTests, setMarketplaceMode } from "../tenant/tenantResolver";
import { isGuestLink } from "../utils/guestLinkPage";
import { settle } from "../test/settle";

vi.mock("../pages/Policies", () => ({
  default: () => <div data-testid="policies-route-probe">policies page</div>,
}));

const PROPERTY = "Hilltop Villa";

const summary = {
  bookingId: 101,
  listingId: 777,
  guestName: "Test Guest",
  propertyName: PROPERTY,
  listingName: "Garden Room",
  checkinDate: "2027-05-12",
  checkoutDate: "2027-05-14",
  nights: 2,
  status: "Confirmed",
  propertyAddress: "12 Lake View Road",
  propertyPhone: "+919999999999",
  checkinInstructions: "",
  currency: "INR",
  totalAmount: 5000,
  wifiVisible: false,
  preArrivalBriefingVisible: true,
  guestReferralCode: "FRIEND42",
  bookingRef: "ATL-101",
  guestHasDeliverablePhone: false,
};

const yourBooking = {
  guestFirstName: "Test", homeName: "Garden Room", brand: PROPERTY, reference: "ATL-101", status: "confirmed", isCancelled: false,
  checkInDate: "2027-05-12", checkInTime: "14:00", checkOutDate: "2027-05-14", checkOutTime: "11:00", nights: 2,
  receipt: { title: "Payment receipt", note: "", currency: "INR", total: 5000, amountReceived: 5000, balance: 0, paidThroughBookingSite: false, rows: [], pdfPath: "receipt.pdf" },
  cancellationPolicy: { headline: "Moderate", detail: "" }, agreementLine: "", isOtaBooking: false,
};

const checkin = {
  bookingId: 101,
  bookingRef: "ATL-101",
  listingName: "Garden Room",
  propertyBrandName: PROPERTY,
  hostFiduciaryName: PROPERTY,
  propertyAddress: "12 Lake View Road",
  checkinDate: "2027-05-12",
  checkoutDate: "2027-05-14",
  checkinTime: "14:00",
  checkoutTime: "11:00",
  checkinInstructions: "",
  wifiName: "",
  wifiPassword: "",
  houseRulesText: "",
  emergencyContactPhone: "",
  doorCode: "",
  idUploadRequired: false,
  guestName: "Test Guest",
  guestHasDeliverablePhone: false,
  guestHasUsableEmail: false,
  isOtaBooking: false,
};

const json = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });

beforeEach(() => {
  toast.dismiss();
  toast.clearWaitingQueue();
  // jsdom has no scrollTo; the app scrolls to the top on every route change.
  vi.spyOn(window, "scrollTo").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.sessionStorage.setItem("booking_101_payment_status", "success");
  vi.mocked(global.fetch).mockImplementation(async (input) => {
    const url = String(input);
    if (url.includes("/api/guest/bookings/101/summary")) return json(summary);
    if (url.includes("/api/public/checkin/ATL-101?")) return json(checkin);
    if (url.endsWith("/api/public/your-booking/tok-yb")) return json(yourBooking);
    throw new TypeError("not mocked");
  });
  document.title = "site title from index.html";
});

afterEach(() => {
  toast.dismiss();
  toast.clearWaitingQueue();
  cleanup();
  vi.restoreAllMocks();
  _resetTenantResolutionForTests();
  window.history.pushState({}, "", "/");
});

const bookingPage = () => import("../pages/BookingConfirmationPage");
const checkinPage = () => import("../pages/SelfCheckIn");
const policiesPage = () => import("../pages/Policies");
const yourBookingPage = () => import("../pages/YourBookingPage");

// React.lazy resolves through a real dynamic import, which a drained microtask queue does not cover: load them once.
beforeAll(async () => {
  await Promise.all([
    bookingPage(),
    checkinPage(),
    policiesPage(),
    yourBookingPage(),
    import("../components/CookieConsentBanner"),
    import("../components/support/SupportWidget"),
  ]);
}, 60_000);

async function loaded() {
  await settle();
  await settle();
}

async function openFromOutside(path: string) {
  window.history.pushState({}, "", path);
  render(<App />);
  await loaded();
}

function expectSiteChrome() {
  expect(document.getElementById("navbar_container")).not.toBeNull();
  expect(document.querySelector("footer")).not.toBeNull();
  expect(screen.queryByTestId("guest-link-footer")).toBeNull();
}

function expectNoSiteChrome(expectedHostWhatsApp?: string) {
  expect(document.getElementById("navbar_container")).toBeNull();
  expect(screen.queryByTestId("support-widget-trigger")).toBeNull();
  // The one footer left is host help (only when the host configured a phone — never Atlas's fallback) and the legal links.
  expect(document.querySelectorAll("footer")).toHaveLength(1);
  const footer = screen.getByTestId("guest-link-footer");
  const hrefs = [...footer.querySelectorAll("a")].map((a) => a.getAttribute("href") ?? "");
  expect(hrefs.join(" ")).not.toContain("7032493290");
  if (expectedHostWhatsApp) {
    expect(hrefs).toEqual([
      expectedHostWhatsApp,
      expect.stringMatching(/^\/privacy\?stay(Host=|(=1))?/),
      expect.stringMatching(/^\/terms\?stay(Host=|(=1))?/),
    ]);
  } else {
    expect(hrefs).toEqual([
      expect.stringMatching(/^\/privacy\?stay(Host=|(=1))?/),
      expect.stringMatching(/^\/terms\?stay(Host=|(=1))?/),
    ]);
  }
  expect(screen.getByTestId("cookie-consent-banner")).toBeInTheDocument();
}

describe("a booking page opened from a message link on the marketplace", () => {
  it("shows the booking with no site chrome or selling, under the property's name", async () => {
    setMarketplaceMode(true);
    await openFromOutside("/booking/101?t=tok-abc12345");

    expect(screen.getByTestId("booking-confirmation-page")).toBeInTheDocument();
    expectNoSiteChrome("https://wa.me/919999999999");
    expect(screen.getByTestId("guest-link-host-name")).toHaveTextContent(PROPERTY);
    // What the guest came for stays: the host's number.
    expect(screen.getByTestId("host-phone-link")).toHaveAttribute("href", "tel:+919999999999");
    for (const id of ["confirmation-explore-search", "confirmation-cta", "referral-share-whatsapp", "pre-arrival-view-listing", "add-to-home-screen-card"]) {
      expect(screen.queryByTestId(id), id).toBeNull();
    }
    // The stay-updates card still asks for the number, without the offer.
    const card = screen.getByTestId("guidebook-whatsapp-capture-card");
    expect(card).toHaveTextContent("Get stay updates on WhatsApp");
    expect(screen.queryByTestId("guidebook-marketing-optin")).toBeNull();
    // The cookie notice names who runs the site ("Atlastays uses ..."); nothing else may.
    expect(document.body).not.toHaveTextContent(/Atlastays(?! uses)|book[- ]direct|direct with the/i);
  });

  it("says which page it is in the tab even when the booking does not load, and offers no way into the marketplace", async () => {
    setMarketplaceMode(true);
    vi.mocked(global.fetch).mockImplementation(async () => new Response(null, { status: 401 }));
    await openFromOutside("/booking/101?t=tok-abc12345");

    expect(screen.getByTestId("booking-load-problem")).toBeInTheDocument();
    expect(document.title).toBe("Your booking");
    expectNoSiteChrome();
  });

  it("keeps the same bare page on the check-in link, with no offers to tick", async () => {
    setMarketplaceMode(true);
    await openFromOutside("/check-in/ATL-101?t=tok-abc12345");

    expect(screen.getByTestId("checkin-contact-section")).toBeInTheDocument();
    expectNoSiteChrome();
    expect(screen.getByText(`${PROPERTY} · Self Check-In`, { exact: false })).toBeInTheDocument();
    expect(screen.queryByTestId("checkin-marketing-optin")).toBeNull();
    expect(screen.queryByTestId("checkin-direct-pass-optin")).toBeNull();
  });

  it("keeps the direct-booking pass off the your-booking link", async () => {
    setMarketplaceMode(true);
    await openFromOutside("/your-booking/tok-yb");

    expect(screen.getByTestId("your-booking-stay")).toBeInTheDocument();
    expectNoSiteChrome();
    expect(screen.queryByTestId("your-booking-direct-pass-card")).toBeNull();
  });

  it("control: an ordinary marketplace page still has the navbar and footer", async () => {
    setMarketplaceMode(true);
    await openFromOutside("/policies");

    expect(screen.getByTestId("policies-route-probe")).toBeInTheDocument();
    expectSiteChrome();
  });

  it("control: the same booking address reached from inside the site keeps the site around it", async () => {
    setMarketplaceMode(true);
    await openFromOutside("/policies");

    // What the checkout does after payment: a client-side navigation to the booking page.
    await act(async () => {
      window.history.pushState({}, "", "/booking/101?t=tok-abc12345");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await loaded();

    expect(screen.getByTestId("booking-confirmation-page")).toBeInTheDocument();
    expectSiteChrome();
    expect(screen.getByTestId("confirmation-explore-search")).toBeInTheDocument();
    expect(screen.getByTestId("confirmation-cta")).toBeInTheDocument();
  });

  it("STAY-024: a tokenized link opened from outside on a host's own website renders distraction-free chrome while keeping host CTAs", async () => {
    await openFromOutside("/booking/101?t=tok-abc12345");

    expect(screen.getByTestId("booking-confirmation-page")).toBeInTheDocument();
    expectNoSiteChrome("https://wa.me/919999999999");
    expect(screen.getByTestId("confirmation-cta")).toBeInTheDocument();
  });

  it("control: navigating to a booking from inside a host's own website keeps full site chrome", async () => {
    await openFromOutside("/policies");

    await act(async () => {
      window.history.pushState({}, "", "/booking/101?t=tok-abc12345");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    await loaded();

    expect(screen.getByTestId("booking-confirmation-page")).toBeInTheDocument();
    expectSiteChrome();
    expect(screen.getByTestId("confirmation-cta")).toBeInTheDocument();
  });
});

describe("which addresses are guest message links", () => {
  it.each([
    ["/booking/101", "?t=abc"],
    ["/booking/101", "?ct=abc"],
    ["/booking/101/deposit", "?t=abc"],
    ["/check-in/ATL-101", "?t=abc"],
    ["/checkin/101", "?t=abc"],
    ["/check-in/101", "?guestToken=abc"],
    ["/pre-arrival", "?bookingId=101&token=abc"],
    ["/house-rules/ATL-101", "?lastName=Guest"],
    ["/your-booking/abc", ""],
    ["/pay/abc", ""],
  ])("%s%s is one", (path, search) => {
    expect(isGuestLink(path, search)).toBe(true);
  });

  it.each([
    ["/", ""],
    ["/search", "?t=abc"],
    ["/booking/101", ""],
    ["/booking/101", "?t="],
    ["/check-in", ""],
    ["/my-bookings", "?guestId=1&t=abc"],
  ])("%s%s is not", (path, search) => {
    expect(isGuestLink(path, search)).toBe(false);
  });
});
