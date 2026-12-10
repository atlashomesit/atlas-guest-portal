export type ParsedTripSearch = {
  city?: string;
  guests?: number;
  petFriendly?: boolean;
  category?: "villa" | "hostel" | "hotel" | "homestay";
  amenities: string[];
  weekend?: boolean;
  raw: string;
};

const CITY_ALIASES: Record<string, string> = {
  goa: "Goa",
  northgoa: "North Goa",
  southgoa: "South Goa",
  hyderabad: "Hyderabad",
  bangalore: "Bangalore",
  bengaluru: "Bangalore",
  coorg: "Coorg",
  udaipur: "Udaipur",
  jaipur: "Jaipur",
  manali: "Manali",
  shimla: "Shimla",
};

export function parseNaturalLanguageTripSearch(input: string): ParsedTripSearch {
  const raw = input.trim();
  const lower = raw.toLowerCase();
  const result: ParsedTripSearch = { raw, amenities: [] };

  for (const [key, city] of Object.entries(CITY_ALIASES)) {
    if (lower.includes(key)) {
      result.city = city;
      break;
    }
  }

  const guestMatch = lower.match(/(?:for\s+)?(\d{1,2})\s+guests?/);
  if (guestMatch) result.guests = Number(guestMatch[1]);

  if (/\bpet[- ]?friendly\b/.test(lower) || /\bwith\s+(a\s+)?pet\b/.test(lower)) {
    result.petFriendly = true;
  }
  if (/\bpool\b/.test(lower)) result.amenities.push("pool");
  if (/\bwifi\b|\bwi-fi\b/.test(lower)) result.amenities.push("wifi");
  if (/\bac\b|air[- ]?condition/.test(lower)) result.amenities.push("ac");

  if (/\bvilla\b/.test(lower)) result.category = "villa";
  else if (/\bhostel\b/.test(lower)) result.category = "hostel";
  else if (/\bhotel\b/.test(lower)) result.category = "hotel";
  else if (/\bhomestay\b|\bhome\s*stay\b/.test(lower)) result.category = "homestay";

  if (/\bthis weekend\b|\bweekend\b/.test(lower)) result.weekend = true;

  return result;
}

export function parsedTripToQueryParams(parsed: ParsedTripSearch): URLSearchParams {
  const params = new URLSearchParams();
  if (parsed.city) params.set("location", parsed.city);
  if (parsed.guests) params.set("guests", String(parsed.guests));
  if (parsed.petFriendly) params.set("pets", "1");
  if (parsed.category) params.set("type", parsed.category);
  if (parsed.amenities.length) params.set("amenities", parsed.amenities.join(","));
  if (parsed.weekend) params.set("weekend", "1");
  if (parsed.raw) params.set("q", parsed.raw);
  return params;
}