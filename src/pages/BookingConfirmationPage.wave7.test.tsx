import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("BookingConfirmationPage Wave 7 wiring (HSL-058 & HTL-068)", () => {
  const source = readFileSync(
    resolve(__dirname, "BookingConfirmationPage.tsx"),
    "utf-8",
  );

  it("imports and mounts BunkPinReleaseGateBanner for hostel pre-arrival PIN gate (HSL-058)", () => {
    expect(source).toContain('import BunkPinReleaseGateBanner from "../components/booking/BunkPinReleaseGateBanner"');
    expect(source).toContain("<BunkPinReleaseGateBanner");
    expect(source).toContain("booking.bunkPinReleaseGateEnabled");
  });

  it("imports and mounts ExpressMobileCheckoutCard for departure-day express checkout (HTL-068)", () => {
    expect(source).toContain('import ExpressMobileCheckoutCard, { type ExpressCheckoutLineItem } from "../components/booking/ExpressMobileCheckoutCard"');
    expect(source).toContain("<ExpressMobileCheckoutCard");
    expect(source).toContain("booking.expressCheckoutEnabled");
  });
});
