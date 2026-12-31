import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { addDays, format } from 'date-fns';
import { Check, Lock, ShieldCheck } from 'lucide-react';
import { getApiBaseUrl } from '@/runtime-config';
import { embedSurfaceHeaders } from '@/tenant/embedSurface';
import { buildApiUrl, getApiHeaders, getOrderRequestHeaders } from '@/api/client';
import { fetchGuestPriceBreakdown, netChargeableRoomFare, type GuestPriceBreakdown } from '@/api/pricingClient';
import { getIstCalendarDate, toCalendarISO } from '@/utils/date';
import { calculateNights, formatNightCount } from '@/utils/dateHelpers';
import { formatCurrency } from '@/utils/formatting';
import { razorpayOrderAmountInrToPaise } from '@/utils/razorpayOrderAmount';
import CancellationMilestoneTimeline from '@/components/booking/CancellationMilestoneTimeline';
import { isRazorpayDomainOrBusinessFailure, mapRazorpayFailureCode } from '@/utils/razorpayGuestErrors';
import { observeElementResize } from '@/utils/safeResizeObserver';
import {
  failureDetailsFromRazorpayEvent,
  reportPaymentFailure,
  requestHostedPaymentFallback,
  type PaymentFailureDetails,
} from '@/api/paymentFailureClient';
import { createRazorpayWindowWatch, isRazorpayContainerVisible } from '@/utils/razorpayWindowWatch';
import { fetchListingCheckoutInfo, type ListingCheckoutInfo } from '@/api/checkoutInfoClient';
import { HouseRulesAcceptance } from '@/components/checkout/HouseRulesAcceptance';
import { PaymentFailedPanel } from '@/components/checkout/PaymentFailedPanel';
import { UpiPaymentPanel } from '@/components/checkout/UpiPaymentPanel';
import { parseUpiOrder, type UpiOrder } from '@/utils/upiCheckout';
import { reportUpiPaid } from '@/api/payment';
import { isMobileCheckoutUserAgent } from '@/utils/razorpayCheckoutOptions';
import { buildHostFailureContact } from '@/utils/hostPaymentFailure';
import { isPricingNotConfiguredError } from '@/utils/pricingNotConfigured';
import PoweredByAtlasLink from '@/components/PoweredByAtlasLink';
import { useTranslation } from '@/hooks/useTranslation';
import { getCurrentOriginHost } from '@/lib/originHost';
import { guestErrorText, serverReason } from '@/utils/serverReason';

// ── Types ───────────────────────────────────────────────────────────────────

type EmbedListingSummary = {
  id: number;
  name: string;
  propertyId: number;
  propertyName: string | null;
  maxGuests: number;
  effectiveMaxGuests?: number;
  roomCapacity?: number;
  isDorm?: boolean;
  maxAdults?: number | null;
  maxChildren?: number | null;
  infantsCountTowardGuestLimit?: boolean;
  accommodationType?: string | null;
  quantity?: number | null;
  baseNightlyRate: number | null;
  coverPhotoUrl: string | null;
  checkInTime: string | null;
  checkOutTime: string | null;
  timezoneId: string | null;
  securityDepositAmount: number | null;
  cancellationTier?: string | null;
  cancellationWindowHours?: number | null;
};

export type EmbedPartySelection = {
  adults: number;
  children: number;
  infants: number;
  childAges?: number[];
};

type EmbedConfig = {
  tenantId: number;
  tenantSlug: string;
  tenantName: string;
  logoUrl?: string | null;
  brandColor?: string | null;
  tagline?: string | null;
  isLiveEligible: boolean;
  // TASK-101487: no websiteState/blocker. The public config is [AllowAnonymous] and deliberately
  // never sends subscription diagnostics (PublicEmbedConfigNoBillingLeakTests); only the boolean
  // eligibility crosses this boundary.
  publishedListingsCount: number;
  listings: EmbedListingSummary[];
};

type Step = 'select' | 'dates' | 'details' | 'confirmed';

type BookingResult = {
  bookingId: number;
  bookingToken: string | null;
  /** PAY-097: the payment is held, not taken, until the host approves. */
  awaitingApproval?: boolean;
};

// ── Helpers ─────────────────────────────────────────────────────────────────

function parseHexChannels(hex: string): [number, number, number] | null {
  const match = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!match) return null;
  const full = match[1].length === 3 ? match[1].split('').map((c) => `${c}${c}`).join('') : match[1];
  return [
    Number.parseInt(full.slice(0, 2), 16),
    Number.parseInt(full.slice(2, 4), 16),
    Number.parseInt(full.slice(4, 6), 16),
  ];
}

function luminanceFromRgb(r: number, g: number, b: number): number {
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const [lr, lg, lb] = [r, g, b].map(toLinear);
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

function contrastRatio(l1: number, l2: number): number {
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

const CTA_DARK = '#111827';
const CTA_DARK_LUM = luminanceFromRgb(0x11, 0x18, 0x27); // 0.00918
const CTA_WHITE_LUM = 1.0;

// eslint-disable-next-line react-refresh/only-export-components -- co-located contrast helper
export function readableCtaText(background: string): string {
  const channels = parseHexChannels(background);
  if (!channels) return 'var(--text-on-cta, #ffffff)';
  const lum = luminanceFromRgb(channels[0], channels[1], channels[2]);
  const contrastWhite = contrastRatio(lum, CTA_WHITE_LUM);
  const contrastDark = contrastRatio(lum, CTA_DARK_LUM);
  // Pick the higher-contrast option; threshold alone leaves a dead band where neither reaches 4.5.
  return contrastWhite >= contrastDark ? '#ffffff' : CTA_DARK;
}

// TASK-10170: dead band L in (0.18333,0.21631) where neither #fff nor #111827 reaches 4.5:1.
// The CTA background itself must be nudged out of the band. We blend the original brand
// toward black (for white text) or toward white (for dark text) in 1% steps and return the
// first hex that clears 4.5 with its optimal text colour. The step granularity keeps the
// shift minimal and hue largely intact.
// eslint-disable-next-line react-refresh/only-export-components -- co-located contrast helper
export function clampedBrandColor(background: string): string {
  const channels = parseHexChannels(background);
  if (!channels) return background;
  const [r, g, b] = channels;
  const lum = luminanceFromRgb(r, g, b);
  const cw = contrastRatio(lum, CTA_WHITE_LUM);
  const cd = contrastRatio(lum, CTA_DARK_LUM);
  if (cw >= 4.5 || cd >= 4.5) return background;

  // Search both directions; prefer the smallest t that reaches 4.5.
  const blend = (t: number, target: 'black' | 'white'): [number, number, number] => {
    if (target === 'black') {
      return [Math.round(r * (1 - t)), Math.round(g * (1 - t)), Math.round(b * (1 - t))];
    }
    return [Math.round(r + (255 - r) * t), Math.round(g + (255 - g) * t), Math.round(b + (255 - b) * t)];
  };

  for (let step = 1; step <= 100; step++) {
    const t = step / 100;
    for (const target of ['black', 'white'] as const) {
      const [nr, ng, nb] = blend(t, target);
      const nlum = luminanceFromRgb(nr, ng, nb);
      const nWhite = contrastRatio(nlum, CTA_WHITE_LUM);
      const nDark = contrastRatio(nlum, CTA_DARK_LUM);
      if (nWhite >= 4.5 || nDark >= 4.5) {
        const hex = `#${nr.toString(16).padStart(2, '0')}${ng.toString(16).padStart(2, '0')}${nb.toString(16).padStart(2, '0')}`;
        return hex;
      }
    }
  }
  return background;
}

// eslint-disable-next-line react-refresh/only-export-components -- co-located contrast helper
export function ctaStyle(background: string): { background: string; color: string } {
  const bg = clampedBrandColor(background);
  return { background: bg, color: readableCtaText(bg) };
}

// TASK-10178 part 1: on select -> dates -> details -> confirmed, the previous step unmounts
// (including the button just activated), focus falls to <body>, and nothing is announced --
// the file's only live region (the pre-config loading state) is long gone by then. Rather than
// threading a focus ref through four separately-defined sub-components, a single persistent
// (never unmounted) status region reports each transition in words; only its TEXT changes,
// which is the reliable way to get assistive tech to actually announce it.
function stepAnnouncementText(step: Step, listingCount: number): string {
  switch (step) {
    case 'select': return listingCount > 1 ? 'Choose a stay' : 'Loading stay details';
    case 'dates': return 'Choose your dates and number of guests';
    case 'details': return 'Enter your details to complete the booking';
    case 'confirmed': return 'Booking confirmed';
    default: return '';
  }
}

function normalizeConfig(raw: Record<string, unknown>): EmbedConfig {
  const g = (camel: string, pascal: string) => raw[camel] ?? raw[pascal];
  const listingsRaw = (g('listings', 'Listings') ?? []) as Record<string, unknown>[];
  return {
    tenantId: Number(g('tenantId', 'TenantId')),
    tenantSlug: String(g('tenantSlug', 'TenantSlug') ?? ''),
    tenantName: String(g('tenantName', 'TenantName') ?? ''),
    logoUrl: (g('logoUrl', 'LogoUrl') as string) ?? null,
    brandColor: (g('brandColor', 'BrandColor') as string) ?? null,
    tagline: (g('tagline', 'Tagline') as string) ?? null,
    isLiveEligible: Boolean(g('isLiveEligible', 'IsLiveEligible')),
    publishedListingsCount: Number(g('publishedListingsCount', 'PublishedListingsCount') ?? 0),
    listings: listingsRaw.map((r) => {
      const accommodationType = ((r.accommodationType ?? r.AccommodationType) as string | null) ?? null;
      const rawQuantity = r.quantity ?? r.Quantity;
      const quantity = rawQuantity != null && Number.isFinite(Number(rawQuantity)) ? Number(rawQuantity) : null;
      const serverIsDorm = r.isDorm ?? r.IsDorm;
      const acctLower = (accommodationType ?? '').trim().toLowerCase();
      const isDorm =
        typeof serverIsDorm === 'boolean'
          ? serverIsDorm
          : acctLower === 'hosteldorm' || (acctLower === 'hostel' && (quantity ?? 0) > 1);
      const rawCanonicalMax = r.effectiveMaxGuests ?? r.EffectiveMaxGuests ?? r.roomCapacity ?? r.RoomCapacity;
      const parsedCanonicalMax = rawCanonicalMax != null && Number.isFinite(Number(rawCanonicalMax)) && Number(rawCanonicalMax) > 0
        ? Math.floor(Number(rawCanonicalMax))
        : null;
      const rawMaxGuests = r.maxGuests ?? r.MaxGuests;
      const parsedMaxGuests = rawMaxGuests != null && Number.isFinite(Number(rawMaxGuests)) && Number(rawMaxGuests) > 0
        ? Math.floor(Number(rawMaxGuests))
        : 1;
      const effectiveMaxGuests =
        parsedCanonicalMax ?? (isDorm && quantity != null && quantity > parsedMaxGuests ? quantity : parsedMaxGuests);
      const rawMaxAdults = r.maxAdults ?? r.MaxAdults;
      const rawMaxChildren = r.maxChildren ?? r.MaxChildren;
      const rawInfantsCount = r.infantsCountTowardGuestLimit ?? r.InfantsCountTowardGuestLimit;
      return {
        id: Number(r.id ?? r.Id),
        name: String(r.name ?? r.Name ?? ''),
        propertyId: Number(r.propertyId ?? r.PropertyId),
        propertyName: (r.propertyName ?? r.PropertyName) as string | null,
        maxGuests: effectiveMaxGuests,
        effectiveMaxGuests,
        roomCapacity: effectiveMaxGuests,
        isDorm,
        maxAdults: rawMaxAdults != null && Number.isFinite(Number(rawMaxAdults)) ? Number(rawMaxAdults) : null,
        maxChildren: rawMaxChildren != null && Number.isFinite(Number(rawMaxChildren)) ? Number(rawMaxChildren) : null,
        infantsCountTowardGuestLimit: Boolean(rawInfantsCount),
        accommodationType,
        quantity,
        // TASK-10180 defect 2: the guard used to test only the camelCase key
        // (`r.baseNightlyRate != null`), so a PascalCase-only payload short-circuited to null even
        // though the assignment itself already fell back to `r.BaseNightlyRate` -- every sibling
        // field in this object checks both casings before deciding null vs a value; this one must too.
        baseNightlyRate: (r.baseNightlyRate ?? r.BaseNightlyRate) != null ? Number(r.baseNightlyRate ?? r.BaseNightlyRate) : null,
        coverPhotoUrl: (r.coverPhotoUrl ?? r.CoverPhotoUrl) as string | null,
        checkInTime: (r.checkInTime ?? r.CheckInTime) as string | null,
        checkOutTime: (r.checkOutTime ?? r.CheckOutTime) as string | null,
        timezoneId: (r.timezoneId ?? r.TimezoneId) as string | null,
        securityDepositAmount: r.securityDepositAmount != null || r.SecurityDepositAmount != null
          ? Number(r.securityDepositAmount ?? r.SecurityDepositAmount)
          : null,
        cancellationTier: (r.cancellationTier ?? r.CancellationTier) as string | null,
        cancellationWindowHours: r.cancellationWindowHours != null || r.cancellationWindowHours != null
          ? Number(r.cancellationWindowHours ?? r.CancellationWindowHours)
          : null,
      };
    }),
  };
}

// ── API helpers ─────────────────────────────────────────────────────────────

async function fetchAvailability(
  listingId: number,
  from: string,
  to: string,
): Promise<Map<string, string>> {
  const url = new URL(buildApiUrl(`/api/public/listings/${listingId}/availability-calendar`));
  url.searchParams.set('from', from);
  url.searchParams.set('to', to);
  const res = await fetch(url.toString(), { headers: getApiHeaders() });
  if (!res.ok) return new Map();
  const days = (await res.json()) as unknown;
  if (!Array.isArray(days)) return new Map();
  const map = new Map<string, string>();
  for (const d of days as Record<string, unknown>[]) {
    const date = String(d.date ?? d.Date ?? '').slice(0, 10);
    const status = String(d.status ?? d.Status ?? 'available');
    if (date) map.set(date, status);
  }
  return map;
}

// TASK-10168: same posture as UnitBookingWidget's dateStatusMap/blockedSet treatment (see
// src/components/availability/UnitBookingWidget.tsx:242-248) -- Blocked and Hold nights are
// never bookable; Turnover (same-day checkout/checkin) and Available are. A night with no
// entry in the map (never fetched, or the fetch failed) fails CLOSED: it is NOT available.
function isNightBookable(status: string | undefined): boolean {
  return status === 'Available' || status === 'Turnover';
}

// Every night from checkIn (inclusive) to checkOut (exclusive) must be individually bookable.
function isRangeBookable(map: Map<string, string>, checkIn: Date, checkOut: Date): boolean {
  for (let d = checkIn; d < checkOut; d = addDays(d, 1)) {
    if (!isNightBookable(map.get(format(d, 'yyyy-MM-dd')))) return false;
  }
  return true;
}

// ── Razorpay script loader ──────────────────────────────────────────────────

let razorpayPromise: Promise<boolean> | null = null;
function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if ((window as unknown as { Razorpay?: unknown }).Razorpay) return Promise.resolve(true);
  if (razorpayPromise) return razorpayPromise;
  razorpayPromise = new Promise<boolean>((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => { razorpayPromise = null; resolve(false); };
    document.head.appendChild(script);
  });
  return razorpayPromise;
}

// ── Sub-components ──────────────────────────────────────────────────────────

function ListingSelector({
  listings,
  onSelect,
}: {
  listings: EmbedListingSummary[];
  onSelect: (listing: EmbedListingSummary) => void;
}) {
  const { t } = useTranslation();
  return (
    <div data-testid="embed-listing-select">
      {/* TASK-10180 defect 3: the parent only ever mounts ListingSelector when
          config.listings.length > 1 (see the `step === 'select' && config.listings.length > 1`
          guard below), so a `listings.length === 1` branch here could never run. Removed rather
          than left as dead code overstating the state machine. */}
      <div className="mb-3 grid gap-2">
        {listings.map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => onSelect(l)}
            className="flex items-center gap-3 rounded-lg border border-border-subtle p-3 text-left transition-colors hover:border-border-default"
          >
            {l.coverPhotoUrl && (
              <img src={l.coverPhotoUrl} alt={l.name} className="h-12 w-12 flex-shrink-0 rounded-lg object-cover" />
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold">{l.name}</div>
              {l.propertyName && <div className="truncate text-xs text-text-secondary">{l.propertyName}</div>}
              <div className="mt-0.5 flex items-center gap-2 text-xs text-text-muted">
                {l.baseNightlyRate != null && <span>{formatCurrency(l.baseNightlyRate)}/night</span>}
                <span>{t('sweep.guestsMax', { maxGuests: l.maxGuests })}</span>
              </div>
            </div>
            <span className="text-lg text-text-muted">&#8250;</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export function DateGuestPicker({
  listing,
  onConfirm,
  brand,
}: {
  listing: EmbedListingSummary;
  onConfirm: (checkIn: Date, checkOut: Date, guests: number, party?: EmbedPartySelection) => void;
  brand: string;
}) {
  const { t } = useTranslation();
  const today = useMemo(() => getIstCalendarDate(), []);
  const maxDate = useMemo(() => addDays(today, 365), [today]);
  const [checkIn, setCheckIn] = useState<Date | null>(null);
  const [checkOut, setCheckOut] = useState<Date | null>(null);
  // TASK-10179 + R11-P35 Row 8: Fold dorm bed pools (max(maxGuests, quantity)), maxAdults,
  // maxChildren (0 = adults-only), and infantsCountTowardGuestLimit through the same capacity
  // bounds as UnitBookingWidget & ListingCapacity.ValidateParty.
  const acctLower = (listing.accommodationType ?? '').trim().toLowerCase();
  const isDorm =
    typeof listing.isDorm === 'boolean'
      ? listing.isDorm
      : acctLower === 'hosteldorm' || (acctLower === 'hostel' && (listing.quantity ?? 0) > 1);
  const effectiveMaxGuests = Math.max(
    listing.effectiveMaxGuests ?? listing.roomCapacity ?? listing.maxGuests,
    isDorm ? (listing.quantity ?? 0) : 0,
    1,
  );
  const normalizedMaxAdults =
    listing.maxAdults != null && Number.isFinite(listing.maxAdults) && listing.maxAdults > 0
      ? Math.floor(listing.maxAdults)
      : null;
  const normalizedMaxChildren =
    listing.maxChildren != null && Number.isFinite(listing.maxChildren) && listing.maxChildren >= 0
      ? Math.floor(listing.maxChildren)
      : null;
  const infantsCountTowardLimit = Boolean(listing.infantsCountTowardGuestLimit);
  const hasPartyBreakdownRules =
    normalizedMaxAdults !== null || normalizedMaxChildren !== null || infantsCountTowardLimit;
  const isAdultsOnly = normalizedMaxChildren === 0;

  const [childrenCount, setChildrenCount] = useState(0);
  const [infantsCount, setInfantsCount] = useState(0);
  const initialAdultsCap =
    normalizedMaxAdults !== null ? Math.min(effectiveMaxGuests, normalizedMaxAdults) : effectiveMaxGuests;
  const [adults, setAdults] = useState(() => Math.min(2, Math.max(1, initialAdultsCap)));
  const [loadingAvail, setLoadingAvail] = useState(true);
  const [availError, setAvailError] = useState(false);
  const [availability, setAvailability] = useState<Map<string, string> | null>(null);
  const [retryToken, setRetryToken] = useState(0);

  const countedInfants = infantsCountTowardLimit ? infantsCount : 0;
  const maxNonInfantGuests = Math.max(1, effectiveMaxGuests - countedInfants);
  const maxAdultsCap =
    normalizedMaxAdults !== null ? Math.min(maxNonInfantGuests, normalizedMaxAdults) : maxNonInfantGuests;
  const maxAdultsSelectable = Math.max(1, Math.min(maxAdultsCap, maxNonInfantGuests - childrenCount));
  const effectiveAdults = Math.max(1, Math.min(adults, maxAdultsSelectable));
  const maxChildrenCap =
    normalizedMaxChildren !== null
      ? Math.max(0, Math.min(maxNonInfantGuests - 1, normalizedMaxChildren))
      : Math.max(0, maxNonInfantGuests - 1);
  const maxChildrenSelectable = Math.max(0, Math.min(maxChildrenCap, maxNonInfantGuests - effectiveAdults));
  const effectiveChildren = isAdultsOnly ? 0 : Math.max(0, Math.min(childrenCount, maxChildrenSelectable));
  const guests = effectiveAdults + effectiveChildren;
  const maxInfantsAllowed = infantsCountTowardLimit ? Math.max(0, effectiveMaxGuests - 1) : 5;
  const partyExceedsLimit =
    guests + countedInfants > effectiveMaxGuests
    || (normalizedMaxAdults !== null && effectiveAdults > normalizedMaxAdults)
    || (normalizedMaxChildren !== null && effectiveChildren > normalizedMaxChildren);

  useEffect(() => {
    if (adults > maxAdultsSelectable) setAdults(maxAdultsSelectable);
  }, [adults, maxAdultsSelectable]);

  useEffect(() => {
    if (childrenCount > maxChildrenSelectable) setChildrenCount(maxChildrenSelectable);
  }, [childrenCount, maxChildrenSelectable]);

  const handleSetInfants = (nextRaw: number) => {
    const next = Math.max(0, Math.min(maxInfantsAllowed, nextRaw));
    setInfantsCount(next);
    if (infantsCountTowardLimit) {
      const nextMaxNonInfant = Math.max(1, effectiveMaxGuests - next);
      const nextAdultsCap = normalizedMaxAdults !== null ? Math.min(nextMaxNonInfant, normalizedMaxAdults) : nextMaxNonInfant;
      const nextAdults = Math.max(1, Math.min(effectiveAdults, nextAdultsCap));
      const nextChildren = Math.max(0, Math.min(effectiveChildren, nextMaxNonInfant - nextAdults));
      setAdults(nextAdults);
      setChildrenCount(nextChildren);
    }
  };

  useEffect(() => {
    let cancelled = false;
    setLoadingAvail(true);
    setAvailError(false);
    // Fetch the FULL pickable window (today..maxDate), not a shorter slice -- a truncated
    // fetch would leave everything past its end with no map entry, which the fail-closed
    // check below would then (correctly, but uselessly) treat as unbookable.
    const from = format(today, 'yyyy-MM-dd');
    const to = format(maxDate, 'yyyy-MM-dd');
    fetchAvailability(listing.id, from, to)
      .then((map) => {
        if (cancelled) return;
        setAvailability(map);
        setLoadingAvail(false);
      })
      .catch(() => {
        // TASK-10168 defect 2: fetchAvailability's own fetch has no .catch, so a network
        // rejection (DNS/offline/CORS/abort) never reached setLoadingAvail(false) and the
        // CTA stayed "Checking availability..." and disabled forever. `availability` stays
        // null here (fail CLOSED) rather than being set to an empty Map.
        if (cancelled) return;
        setAvailError(true);
        setLoadingAvail(false);
      });
    return () => { cancelled = true; };
  }, [listing.id, today, maxDate, retryToken]);

  const nights = checkIn && checkOut ? calculateNights(checkIn, checkOut) : 0;
  const rangeSelected = Boolean(checkIn && checkOut && nights > 0 && guests >= 1);
  // TASK-10168 defect 1: the resolved map used to be discarded entirely, so every date in
  // the year was selectable regardless of occupancy. Every night in the selected range must
  // now be individually confirmed bookable.
  const rangeBookable = rangeSelected && checkIn && checkOut && availability != null
    && isRangeBookable(availability, checkIn, checkOut);
  const canSubmit = rangeSelected && !loadingAvail && !availError && rangeBookable && !partyExceedsLimit;

  const handleCtaClick = () => {
    if (availError) { setRetryToken((n) => n + 1); return; }
    if (canSubmit && checkIn && checkOut) {
      if (effectiveChildren > 0 || infantsCount > 0) {
        onConfirm(checkIn, checkOut, guests, {
          adults: effectiveAdults,
          children: effectiveChildren,
          infants: infantsCount,
        });
      } else {
        onConfirm(checkIn, checkOut, guests);
      }
    }
  };

  return (
    <div data-testid="embed-date-guest">
      <label htmlFor="embed-checkin-date" className="mb-1 block text-xs font-medium text-text-secondary">{t('searchPage.checkIn')}</label>
      <input
        id="embed-checkin-date"
        type="date"
        data-testid="embed-checkin-date"
        value={checkIn ? format(checkIn, 'yyyy-MM-dd') : ''}
        min={format(today, 'yyyy-MM-dd')}
        max={format(maxDate, 'yyyy-MM-dd')}
        onChange={(e) => {
          const d = e.target.value ? new Date(e.target.value + 'T00:00:00') : null;
          setCheckIn(d);
          if (d && checkOut && d >= checkOut) setCheckOut(null);
        }}
        className="mb-2 w-full rounded-lg border border-border-input bg-bg-surface px-3 py-2 text-sm text-text-primary"
      />

      <label htmlFor="embed-checkout-date" className="mb-1 block text-xs font-medium text-text-secondary">{t('searchPage.checkOut')}</label>
      <input
        id="embed-checkout-date"
        type="date"
        data-testid="embed-checkout-date"
        value={checkOut ? format(checkOut, 'yyyy-MM-dd') : ''}
        min={checkIn ? format(addDays(checkIn, 1), 'yyyy-MM-dd') : format(addDays(today, 1), 'yyyy-MM-dd')}
        max={format(maxDate, 'yyyy-MM-dd')}
        onChange={(e) => {
          setCheckOut(e.target.value ? new Date(e.target.value + 'T00:00:00') : null);
        }}
        className="mb-2 w-full rounded-lg border border-border-input bg-bg-surface px-3 py-2 text-sm text-text-primary"
      />

      {checkIn && checkOut && (
        <div className="mb-2 text-xs text-text-muted">{formatNightCount(nights)}</div>
      )}

      {rangeSelected && !loadingAvail && !availError && !rangeBookable && (
        <div role="alert" className="mb-2 rounded-lg border border-red-300 bg-red-50 p-2 text-xs text-red-700">
          {t('sweep.someOfTheSelectedNightsAren')}
        </div>
      )}

      {availError && (
        <div role="alert" className="mb-2 rounded-lg border border-red-300 bg-red-50 p-2 text-xs text-red-700">
          {t('sweep.couldnTCheckAvailabilityPleaseRetry')}
        </div>
      )}

      <label htmlFor="embed-guests" className="mb-1 block text-xs font-medium text-text-secondary">
        {hasPartyBreakdownRules && !isAdultsOnly && maxChildrenCap > 0 ? t('bookingWidget.adults') : t('searchPage.guests')}
      </label>
      <select
        id="embed-guests"
        aria-label={t('searchPage.guests')}
        value={effectiveAdults}
        onChange={(e) => setAdults(Math.max(1, Math.min(maxAdultsSelectable, parseInt(e.target.value, 10) || 1)))} // eslint-disable-line atlas/no-coerce-numeric-onchange -- select element, cannot be cleared
        className="mb-3 w-full rounded-lg border border-border-input bg-bg-surface px-3 py-2 text-sm text-text-primary"
      >
        {Array.from({ length: Math.min(maxAdultsSelectable, 16) }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            {hasPartyBreakdownRules && !isAdultsOnly && maxChildrenCap > 0
              ? `${n} ${n === 1 ? 'adult' : 'adults'}`
              : `${n} ${t('bookingWidget.guest')}${n === 1 ? '' : 's'}`}
          </option>
        ))}
      </select>

      {hasPartyBreakdownRules && !isAdultsOnly && maxChildrenCap > 0 && (
        <div className="mb-2 flex items-center justify-between rounded-lg border border-border-subtle px-3 py-1.5 text-xs">
          <span>
            {t('guestCounts.childrenWithAgeRange', { range: '0–17' })}
            {normalizedMaxChildren != null ? <span className="ml-1 text-text-muted">({t('guestCounts.maxLimit', { count: normalizedMaxChildren })})</span> : null}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="embed-children-dec"
              disabled={effectiveChildren <= 0}
              onClick={() => setChildrenCount((c) => Math.max(0, c - 1))}
              className="h-6 w-6 rounded border border-border-input disabled:opacity-40"
              aria-label={t('guestCounts.decreaseChildren')}
            >−</button>
            <span data-testid="embed-children-count" className="w-4 text-center font-medium">{effectiveChildren}</span>
            <button
              type="button"
              data-testid="embed-children-inc"
              disabled={effectiveChildren >= maxChildrenSelectable}
              onClick={() => setChildrenCount((c) => Math.min(maxChildrenSelectable, c + 1))}
              className="h-6 w-6 rounded border border-border-input disabled:opacity-40"
              aria-label={t('guestCounts.increaseChildren')}
            >+</button>
          </div>
        </div>
      )}

      {infantsCountTowardLimit && (
        <div className="mb-2 flex items-center justify-between rounded-lg border border-border-subtle px-3 py-1.5 text-xs">
          <span>
            {t('guestCounts.infantsUnderAge', { age: 2 })}
            <span className="ml-1 text-text-muted">({t('guestCounts.countsTowardLimit')})</span>
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              data-testid="embed-infants-dec"
              disabled={infantsCount <= 0}
              onClick={() => handleSetInfants(infantsCount - 1)}
              className="h-6 w-6 rounded border border-border-input disabled:opacity-40"
              aria-label={t('guestCounts.decreaseInfants')}
            >−</button>
            <span data-testid="embed-infants-count" className="w-4 text-center font-medium">{infantsCount}</span>
            <button
              type="button"
              data-testid="embed-infants-inc"
              disabled={infantsCount >= maxInfantsAllowed}
              onClick={() => handleSetInfants(infantsCount + 1)}
              className="h-6 w-6 rounded border border-border-input disabled:opacity-40"
              aria-label={t('guestCounts.increaseInfants')}
            >+</button>
          </div>
        </div>
      )}

      {/* GCP-077 + R11-P35 Row 8: the limit (including maxAdults/maxChildren/infants policy) is written beside the count. */}
      <p className="-mt-1 mb-3 text-xs text-text-muted" data-testid="embed-guest-limit">
        {t(effectiveMaxGuests === 1 ? 'guestCounts.upToOneGuest' : 'guestCounts.upToGuests', { count: effectiveMaxGuests })}
        {normalizedMaxAdults != null ? ` · max ${normalizedMaxAdults} ${normalizedMaxAdults === 1 ? 'adult' : 'adults'}` : ''}
        {isAdultsOnly ? ' · adults-only (no children)' : normalizedMaxChildren != null ? ` · max ${normalizedMaxChildren} ${normalizedMaxChildren === 1 ? 'child' : 'children'}` : ''}
        {infantsCountTowardLimit ? ' · infants count toward limit' : ''}
      </p>

      <button
        type="button"
        disabled={!availError && (!canSubmit || loadingAvail)}
        onClick={handleCtaClick}
        className="w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition-opacity disabled:opacity-50"
        style={ctaStyle(brand)}
      >
        {loadingAvail ? 'Checking availability...' : availError ? 'Retry availability check' : 'Check pricing'}
      </button>
    </div>
  );
}

export function GuestDetailsForm({
  listing,
  tenantName,
  tenantSlug,
  checkIn,
  checkOut,
  guests,
  party,
  onBook,
  onBack,
  brand,
}: {
  listing: EmbedListingSummary;
  tenantName: string;
  tenantSlug: string;
  checkIn: Date;
  checkOut: Date;
  guests: number;
  party?: EmbedPartySelection | null;
  onBook: (result: BookingResult) => void;
  onBack: () => void;
  brand: string;
}) {
  const { t } = useTranslation();
  const savedInitial = useMemo(() => {
    try {
      const savedName = localStorage.getItem('atlas_guest_name')?.trim() ?? '';
      let savedEmail = localStorage.getItem('atlas_guest_email')?.trim() ?? '';
      const savedPhone = localStorage.getItem('atlas_guest_phone')?.trim() ?? '';
      if (!savedEmail) {
        const rawAuth = localStorage.getItem('atlas_guest_auth');
        if (rawAuth) {
          const parsed = JSON.parse(rawAuth) as { email?: string | null };
          if (parsed?.email) savedEmail = parsed.email.trim();
        }
      }
      return {
        name: savedName,
        email: savedEmail,
        phone: savedPhone,
        hasSaved: Boolean(savedName || savedEmail || savedPhone),
      };
    } catch {
      return { name: '', email: '', phone: '', hasSaved: false };
    }
  }, []);

  const [name, setName] = useState(savedInitial.name);
  const [email, setEmail] = useState(savedInitial.email);
  const [phone, setPhone] = useState(savedInitial.phone);
  const [isPrefilledFromSaved, setIsPrefilledFromSaved] = useState(savedInitial.hasSaved);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [depositAccepted, setDepositAccepted] = useState(false);
  // FOUNDER RULED 2026-10-19: the host's own house rules (required tick before Pay, only when the host wrote rules) and the host's
  // own WhatsApp / phone for the failed-payment fallback, read from the LISTING OWNER (never Atlas's own number).
  const [checkoutInfo, setCheckoutInfo] = useState<ListingCheckoutInfo | null>(null);
  const [houseRulesAccepted, setHouseRulesAccepted] = useState(false);
  const [paymentFailure, setPaymentFailure] = useState<{
    reasonText: string;
    at: number;
    hostedFallbackUrl?: string | null;
    hostedFallbackLoading?: boolean;
  } | null>(null);
  const houseRulesRequired = Boolean(checkoutInfo?.hasHouseRules);
  // PAY-010: UPI_QR / UPI_DEEPLINK host — UPI link / QR instead of Razorpay; "I have paid" waits for the host.
  const [upiCheckout, setUpiCheckout] = useState<{
    order: UpiOrder; amountInr: number; bookingId: number; bookingToken: string | null;
  } | null>(null);
  const [upiReported, setUpiReported] = useState(false);
  const [upiReportBusy, setUpiReportBusy] = useState(false);
  const [upiReportError, setUpiReportError] = useState<string | null>(null);
  const handleUpiIHavePaid = async () => {
    if (!upiCheckout || upiReportBusy) return;
    setUpiReportBusy(true);
    setUpiReportError(null);
    try {
      await reportUpiPaid(upiCheckout.bookingId, upiCheckout.bookingToken, tenantSlug);
      setUpiReported(true);
    } catch (err) {
      setUpiReportError(guestErrorText(err, t('payLink.reportPaidError')));
    } finally {
      setUpiReportBusy(false);
    }
  };
  useEffect(() => {
    const controller = new AbortController();
    void fetchListingCheckoutInfo(listing.id, undefined, controller.signal).then((info) => {
      if (!controller.signal.aborted) setCheckoutInfo(info);
    });
    return () => controller.abort();
  }, [listing.id]);
  const [pricing, setPricing] = useState<GuestPriceBreakdown | null>(null);
  const [loadingPricing, setLoadingPricing] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // TASK-101873: hold must survive Razorpay ondismiss so a retry can reuse the live hold
  // instead of creating a second one that collides with BookingSlotGuard (15-min TTL).
  // Mirrors GuestDetailsPage's persisted holdId/holdToken/holdExpiresAt pattern, but here the
  // hold is created inside this component (not in BookingContext), so we keep it in local state.
  const [heldHold, setHeldHold] = useState<{ holdId: number; holdToken: string; holdExpiresAt: string } | null>(null);
  const [holdCountdown, setHoldCountdown] = useState<string | null>(null);

  useEffect(() => {
    if (!heldHold?.holdExpiresAt) {
      setHoldCountdown(null);
      return;
    }
    const tick = () => {
      const remainingMs = new Date(heldHold.holdExpiresAt).getTime() - Date.now();
      if (remainingMs <= 0) {
        setHoldCountdown('0:00');
        return;
      }
      const totalSec = Math.ceil(remainingMs / 1000);
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      setHoldCountdown(`${mins}:${String(secs).padStart(2, '0')}`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [heldHold?.holdExpiresAt]);

  // Auto-polling for YouPI PG real-time observer settlement
  useEffect(() => {
    if (!upiCheckout || !upiCheckout.bookingId || !upiCheckout.bookingToken) return;
    let active = true;
    const interval = setInterval(async () => {
      try {
        const token = upiCheckout.bookingToken;
        const res = await fetch(
          buildApiUrl(`/bookings/${upiCheckout.bookingId}/payment-status?t=${encodeURIComponent(token || '')}`),
          { headers: getOrderRequestHeaders(crypto.randomUUID(), tenantSlug) }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { status?: string; bookingStatus?: string };
        if (active && (data?.status === 'Paid' || data?.bookingStatus === 'Confirmed')) {
          clearInterval(interval);
          onBook({ bookingId: upiCheckout.bookingId, bookingToken: upiCheckout.bookingToken });
        }
      } catch {
        // ignore network error
      }
    }, 3000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [upiCheckout, tenantSlug, onBook]);

  const handleClearPrefilled = () => {
    setName('');
    setEmail('');
    setPhone('');
    setIsPrefilledFromSaved(false);
    try {
      localStorage.removeItem('atlas_guest_name');
      localStorage.removeItem('atlas_guest_email');
      localStorage.removeItem('atlas_guest_phone');
    } catch { /* ignore */ }
  };

  const depositRequired = (listing.securityDepositAmount ?? 0) > 0;

  const checkInStr = toCalendarISO(checkIn);
  const checkOutStr = toCalendarISO(checkOut);
  const nights = calculateNights(checkIn, checkOut);

  const quoteNotBookable = pricing?.isBookable === false;

  useEffect(() => {
    let cancelled = false;
    setLoadingPricing(true);
    setError(null);
    const hasInfants = Boolean(party?.infants && party.infants > 0);
    const hasChildren = Boolean(party?.children && party.children > 0);
    const breakdownOptions = hasInfants || hasChildren
      ? {
          ...(hasInfants ? { infants: party!.infants } : {}),
          ...(hasChildren ? { children: party!.children } : {}),
        }
      : undefined;
    const validChildAges = Array.isArray(party?.childAges) && party.childAges.length > 0 ? party.childAges : undefined;
    fetchGuestPriceBreakdown(
      listing.id, checkInStr, checkOutStr, undefined, undefined, guests,
      undefined, undefined, undefined, validChildAges, breakdownOptions,
    )
      .then((p) => { if (!cancelled) setPricing(p); })
      // 409 PRICING_NOT_CONFIGURED (founder-ruled 2026-11-03): the host has not set this room's pricing yet - say that, in the API's words.
      .catch((err: unknown) => {
        if (!cancelled) {
          setPricing(null);
          setError(isPricingNotConfiguredError(err) ? err.message : guestErrorText(err, t('sweep.couldNotLoadPricingPleaseTry')));
        }
      })
      .finally(() => { if (!cancelled) setLoadingPricing(false); });
    return () => { cancelled = true; };
  }, [listing.id, checkInStr, checkOutStr, guests, party?.children, party?.infants, party?.childAges]);

  const handleSubmit = async () => {
    if (quoteNotBookable) {
      setError(pricing?.restrictionReason || t('sweep.someOfTheSelectedNightsAren'));
      return;
    }
    if (!name.trim() || !email.trim() || !phone.trim()) {
      setError(t('sweep.pleaseFillInAllGuestDetails'));
      return;
    }
    if (!consentAccepted) {
      setError(t('sweep.pleaseAcceptThePrivacyNoticeTo'));
      return;
    }
    if (depositRequired && !depositAccepted) {
      setError(t('r5.guestDetails.depositRequired'));
      return;
    }
    if (houseRulesRequired && !houseRulesAccepted) {
      setError(t('r5.guestDetails.houseRulesRequired'));
      return;
    }
    setError(null);
    setPaymentFailure(null);
    setSubmitting(true);
    try {
      const idempotencyKey = crypto.randomUUID();
      const originHost = getCurrentOriginHost();

      // TASK-101873: reuse live unexpired hold across Razorpay dismiss -> retry.
      // The hold is local const in the original code, so a dismiss+retry always re-POSTed
      // a bookingDraft with no guestInfo and hit BookingSlotGuard against its own hold.
      // We keep the hold in state and skip re-creating it when it is still valid.
      let hold: { holdId: number; holdExpiresAt: string; prepToken: string };
      const nowMs = Date.now();
      const heldIsLive = heldHold != null && new Date(heldHold.holdExpiresAt).getTime() > nowMs + 5_000;
      if (heldIsLive) {
        hold = { holdId: heldHold!.holdId, holdExpiresAt: heldHold!.holdExpiresAt, prepToken: heldHold!.holdToken };
      } else {
        // Step 1: init-hold (only when no live hold exists or it has expired)
        const holdRes = await fetch(buildApiUrl('/api/Razorpay/order'), {
          method: 'POST',
          headers: getOrderRequestHeaders(idempotencyKey, tenantSlug),
          body: JSON.stringify({
            bookingDraft: {
              listingId: listing.id,
              checkinDate: checkInStr,
              checkoutDate: checkOutStr,
              guests,
              ...(party && party.children > 0 ? { children: party.children } : {}),
              ...(party && party.infants > 0 ? { infants: party.infants } : {}),
              ...(party?.childAges && party.childAges.length > 0 ? { childAges: party.childAges } : {}),
              ...(originHost ? { originHost } : {}),
            },
            ...(originHost ? { originHost } : {}),
          }),
        });
        if (!holdRes.ok) {
          const body = await holdRes.json().catch(() => ({}));
          const code = String(body.code ?? body.errorCode ?? (body.error?.code ?? '')).trim();
          const msg = String(body.message ?? body.error ?? '');
          if (
            (holdRes.status === 422 || holdRes.status === 503) &&
            (code.includes('PAYMENT_PROVIDER_NOT_CONFIGURED') || msg.includes('PAYMENT_PROVIDER_NOT_CONFIGURED'))
          ) {
            setCheckoutInfo((prev) => (prev ? { ...prev, onlinePaymentsAvailable: false } : null));
            // With checkout-info loaded the form switches to the contact-the-host section; without it, say so in words.
            setError(checkoutInfo ? null : `${t('checkout.onlinePaymentNotEnabledPrefix')} ${t('checkout.pleaseContactHostDirectly')}`);
            return;
          }
          // FOUNDER RULED 2026-10-19: the hold starts at Pay, so a lost night is told here, BEFORE any money moves.
          if (holdRes.status === 409 && String(body.code ?? '') === 'AVAILABILITY_CONFLICT') {
            throw new Error('Sorry, these dates were just booked. No payment was taken. Please pick different dates.');
          }
          throw new Error(serverReason(body) ?? t('sweep.weCouldNotStartThePayment'));
        }
        hold = (await holdRes.json()) as { holdId: number; holdExpiresAt: string; prepToken: string };
        setHeldHold({ holdId: hold.holdId, holdToken: hold.prepToken, holdExpiresAt: hold.holdExpiresAt });
      }

      // Step 2: final-charge (Razorpay order)
      const orderRes = await fetch(buildApiUrl('/api/Razorpay/order'), {
        method: 'POST',
        headers: getOrderRequestHeaders(idempotencyKey, tenantSlug),
        body: JSON.stringify({
          holdId: hold.holdId,
          holdToken: hold.prepToken,
          currency: 'INR',
          guestInfo: { name: name.trim(), email: email.trim(), phone: phone.trim() },
          guestConsentAccepted: consentAccepted,
          securityDepositAccepted: depositRequired ? depositAccepted : false,
          houseRulesAccepted,
          ...(originHost ? { originHost } : {}),
        }),
      });
      if (!orderRes.ok) {
        const body = await orderRes.json().catch(() => ({}));
        if (orderRes.status === 409 && String(body.code ?? '') === 'CHECKOUT_HOLD_EXPIRED') {
          // The 10 minutes ended and the nights were released: drop the lapsed hold; the next Pay re-checks the dates and starts a fresh one.
          setHeldHold(null);
          throw new Error('Your 10 minutes ended, so the dates were released. Tap Pay and we will check them again. No payment was taken.');
        }
        throw new Error(serverReason(body) ?? t('sweep.weCouldNotStartThePayment'));
      }
      // `amount` off this response is RUPEES, while the Razorpay order it created is
      // PAISE — see src/utils/razorpayOrderAmount.ts. Named with its unit so the
      // mismatch is visible at the destructure, and converted once, below.
      const order = (await orderRes.json()) as {
        keyId: string; orderId: string; amount: number; currency: string;
        bookingId: number; bookingToken: string | null;
      };
      const amountPaise = razorpayOrderAmountInrToPaise(Number(order.amount));

      // PAY-010: a UPI_QR / UPI_DEEPLINK host gets no Razorpay order; show the UPI panel instead of launching Razorpay.
      const upiOrder = parseUpiOrder(order);
      if (upiOrder) {
        setUpiCheckout({ order: upiOrder, amountInr: Number(order.amount), bookingId: order.bookingId, bookingToken: order.bookingToken });
        setSubmitting(false);
        return;
      }

      // Step 3: open Razorpay modal
      const loaded = await loadRazorpayScript();
      if (!loaded) throw new Error('Payment script failed to load. Please try again.');

      // Set by whichever Razorpay event ends this attempt; the "window never opened" watchdog below stops once it is set.
      let windowSettled = false;
      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: amountPaise,
        currency: order.currency,
        name: tenantName,
        description: `${listing.name} — ${formatNightCount(calculateNights(checkIn, checkOut))}`,
        order_id: order.orderId,
        handler: async (response: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
          windowSettled = true;
          try {
            const verifyRes = await fetch(buildApiUrl('/api/Razorpay/verify'), {
              method: 'POST',
              headers: getOrderRequestHeaders(crypto.randomUUID(), tenantSlug),
              body: JSON.stringify({
                bookingId: order.bookingId,
                razorpayOrderId: response.razorpay_order_id,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature,
                guestInfo: { name: name.trim(), email: email.trim(), phone: phone.trim() },
              }),
            });
            if (!verifyRes.ok) throw new Error('Payment verification failed');
            const verified = (await verifyRes.json().catch(() => null)) as { awaitingApproval?: boolean } | null;
            try {
              localStorage.setItem('atlas_guest_name', name.trim());
              localStorage.setItem('atlas_guest_email', email.trim());
              localStorage.setItem('atlas_guest_phone', phone.trim());
            } catch { /* ignore */ }
            onBook({ bookingId: order.bookingId, bookingToken: order.bookingToken, awaitingApproval: verified?.awaitingApproval === true });
          } catch {
            setError(t('sweep.paymentSucceededButConfirmationFailedPle'));
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => { windowSettled = true; setSubmitting(false); },
        },
        prefill: { name, email, contact: phone },
        theme: { color: brand },
      });
      rzp.on('payment.failed', (resp) => {
        windowSettled = true;
        const details = failureDetailsFromRazorpayEvent(resp);
        const isDomainOrBusiness = isRazorpayDomainOrBusinessFailure(details);
        const failurePayload: PaymentFailureDetails = { ...details, orderId: order.orderId || details.orderId };
        // GUEST-028: keep what Razorpay said (and which website this ran on), so a refusal that blocks every guest is seen.
        reportPaymentFailure(order.bookingId, order.bookingToken, tenantSlug, failurePayload);
        // FOUNDER RULED 2026-10-19: "Payment didn't go through" with [Try again] and [Message the host on WhatsApp].
        const failureAt = Date.now();
        setError(null);
        setPaymentFailure({
          reasonText: mapRazorpayFailureCode(details.code ?? undefined, details.description ?? undefined, details.reason, details.source),
          at: failureAt,
          hostedFallbackUrl: null,
          hostedFallbackLoading: isDomainOrBusiness,
        });
        if (isDomainOrBusiness) {
          void requestHostedPaymentFallback({
            bookingId: order.bookingId,
            bookingToken: order.bookingToken,
            holdToken: hold.prepToken,
            tenantSlug,
            failure: failurePayload,
          }).then((fallback) => {
            setPaymentFailure((prev) =>
              prev && prev.at === failureAt
                ? { ...prev, hostedFallbackLoading: false, hostedFallbackUrl: fallback?.paymentUrl ?? null }
                : prev,
            );
          });
        }
        setSubmitting(false);
      });
      rzp.open();

      // Razorpay's window can die without telling the page (an in-app browser that blocks it, an order the gateway rejects): without this the
      // Pay button would stay on "Securing..." for the rest of the hold. Same way out as a failed payment.
      const windowWatch = createRazorpayWindowWatch(Date.now());
      const openWatchdog = window.setInterval(() => {
        // The widget being gone (the guest left) also ends the watch: a departed guest gets no late failure report.
        if (windowSettled || !document.querySelector('[data-testid="embed-guest-details"]')) { window.clearInterval(openWatchdog); return; }
        if (!windowWatch.tick(isRazorpayContainerVisible(), Date.now())) return;
        window.clearInterval(openWatchdog);
        windowSettled = true;
        const watchdogFailure: PaymentFailureDetails = {
          code: 'CHECKOUT_DID_NOT_OPEN',
          description: 'The Razorpay payment window did not open or closed without telling the page',
          orderId: order.orderId,
        };
        reportPaymentFailure(order.bookingId, order.bookingToken, tenantSlug, watchdogFailure);
        const failureAt = Date.now();
        setError(null);
        setPaymentFailure({
          reasonText: 'The payment window did not open in this browser. Try again, or open this page in Chrome or Safari.',
          at: failureAt,
          hostedFallbackUrl: null,
          hostedFallbackLoading: true,
        });
        void requestHostedPaymentFallback({
          bookingId: order.bookingId,
          bookingToken: order.bookingToken,
          holdToken: hold.prepToken,
          tenantSlug,
          failure: watchdogFailure,
        }).then((fallback) => {
          setPaymentFailure((prev) =>
            prev && prev.at === failureAt
              ? { ...prev, hostedFallbackLoading: false, hostedFallbackUrl: fallback?.paymentUrl ?? null }
              : prev,
          );
        });
        setSubmitting(false);
      }, 1000);
    } catch (err) {
      setError(guestErrorText(err, t('sweep.somethingWentWrongPleaseTryAgain')));
      setSubmitting(false);
    }
  };

  return (
    <div data-testid="embed-guest-details">
      <button type="button" onClick={onBack} className="mb-3 text-xs text-text-secondary hover:underline">{t('sweep.back')}</button>

      <div className="mb-3 rounded-lg bg-bg-muted p-2 text-xs text-text-secondary">
        {listing.name} &middot; {format(checkIn, 'MMM d')} &ndash; {format(checkOut, 'MMM d')} &middot; {formatNightCount(nights)}
      </div>

      {holdCountdown && (
        <div
          className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
          data-testid="embed-hold-countdown"
        >
          {holdCountdown === '0:00'
            ? 'Reservation hold expired — unpaid holds release automatically. Tap Pay to start a fresh hold.'
            : `Dates held for ${holdCountdown} — unpaid holds release automatically when the timer expires.`}
        </div>
      )}

      {loadingPricing ? (
        <div className="py-4 text-center text-sm text-text-muted">{t('sweep.loadingPricing')}</div>
      ) : quoteNotBookable ? (
        <div
          role="alert"
          data-testid="embed-pricing-unbookable"
          className="mb-3 rounded-lg border border-red-300 bg-red-50 p-3 text-xs text-red-700"
        >
          {pricing?.restrictionReason || t('sweep.someOfTheSelectedNightsAren')}
        </div>
      ) : pricing && pricing.finalAmount != null ? (
        <div className="mb-3 rounded-lg border border-border-subtle p-3 text-sm">
          <div className="mb-1 font-medium">{t('checkout.priceBreakdown')}</div>
          <div className="flex justify-between text-text-secondary">
            <span>{nights === 1 ? t('sweep.roomFareNightOne', { count: nights }) : t('sweep.roomFareNightMany', { count: nights })}</span>
            <span>{formatCurrency(netChargeableRoomFare(pricing))}</span>
          </div>
          {/* GCP-032: said under the room fare, which already holds this amount. */}
          {(pricing.extraGuestPortion ?? 0) > 0 && pricing.includedGuests != null && (
            <div className="text-xs text-text-muted" data-testid="embed-extra-guest-part">
              {t('guestCounts.forDatesExtraGuests', {
                amount: formatCurrency(pricing.extraGuestPortion!),
                count: Math.max(1, guests - pricing.includedGuests),
              })}
            </div>
          )}
          {pricing.convenienceFeeAmount > 0 && (
            <div className="flex justify-between text-text-secondary">
              <span>{t('sweep.convenienceFee')}</span>
              <span>{formatCurrency(pricing.convenienceFeeAmount)}</span>
            </div>
          )}
          {pricing.touristTaxAmount > 0 && (
            <div className="flex justify-between text-text-secondary">
              <span>{t('bookingWidget.touristTax')}</span>
              <span>{formatCurrency(pricing.touristTaxAmount)}</span>
            </div>
          )}
          <div className="mt-1 flex justify-between border-t border-border-subtle pt-1 font-semibold">
            <span>{t('bookingWidget.total')} <span className="text-xs font-normal text-text-muted">{t('sweep.allFeesIncluded')}</span></span>
            <span>{formatCurrency(pricing.finalAmount!)}</span>
          </div>
        </div>
      ) : null}

      {/* GUEST-024: Visual cancellation policy milestone timeline */}
      <CancellationMilestoneTimeline
        checkInDate={checkIn}
        cancellationTier={listing.cancellationTier}
        windowHoursOverride={listing.cancellationWindowHours}
        className="mb-3"
      />

      <div className="mb-3 grid gap-2">
        {isPrefilledFromSaved && (
          <div className="flex items-center justify-between rounded-md bg-bg-muted px-2.5 py-1.5 text-xs text-text-secondary">
            <span>{t('sweep.savedDetailsPreFilled')}</span>
            <button
              type="button"
              onClick={handleClearPrefilled}
              data-testid="clear-prefilled-guest-details"
              className="font-medium text-text-primary underline hover:no-underline"
            >
              {t('searchPage.clear')}
            </button>
          </div>
        )}
        <label htmlFor="embed-guest-name" className="text-xs font-medium text-text-secondary">{t('checkout.fullName')}</label>
        <input
          id="embed-guest-name"
          type="text"
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="rounded-lg border border-border-input bg-bg-surface px-3 py-2 text-sm text-text-primary"
        />
        <label htmlFor="embed-guest-email" className="text-xs font-medium text-text-secondary">{t('checkout.emailAddress')}</label>
        <input
          id="embed-guest-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="rounded-lg border border-border-input bg-bg-surface px-3 py-2 text-sm text-text-primary"
        />
        <label htmlFor="embed-guest-phone" className="text-xs font-medium text-text-secondary">{t('checkout.phoneNumber')}</label>
        <input
          id="embed-guest-phone"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="rounded-lg border border-border-input bg-bg-surface px-3 py-2 text-sm text-text-primary"
        />
      </div>

      <HouseRulesAcceptance
        info={checkoutInfo}
        accepted={houseRulesAccepted}
        onChange={setHouseRulesAccepted}
        variant="embed"
      />

      <label className="mb-3 flex items-start gap-2 text-xs text-text-secondary">
        <input
          type="checkbox"
          data-testid="embed-dpdp-consent"
          checked={consentAccepted}
          onChange={(e) => setConsentAccepted(e.target.checked)}
          className="mt-0.5"
        />
        <span>
          {t('checkout.dpdpConsentPrefix')} {tenantName} {t('checkout.dpdpConsentSuffix')}{' '}
          <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="underline">{t('footer.privacyPolicyTitle')}</Link>.
          <span className="ml-1 text-text-muted">{t('sweep.requiredDpdpAct')}</span>
        </span>
      </label>

      {depositRequired && (
        <label className="mb-3 flex items-start gap-2 text-xs text-text-secondary">
          <input
            type="checkbox"
            data-testid="embed-deposit-consent"
            checked={depositAccepted}
            onChange={(e) => setDepositAccepted(e.target.checked)}
            className="mt-0.5"
          />
          <span>
            {t('sweep.iAcceptTheRefundableSecurityDeposit')} {formatCurrency(listing.securityDepositAmount ?? 0)}.
          </span>
        </label>
      )}

      {upiCheckout && !upiReported && (
        <UpiPaymentPanel
          order={upiCheckout.order}
          amountInr={upiCheckout.amountInr}
          payeeName={tenantName}
          countdown={holdCountdown}
          holdActive={heldHold != null && new Date(heldHold.holdExpiresAt).getTime() > Date.now()}
          isMobile={isMobileCheckoutUserAgent(typeof navigator !== 'undefined' ? navigator.userAgent : '')}
          onIHavePaid={() => { void handleUpiIHavePaid(); }}
          busy={upiReportBusy}
          error={upiReportError}
        />
      )}
      {upiCheckout && upiReported && (
        <div role="status" className="mb-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" data-testid="embed-upi-awaiting-host">
          <b className="block">{t('confirmation.waitingHostPaymentTitle')}</b>
          <span className="block">{t('sweep.weToldTheHostYouPaid')}</span>
          <a
            href={`${window.location.origin}/booking/${upiCheckout.bookingId}${upiCheckout.bookingToken ? `?t=${encodeURIComponent(upiCheckout.bookingToken)}` : ''}`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-1 inline-block font-semibold underline"
          >
            {t('sweep.viewYourBooking')}
          </a>
        </div>
      )}

      {paymentFailure && !submitting && (
        <PaymentFailedPanel
          reasonText={paymentFailure.reasonText}
          countdown={holdCountdown}
          holdActive={heldHold != null && new Date(heldHold.holdExpiresAt).getTime() > Date.now()}
          contact={buildHostFailureContact({
            hostWhatsAppDigits: checkoutInfo?.hostWhatsAppDigits,
            hostPhoneDigits: checkoutInfo?.hostPhoneDigits,
            roomName: listing.name,
            checkInLabel: format(checkIn, 'EEE, d MMM yyyy'),
            checkOutLabel: format(checkOut, 'EEE, d MMM yyyy'),
            nights,
            guests,
            amountInr: pricing?.finalAmount ?? null,
            guestName: name,
          })}
          hostedFallbackUrl={paymentFailure.hostedFallbackUrl}
          hostedFallbackLoading={paymentFailure.hostedFallbackLoading}
          onTryAgain={() => { void handleSubmit(); }}
          variant="embed"
        />
      )}

      {error && (
        <div role="alert" className="mb-3 rounded-lg border border-red-300 bg-red-50 p-2 text-xs text-red-700">
          {error}
        </div>
      )}

      {checkoutInfo?.onlinePaymentsAvailable === false ? (
        <div className="space-y-2" data-testid="embed-offline-section">
          <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-800">
            <b>{t('checkout.onlinePaymentNotEnabledPrefix')}</b><br />
            <span>{t('sweep.contactTheHostDirectlyToComplete')}</span>
          </div>
          {checkoutInfo?.hostWhatsAppDigits ? (
            <a
              href={`https://wa.me/${checkoutInfo.hostWhatsAppDigits.replace(/\D/g, '').length === 10 ? `91${checkoutInfo.hostWhatsAppDigits.replace(/\D/g, '')}` : checkoutInfo.hostWhatsAppDigits.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi, I'm interested in booking ${listing.name || 'this property'}. Can you help me confirm?`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#075e54] px-4 py-2.5 text-sm font-semibold text-white no-underline"
              data-testid="embed-whatsapp-cta"
            >
              {t('checkout.contactHostWhatsappRequest')}
            </a>
          ) : checkoutInfo?.hostPhoneDigits ? (
            <a
              href={`tel:+${checkoutInfo.hostPhoneDigits.replace(/\D/g, '')}`}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-gray-800 px-4 py-2.5 text-sm font-semibold text-white no-underline"
              data-testid="embed-phone-cta"
            >
              {t('sweep.contactHostRequestToBook')}
            </a>
          ) : (
            <div className="text-center text-xs text-text-secondary" data-testid="embed-no-host-number">
              {t('checkout.pleaseContactHostDirectly')}
            </div>
          )}
        </div>
      ) : (
        <button
          type="button"
          disabled={quoteNotBookable || submitting || !name.trim() || !email.trim() || !phone.trim() || !consentAccepted || (depositRequired && !depositAccepted) || (houseRulesRequired && !houseRulesAccepted)}
          onClick={handleSubmit}
          className="w-full rounded-lg px-4 py-2.5 text-sm font-semibold transition-opacity disabled:opacity-50"
          style={ctaStyle(brand)}
        >
          {submitting ? 'Processing...' : 'Pay & book'}
        </button>
      )}

      {/* TASK-102074: security/encryption trust badges below the pay CTA. The embed always
          pays through the Razorpay gateway, so the claims hold unconditionally. */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5" data-testid="embed-trust-badges">
        <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-bg-muted px-2 py-1 text-[10px] font-medium leading-none text-text-secondary">
          <Lock size={11} className="shrink-0" /> {t('checkout.sslEncryptedBadge')}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-bg-muted px-2 py-1 text-[10px] font-medium leading-none text-text-secondary">
          <ShieldCheck size={11} className="shrink-0" /> {t('checkout.rbiRegulatedBadge')}
        </span>
        <span className="inline-flex items-center gap-1 rounded-full border border-border-subtle bg-bg-muted px-2 py-1 text-[10px] font-medium leading-none text-text-secondary">
          <Check size={11} className="shrink-0" /> {t('checkout.instantBookingConfirmationBadge')}
        </span>
      </div>
    </div>
  );
}

function ConfirmationView({
  bookingId,
  bookingToken,
  listing,
  checkIn,
  checkOut,
  brand,
  awaitingApproval = false,
}: {
  awaitingApproval?: boolean;
  bookingId: number;
  bookingToken: string | null;
  listing: EmbedListingSummary;
  checkIn: Date;
  checkOut: Date;
  brand: string;
}) {
  const { t } = useTranslation();
  const nights = calculateNights(checkIn, checkOut);
  // TASK-10180 defect 1: inside a 600px iframe on a stranger's website there is no other route
  // back to this reservation once the widget unmounts -- the API returns bookingToken precisely
  // so the guest can view/manage the booking later. Same absolute-URL shape as the QR code on
  // BookingConfirmationPage.tsx (`${window.location.origin}/booking/{id}?t={token}`) and the same
  // nullable-token fallback used throughout (GuestDetailsPage.tsx, MyBookingsPage.tsx,
  // ProfilePage.tsx): omit `?t=` when there is no token rather than sending a malformed query string.
  const bookingHref = `${window.location.origin}/booking/${bookingId}${bookingToken ? `?t=${encodeURIComponent(bookingToken)}` : ''}`;
  return (
    <div data-testid="embed-confirmed" className="text-center">
      <div className="mb-3 text-3xl">&#10003;</div>
      <h3 className="mb-1 text-base font-bold">{awaitingApproval ? 'Awaiting host approval' : 'Booking confirmed!'}</h3>
      <p className="mb-3 text-sm text-text-secondary">
        {awaitingApproval ? (
          <>{t('sweep.yourPaymentFor')} <strong>{listing.name}</strong> {t('sweep.isHeldNotTakenTheHost')}</>
        ) : (
          <>{t('sweep.yourStayAt')} <strong>{listing.name}</strong> {t('sweep.isBooked')}</>
        )}
      </p>
      <div className="mb-3 rounded-lg bg-bg-muted p-3 text-xs text-text-secondary">
        <div>{t('sweep.booking', { bookingId })}</div>
        <div>{format(checkIn, 'MMM d')} &ndash; {format(checkOut, 'MMM d')} &middot; {formatNightCount(nights)}</div>
      </div>
      {/* target="_blank" + rel="noopener noreferrer": this widget runs inside a 600px iframe on a
          third-party site. A normal same-tab navigation would drag the entire embed away from the
          confirmation and load the full guest portal inside that cramped frame -- opening a new
          tab is what actually gets the guest back to their reservation. */}
      <a
        href={bookingHref}
        target="_blank"
        rel="noopener noreferrer"
        data-testid="embed-confirmation-link"
        className="mb-3 inline-block text-sm font-semibold underline"
        style={{ color: brand }}
      >
        {t('sweep.viewOrManageYourBooking')}
      </a>
      <p className="text-xs text-text-muted">
        {t('sweep.aConfirmationHasBeenSentTo')}
      </p>
    </div>
  );
}

// ── Main component ──────────────────────────────────────────────────────────

export default function EmbedPage() {
  const { t } = useTranslation();
  const { embedKey: routeEmbedKey } = useParams<{ embedKey: string }>();
  const embedKey = routeEmbedKey ?? '';
  const [config, setConfig] = useState<EmbedConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);

  // Booking state
  const [step, setStep] = useState<Step>('select');
  const [selectedListing, setSelectedListing] = useState<EmbedListingSummary | null>(null);
  const [checkIn, setCheckIn] = useState<Date | null>(null);
  const [checkOut, setCheckOut] = useState<Date | null>(null);
  const [guests, setGuests] = useState(2);
  const [party, setParty] = useState<EmbedPartySelection | null>(null);
  const [bookingResult, setBookingResult] = useState<BookingResult | null>(null);

  // Fetch config
  useEffect(() => {
    if (!embedKey) { setError(t('sweep.missingEmbedKey')); setLoading(false); return; }
    let cancelled = false;
    const base = getApiBaseUrl().replace(/\/$/, '');
    fetch(`${base}/api/public/embed/${encodeURIComponent(embedKey)}/config`, {
      headers: { Accept: 'application/json', ...embedSurfaceHeaders() },
    })
      .then(async (r) => { if (!r.ok) throw new Error(serverReason(await r.json().catch(() => null)) ?? ''); return r.json(); })
      .then((raw) => { if (!cancelled) setConfig(normalizeConfig(raw as Record<string, unknown>)); })
      .catch((e: unknown) => { if (!cancelled) setError(guestErrorText(e, '')); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [embedKey]);

  // Auto-select single listing
  useEffect(() => {
    if (config && config.listings.length === 1 && step === 'select') {
      setSelectedListing(config.listings[0]);
      setStep('dates');
    }
  }, [config, step]);

  // Height postMessage
  useEffect(() => {
    if (!embedKey || !config) return;
    let lastSentHeight = -1;
    const send = () => {
      const h = containerRef.current?.scrollHeight ?? document.body.scrollHeight;
      if (h === lastSentHeight) return;
      lastSentHeight = h;
      try { window.parent.postMessage({ type: 'atlas-embed-resize', embedKey, height: h }, '*'); } catch { /* noop */ }
    };
    send();
    const stopObserving = observeElementResize(containerRef.current, send);
    window.addEventListener('resize', send);
    const id = window.setInterval(send, 1000);
    return () => { stopObserving(); window.removeEventListener('resize', send); window.clearInterval(id); };
  }, [embedKey, config, loading, step, selectedListing, bookingResult]);

  const brand = config?.brandColor?.trim() || '#0f766e';

  if (loading) {
    return (
      <div data-testid="embed-loading" role="status" aria-live="polite" aria-busy="true"
        className="min-h-24 bg-bg-primary p-6 font-sans text-text-primary">
        {t('sweep.loadingBookingWidget')}
      </div>
    );
  }

  if (error || !config) {
    return (
      <div data-testid="embed-error" role="alert"
        className="min-h-24 border border-border-subtle bg-bg-surface p-6 font-sans text-support-error">
        {t('sweep.bookingWidgetUnavailable')} {error ? `(${error.slice(0, 200)})` : ''}
      </div>
    );
  }

  if (!config.isLiveEligible) {
    return (
      <div data-testid="embed-not-eligible"
        className="border border-border-subtle bg-bg-surface p-6 font-sans text-text-primary rounded-xl">
        <h3 className="m-0 font-semibold">{t('sweep.bookingNotAvailable')}</h3>
        <p className="mt-2 text-text-secondary">
          {t('sweep.thisPropertyIsNotCurrentlyTaking')}
        </p>
      </div>
    );
  }

  if (config.listings.length === 0) {
    return (
      <div data-testid="embed-no-listings"
        className="border border-border-subtle bg-bg-surface p-6 font-sans text-text-primary rounded-xl">
        <h3 className="m-0 font-semibold">{t('sweep.noStaysAvailable')}</h3>
        <p className="mt-2 text-text-secondary">{t('sweep.checkBackSoonForAvailableStays')}</p>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      data-testid="embed-widget"
      data-embed-key={embedKey}
      data-tenant-slug={config.tenantSlug}
      className="mx-auto max-w-[480px] bg-bg-primary p-4 font-sans text-text-primary"
    >
      {/* Header */}
      <div className="mb-4 flex items-center gap-3">
        {config.logoUrl && (
          <img src={config.logoUrl} alt={`${config.tenantName} logo`} className="h-10 w-10 rounded-lg object-contain" />
        )}
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-bold">{config.tenantName}</div>
          {config.tagline && <div className="truncate text-xs text-text-secondary">{config.tagline}</div>}
        </div>
      </div>

      {/* TASK-10178 part 1: always mounted (never conditionally removed) so its TEXT changing
          on every step transition is what triggers the announcement -- a newly-mounted
          role="status" element is less reliably picked up by assistive tech than one whose
          content changes in place. Visually hidden; carries no visible design change. */}
      <div role="status" aria-live="polite" className="sr-only">
        {stepAnnouncementText(step, config.listings.length)}
      </div>

      {/* Steps */}
      {step === 'select' && config.listings.length > 1 && (
        <ListingSelector listings={config.listings} onSelect={(l) => { setSelectedListing(l); setStep('dates'); }} />
      )}

      {step === 'dates' && selectedListing && (
        <DateGuestPicker
          listing={selectedListing}
          brand={brand}
          onConfirm={(ci, co, g, p) => { setCheckIn(ci); setCheckOut(co); setGuests(g); setParty(p ?? null); setStep('details'); }}
        />
      )}

      {step === 'details' && selectedListing && checkIn && checkOut && (
        <GuestDetailsForm
          listing={selectedListing}
          tenantName={config.tenantName}
          tenantSlug={config.tenantSlug}
          checkIn={checkIn}
          checkOut={checkOut}
          guests={guests}
          party={party}
          brand={brand}
          onBack={() => setStep('dates')}
          onBook={(result) => { setBookingResult(result); setStep('confirmed'); }}
        />
      )}

      {step === 'confirmed' && selectedListing && checkIn && checkOut && bookingResult && (
        <ConfirmationView
          bookingId={bookingResult.bookingId}
          bookingToken={bookingResult.bookingToken}
          awaitingApproval={bookingResult.awaitingApproval}
          listing={selectedListing}
          checkIn={checkIn}
          checkOut={checkOut}
          brand={brand}
        />
      )}

      {/* Footer */}
      <div className="mt-4 text-center text-[10px] text-text-muted">
        <PoweredByAtlasLink slug={config.tenantSlug} medium="embed" className="underline-offset-2 hover:underline" />
      </div>
    </div>
  );
}
