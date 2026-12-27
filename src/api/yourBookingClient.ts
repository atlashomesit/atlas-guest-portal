import { buildApiUrl, getApiHeaders } from './client';
import { isMarketplaceMode } from '@/tenant/tenantResolver';
import { serverReason } from '@/utils/serverReason';

/**
 * TASK-10299444 / TASK-10299437: the guest's "Your booking" page data. The signed token in the link is the only credential and it names the tenant, so on the
 * marketplace host (where the WhatsApp button opens) no tenant header is sent at all; on a host's own site the host's tenant header goes along and the server
 * refuses a token that belongs to another tenant (same plain "link not valid" answer as an expired or tampered one).
 */
export interface YourBookingReceiptRow { label: string; value: string }

export interface YourBookingData {
  guestFirstName: string;
  homeName: string;
  brand: string | null;
  checkInDate: string;
  checkInTime: string | null;
  checkOutDate: string;
  checkOutTime: string | null;
  nights: number;
  reference: string;
  status: 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'no_show' | 'pending';
  isCancelled: boolean;
  statusMessage: string | null;
  directionsUrl: string | null;
  propertyAddress?: string | null;
  googleMapsUrl?: string | null;
  propertyLatitude?: number | null;
  propertyLongitude?: number | null;
  receipt: {
    title: string;
    note: string;
    currency: string;
    total: number;
    amountReceived: number | null;
    balance: number;
    paidThroughBookingSite: boolean;
    rows: YourBookingReceiptRow[];
    pdfPath: string;
  };
  houseRules: { text: string | null; pdfUrl: string | null } | null;
  otherRules: { json: string } | null;
  cancellationPolicy: {
    policyName: string | null;
    headline: string;
    detail: string;
    refundFreeUntilUtc: string | null;
    timezoneId: string | null;
  };
  agreementLine: string;
  supportPhone: string | null;
  /** CRM-150: booleans only so masked-OTA guests can share a direct WhatsApp number. */
  guestHasDeliverablePhone?: boolean | null;
  marketingWhatsAppOptIn?: boolean | null;
  /** BNB-122: explicit DPDP opt-in for the post-checkout repeat-guest direct rebook pass. */
  directRebookConsentGranted?: boolean | null;
  /** NOTIF-208: true when booking originated from an OTA travel site (hides direct-booking marketing). */
  isOtaBooking?: boolean | null;
  /** MKT-125 / marketplace#1: Signed, expiring Rebooking Assist token & URL emitted when booking is cancelled or has a mismatch claim. */
  rebookingAssistToken?: string | null;
  rebookingAssistUrl?: string | null;
  hasListingMismatchClaim?: boolean | null;
  listingMismatchCategory?: string | null;
  canClaimListingMismatch?: boolean | null;
}

export interface YourBookingMismatchClaimRequest {
  category: 'photos_do_not_match' | 'missing_amenities' | 'unsafe_or_unclean' | 'wrong_property';
  description: string;
  photoUrls?: string[];
}

export interface YourBookingMismatchClaimResult {
  ok: boolean;
  rebookingAssistToken?: string | null;
  rebookingAssistUrl?: string | null;
  marketplaceRebookingAssistUrl?: string | null;
  error?: string;
}

export async function submitYourBookingMismatchClaim(
  token: string,
  payload: YourBookingMismatchClaimRequest,
): Promise<YourBookingMismatchClaimResult> {
  try {
    const res = await fetch(
      buildApiUrl(`/api/public/your-booking/${encodeURIComponent(token)}/mismatch-claim`),
      {
        method: 'POST',
        headers: { ...headers(), 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    const body = (await res.json().catch(() => null)) as {
      rebookingAssistToken?: string | null;
      rebookingAssistUrl?: string | null;
      marketplaceRebookingAssistUrl?: string | null;
      error?: string;
      message?: string;
    } | null;
    if (!res.ok) {
      return {
        ok: false,
        error: serverReason(body) ?? undefined,
      };
    }
    return {
      ok: true,
      rebookingAssistToken: body?.rebookingAssistToken ?? null,
      rebookingAssistUrl: body?.rebookingAssistUrl ?? null,
      marketplaceRebookingAssistUrl: body?.marketplaceRebookingAssistUrl ?? null,
    };
  } catch {
    return { ok: false };
  }
}

export interface DirectPassOptInRequest {
  phone: string;
  email?: string;
  directRebookConsent: boolean;
}

export interface DirectPassOptInResult {
  ok: boolean;
  error?: string;
  message?: string;
}

export async function submitYourBookingDirectPassOptIn(
  token: string,
  payload: DirectPassOptInRequest,
): Promise<DirectPassOptInResult> {
  try {
    const res = await fetch(
      buildApiUrl(`/api/public/your-booking/${encodeURIComponent(token)}/direct-pass-opt-in`),
      {
        method: 'POST',
        headers: { ...headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    const body = (await res.json().catch(() => null)) as { error?: string; message?: string } | null;
    if (!res.ok) {
      return {
        ok: false,
        error: body?.error ?? 'REQUEST_FAILED',
        message: serverReason(body) ?? 'Please enter a valid personal mobile number and email address.',
      };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'NETWORK_ERROR', message: 'Could not save right now. Please try again.' };
  }
}

export type YourBookingResult =
  | { kind: 'ok'; data: YourBookingData }
  | { kind: 'invalid' }
  | { kind: 'error' };

function headers(): Record<string, string> {
  return isMarketplaceMode() ? {} : getApiHeaders();
}

export function yourBookingReceiptUrl(token: string): string {
  return buildApiUrl(`/api/public/your-booking/${encodeURIComponent(token)}/receipt.pdf`);
}

export async function fetchYourBooking(token: string): Promise<YourBookingResult> {
  try {
    const res = await fetch(buildApiUrl(`/api/public/your-booking/${encodeURIComponent(token)}`), { headers: headers() });
    if (res.status === 404) return { kind: 'invalid' };
    if (!res.ok) return { kind: 'error' };
    return { kind: 'ok', data: (await res.json()) as YourBookingData };
  } catch {
    return { kind: 'error' };
  }
}

export interface YourBookingHostelEvent {
  id: string;
  title: string;
  eventDate: string;
  startTimeIst?: string | null;
  location?: string | null;
  notes?: string | null;
  isRecurring?: boolean;
  rsvpCount: number;
  myRsvp: boolean;
}

export async function fetchYourBookingHostelEvents(token: string): Promise<YourBookingHostelEvent[]> {
  try {
    const res = await fetch(
      buildApiUrl(`/api/public/your-booking/${encodeURIComponent(token)}/hostel-events`),
      { headers: headers() },
    );
    if (!res.ok) return [];
    const body = (await res.json().catch(() => null)) as { items?: YourBookingHostelEvent[] } | null;
    return Array.isArray(body?.items) ? body.items : [];
  } catch {
    return [];
  }
}

export async function rsvpYourBookingHostelEvent(
  token: string,
  eventId: string,
  attending: boolean,
): Promise<{ ok: boolean; attending?: boolean; rsvpCount?: number }> {
  try {
    const res = await fetch(
      buildApiUrl(
        `/api/public/your-booking/${encodeURIComponent(token)}/hostel-events/${encodeURIComponent(eventId)}/rsvp`,
      ),
      {
        method: 'POST',
        headers: { ...headers(), 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ attending }),
      },
    );
    if (!res.ok) return { ok: false };
    const body = (await res.json().catch(() => null)) as { attending?: boolean; rsvpCount?: number } | null;
    return { ok: true, attending: body?.attending ?? attending, rsvpCount: body?.rsvpCount };
  } catch {
    return { ok: false };
  }
}
