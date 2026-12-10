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
});