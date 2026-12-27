import { describe, expect, it } from "vitest";
import {
  buildGoogleMapsDirectionsHref,
  buildGoogleMapsHref,
  resolveGoogleMapsLink,
} from "../mapsUrl";
import { buildStayGuideHtml, type StayGuidePrintArgs } from "../../components/booking/StayGuidePrint";

describe("buildGoogleMapsHref (TASK-10300076)", () => {
  it("prefers host-configured https googleMapsUrl over coordinates and address", () => {
    expect(
      buildGoogleMapsHref({
        googleMapsUrl: "  https://maps.app.goo.gl/DestinyLeisurePin123  ",
        latitude: 17.4421,
        longitude: 78.3822,
        propertyName: "Destiny Leisure Villa",
        propertyAddress: "Survey No. 364, Financial District, Hyderabad",
      }),
    ).toBe("https://maps.app.goo.gl/DestinyLeisurePin123");
  });

  it("allows http googleMapsUrl when valid", () => {
    expect(
      buildGoogleMapsHref({
        googleMapsUrl: "http://maps.google.com/?q=17.4421,78.3822",
      }),
    ).toBe("http://maps.google.com/?q=17.4421,78.3822");
  });

  it("rejects unsafe javascript: or malformed URLs and falls back to exact GPS pin", () => {
    expect(
      buildGoogleMapsHref({
        googleMapsUrl: "javascript:alert(document.cookie)",
        latitude: 17.4421,
        longitude: 78.3822,
        propertyName: "Destiny Leisure Villa",
        propertyAddress: "Survey No. 364, Hyderabad",
      }),
    ).toBe("https://www.google.com/maps/search/?api=1&query=17.4421,78.3822");

    expect(
      buildGoogleMapsHref({
        googleMapsUrl: "data:text/html,<script>alert(1)</script>",
        propertyName: "Destiny Leisure",
        propertyAddress: "Road No 12, Banjara Hills",
      }),
    ).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("Destiny Leisure, Road No 12, Banjara Hills")}`,
    );
  });

  it("uses exact GPS pin coordinates over raw Survey No. address when googleMapsUrl is absent", () => {
    expect(
      buildGoogleMapsHref({
        googleMapsUrl: null,
        latitude: 17.4421,
        longitude: 78.3822,
        propertyName: "Destiny Leisure",
        propertyAddress: "Survey No. 364, Gachibowli, Hyderabad",
      }),
    ).toBe("https://www.google.com/maps/search/?api=1&query=17.4421,78.3822");
  });

  it("ignores (0, 0) and out-of-range or non-finite coordinates and falls back to name + address", () => {
    expect(
      buildGoogleMapsHref({
        latitude: 0,
        longitude: 0,
        propertyName: "Destiny Leisure",
        propertyAddress: "Survey No. 364, Hyderabad",
      }),
    ).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("Destiny Leisure, Survey No. 364, Hyderabad")}`,
    );

    expect(
      buildGoogleMapsHref({
        latitude: 95,
        longitude: 78.3822,
        propertyAddress: "12 Lake View Road",
      }),
    ).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("12 Lake View Road")}`);

    expect(
      buildGoogleMapsHref({
        latitude: Number.NaN,
        longitude: 78.3822,
        propertyName: "Hilltop Villa",
      }),
    ).toBe(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("Hilltop Villa")}`);
  });

  it("does not duplicate propertyName when propertyAddress already contains it (case-insensitive)", () => {
    expect(
      buildGoogleMapsHref({
        propertyName: "Destiny Leisure",
        propertyAddress: "destiny leisure, Road 4, Hyderabad",
      }),
    ).toBe(
      `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("destiny leisure, Road 4, Hyderabad")}`,
    );
  });

  it("returns null when no URL, coordinates, name, or address are present", () => {
    expect(buildGoogleMapsHref({})).toBeNull();
    expect(
      buildGoogleMapsHref({
        googleMapsUrl: "   ",
        latitude: null,
        longitude: null,
        propertyName: "  ",
        propertyAddress: "",
      }),
    ).toBeNull();
  });

  it("StayGuidePrint uses pin-first href and HTML-escapes special characters", () => {
    const base: StayGuidePrintArgs = {
      bookingId: 272836,
      propertyName: "Destiny Leisure",
      checkinDate: "2026-12-28",
      checkoutDate: "2026-12-30",
      nights: 2,
      propertyAddress: "",
      propertyPhone: "+919999999999",
      brandName: "Destiny Leisure",
      googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=17.4421,78.3822&utm="test"',
    };

    const html = buildStayGuideHtml(base);
    expect(html).toContain(
      'href="https://www.google.com/maps/search/?api=1&amp;query=17.4421,78.3822&amp;utm=&quot;test&quot;"',
    );
    expect(html).toContain("Open in Google Maps");

    const coordHtml = buildStayGuideHtml({
      ...base,
      googleMapsUrl: null,
      propertyAddress: "Survey No. 364, Hyderabad",
      propertyLatitude: 17.4421,
      propertyLongitude: 78.3822,
    });
    expect(coordHtml).toContain('href="https://www.google.com/maps/search/?api=1&amp;query=17.4421,78.3822"');
    expect(coordHtml).not.toContain("Survey%20No.");
  });

  describe("resolveGoogleMapsLink precision ('pin' vs 'approx') & buildGoogleMapsDirectionsHref (TASK-10300081)", () => {
    it("returns precision='pin' for safe googleMapsUrl or valid GPS coordinates", () => {
      expect(
        resolveGoogleMapsLink({
          googleMapsUrl: "https://maps.app.goo.gl/ExactHostPin",
          propertyName: "Destiny Leisure",
          propertyAddress: "Survey No. 364, Hyderabad",
        }),
      ).toEqual({
        href: "https://maps.app.goo.gl/ExactHostPin",
        precision: "pin",
      });

      expect(
        resolveGoogleMapsLink({
          latitude: 17.4421,
          longitude: 78.3822,
          propertyName: "Destiny Leisure",
          propertyAddress: "Survey No. 364, Hyderabad",
        }),
      ).toEqual({
        href: "https://www.google.com/maps/search/?api=1&query=17.4421,78.3822",
        precision: "pin",
      });
    });

    it("returns precision='approx' when falling back to propertyName/propertyAddress text search or null", () => {
      expect(
        resolveGoogleMapsLink({
          googleMapsUrl: "javascript:alert(1)",
          latitude: 0,
          longitude: 0,
          propertyName: "Destiny Leisure",
          propertyAddress: "Survey No. 364, Hyderabad",
        }),
      ).toEqual({
        href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("Destiny Leisure, Survey No. 364, Hyderabad")}`,
        precision: "approx",
      });

      expect(resolveGoogleMapsLink({})).toEqual({
        href: null,
        precision: "approx",
      });
    });

    it("buildGoogleMapsDirectionsHref prefers safe mapsUrl -> GPS directions -> centered place search", () => {
      expect(
        buildGoogleMapsDirectionsHref({
          googleMapsUrl: "https://maps.app.goo.gl/Pin123",
          latitude: 17.44,
          longitude: 78.38,
          placeName: "Cafe",
        }),
      ).toBe("https://maps.app.goo.gl/Pin123");

      expect(
        buildGoogleMapsDirectionsHref({
          googleMapsUrl: "javascript:alert(1)",
          latitude: 17.44,
          longitude: 78.38,
          placeName: "Cafe",
        }),
      ).toBe("https://www.google.com/maps/dir/?api=1&destination=17.44,78.38");

      expect(
        buildGoogleMapsDirectionsHref({
          placeName: "Bawarchi",
          fallbackLatitude: 17.442,
          fallbackLongitude: 78.382,
        }),
      ).toBe("https://www.google.com/maps/search/?api=1&query=Bawarchi&center=17.442,78.382");

      expect(buildGoogleMapsDirectionsHref({ placeName: "Bawarchi" })).toBe(
        "https://www.google.com/maps/search/?api=1&query=Bawarchi",
      );
      expect(buildGoogleMapsDirectionsHref({})).toBeNull();
    });
  });
});
