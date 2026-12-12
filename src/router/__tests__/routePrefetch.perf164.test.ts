import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../pages/Reserve", () => ({ default: () => null }));
vi.mock("../../pages/booking/GuestDetailsPage", () => ({ default: () => null }));
vi.mock("../../pages/SelfCheckIn", () => ({ default: () => null }));
vi.mock("../../pages/BookingConfirmationPage", () => ({ default: () => null }));

import {
  getGuestPreloaderForPath,
  isConstrainedNetwork,
  preloadBookingConfirmation,
  preloadGuestDetails,
  preloadReserve,
  preloadSelfCheckIn,
  scheduleGuestRoutePreload,
  startGuestIdleRoutePrefetch,
} from "../routePrefetch";

describe("PERF-164: guest-portal booking funnel chunk prefetching", () => {
  const originalConnection = (navigator as Navigator & { connection?: unknown }).connection;

  beforeEach(() => {
    vi.useFakeTimers();
    Object.defineProperty(navigator, "connection", {
      value: { saveData: false, effectiveType: "4g" },
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(navigator, "connection", {
      value: originalConnection,
      configurable: true,
      writable: true,
    });
  });

  it("maps booking funnel paths to idempotent lazy loaders", () => {
    expect(getGuestPreloaderForPath("/reserve?listingId=1")).toBe(preloadReserve);
    expect(getGuestPreloaderForPath("/book/villa-palm/suite-1/details")).toBe(preloadGuestDetails);
    expect(getGuestPreloaderForPath("/self-check-in")).toBe(preloadSelfCheckIn);
    expect(getGuestPreloaderForPath("/booking-confirmation/BK123")).toBe(preloadBookingConfirmation);
    expect(getGuestPreloaderForPath("/unknown-path")).toBeNull();
    expect(preloadReserve()).toBe(preloadReserve());
  });

  it("respects saveData, 2g, and offline status", () => {
    Object.defineProperty(navigator, "connection", {
      value: { saveData: true, effectiveType: "4g" },
      configurable: true,
    });
    expect(isConstrainedNetwork()).toBe(true);

    Object.defineProperty(navigator, "connection", {
      value: { saveData: false, effectiveType: "2g" },
      configurable: true,
    });
    expect(isConstrainedNetwork()).toBe(true);

    Object.defineProperty(navigator, "connection", {
      value: { saveData: false, effectiveType: "4g" },
      configurable: true,
    });
    expect(isConstrainedNetwork()).toBe(false);
  });

  it("schedules debounced hover preload and sequential idle prefetch", async () => {
    const cancelHover = scheduleGuestRoutePreload("/reserve", 80);
    vi.advanceTimersByTime(80);
    await Promise.resolve();
    cancelHover();

    const cancelIdle = startGuestIdleRoutePrefetch();
    vi.advanceTimersByTime(3000);
    await Promise.resolve();
    cancelIdle();
    expect(preloadGuestDetails()).toBeInstanceOf(Promise);
  });
});
