/**
 * Founder ruling 2026-10-19 (website booking overhaul): everything the details/payment step needs to know about
 * the LISTING OWNER — the host's own house rules, the host's own WhatsApp / phone, and whether the host can take an
 * online payment at all. Read from `GET /api/public/listings/{id}/checkout-info`, which resolves the listing's own
 * tenant, so it is correct on a host's own site, on the atlastays.com marketplace and in the embed widget alike.
 *
 * Never falls back to Atlas's own number: a host with no number returns null and the portal shows no WhatsApp button.
 */
import { buildApiUrl, getStorefrontPricingHeaders } from '@/api/client';
import {
  normalizeCustomCheckoutFields,
  type CustomCheckoutFieldDef,
} from '@/api/customCheckoutFields';

export interface ListingCheckoutInfo {
  listingId: number;
  hostName: string | null;
  /** True only when the host wrote any rule — the required "I accept the house rules" tick shows only then. */
  hasHouseRules: boolean;
  houseRulesText: string | null;
  houseRulesPdfUrl: string | null;
  /** Raw structured-rules JSON object (smoking, pets, parties, kidsWelcome, quietHoursStart/End). */
  houseRulesStructuredJson: string | null;
  /** The HOST's WhatsApp number, digits only (null when none). */
  hostWhatsAppDigits: string | null;
  /** The HOST's phone for a call link, digits only (null when none). */
  hostPhoneDigits: string | null;
  bookingMode: string | null;
  /** False means hand the guest to the host instead of calling POST /api/Razorpay/order. */
  onlinePaymentsAvailable: boolean;
  /** GUEST-201 / PAY-1158: 'ATLASTAYS' when the guest pays on atlastays.com; absent means the host collects. */
  paymentCollectedBy?: 'ATLASTAYS';
  /** GUEST-199: atlastays.com only, the host has not accepted the terms. Absent means no. */
  messageHostOnly?: boolean;
  /** TASK-1039977 / PAY-006: Refundable security deposit configured on the listing (null/0 = none). */
  securityDepositAmount?: number | null;
  /** TASK-10299273: True when the host allows pets on this listing. */
  petsAllowed?: boolean;
  /** TASK-10299273: Optional per-stay pet fee configured by the host (null/0 = free). */
  petFeePerStay?: number | null;
  /** PAY-1130: Optional host-configured custom checkout fields (max 3: text, number, dropdown). */
  customFields?: CustomCheckoutFieldDef[] | null;
  customFieldsScopeKey?: string | null;
  /** PAY-1135: Per-property checkout payment rail display order & default rail. */
  paymentMethodOrder?: string[] | null;
  defaultPaymentMethod?: string | null;
  /** TASK-10300080: True only when the listing's host is GST-registered and can issue B2B GST invoices. */
  canIssueGstInvoice?: boolean;
}

const asString = (v: unknown): string | null => (typeof v === 'string' && v.trim().length > 0 ? v : null);

/** Returns null when the listing is unknown or the request fails; callers must treat null as "no extra info" and never block a booking on it. */
export async function fetchListingCheckoutInfo(
  listingId: number,
  explicitTenant?: string | null,
  signal?: AbortSignal,
): Promise<ListingCheckoutInfo | null> {
  if (!Number.isFinite(listingId) || listingId <= 0) return null;
  try {
    const res = await fetch(buildApiUrl(`/api/public/listings/${Math.trunc(listingId)}/checkout-info`), {
      headers: { Accept: 'application/json', ...getStorefrontPricingHeaders(explicitTenant) },
      signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Record<string, unknown>;
    return {
      listingId: Number(data.listingId ?? listingId),
      hostName: asString(data.hostName),
      hasHouseRules: data.hasHouseRules === true,
      houseRulesText: asString(data.houseRulesText),
      houseRulesPdfUrl: asString(data.houseRulesPdfUrl),
      houseRulesStructuredJson: asString(data.houseRulesStructuredJson),
      hostWhatsAppDigits: asString(data.hostWhatsAppDigits),
      hostPhoneDigits: asString(data.hostPhoneDigits),
      bookingMode: asString(data.bookingMode),
      // Unknown or missing is treated as "available": the order endpoint stays the final judge.
      onlinePaymentsAvailable: data.onlinePaymentsAvailable !== false,
      ...(data.messageHostOnly === true ? { messageHostOnly: true } : {}),
      ...(data.paymentCollectedBy === 'ATLASTAYS' ? { paymentCollectedBy: 'ATLASTAYS' as const } : {}),
      securityDepositAmount: (() => {
        const raw = data.securityDepositAmount ?? data.SecurityDepositAmount;
        if (raw == null || raw === '') return null;
        const n = Number(raw);
        return Number.isFinite(n) && n > 0 ? n : null;
      })(),
      petsAllowed: Boolean(data.petsAllowed ?? data.PetsAllowed),
      petFeePerStay: (() => {
        const raw = data.petFeePerStay ?? data.PetFeePerStay;
        if (raw == null || raw === '') return null;
        const n = Number(raw);
        return Number.isFinite(n) && n >= 0 ? n : null;
      })(),
      customFields: (() => {
        const normalized = normalizeCustomCheckoutFields(data.customFields ?? data.CustomFields);
        return normalized.length > 0 ? normalized : null;
      })(),
      customFieldsScopeKey: asString(data.customFieldsScopeKey ?? data.CustomFieldsScopeKey),
      paymentMethodOrder: (() => {
        const raw = data.paymentMethodOrder ?? data.PaymentMethodOrder;
        if (!Array.isArray(raw)) return null;
        const cleaned = raw.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim().toLowerCase());
        return cleaned.length > 0 ? cleaned : null;
      })(),
      defaultPaymentMethod: asString(data.defaultPaymentMethod ?? data.DefaultPaymentMethod)?.toLowerCase() ?? null,
      ...(typeof (data.canIssueGstInvoice ?? data.CanIssueGstInvoice) === 'boolean'
        ? { canIssueGstInvoice: Boolean(data.canIssueGstInvoice ?? data.CanIssueGstInvoice) }
        : {}),
    };
  } catch {
    return null;
  }
}
