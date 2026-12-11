export type ParsedTripSearch = {
  city?: string;
  guests?: number;
  petFriendly?: boolean;
  category?: "villa" | "hostel" | "hotel" | "homestay";
  amenities: string[];
  weekend?: boolean;
  nextWeekend?: boolean;
  stayInDays?: number;
  raw: string;
};

// Longer names first: "north goa" also contains "goa".
const CITY_ALIASES: Record<string, string> = {
  "north goa": "North Goa",
  "south goa": "South Goa",
  goa: "Goa",
  mumbai: "Mumbai",
  delhi: "Delhi",
  pune: "Pune",
  chennai: "Chennai",
  mysore: "Mysore",
  mysuru: "Mysore",
  ooty: "Ooty",
  munnar: "Munnar",
  rishikesh: "Rishikesh",
  lonavala: "Lonavala",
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
    if (new RegExp(`\\b${key}\\b`).test(lower)) {
      result.city = city;
      break;
    }
  }

  const guestMatch = lower.match(/(?:for\s+)?(\d{1,2})\s+(?:guests?|people|persons?|adults?)\b/);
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

  if (/\bweekend\b/.test(lower)) result.weekend = true;
  if (/\bnext weekend\b/.test(lower)) result.nextWeekend = true;
  if (/\btonight\b|\btoday\b/.test(lower)) result.stayInDays = 0;
  else if (/\btomorrow\b/.test(lower)) result.stayInDays = 1;

  return result;
}

/** True when the text asks for more than a place, so the plain destination search would lose it. */
export function isTripDescription(parsed: ParsedTripSearch): boolean {
  return Boolean(
    parsed.guests || parsed.petFriendly || parsed.category || parsed.weekend || parsed.stayInDays !== undefined || parsed.amenities.length,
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
  if (parsed.stayInDays !== undefined) {
    const from = new Date(today.getFullYear(), today.getMonth(), today.getDate() + parsed.stayInDays);
    params.set("checkIn", toIso(from));
    params.set("checkOut", toIso(new Date(from.getFullYear(), from.getMonth(), from.getDate() + 1)));
  } else if (parsed.weekend) {
    const saturday = new Date(today.getFullYear(), today.getMonth(), today.getDate() + ((6 - today.getDay() + 7) % 7) + (parsed.nextWeekend ? 7 : 0));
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
