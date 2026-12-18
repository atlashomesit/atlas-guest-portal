export interface ShortlistShareOverrides {
  city?: string | null;
  category?: string | null;
  selectedAmenity?: string | null;
  minPrice?: string | null;
  maxPrice?: string | null;
  sort?: string | null;
  freeCancellation?: boolean;
  mealPlan?: string | null;
  topHost?: boolean;
  selfCheckIn?: boolean;
  minBedrooms?: number | null;
  minBeds?: number | null;
  minBathrooms?: number | null;
  minRating?: number | null;
  instantBook?: boolean;
  eventsAllowed?: boolean;
  smokingAllowed?: boolean;
  workation?: boolean;
  couplesWelcome?: boolean;
  localIdAccepted?: boolean;
  paymentTiming?: string | null;
  theme?: string | null;
  gstInvoiceAssured?: boolean;
  ecoCertified?: boolean;
  dealsOnly?: boolean;
  priceDisplay?: 'per_night' | 'total';
  mapBounds?: { swLat: number; swLng: number; neLat: number; neLng: number } | null;
}

const PASSTHROUGH_PARAMS = [
  'checkIn',
  'checkOut',
  'guests',
  'adults',
  'children',
  'infants',
  'pets',
  'flexDays',
  'flexLength',
  'flexMonths',
  'nearLat',
  'nearLng',
  'nearLabel',
  'radiusKm',
  'languages',
  'safety',
  'polygon',
  'tenant',
  'brand',
] as const;

/**
 * MKT-141: Serializes every active marketplace search criterion (dates, guests, city,
 * price band, category, amenities, policies, map bounds, sort, display mode) into a clean
 * shareable URL so recipients hydrate the exact same shortlist with zero lost state.
 */
export function buildShortlistShareUrl(
  origin: string,
  pathname: string,
  currentParams: URLSearchParams,
  overrides: ShortlistShareOverrides,
): string {
  const p = new URLSearchParams();

  const city =
    overrides.city?.trim() ||
    currentParams.get('city')?.trim() ||
    currentParams.get('destination')?.trim() ||
    '';
  if (city) p.set('city', city);

  for (const key of PASSTHROUGH_PARAMS) {
    const val = currentParams.get(key)?.trim();
    if (val) p.set(key, val);
  }

  if (overrides.category && overrides.category !== 'all') p.set('category', overrides.category);
  if (overrides.selectedAmenity?.trim()) {
    p.set('amenities', overrides.selectedAmenity.trim());
  }
  if (overrides.minPrice?.trim()) p.set('minPrice', overrides.minPrice.trim());
  if (overrides.maxPrice?.trim()) p.set('maxPrice', overrides.maxPrice.trim());
  if (overrides.sort && overrides.sort !== 'recommended') p.set('sort', overrides.sort);
  if (overrides.freeCancellation) p.set('freeCancellation', 'true');
  if (overrides.mealPlan) p.set('mealPlan', overrides.mealPlan);
  if (overrides.topHost) p.set('topHost', 'true');
  if (overrides.selfCheckIn) p.set('selfCheckIn', 'true');
  if (overrides.minBedrooms != null && overrides.minBedrooms > 0) p.set('minBedrooms', String(overrides.minBedrooms));
  if (overrides.minBeds != null && overrides.minBeds > 0) p.set('minBeds', String(overrides.minBeds));
  if (overrides.minBathrooms != null && overrides.minBathrooms > 0) p.set('minBathrooms', String(overrides.minBathrooms));
  if (overrides.minRating != null) p.set('minRating', String(overrides.minRating));
  if (overrides.instantBook) p.set('instantBook', 'true');
  if (overrides.eventsAllowed) p.set('eventsAllowed', 'true');
  if (overrides.smokingAllowed) p.set('smokingAllowed', 'true');
  if (overrides.workation) p.set('workation', 'true');
  if (overrides.couplesWelcome) p.set('couplesWelcome', 'true');
  if (overrides.localIdAccepted) p.set('localIdAccepted', 'true');
  if (overrides.paymentTiming) p.set('paymentTiming', overrides.paymentTiming);
  if (overrides.theme) p.set('theme', overrides.theme);
  if (overrides.gstInvoiceAssured) p.set('gstInvoiceAssured', 'true');
  if (overrides.ecoCertified) p.set('ecoCertified', 'true');
  if (overrides.dealsOnly) p.set('dealsOnly', 'true');
  if (overrides.priceDisplay === 'total') p.set('priceDisplay', 'total');
  if (overrides.mapBounds) {
    p.set('swLat', String(overrides.mapBounds.swLat));
    p.set('swLng', String(overrides.mapBounds.swLng));
    p.set('neLat', String(overrides.mapBounds.neLat));
    p.set('neLng', String(overrides.mapBounds.neLng));
  }

  const base = `${origin.replace(/\/$/, '')}${pathname.startsWith('/') ? pathname : `/${pathname}`}`;
  const qs = p.toString();
  return qs ? `${base}?${qs}` : base;
}

export function buildShortlistWhatsAppUrl(
  shareUrl: string,
  summaryPrefix: string,
  details?: {
    city?: string | null;
    checkIn?: string | null;
    checkOut?: string | null;
    guests?: number | null;
  },
): string {
  const parts: string[] = [summaryPrefix];
  if (details?.city?.trim()) parts.push(details.city.trim());
  if (details?.checkIn && details?.checkOut) parts.push(`${details.checkIn} to ${details.checkOut}`);
  if (details?.guests != null && details.guests > 0) {
    parts.push(`${details.guests} ${details.guests === 1 ? 'guest' : 'guests'}`);
  }
  const message = `${parts.join(' · ')} — ${shareUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}
