import { buildApiUrl, getApiHeaders } from './client';
import { getCurrentOriginHost, normalizeOriginHost } from '@/lib/originHost';
import { serverReason } from '@/utils/serverReason';

export interface MultiRoomOption {
  listingId: number;
  name: string;
  maxGuests: number;
  availableBeds?: number;
  accommodationType?: string | null;
  nightlyRate: number;
  totalStayAmount: number;
  photoUrl?: string | null;
}

export interface MultiRoomOptionsResponse {
  enabled: boolean;
  maxRoomsPerBooking: number;
  propertyId: number;
  propertyName: string;
  currency: string;
  rooms: MultiRoomOption[];
}

export interface MultiRoomSelectionPayload {
  listingId: number;
  guests: number;
  includeBreakfast?: boolean;
  hasPets?: boolean;
  listingRatePlanId?: number | null;
  bunkPreference?: 'Lower' | 'Upper' | 'Any';
  dormGenderKind?: 'Mixed' | 'FemaleOnly';
  /** GCP-086: optional child ages (0..17) for child-tier pricing & dorm minimum-age checks. */
  childAges?: number[];
}

export interface MultiRoomOrderRequestPayload {
  rooms: MultiRoomSelectionPayload[];
  checkinDate: string;
  checkoutDate: string;
  currency?: string;
  channel?: string;
  bookingSource?: string;
  /** GUEST-166: normalized booking website domain (e.g. `atlastays.com`, `myvilla.in`). */
  originHost?: string;
  holdGroupReference?: string;
  holdToken?: string;
  /** GCP-066: add-ons for the whole order; the server adds them once, to the first room's booking. */
  selectedAddOns?: Array<{ addOnServiceId: number; quantity: number }>;
  /** GCP-028: infants travelling with the party, stored on the first room's booking. */
  infants?: number;
  guestInfo?: {
    name: string;
    email: string;
    phone: string;
    marketingWhatsAppOptIn?: boolean;
  };
  guestConsentAccepted: boolean;
  guestPurposeConsents?: Record<string, boolean>;
  houseRulesAccepted?: boolean;
  dormGenderAcknowledged?: boolean;
  securityDepositAccepted?: boolean;
  primaryGuestAge?: number;
  partySizeConfirmed?: boolean;
  offSessionMandateOptIn?: boolean;
  offSessionMandateConsentText?: string;
  notes?: string;
  guestNationality?: string;
}

export interface MultiRoomQuoteLine {
  bookingId: number;
  listingId: number;
  listingName: string;
  guests: number;
  baseAmount: number;
  convenienceFeeAmount: number;
  finalAmount: number;
}

export interface MultiRoomOrderResponse {
  isHoldOnly: boolean;
  groupReference: string;
  holdToken?: string | null;
  bookingToken?: string | null;
  holdExpiresAtUtc: string;
  keyId?: string | null;
  orderId?: string | null;
  amount: number;
  currency: string;
  leadBookingId: number;
  bookingIds: number[];
  rooms: MultiRoomQuoteLine[];
}

export async function fetchMultiRoomOptions(
  listingId: number,
  checkIn: string,
  checkOut: string,
  tenantSlug?: string | null,
  signal?: AbortSignal,
): Promise<MultiRoomOptionsResponse | null> {
  if (!Number.isFinite(listingId) || listingId <= 0 || !checkIn || !checkOut) return null;
  const url = new URL(buildApiUrl('/api/Razorpay/multi-room-options'));
  url.searchParams.set('listingId', String(listingId));
  url.searchParams.set('checkIn', checkIn);
  url.searchParams.set('checkOut', checkOut);

  const res = await fetch(url.toString(), {
    signal,
    headers: getApiHeaders(tenantSlug),
  });
  if (!res.ok) return null;
  return (await res.json()) as MultiRoomOptionsResponse;
}

export async function createMultiRoomOrder(
  payload: MultiRoomOrderRequestPayload,
  tenantSlug?: string | null,
): Promise<MultiRoomOrderResponse> {
  const originHost = normalizeOriginHost(payload.originHost) ?? getCurrentOriginHost();
  const bodyPayload: MultiRoomOrderRequestPayload = originHost
    ? { ...payload, originHost }
    : payload;
  const res = await fetch(buildApiUrl('/api/Razorpay/multi-room-order'), {
    method: 'POST',
    headers: {
      ...getApiHeaders(tenantSlug),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(bodyPayload),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      serverReason(body) ?? 'Could not complete multi-room reservation. Please review your selected rooms.',
    ) as Error & { status?: number; code?: string; listingId?: number; roomName?: string; response?: { status: number; data: unknown } };
    err.status = res.status;
    // Same shape as a refused axios call, so the checkout page treats both checkouts alike.
    err.response = { status: res.status, data: body };
    err.code = typeof body?.code === 'string' ? body.code : undefined;
    err.listingId = typeof body?.listingId === 'number' ? body.listingId : undefined;
    err.roomName = typeof body?.roomName === 'string' ? body.roomName : undefined;
    throw err;
  }
  return body as MultiRoomOrderResponse;
}
