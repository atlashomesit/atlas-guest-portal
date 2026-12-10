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

/** True when the text asks for more than a place, so the plain destination search would lose it. */
export function isTripDescription(parsed: ParsedTripSearch): boolean {
  return Boolean(
    parsed.guests || parsed.petFriendly || parsed.category || parsed.weekend || parsed.amenities.length,
  );
}

const CATEGORY_PARAM: Record<string, string> = {
  villa: "villas",
  hostel: "hostels",
  hotel: "hotels",
  homestay: "homestays",
};

/** Params the marketplace homepage already filters on. */
export function parsedTripToQueryParams(parsed: ParsedTripSearch, today: Date = new Date()): URLSearchParams {
  const params = new URLSearchParams();
  params.set("nl", parsed.raw);
  if (parsed.city) params.set("city", parsed.city);
  if (parsed.guests) params.set("guests", String(parsed.guests));
  if (parsed.category) params.set("category", CATEGORY_PARAM[parsed.category]);
  // The homepage's filter pills, comma-joined.
  const pills = parsed.amenities.map((a) => (a === "wifi" ? "wi-fi" : a));
  if (parsed.petFriendly) pills.push("pet-friendly");
  if (pills.length) params.set("amenities", pills.join(","));
  if (parsed.weekend) {
    const saturday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ((6 - today.getDay() + 7) % 7));
    const sunday = new Date(saturday.getFullYear(), saturday.getMonth(), saturday.getDate() + 1);
    params.set("checkIn", toIso(saturday));
    params.set("checkOut", toIso(sunday));
  }
  return params;
}

function toIso(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
