import { describe, expect, it } from "vitest";
import { GUEST_LINK_DESCRIPTION, GUEST_LINK_TITLE, isGuestLinkPath } from "./guestLinkPreview";

describe("guest link preview", () => {
  it.each(["/booking/228637", "/booking/1/deposit", "/check-in/AT-1", "/pre-arrival", "/your-booking/abc", "/pay/abc"])(
    "%s is a guest link",
    (path) => expect(isGuestLinkPath(path)).toBe(true),
  );

  it.each(["/", "/homes/12", "/homestays-in-goa", "/booking"])("%s is not", (path) =>
    expect(isGuestLinkPath(path)).toBe(false),
  );

  it("names no marketplace and no Atlas", () => {
    expect(`${GUEST_LINK_TITLE} ${GUEST_LINK_DESCRIPTION}`).not.toMatch(/atlas|direct|book with|browse/i);
  });
});
