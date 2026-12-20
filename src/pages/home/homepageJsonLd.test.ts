import { describe, expect, it } from "vitest";
import { buildHomepageJsonLd, mapPropertiesToJsonLdListings } from "./homepageJsonLd";

describe("buildHomepageJsonLd (TASK-5200 / GEO AI-Search)", () => {
  const base = {
    schemaBrandName: "Hillside Homestay",
    canonicalUrl: "https://hillside.example.com/",
    contactEmail: "hello@hillside.example.com",
    hideAtlasBranding: false,
    faqHighlights: [{ question: "Check-in?", answer: "From 2 PM." }],
  };

  it("omits makesOffer, priceRange, and hardcoded address when no listings or address provided", () => {
    const blocks = buildHomepageJsonLd(base);
    const lodging = blocks.find((b) => Array.isArray(b["@type"])) as Record<string, unknown>;

    expect(lodging).toBeDefined();
    expect(lodging["@type"]).toEqual(["LodgingBusiness", "BedAndBreakfast"]);
    expect(lodging.address).toBeUndefined();
    expect(lodging.makesOffer).toBeUndefined();
    expect(lodging.priceRange).toBeUndefined();
    expect(lodging.hasOfferCatalog).toBeUndefined();
  });

  it("includes listing-provided address only when present", () => {
    const blocks = buildHomepageJsonLd({
      ...base,
      listingAddress: " 12 Pine Ridge Road, Coorg ",
    });
    const lodging = blocks.find((b) => Array.isArray(b["@type"])) as Record<string, unknown>;
    const address = lodging.address as Record<string, unknown>;

    expect(address).toEqual({
      "@type": "PostalAddress",
      streetAddress: "12 Pine Ridge Road, Coorg",
      addressCountry: "IN",
    });
  });

  it("emits LodgingBusiness + ReserveAction on white-label tenants with zero Atlas leaks", () => {
    const blocks = buildHomepageJsonLd({
      ...base,
      hideAtlasBranding: true,
      postalAddress: {
        streetAddress: "42 Lakeview Lane",
        addressLocality: "Ooty",
        addressRegion: "Tamil Nadu",
        postalCode: "643001",
      },
      telephone: "+91-9000000000",
      listings: [
        {
          id: 10,
          name: "Valley View Suite",
          roomType: "1BHK Suite",
          priceInr: 2800,
          amenities: ["Wi-Fi", "Parking"],
          url: "https://hillside.example.com/property_details/10",
        },
        {
          id: 11,
          name: "Garden Villa",
          roomType: "2BHK Villa",
          priceInr: 4500,
          amenities: ["Wi-Fi", "Kitchen"],
          url: "https://hillside.example.com/property_details/11",
        },
      ],
    });

    expect(blocks).toHaveLength(3);
    const lodging = blocks.find((b) => Array.isArray(b["@type"])) as Record<string, unknown>;
    expect(lodging).toBeDefined();
    expect(lodging["@type"]).toEqual(["LodgingBusiness", "BedAndBreakfast"]);
    expect(lodging.slogan).toBeUndefined();
    expect(lodging.priceRange).toBe("₹2,800 - ₹4,500");
    expect(lodging.telephone).toBe("+91-9000000000");
    expect(lodging.address).toEqual({
      "@type": "PostalAddress",
      streetAddress: "42 Lakeview Lane",
      addressLocality: "Ooty",
      addressRegion: "Tamil Nadu",
      postalCode: "643001",
      addressCountry: "IN",
    });

    const amenities = lodging.amenityFeature as Array<{ name: string; value: boolean }>;
    expect(amenities.map((a) => a.name)).toEqual(["Wi-Fi", "Parking", "Kitchen"]);

    const catalog = lodging.hasOfferCatalog as {
      "@type": string;
      itemListElement: Array<Record<string, unknown>>;
    };
    expect(catalog["@type"]).toBe("OfferCatalog");
    expect(catalog.itemListElement).toHaveLength(2);
    expect(catalog.itemListElement[0]).toMatchObject({
      "@type": "Offer",
      name: "Valley View Suite",
      price: 2800,
      priceCurrency: "INR",
      url: "https://hillside.example.com/property_details/10",
    });

    const action = lodging.potentialAction as Record<string, unknown>;
    expect(action["@type"]).toBe("ReserveAction");
    expect((action.target as Record<string, unknown>).urlTemplate).toBe(
      "https://hillside.example.com/search",
    );

    expect(JSON.stringify(blocks)).not.toContain("atlashomeskphb");
  });

  it("maps live property objects via mapPropertiesToJsonLdListings", () => {
    const mapped = mapPropertiesToJsonLdListings(
      [
        {
          id: 5,
          property_name: "Cedar Loft",
          property_type: "Studio",
          baseNightlyRate: 3200,
          property_amenities: [{ amenities_icon: "AC" }, "Wi-Fi"],
        },
      ],
      "https://cedar.example.com/",
    );
    expect(mapped).toEqual([
      {
        id: 5,
        name: "Cedar Loft",
        description: null,
        roomType: "Studio",
        priceInr: 3200,
        amenities: ["AC", "Wi-Fi"],
        url: "https://cedar.example.com/property_details/5",
      },
    ]);
  });
});
