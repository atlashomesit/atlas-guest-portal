import { describe, expect, it } from "vitest";
import { parseNaturalLanguageTripSearch, parsedTripToQueryParams } from "./naturalLanguageSearch";

describe("naturalLanguageSearch MKT-119", () => {
  it("parses Goa villa weekend with guests and pet-friendly", () => {
    const p = parseNaturalLanguageTripSearch(
      "pet-friendly pool villa in Goa for 6 guests this weekend",
    );
    expect(p.city).toBe("Goa");
    expect(p.guests).toBe(6);
    expect(p.petFriendly).toBe(true);
    expect(p.category).toBe("villa");
    expect(p.weekend).toBe(true);
    expect(p.amenities).toContain("pool");
    const params = parsedTripToQueryParams(p);
    expect(params.get("city")).toBe("Goa");
    expect(params.get("category")).toBe("villas");
    expect(params.get("amenities")).toBe("pool,pet-friendly");
    expect(params.get("guests")).toBe("6");
  });

  it("keeps North Goa apart from Goa and ignores city names inside words", () => {
    expect(parseNaturalLanguageTripSearch("villa in North Goa").city).toBe("North Goa");
    expect(parseNaturalLanguageTripSearch("a goat farm homestay").city).toBeUndefined();
  });

  it("reads people and relative dates", () => {
    const today = new Date(2026, 11, 11); // Friday
    const dates = (text: string) => {
      const q = parsedTripToQueryParams(parseNaturalLanguageTripSearch(text), today);
      return [q.get("checkIn"), q.get("checkOut"), q.get("guests")];
    };
    expect(dates("Munnar tonight for 2 people")).toEqual(["2026-12-11", "2026-12-12", "2" ]);
    expect(dates("Ooty tomorrow")).toEqual(["2026-12-12", "2026-12-13", null]);
    expect(dates("Pune next weekend for 4 adults")).toEqual(["2026-12-19", "2026-12-20", "4"]);
  });
});
