import { feeAmount, feePercent, paymentFeeCopy } from "../../utils/paymentFeeCopy";
import { formatPackageItemBasis } from '@/utils/packageBasisLabel';
/**
 * TASK-2612: GuestDetailsPage — step 2 of the two-step booking flow.
 *
 * FOUNDER RULED 2026-10-19: the 10-minute hold (which also closes the night on every OTA) starts when the guest
 * taps PAY, not at Reserve. UnitBookingWidget Reserve now only hands over the stay (listing, dates, guests, quote)
 * through BookingContext — no hold, no clock. This page collects the details and the required house-rules tick; at
 * Pay it re-checks the nights and starts the hold (POST /api/Razorpay/order, init-hold), then submits the
 * final-charge POST /api/Razorpay/order and opens the Razorpay modal. If the nights are gone it says so BEFORE any
 * money moves. "Try again" inside the window keeps the same hold; the countdown shows only while a hold is live.
 *
 * Visual: matches Claude Design bundle (post-reserve-checkout) exactly.
 * CSS: .gd-* tokens verbatim from styles.css in bundle.
 * Copy: verbatim from handoff.jsx CopyTable.
 * Icons: inline SVGs from icons.jsx in bundle.
 * Layout: desktop two-col (560px + 380px), mobile sticky header + pay bar.
 */

import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { dayEventOf, restoreDayEvent, type SavedDayEvent } from '@/utils/savedDayEvent';
import axios from 'axios';
import { Lock, ShieldCheck } from 'lucide-react';
import { useBooking, type BookingPriceBreakdown } from '@/contexts/BookingContext';
import { useCurrency } from '@/contexts/CurrencyContext';
import { useTranslation } from '@/i18n';
import CheckoutVoiceEntry from '@/components/support/CheckoutVoiceEntry';
import { buildApiUrl, getApiHeaders, getOrderRequestHeaders, isMarketplacePricingSurface } from '@/api/client';
import { useCheckoutBranding } from '@/tenant/checkoutBranding';
import { normalizePromoCodeInput } from '@/utils/promoCodeInput';
import { clearStoredPromo, readLinkPromo } from '@/utils/linkPromo';
import {
  clampNationalDigits,
  getGuestDialOption,
  GUEST_DIAL_OPTIONS,
  toGuestPhoneE164,
  toRazorpayContactDigits,
} from '@/utils/guestPhoneDial';
import {
  canTenantIssueGstInvoice,
  getCachedListingTenantContext,
  getTenantContext,
} from '@/tenant/tenantContext';
import { getTenantOverrides } from '@/tenant/tenantOverrides';
import {
  hasDirectUpiQrRail,
  hasOnlinePaymentRail,
  hasRazorpayRail,
  isTenantNotTakingBookings,
  isTenantTrialPayAtPropertyOnly,
  NOT_TAKING_BOOKINGS_COPY,
  TRIAL_PAY_AT_PROPERTY_COPY,
} from '@/tenant/paymentRail';
import { getGuestDataProcessingEntityName, getTenantBrandName } from '@/tenant/displayBrand';
import { formatCurrency } from '@/utils/formatting';
import { formatDateInTimezone } from '@/utils/dateHelpers';
import { TerminalCheckoutOutcomeEvents, track } from '@/lib/events';
import { trackMetaInitiateCheckout, trackMetaPurchase } from '@/utils/metaPixel';
import { isRazorpayDomainOrBusinessFailure, mapRazorpayFailureCode } from '@/utils/razorpayGuestErrors';
import {
  failureDetailsFromRazorpayEvent,
  reportPaymentFailure,
  requestHostedPaymentFallback,
  type PaymentFailureDetails,
} from '@/api/paymentFailureClient';
import { createRazorpayWindowWatch, isRazorpayContainerVisible } from '@/utils/razorpayWindowWatch';
import {
  isServerTotalConfirmRequired,
  razorpayOrderAmountInrToPaise,
} from '@/utils/razorpayOrderAmount';
import {
  formatDisplayNumber,
  getContactEmail,
  getTelLink,
  getWhatsAppLink,
  isLegacyAtlasAdminPhone,
  MARKETPLACE_PRIMARY_PHONE,
} from '@/config/contact';
import { StayPreferenceChips } from '@/components/booking/StayPreferenceChips';
import {
  addOnGuestFee,
  computeCheckoutTotal,
  resolveCheckoutChargeReconciliation,
  stayIncludesWeekendNight,
} from '@/utils/guestPriceEstimate';
import {
  buildRazorpayCheckoutDisplayConfig,
  isMobileCheckoutUserAgent,
} from '@/utils/razorpayCheckoutOptions';
import {
  resolveFreeCancellationTrustCopy,
  type FreeCancellationTrustCopy,
} from '@/utils/cancellationPolicy';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useStickyBarOffset } from '@/hooks/useStickyBarOffset';
import CookieConsentBanner from '@/components/CookieConsentBanner';
import { FeeInfoTip } from '@/components/ui/FeeInfoTip';
import BookDirectPerks from '@/components/trust/BookDirectPerks';
import PhonePriceDetails from './PhonePriceDetails';
import { useIsPhone } from '@/hooks/useIsPhone';
import DirectBookingTrustCallout from '@/components/booking/DirectBookingTrustCallout';
import CancellationMilestoneTimeline from '@/components/booking/CancellationMilestoneTimeline';
import PricingTierDisplay from '@/components/pricing/PricingTierDisplay';
import { fetchListingById, fetchListingCotAvailability, type PublicCotAvailability } from '@/api/listingClient';
import { useListingPhotosFromApi } from '@/contexts/ListingPhotosContext';
import { fetchGuestPriceBreakdown } from '@/api/pricingClient';
import { fetchListingCheckoutInfo, type ListingCheckoutInfo } from '@/api/checkoutInfoClient';
import { isMessageHostOnly } from '@/tenant/messageHost';
import { isPaidOnAtlastays } from '@/tenant/paymentCollector';
import {
  fetchCustomCheckoutFields,
  normalizeCustomCheckoutFields,
  validateAndStoreCustomCheckoutFields,
  validateCustomCheckoutFieldValues,
  type CustomCheckoutFieldDef,
  type CustomCheckoutFieldValidationCode,
} from '@/api/customCheckoutFields';
import { CustomCheckoutFieldsSection } from '@/components/checkout/CustomCheckoutFieldsSection';
import { HouseRulesAcceptance } from '@/components/checkout/HouseRulesAcceptance';
import { CompanyGstFields } from '@/components/checkout/CompanyGstFields';
import { IndianPinAddressFields } from '@/components/forms/IndianPinAddressFields';
import { FamilyHomestayPolicyNotice } from '@/components/checkout/FamilyHomestayPolicyNotice';
import { StayingGuestFields, validateStayingGuestInput } from '@/components/checkout/StayingGuestFields';
import { normalizeGstin, validateCompanyGstInput } from '@/utils/gstin';
import { directDiscountFigure } from '@/utils/directBookingPrice';
import { mayShowStruckPrice, promoBadgeLabel } from '@/tenant/struckPrice';
import { getListingDisplayName } from '@/lib/listingDisplayName';
import { GuestCheckoutPaymentBadges } from '@/components/booking/GuestCheckoutPaymentBadges';
import { DormGenderAcknowledgement } from '@/components/hostel/DormGenderAcknowledgement';
import { DormAgeAcknowledgement } from '@/components/hostel/DormAgeAcknowledgement';
import { fetchSignedInGuestProfile, type VerifiedIdSummary } from '@/api/guestAuthProfileClient';
import { PaymentPlanSelector, type PaymentPlanChoice } from '@/components/checkout/PaymentPlanSelector';
import { allocateChildrenAcrossMultiRooms, createMultiRoomOrder } from '@/api/multiRoomClient';
import { ageYearsFromDob, dormNeedsAgeAcknowledgement, dormNeedsGenderAcknowledgement, isHostelDormType, readDormListingFields, type DormGenderPolicy } from '@/utils/dormListing';
import { hostCallDigits } from '@/utils/hostCallDigits';
import { PaymentFailedPanel } from '@/components/checkout/PaymentFailedPanel';
import { BlockedGuestNotice, isBlockedGuestError, type BlockedGuestErrorPayload } from '@/components/checkout/BlockedGuestNotice'; // BNB-040 / ENG-090
import { UpiPaymentPanel } from '@/components/checkout/UpiPaymentPanel';
import { parseUpiOrder, type UpiOrder } from '@/utils/upiCheckout';
import { reportUpiPaid } from '@/api/payment';
import { buildHostFailureContact } from '@/utils/hostPaymentFailure';
import { getIstCalendarDate, toCalendarISO, istInstantFromCalendarDate } from '@/utils/date';
import { resolveListing } from '@/utils/listingResolver';
import { isMarketplaceHostname, isMarketplaceMode } from '@/tenant/tenantResolver';
import { isProviderNotConfiguredError } from '@/components/availability/unitBookingPaymentOrderErrors';
import { isPricingNotConfiguredError, pricingNotConfiguredMessage } from '@/utils/pricingNotConfigured';
import { ADS_MEASUREMENT_CONSENT_SEGMENTS, resolveAdsMeasurementWho } from '@/content/consent/adsMeasurementConsent';
import { readVoiceCallId } from '@/utils/voiceCallAttribution';
import { captureDirectLeadAttribution, resolveDirectLeadSrc } from '@/utils/directLeadAttribution';
import { recordMarketplaceFunnelEvent } from '@/api/marketplaceFunnel';
import { getCurrentOriginHost } from '@/lib/originHost';
import {
  captureAbandonedCheckoutContact,
  captureBookingIntent,
  fetchBookingIntentPrefill,
  readCheckoutRecoveryPrefill,
} from '@/utils/abandonedCheckout';
import { guestErrorText, serverReason } from '@/utils/serverReason';
import {
  formatAdultsChildrenLimitLabel,
  parseOptionalNonNegativeInt,
  parseOptionalPositiveInt,
  resolveAdultsChildrenErrorKey,
} from '@/utils/guestLimits';

/** TASK-5183: fire-and-forget hard-delete of PaymentPending draft when checkout is abandoned. */
function abandonPaymentPendingCheckout(
  bookingId: number | null | undefined,
  token: string | null | undefined,
  tenantSlug?: string | null,
): void {
  if (!bookingId || bookingId <= 0) return;
  const t = typeof token === 'string' ? token.trim() : '';
  if (!t) return;
  const url = buildApiUrl(
    `/api/guest/bookings/${bookingId}/abandon-checkout?t=${encodeURIComponent(t)}`,
  );
  try {
    void fetch(url, {
      method: 'POST',
      headers: getApiHeaders(tenantSlug),
      keepalive: true,
    });
  } catch {
    /* fire-and-forget — TTL worker is the backstop */
  }
}

// ── Types ────────────────────────────────────────────────────────────────────

interface AddOnService {
  addOnServiceId: number;
  name: string;
  description?: string | null;
  price: number;
  priceType: string;
  /** GCP-078: how many are still free for these dates; absent or null when the host set no number. */
  maxQuantity?: number | null;
}

const ADD_ON_MAX_QTY = 5;

/** GCP-078: the guest ceiling stays 5; a host who owns fewer lowers it for the stay. */
function addOnMaxQty(ao: AddOnService): number {
  return Math.min(ADD_ON_MAX_QTY, ao.maxQuantity ?? ADD_ON_MAX_QTY);
}

function addOnLineTotal(
  ao: AddOnService,
  qty: number,
  stayNights: number,
  guestCount: number,
): number {
  if (qty <= 0) return 0;
  const type = (ao.priceType || 'per_stay').toLowerCase().replace(/-/g, '_');
  const unit = ao.price * qty;
  if (type.includes('night')) return unit * Math.max(1, stayNights);
  if (type.includes('guest')) return unit * Math.max(1, guestCount);
  return unit;
}

function addOnPriceHint(priceType: string, stayNights: number, guestCount: number): string {
  const type = (priceType || 'per_stay').toLowerCase();
  if (type.includes('night')) return `× ${Math.max(1, stayNights)} night${stayNights === 1 ? '' : 's'}`;
  if (type.includes('guest')) return `× ${Math.max(1, guestCount)} guest${guestCount === 1 ? '' : 's'}`;
  return 'per stay';
}

// ── Inline SVG icons (verbatim from bundle icons.jsx) ─────────────────────

const IconChevronDown = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="6 9 12 15 18 9"/></svg>
);
const IconChevronLeft = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>
);
const IconLock = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
);
const IconClock = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
);
const IconCheck = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg>
);
const IconWhatsApp = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.5 14.4c-.3-.1-1.7-.8-2-.9-.3-.1-.5-.1-.6.1-.2.3-.7.9-.9 1-.2.2-.3.2-.6.1-.3-.1-1.2-.4-2.3-1.4-.9-.7-1.4-1.7-1.6-2-.2-.3 0-.4.1-.6.1-.1.3-.3.4-.5.1-.2.2-.3.3-.5.1-.2 0-.4 0-.5l-.9-2.1c-.2-.5-.4-.4-.6-.4h-.5c-.2 0-.5.1-.7.3-.2.3-.9.9-.9 2.2 0 1.3.9 2.5 1.1 2.7.1.2 1.8 2.8 4.5 3.9.6.3 1.1.4 1.5.5.6.2 1.2.2 1.7.1.5-.1 1.7-.7 1.9-1.3.2-.6.2-1.2.2-1.3-.1-.1-.3-.2-.6-.3zM12 2a10 10 0 0 0-8.6 15.1L2 22l4.9-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-2.9-.4-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3a8.3 8.3 0 1 1 6.9 3.7z"/></svg>
);
const IconPhone = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
);
const IconAlert = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
);
const IconEdit = ({ size = 12 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
);
const IconSpinner = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true" style={{ animation: 'gd-spin 0.9s linear infinite' }}>
    <path d="M12 3a9 9 0 1 0 9 9" />
  </svg>
);
const IconTag = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.59 13.41L13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
);
const IconGift = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 12 20 22 4 22 4 12"/><rect x="2" y="7" width="20" height="5"/><line x1="12" y1="22" x2="12" y2="7"/><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"/><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"/></svg>
);
const IconSparkles = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l1.7 4.3L18 9l-4.3 1.7L12 15l-1.7-4.3L6 9l4.3-1.7L12 3z"/><path d="M19 13l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8.8-2z"/></svg>
);
const IconNote = ({ size = 14 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="14" y2="13"/><line x1="8" y1="17" x2="12" y2="17"/></svg>
);

// ── Utilities ─────────────────────────────────────────────────────────────────

const LAST_UPI_VPA_KEY = 'atlas_last_upi_vpa';
const CHECKOUT_DRAFT_KEY = 'atlas_guest_checkout_draft';
/** TASK-2882: survive hard reload on GuestDetailsPage with a still-valid server hold. Since the 2026-10-19 founder
 *  ruling the cache holds the stay DRAFT (listing, dates, quote) from Reserve onward; the hold fields join it only
 *  once the guest has tapped Pay. */
const CHECKOUT_HOLD_KEY = 'atlas_guest_checkout_hold';
/** A stay draft untouched for this long is ignored on reload (the quote and the nights may have changed). */
const CHECKOUT_DRAFT_STALE_MS = 2 * 60 * 60 * 1000;
/** TASK-4296, TASK-4432, TASK-10298713: must match the API's CheckoutHoldConstants.HoldMinutes (10). Drives both the
 *  countdown progress baseline and the hold-expiry copy so they agree on the real duration. */
const CHECKOUT_HOLD_MINUTES = 10;

type CheckoutHoldCache = {
  /** Present only after the guest tapped Pay (the hold starts at Pay). */
  holdId?: number | null;
  holdExpiresAt?: string | null;
  holdToken?: string | null;
  /** ms since epoch of the last write; drives CHECKOUT_DRAFT_STALE_MS. */
  savedAt?: number;
  holdListingId?: number | null;
  holdPropertySlug?: string | null;
  holdUnitSlug?: string | null;
  holdTenantSlug?: string | null;
  holdListingName?: string | null;
  holdListingCoverPhotoUrl?: string | null;
  holdPriceBreakdown?: BookingPriceBreakdown | null;
  holdCancellationTier?: 'Flexible' | 'Moderate' | 'Strict' | null;
  holdCancellationWindowHours?: number | null;
  holdRefundFreeUntilUtc?: string | null; // TASK-1040050
  holdGraceHours?: number | null;
  /** HSL-011: the dorm's gender rule, so a reload keeps asking the tick. */
  holdDormGenderPolicy?: DormGenderPolicy | null;
  /** HSL-117: selected dorm gender kind on flexible dorms, preserved across reload. */
  dormGenderKind?: 'Mixed' | 'FemaleOnly' | null;
  /** HSL-034: the dorm's minimum age rule, so a reload keeps asking the age confirmation. */
  holdDormMinAge?: number | null;
  /** HSL-119: bunk preference & per-night surcharge preserved across reload. */
  holdAllowGuestBunkSelection?: boolean | null;
  holdLowerBunkSurchargePerNight?: number | null;
  bunkPreference?: 'any' | 'lower' | 'upper';
  /** NEW-GCP-114: per-room adult & child ceilings preserved across reload. */
  holdMaxAdults?: number | null;
  holdMaxChildren?: number | null;
  /** NEW-GCP-117: baby cot availability & checkout request state preserved across reload. */
  holdCotAvailable?: boolean | null;
  holdCotOptionalFeeInr?: number | null;
  cotRequested?: boolean;
  /** TASK-1039977 / PAY-006: refundable security deposit amount configured on listing. */
  holdSecurityDepositAmount?: number | null;
  /** TASK-1040087: marketplace booking origin channel preserved across refreshes. */
  holdBookingChannel?: 'marketplace' | 'ai_receptionist' | 'instagram_link' | null;
  checkIn?: string | null;
  checkOut?: string | null;
  guests?: number;
  listingRatePlanId?: number | null;
  ratePlanName?: string | null;
} & SavedDayEvent; // CLU-158: the day event survives a reload

function loadCheckoutHold(): CheckoutHoldCache | null {
  try {
    const raw = window.sessionStorage.getItem(CHECKOUT_HOLD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CheckoutHoldCache;
    // Not a usable stay draft (older cache shape, or cleared): ignore it.
    if (!(parsed?.holdListingId || parsed?.holdId) || !parsed?.checkIn || !parsed?.checkOut) return null;
    if (typeof parsed.savedAt === 'number' && Date.now() - parsed.savedAt > CHECKOUT_DRAFT_STALE_MS) {
      window.sessionStorage.removeItem(CHECKOUT_HOLD_KEY);
      return null;
    }
    // A lapsed hold is dropped but the draft stays: the guest taps Pay again, which re-checks the nights and
    // starts a fresh 10-minute hold.
    if (parsed.holdId && parsed.holdExpiresAt && new Date(parsed.holdExpiresAt).getTime() <= Date.now()) {
      return { ...parsed, holdId: null, holdExpiresAt: null, holdToken: null };
    }
    return parsed;
  } catch {
    return null;
  }
}

/** Guest PII typed on this page, persisted to sessionStorage so a reload/Back doesn't lose it. */
type CheckoutDraft = {
  name: string;
  email: string;
  phone: string;
  nationality: string;
  notes: string;
  phoneDialCode: string;
};

function loadCheckoutDraft(): Partial<CheckoutDraft> {
  try {
    const saved = window.sessionStorage.getItem(CHECKOUT_DRAFT_KEY);
    return saved ? (JSON.parse(saved) as Partial<CheckoutDraft>) : {};
  } catch {
    return {};
  }
}

function formatCountdown(expiresAt: string): string {
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (ms <= 0) return '0:00';
  const totalSec = Math.ceil(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function remainingPct(expiresAt: string, ttlMs = CHECKOUT_HOLD_MINUTES * 60 * 1000): number {
  const ms = new Date(expiresAt).getTime() - Date.now();
  return Math.max(0, Math.min(1, ms / ttlMs));
}

/**
 * TASK-102394: keep the focused checkout field above the mobile virtual keyboard.
 * iOS/Android keyboards can push the active input below the fold; scrolling the
 * field to viewport center on focus keeps what the guest types visible.
 */
function scrollFieldIntoView(e: React.FocusEvent<HTMLElement>) {
  try {
    e.currentTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch {
    // jsdom / old webviews without scrollIntoView options — non-fatal.
  }
}

function loadRazorpayScript(onSuccess: () => void, onError: (msg: string) => void): () => void {
  if (window.Razorpay) { onSuccess(); return () => {}; }

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let alreadyFired = false;

  const cleanup = () => {
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  };

  const handleSuccess = () => {
    if (alreadyFired) return;
    alreadyFired = true;
    cleanup();
    onSuccess();
  };

  const handleError = (msg: string) => {
    if (alreadyFired) return;
    alreadyFired = true;
    cleanup();
    onError(msg);
  };

  const script = document.createElement('script');
  script.src = 'https://checkout.razorpay.com/v1/checkout.js';
  script.async = true;
  script.onload = () => {
    if (!window.Razorpay) {
      handleError('Razorpay SDK loaded but failed to initialize.');
      return;
    }
    handleSuccess();
  };
  script.onerror = () => handleError('Failed to load Razorpay checkout script.');
  document.head.appendChild(script);

  // 10-second timeout safety
  timeoutId = setTimeout(() => {
    handleError('Razorpay script loading timed out. Please check your connection and try again.');
  }, 10000);

  return () => {
    alreadyFired = true;
    cleanup();
    script.onload = null;
    script.onerror = null;
  };
}

const GD_STYLE_ELEMENT_ID = 'atlas-gd-styles';

function ensureGdStylesInjected(): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById(GD_STYLE_ELEMENT_ID)) return;
  const style = document.createElement('style');
  style.id = GD_STYLE_ELEMENT_ID;
  style.textContent = gdStyles;
  document.head.appendChild(style);
}

// ── GuestDetailsPage ─────────────────────────────────────────────────────────

const normalizeDateParam = (val: string | null): string | null => {
  if (!val) return null;
  const trimmed = val.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    return istInstantFromCalendarDate(dateObj).toISOString();
  }
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? null : parsed.toISOString();
};

const GuestDetailsPage: React.FC = () => {
  // PAY-087: checkout-only logo/colour, also used by the Razorpay window below.
  const { t } = useTranslation();
  const checkoutAccent = useCheckoutBranding();
  const navigate = useNavigate();
  const location = useLocation();
  const { propertySlug, unitSlug } = useParams<{ propertySlug: string; unitSlug: string }>();
  const { booking, updateBooking } = useBooking();
  const brandName = getTenantBrandName();
  const { currency, formatINR } = useCurrency();
  const [holdHydrationDone, setHoldHydrationDone] = useState(false);
  // Phones only: the side column (and so the price breakdown) is hidden, so the same rows move into the form.
  const [priceSlot, setPriceSlot] = useState<HTMLDivElement | null>(null);
  const isPhone = useIsPhone();

  // TASK-10298987: Parse direct deep-link URL search params from router location.search (or window.location.search fallback)
  const urlParams = useMemo(() => {
    const search = location.search || (typeof window !== 'undefined' ? window.location.search : '');
    const sp = new URLSearchParams(search);
    const rawCheckIn = sp.get('checkIn') || sp.get('checkin');
    const rawCheckOut = sp.get('checkOut') || sp.get('checkout');
    const rawGuests = sp.get('guests');
    const rawListingId = sp.get('listingId') || sp.get('listing_id');
    const rawRatePlanId = sp.get('ratePlanId') || sp.get('listingRatePlanId');
    const rawBrand = sp.get('brand')?.trim().toLowerCase() ?? '';
    const isMarketplaceBrand = rawBrand === 'atlastays' || rawBrand === 'marketplace';
    const tenantFromUrl = sp.get('tenant')?.trim() || null;
    // AGT-005, REV-059, AGT-1116 & AGT-1122: derive URL-only attribution here; tenant-scoped sessionStorage lookup runs once effectiveTenantSlug is known.
    const rawExplicitSrc = sp.get('src')?.trim().toLowerCase() ?? '';
    const rawUtmSource = sp.get('utm_source')?.trim().toLowerCase() ?? '';
    const isAiReceptionistSrc =
      rawExplicitSrc === 'ai_receptionist' ||
      (!rawExplicitSrc && rawUtmSource === 'ai_receptionist');
    const isInstagramLinkSrc = rawExplicitSrc === 'instagram_link';
    return {
      checkIn: normalizeDateParam(rawCheckIn),
      checkOut: normalizeDateParam(rawCheckOut),
      guests: rawGuests ? Math.max(1, parseInt(rawGuests, 10) || 1) : null,
      infants: Math.max(0, Math.min(5, parseInt(sp.get('infants') ?? '', 10) || 0)),
      tenant: tenantFromUrl,
      listingId: rawListingId && !isNaN(Number(rawListingId)) ? Number(rawListingId) : null,
      ratePlanId: rawRatePlanId && !isNaN(Number(rawRatePlanId)) ? Number(rawRatePlanId) : null,
      isMarketplaceBrand,
      isAiReceptionistSrc,
      isInstagramLinkSrc,
    };
  }, [location.search]);

  // TASK-2882 & TASK-10298987: hydrate the stay draft from URL query params (deep link) or sessionStorage
  // after a reload or direct deep-link before showing the "pick dates" modal.
  useEffect(() => {
    if (urlParams.checkIn && urlParams.checkOut) {
      const cached = loadCheckoutHold();
      const listingIdFromUnit = unitSlug && !isNaN(Number(unitSlug)) ? Number(unitSlug) : null;
      const effectiveListingId = urlParams.listingId ?? listingIdFromUnit ?? (cached?.holdListingId ?? null);

      updateBooking({
        checkIn: urlParams.checkIn,
        checkOut: urlParams.checkOut,
        guests: urlParams.guests ?? cached?.guests ?? booking.guests ?? 2,
        holdListingId: effectiveListingId ?? booking.holdListingId ?? null,
        holdPropertySlug: propertySlug ?? cached?.holdPropertySlug ?? booking.holdPropertySlug ?? null,
        holdUnitSlug: unitSlug ?? cached?.holdUnitSlug ?? booking.holdUnitSlug ?? null,
        holdTenantSlug: urlParams.tenant ?? cached?.holdTenantSlug ?? booking.holdTenantSlug ?? null,
        listingRatePlanId: urlParams.ratePlanId ?? cached?.listingRatePlanId ?? booking.listingRatePlanId ?? null,
        ratePlanName: cached?.ratePlanName ?? booking.ratePlanName ?? null,
        holdListingName: cached?.holdListingName ?? booking.holdListingName ?? null,
        holdListingCoverPhotoUrl: cached?.holdListingCoverPhotoUrl ?? booking.holdListingCoverPhotoUrl ?? null,
        holdPriceBreakdown: cached?.holdPriceBreakdown ?? booking.holdPriceBreakdown ?? null,
        holdCancellationTier: cached?.holdCancellationTier ?? booking.holdCancellationTier ?? null,
        holdCancellationWindowHours: cached?.holdCancellationWindowHours ?? booking.holdCancellationWindowHours ?? null,
        holdRefundFreeUntilUtc: cached?.holdRefundFreeUntilUtc ?? booking.holdRefundFreeUntilUtc ?? null,
        holdGraceHours: cached?.holdGraceHours ?? booking.holdGraceHours ?? null,
        holdDormGenderPolicy: cached?.holdDormGenderPolicy ?? booking.holdDormGenderPolicy ?? null,
        dormGenderKind: cached?.dormGenderKind ?? booking.dormGenderKind ?? null,
        holdDormMinAge: cached?.holdDormMinAge ?? booking.holdDormMinAge ?? null,
        holdAllowGuestBunkSelection: cached?.holdAllowGuestBunkSelection ?? booking.holdAllowGuestBunkSelection ?? null,
        holdLowerBunkSurchargePerNight: cached?.holdLowerBunkSurchargePerNight ?? booking.holdLowerBunkSurchargePerNight ?? null,
        bunkPreference: cached?.bunkPreference ?? booking.bunkPreference ?? 'any',
        holdMaxAdults: cached?.holdMaxAdults ?? booking.holdMaxAdults ?? null,
        holdMaxChildren: cached?.holdMaxChildren ?? booking.holdMaxChildren ?? null,
        holdCotAvailable: cached?.holdCotAvailable ?? booking.holdCotAvailable ?? null,
        holdCotOptionalFeeInr: cached?.holdCotOptionalFeeInr ?? booking.holdCotOptionalFeeInr ?? null,
        cotRequested: cached?.cotRequested ?? booking.cotRequested ?? false,
        holdSecurityDepositAmount: cached?.holdSecurityDepositAmount ?? booking.holdSecurityDepositAmount ?? null,
        holdBookingChannel: (urlParams.isAiReceptionistSrc ? 'ai_receptionist' : urlParams.isInstagramLinkSrc ? 'instagram_link' : urlParams.isMarketplaceBrand ? 'marketplace' : null) ?? cached?.holdBookingChannel ?? booking.holdBookingChannel ?? null,
        holdPackage: booking.holdPackage ?? null,
        ...restoreDayEvent(booking, cached),
      });

      if (!effectiveListingId && unitSlug) {
        resolveListing(unitSlug, undefined, urlParams.tenant ?? booking.holdTenantSlug ?? null)
          .then((l) => {
            if (l?.id && !isNaN(Number(l.id))) {
              updateBooking({
                holdListingId: Number(l.id),
                holdListingName: l.name ? getListingDisplayName(l.id, l.name) : null,
              });
            }
          })
          .catch(() => {});
      }
    } else if (!(booking.holdListingId || booking.holdId) || !booking.checkIn || !booking.checkOut) {
      const cached = loadCheckoutHold();
      if (cached) {
        updateBooking({
          holdId: cached.holdId ?? booking.holdId ?? null,
          holdExpiresAt: cached.holdExpiresAt ?? booking.holdExpiresAt ?? null,
          holdToken: cached.holdToken ?? booking.holdToken ?? null,
          holdListingId: cached.holdListingId ?? booking.holdListingId ?? null,
          holdPropertySlug: cached.holdPropertySlug ?? booking.holdPropertySlug ?? null,
          holdUnitSlug: cached.holdUnitSlug ?? booking.holdUnitSlug ?? null,
          holdTenantSlug: cached.holdTenantSlug ?? booking.holdTenantSlug ?? null,
          holdListingName: cached.holdListingName ?? booking.holdListingName ?? null,
          holdListingCoverPhotoUrl: cached.holdListingCoverPhotoUrl ?? booking.holdListingCoverPhotoUrl ?? null,
          holdPriceBreakdown: cached.holdPriceBreakdown ?? booking.holdPriceBreakdown ?? null,
          holdCancellationTier: cached.holdCancellationTier ?? booking.holdCancellationTier ?? null,
          holdCancellationWindowHours: cached.holdCancellationWindowHours ?? booking.holdCancellationWindowHours ?? null,
          holdRefundFreeUntilUtc: cached.holdRefundFreeUntilUtc ?? booking.holdRefundFreeUntilUtc ?? null,
          holdGraceHours: cached.holdGraceHours ?? booking.holdGraceHours ?? null,
          holdDormGenderPolicy: cached.holdDormGenderPolicy ?? booking.holdDormGenderPolicy ?? null,
          dormGenderKind: cached.dormGenderKind ?? booking.dormGenderKind ?? null,
          holdDormMinAge: cached.holdDormMinAge ?? booking.holdDormMinAge ?? null,
          holdAllowGuestBunkSelection: cached.holdAllowGuestBunkSelection ?? booking.holdAllowGuestBunkSelection ?? null,
          holdLowerBunkSurchargePerNight: cached.holdLowerBunkSurchargePerNight ?? booking.holdLowerBunkSurchargePerNight ?? null,
          bunkPreference: cached.bunkPreference ?? booking.bunkPreference ?? 'any',
          holdMaxAdults: cached.holdMaxAdults ?? booking.holdMaxAdults ?? null,
          holdMaxChildren: cached.holdMaxChildren ?? booking.holdMaxChildren ?? null,
          holdCotAvailable: cached.holdCotAvailable ?? booking.holdCotAvailable ?? null,
          holdCotOptionalFeeInr: cached.holdCotOptionalFeeInr ?? booking.holdCotOptionalFeeInr ?? null,
          cotRequested: cached.cotRequested ?? booking.cotRequested ?? false,
          ...restoreDayEvent(booking, cached),
          holdSecurityDepositAmount: cached.holdSecurityDepositAmount ?? booking.holdSecurityDepositAmount ?? null,
          holdBookingChannel: cached.holdBookingChannel ?? booking.holdBookingChannel ?? null,
          checkIn: cached.checkIn ?? booking.checkIn ?? null,
          checkOut: cached.checkOut ?? booking.checkOut ?? null,
          guests: cached.guests ?? booking.guests,
          listingRatePlanId: cached.listingRatePlanId ?? booking.listingRatePlanId ?? null,
          ratePlanName: cached.ratePlanName ?? booking.ratePlanName ?? null,
        });
      }
    }
    setHoldHydrationDone(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- mount-only rehydrate

  useLayoutEffect(() => {
    ensureGdStylesInjected();
  }, []);

  // TASK-102391: warm the Razorpay SDK on mount so Pay opens instantly. Razorpay
  // renders an in-page iframe modal (never a popup window), so iOS popup blockers
  // do not apply — the real mobile failure mode is first-tap script-fetch latency
  // reading as "nothing happens". No-op callbacks: a failed preload simply falls
  // back to loading on Pay click via the existing path below.
  useEffect(() => {
    return loadRazorpayScript(
      () => {},
      () => {},
    );
  }, []);

  const activeTimersRef = useRef<{
    intervals: Set<number>;
    timeouts: Set<number>;
  }>({ intervals: new Set(), timeouts: new Set() });

  useEffect(() => {
    const timers = activeTimersRef.current;
    return () => {
      for (const id of timers.intervals) window.clearInterval(id);
      timers.intervals.clear();
      for (const id of timers.timeouts) window.clearTimeout(id);
      timers.timeouts.clear();
    };
  }, []);

  // ── Hold state from context ──────────────────────────────────────────────
  const holdId = booking.holdId;
  const holdToken = booking.holdToken;
  const holdExpiresAt = booking.holdExpiresAt;
  const holdListingId = booking.holdListingId;
  const priceBreakdown = booking.holdPriceBreakdown;

  // MKT-109: checkout details is the real "started a booking" step on the marketplace funnel.
  // Recorded once per listing id per mounted page.
  const funnelBookingStartedIdsRef = useRef<Set<number>>(new Set());
  useEffect(() => {
    const id = holdListingId != null ? Number(holdListingId) : NaN;
    if (!Number.isFinite(id) || id <= 0) return;
    if (funnelBookingStartedIdsRef.current.has(id)) return;
    funnelBookingStartedIdsRef.current.add(id);
    void recordMarketplaceFunnelEvent({ eventType: 'BookingStarted', listingId: id });
  }, [holdListingId]);

  // TASK-102017: derive effective tenant slug from BookingContext hold state or URL search params
  const effectiveTenantSlug =
    booking.holdTenantSlug ||
    urlParams.tenant ||
    (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tenant') : null);

  // AGT-1116 & AGT-1122: capture ?src= and UTM params scoped to effectiveTenantSlug whenever GuestDetailsPage mounts/navigates.
  useEffect(() => {
    const search = location.search || (typeof window !== 'undefined' ? window.location.search : '');
    captureDirectLeadAttribution(search, Date.now(), effectiveTenantSlug);
  }, [location.search, effectiveTenantSlug]);

  // TASK-1040087 & AGT-1122: preserve explicit AI/Instagram lead attribution FIRST — BEFORE falling back
  // to 'marketplace' on atlastays.com (Founder Ruling 2026-12-01 / 2026-12-08).
  const checkoutSearch = location.search || (typeof window !== 'undefined' ? window.location.search : '');
  const directSrc = resolveDirectLeadSrc(checkoutSearch, Date.now(), effectiveTenantSlug);
  const isAiReceptionistCheckout =
    booking.holdBookingChannel === 'ai_receptionist' ||
    urlParams.isAiReceptionistSrc ||
    directSrc === 'ai_receptionist';
  const isInstagramLinkCheckout =
    !isAiReceptionistCheckout &&
    (booking.holdBookingChannel === 'instagram_link' ||
      urlParams.isInstagramLinkSrc ||
      directSrc === 'instagram_link');
  const isMarketplaceCheckout =
    !isAiReceptionistCheckout &&
    !isInstagramLinkCheckout &&
    (booking.holdBookingChannel === 'marketplace' ||
      urlParams.isMarketplaceBrand ||
      isMarketplaceMode() ||
      isMarketplaceHostname());

  // Synchronize BookingContext and window.location query string if one was populated and the other missing
  useEffect(() => {
    if (booking?.holdTenantSlug && typeof window !== 'undefined') {
      const sp = new URLSearchParams(window.location.search);
      if (!sp.get('tenant')) {
        sp.set('tenant', booking.holdTenantSlug);
        const newUrl = `${window.location.pathname}?${sp.toString()}`;
        window.history.replaceState(null, '', newUrl);
      }
    } else if (!booking?.holdTenantSlug && typeof window !== 'undefined') {
      const urlTenant = new URLSearchParams(window.location.search).get('tenant');
      if (urlTenant) {
        updateBooking({ holdTenantSlug: urlTenant });
      }
    }
  }, [booking?.holdTenantSlug, updateBooking]);

  // TASK-8219: mirror the current hold identity into a ref so the pagehide/unmount abandon
  // guard (registered once, empty deps) always reads the latest holdId/holdToken without
  // needing to re-subscribe its event listeners on every hold change.
  const latestHoldRef = useRef<{ holdId: number | null; holdToken: string | null; holdTenantSlug: string | null; holdExpiresAt: string | null }>({
    holdId: null,
    holdToken: null,
    holdTenantSlug: null,
    holdExpiresAt: null,
  });
  useEffect(() => {
    latestHoldRef.current = {
      holdId: holdId ? Number(holdId) : null,
      holdToken: holdToken ?? null,
      holdTenantSlug: effectiveTenantSlug ?? null,
      holdExpiresAt: holdExpiresAt ?? null,
    };
  }, [holdId, holdToken, effectiveTenantSlug, holdExpiresAt]);

  // No stay draft (direct navigation, hard reload after a long break): instead of a silent redirect,
  // we render a "pick your dates again" card (see early return in Render) and keep the
  // guest's typed details, which are persisted to sessionStorage below.
  // FOUNDER RULED 2026-10-19: there is NO hold on arrival — the draft is the listing, dates and quote handed over by
  // Reserve. The hold (and its clock) exists only after the guest taps Pay.
  // TASK-10298987: if checkIn/checkOut are present in URL search params or in booking state,
  // hasDraft is true so direct deep links with search params never block the guest.
  const hasDraft = Boolean(
    ((holdListingId || holdId || (propertySlug && unitSlug)) && (booking.checkIn || urlParams.checkIn) && (booking.checkOut || urlParams.checkOut))
  );

  // ── Hold countdown (shown ONLY while a hold is live, i.e. during payment) ──────────────────────
  const [countdown, setCountdown] = useState(() =>
    holdExpiresAt ? formatCountdown(holdExpiresAt) : '0:00',
  );
  const [holdPct, setHoldPct] = useState(() =>
    holdExpiresAt ? remainingPct(holdExpiresAt) : 0,
  );
  const [holdExpired, setHoldExpired] = useState(false);
  const holdExpiredRef = useRef(false);
  useEffect(() => {
    holdExpiredRef.current = holdExpired;
  }, [holdExpired]);
  /** True while a 10-minute hold started at Pay is running. Drives every countdown / "dates held" element. */
  const holdLive = Boolean(holdId && holdExpiresAt) && !holdExpired;

  // TASK-4439: focus management for the blocking hold dialogs (WCAG 2.4.3 / 2.1.2)
  const noHoldDialogRef = useFocusTrap<HTMLDivElement>(
    holdHydrationDone && !hasDraft,
  );
  const expiredDialogRef = useFocusTrap<HTMLDivElement>(holdExpired);

  useEffect(() => {
    if (!holdExpiresAt) {
      // No live hold (before Pay, or just cleared): nothing counts down and nothing is "expired".
      setHoldExpired(false);
      setCountdown('0:00');
      setHoldPct(0);
      return;
    }
    // A fresh hold (new expiry) clears a previous lapse; tick() sets it again at once if already past.
    setHoldExpired(false);
    const tick = () => {
      const remaining = new Date(holdExpiresAt).getTime() - Date.now();
      if (remaining <= 0) {
        setCountdown('0:00');
        setHoldPct(0);
        setHoldExpired(true);
        return;
      }
      setCountdown(formatCountdown(holdExpiresAt));
      setHoldPct(remainingPct(holdExpiresAt));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [holdExpiresAt]);

  // ── Form state (GUEST-021: pre-fill from sessionStorage draft or saved localStorage/auth profile) ──
  const initialGuestProfile = useMemo(() => {
    const draft = loadCheckoutDraft();
    let savedName = '';
    let savedEmail = '';
    let savedPhoneRaw = '';
    try {
      savedName = window.localStorage.getItem('atlas_guest_name')?.trim() ?? '';
      savedEmail = window.localStorage.getItem('atlas_guest_email')?.trim() ?? '';
      savedPhoneRaw = window.localStorage.getItem('atlas_guest_phone')?.trim() ?? '';
      if (!savedEmail) {
        const rawAuth = window.localStorage.getItem('atlas_guest_auth');
        if (rawAuth) {
          const parsedAuth = JSON.parse(rawAuth) as { email?: string | null };
          if (parsedAuth?.email) savedEmail = parsedAuth.email.trim();
        }
      }
    } catch { /* ignore */ }

    let dialCode = typeof draft.phoneDialCode === 'string'
      && GUEST_DIAL_OPTIONS.some((o) => o.code === draft.phoneDialCode)
      ? draft.phoneDialCode
      : GUEST_DIAL_OPTIONS[0].code;

    let phoneDigits = typeof draft.phone === 'string' ? draft.phone : '';
    let usedSavedPhone = false;
    if (!phoneDigits && savedPhoneRaw) {
      usedSavedPhone = true;
      if (savedPhoneRaw.startsWith('+')) {
        const sortedOptions = [...GUEST_DIAL_OPTIONS].sort((a, b) => b.code.length - a.code.length);
        const matched = sortedOptions.find((o) => savedPhoneRaw.startsWith(o.code));
        if (matched) {
          dialCode = matched.code;
          phoneDigits = clampNationalDigits(savedPhoneRaw.slice(matched.code.length), matched.maxDigits);
        } else {
          phoneDigits = clampNationalDigits(savedPhoneRaw, GUEST_DIAL_OPTIONS[0].maxDigits);
        }
      } else {
        phoneDigits = clampNationalDigits(savedPhoneRaw, getGuestDialOption(dialCode).maxDigits);
      }
    }

    const draftName = typeof draft.name === 'string' ? draft.name : '';
    const draftEmail = typeof draft.email === 'string' ? draft.email : '';
    const usedSavedName = !draftName && Boolean(savedName);
    const usedSavedEmail = !draftEmail && Boolean(savedEmail);

    return {
      phoneDialCode: dialCode,
      name: draftName || savedName,
      email: draftEmail || savedEmail,
      phone: phoneDigits,
      nationality: typeof draft.nationality === 'string' && draft.nationality ? draft.nationality : 'India',
      notes: typeof draft.notes === 'string' ? draft.notes : '',
      prefilledFromSaved: usedSavedName || usedSavedEmail || usedSavedPhone,
    };
  }, []);

  const [phoneDialCode, setPhoneDialCode] = useState(() => initialGuestProfile.phoneDialCode);
  const [formData, setFormData] = useState(() => ({
    name: initialGuestProfile.name,
    email: initialGuestProfile.email,
    phone: initialGuestProfile.phone,
    nationality: initialGuestProfile.nationality,
    notes: initialGuestProfile.notes,
  }));
  const [isPrefilledFromSaved, setIsPrefilledFromSaved] = useState(
    () => initialGuestProfile.prefilledFromSaved,
  );
  // GUEST-099: Cross-device server-backed profile pre-fill for signed-in returning guests.
  const [prefilledFromServerProfile, setPrefilledFromServerProfile] = useState(false);
  const [savedVerifiedIdSummary, setSavedVerifiedIdSummary] = useState<VerifiedIdSummary | null>(null);

  const handleClearPrefilledGuestDetails = useCallback(() => {
    setFormData((p) => ({ ...p, name: '', email: '', phone: '', nationality: 'India' }));
    setFormErrors({ name: '', email: '', phone: '' });
    setCompanyName('');
    setGuestGstin('');
    setGstInvoiceEnabled(false);
    setCompanyNameError(undefined);
    setGstinError(undefined);
    setIsPrefilledFromSaved(false);
    setPrefilledFromServerProfile(false);
    try {
      window.localStorage.removeItem('atlas_guest_name');
      window.localStorage.removeItem('atlas_guest_email');
      window.localStorage.removeItem('atlas_guest_phone');
      window.sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
    } catch { /* ignore */ }
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    void fetchSignedInGuestProfile(ac.signal).then((profile) => {
      if (ac.signal.aborted || !profile) return;
      if (profile.verifiedIdSummary) {
        setSavedVerifiedIdSummary(profile.verifiedIdSummary);
      }
      let didPrefill = false;
      setFormData((prev) => {
        const next = { ...prev };
        if (!prev.name.trim() && profile.name) { next.name = profile.name; didPrefill = true; }
        if (!prev.email.trim() && profile.email) { next.email = profile.email; didPrefill = true; }
        if (!prev.phone.trim() && profile.phone) {
          const raw = profile.phone.trim();
          if (raw.startsWith('+')) {
            const sortedOptions = [...GUEST_DIAL_OPTIONS].sort((a, b) => b.code.length - a.code.length);
            const matched = sortedOptions.find((o) => raw.startsWith(o.code));
            if (matched) {
              setPhoneDialCode(matched.code);
              next.phone = clampNationalDigits(raw.slice(matched.code.length), matched.maxDigits);
            } else {
              next.phone = clampNationalDigits(raw, GUEST_DIAL_OPTIONS[0].maxDigits);
            }
          } else {
            next.phone = clampNationalDigits(raw, getGuestDialOption(phoneDialCode).maxDigits);
          }
          didPrefill = true;
        }
        if ((!prev.nationality || prev.nationality === 'India') && profile.nationality && profile.nationality !== prev.nationality) {
          next.nationality = profile.nationality;
          didPrefill = true;
        }
        return next;
      });
      if (profile.defaultCompanyName || profile.defaultGstin) {
        setCompanyName((prev) => {
          if (!prev.trim() && profile.defaultCompanyName) { didPrefill = true; return profile.defaultCompanyName; }
          return prev;
        });
        setGuestGstin((prev) => {
          if (!prev.trim() && profile.defaultGstin) { didPrefill = true; return profile.defaultGstin; }
          return prev;
        });
        setGstInvoiceEnabled(true);
      }
      if (didPrefill) {
        setIsPrefilledFromSaved(true);
        setPrefilledFromServerProfile(true);
      }
    });
    return () => ac.abort();
    // Run once on mount to hydrate empty fields from the signed-in guest profile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [formErrors, setFormErrors] = useState({ name: '', email: '', phone: '' });
  // GUEST-084: Self-service company name & GSTIN for B2B GST tax invoices.
  const [gstInvoiceEnabled, setGstInvoiceEnabled] = useState(false);
  const [companyName, setCompanyName] = useState('');
  const [guestGstin, setGuestGstin] = useState('');
  // GUEST-179: Optional Indian PIN code -> auto-filled city & canonical state (never blocks manual override).
  const [billingPinCode, setBillingPinCode] = useState('');
  const [billingCity, setBillingCity] = useState('');
  const [billingState, setBillingState] = useState('');
  const [companyNameError, setCompanyNameError] = useState<string | undefined>();
  const [gstinError, setGstinError] = useState<string | undefined>();
  // GUEST-085: "I'm booking for someone else" staying-guest fields.
  const [bookingForSomeoneElse, setBookingForSomeoneElse] = useState(false);
  const [stayingGuestName, setStayingGuestName] = useState('');
  const [stayingGuestPhone, setStayingGuestPhone] = useState('');
  const [stayingGuestEmail, setStayingGuestEmail] = useState('');
  const [stayingGuestErrors, setStayingGuestErrors] = useState<{
    nameError?: string;
    phoneError?: string;
    emailError?: string;
  }>({});
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [consentError, setConsentError] = useState('');
  /** One plain sentence naming everything that stopped Pay (set by the failed validation in handleSubmit; shown while any inline error remains). */
  const [validationSummary, setValidationSummary] = useState('');
  const [consentFlash, setConsentFlash] = useState(false);
  const consentRowRef = useRef<HTMLDivElement>(null);
  /** G2 journey 25: the phone Pay bar publishes its height so the privacy banner sits on top of it, not over the Pay button. */
  const [mobileBarEl, setMobileBarEl] = useState<HTMLDivElement | null>(null);
  useStickyBarOffset(mobileBarEl);

  // FOUNDER RULED 2026-10-19: the house rules the guest must accept, and the host's OWN WhatsApp / phone for the
  // failed-payment fallback, both come from the LISTING OWNER (checkout-info) — never from the site's tenant, which on
  // the atlastays.com marketplace is the platform, and never Atlas's own number.
  const [checkoutInfo, setCheckoutInfo] = useState<ListingCheckoutInfo | null>(null);
  // TASK-10300080: Gate B2B GST checkout fields strictly on host GST registration (CGST Act §32).
  // Defaults fail-closed to false so GSTIN-less hosts never show B2B GST fields at checkout.
  const canIssueGstInvoice =
    typeof checkoutInfo?.canIssueGstInvoice === 'boolean'
      ? checkoutInfo.canIssueGstInvoice
      : canTenantIssueGstInvoice(
          isMarketplaceMode()
            ? (effectiveTenantSlug ? getCachedListingTenantContext(effectiveTenantSlug) : null)
            : getTenantContext(),
        );
  /** PAY-1130: Host-configured custom checkout fields (max 3: text, number, dropdown). */
  const [customCheckoutFields, setCustomCheckoutFields] = useState<CustomCheckoutFieldDef[]>([]);
  const [customFieldValues, setCustomFieldValues] = useState<Record<string, string>>({});
  const [customFieldErrors, setCustomFieldErrors] = useState<Record<string, CustomCheckoutFieldValidationCode | string>>({});
  const handleCustomFieldChange = useCallback((key: string, value: string) => {
    setCustomFieldValues((prev) => ({ ...prev, [key]: value }));
    setCustomFieldErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }, []);
  const [houseRulesAccepted, setHouseRulesAccepted] = useState(false);
  const [houseRulesError, setHouseRulesError] = useState('');
  const houseRulesRowRef = useRef<HTMLDivElement>(null);
  /** A listing with no host-written rules shows no tick and never blocks a booking on missing host data. */
  const houseRulesRequired = Boolean(checkoutInfo?.hasHouseRules);
  // HSL-011: a women-only / men-only dorm (policy straight from the listing API, carried by Reserve or resolved on
  // direct/deep-link checkout) needs a required tick before Pay. It gates the Pay button and is sent as
  // `dormGenderAcknowledged`; the API stores it with the listing's policy.
  const [primaryGuestAgeInput, setPrimaryGuestAgeInput] = useState<string>('');
  const [partySizeConfirmed, setPartySizeConfirmed] = useState<boolean>(false);
  const [listingDormGenderPolicy, setListingDormGenderPolicy] = useState<DormGenderPolicy | null>(null);
  const effectiveDormGenderPolicy = booking.holdDormGenderPolicy ?? listingDormGenderPolicy ?? null;
  const dormAckRequired = dormNeedsGenderAcknowledgement(effectiveDormGenderPolicy);
  const [dormAckAccepted, setDormAckAccepted] = useState(false);
  const [dormAckError, setDormAckError] = useState('');
  const dormAckRowRef = useRef<HTMLDivElement>(null);

  // HSL-034: age-restricted dorms (e.g. 18+ only) require an age-rule confirmation tick before Pay
  // and block checkout if the youngest guest's entered DOB is under the dorm's minimum age.
  const [listingDormMinAge, setListingDormMinAge] = useState<number | null>(null);
  const effectiveDormMinAge = booking.holdDormMinAge ?? listingDormMinAge ?? null;
  const dormAgeAckRequired = dormNeedsAgeAcknowledgement(effectiveDormMinAge);
  const [dormAgeAckAccepted, setDormAgeAckAccepted] = useState(false);
  const [dormYoungestDob, setDormYoungestDob] = useState('');
  const [dormAgeAckError, setDormAgeAckError] = useState('');
  const dormAgeAckRowRef = useRef<HTMLDivElement>(null);
  const dormYoungestAge = dormYoungestDob ? ageYearsFromDob(dormYoungestDob) : null;
  const dormIsUnderage = dormAgeAckRequired && dormYoungestAge != null && dormYoungestAge < effectiveDormMinAge!;
  useEffect(() => {
    const id = holdListingId != null ? Number(holdListingId) : NaN;
    if (!Number.isFinite(id) || id <= 0) return;
    const controller = new AbortController();
    void fetchListingCheckoutInfo(id, effectiveTenantSlug, controller.signal).then((info) => {
      if (!controller.signal.aborted) setCheckoutInfo(info);
    });
    return () => controller.abort();
  }, [holdListingId, effectiveTenantSlug]);

  // PAY-1130: Resolve host-configured custom checkout fields from checkout-info (or configured scopeKey).
  useEffect(() => {
    const inline = normalizeCustomCheckoutFields(checkoutInfo?.customFields);
    if (inline.length > 0) {
      setCustomCheckoutFields(inline);
      return;
    }
    const scopeKey = checkoutInfo?.customFieldsScopeKey?.trim();
    if (!scopeKey) {
      setCustomCheckoutFields([]);
      return;
    }
    const controller = new AbortController();
    void fetchCustomCheckoutFields(scopeKey, effectiveTenantSlug, controller.signal).then((fetched) => {
      if (!controller.signal.aborted) setCustomCheckoutFields(fetched);
    });
    return () => controller.abort();
  }, [checkoutInfo?.customFields, checkoutInfo?.customFieldsScopeKey, effectiveTenantSlug]);

  // TASK-1039977 / PAY-006: Refundable security deposit resolution & consent + HSL-011 dorm gender policy fallback
  // + Checkout cover photo hydration from GET /listings/{id} / ListingPhotosContext when not passed via BookingContext
  const { getUrlsForListingId } = useListingPhotosFromApi();
  const [listingSecurityDeposit, setListingSecurityDeposit] = useState<number | null>(null);
  const [listingMaxAdults, setListingMaxAdults] = useState<number | null>(null);
  const [listingMaxChildren, setListingMaxChildren] = useState<number | null>(null);
  const [listingCoverPhotoUrl, setListingCoverPhotoUrl] = useState<string | null>(null);
  const [coverPhotoFailed, setCoverPhotoFailed] = useState(false);

  const cachedContextCoverUrl = getUrlsForListingId(holdListingId)?.[0]?.trim() || null;
  const rawCheckoutCoverPhotoUrl =
    booking.holdListingCoverPhotoUrl?.trim() ||
    cachedContextCoverUrl ||
    listingCoverPhotoUrl?.trim() ||
    null;

  useEffect(() => {
    setCoverPhotoFailed(false);
  }, [rawCheckoutCoverPhotoUrl]);

  useEffect(() => {
    const id = holdListingId != null ? Number(holdListingId) : NaN;
    if (!Number.isFinite(id) || id <= 0) return;
    const hasCoverPhoto = Boolean(booking.holdListingCoverPhotoUrl?.trim() || cachedContextCoverUrl || listingCoverPhotoUrl?.trim());
    if (hasCoverPhoto && booking.holdSecurityDepositAmount != null && booking.holdDormGenderPolicy != null && booking.holdDormMinAge != null) return;
    const ac = new AbortController();
    void fetchListingById(id, ac.signal)
      .then((l) => {
        if (!ac.signal.aborted && l) {
          const coverCandidate =
            (typeof l.coverPhotoUrl === 'string' && l.coverPhotoUrl.trim()) ||
            (Array.isArray(l.photoUrls) ? l.photoUrls.find((u) => typeof u === 'string' && u.trim())?.trim() : undefined) ||
            (Array.isArray(l.photos) ? l.photos.find((p) => typeof p?.url === 'string' && p.url.trim())?.url.trim() : undefined) ||
            null;
          if (coverCandidate) {
            setListingCoverPhotoUrl(coverCandidate);
          }
          const raw = l?.securityDepositAmount ?? (l as Record<string, unknown>)?.SecurityDepositAmount;
          const val = Number(raw);
          if (Number.isFinite(val) && val > 0) {
            setListingSecurityDeposit(val);
          }
          const dorm = readDormListingFields(l as Record<string, unknown>);
          const rawIsDorm = l.isDorm ?? (l as Record<string, unknown>).IsDorm;
          const isDormListing = isHostelDormType(
            dorm.accommodationType,
            dorm.bedCount,
            typeof rawIsDorm === 'boolean' ? rawIsDorm : undefined,
          );
          if (isDormListing && dorm.dormGenderPolicy) {
            setListingDormGenderPolicy(dorm.dormGenderPolicy);
          }
          if (isDormListing && dorm.dormMinAge != null) {
            setListingDormMinAge(dorm.dormMinAge);
          }
          const rawMaxAdults = parseOptionalPositiveInt(l.maxAdults ?? (l as Record<string, unknown>).MaxAdults);
          if (rawMaxAdults !== null) setListingMaxAdults(rawMaxAdults);
          const rawMaxChildren = parseOptionalNonNegativeInt(l.maxChildren ?? (l as Record<string, unknown>).MaxChildren);
          if (rawMaxChildren !== null) setListingMaxChildren(rawMaxChildren);
        }
      })
      .catch(() => { /* non-critical */ });
    return () => ac.abort();
  }, [holdListingId, booking.holdListingCoverPhotoUrl, cachedContextCoverUrl, listingCoverPhotoUrl, booking.holdSecurityDepositAmount, booking.holdDormGenderPolicy, booking.holdDormMinAge]);

  const effectiveSecurityDepositAmount =
    booking.holdSecurityDepositAmount ??
    checkoutInfo?.securityDepositAmount ??
    listingSecurityDeposit ??
    null;

  const depositRequired =
    typeof effectiveSecurityDepositAmount === 'number' &&
    Number.isFinite(effectiveSecurityDepositAmount) &&
    effectiveSecurityDepositAmount > 0;

  const [depositAccepted, setDepositAccepted] = useState(false);
  const [depositError, setDepositError] = useState('');

  // PAY-1125: Feature-flagged RBI off-session mandate opt-in (defaults off until API reports enabled).
  const OFF_SESSION_MANDATE_CONSENT_TEXT =
    'Save my payment method mandate for scheduled balance or approved incidental charges (RBI 24-hour advance pre-debit notice required before any charge).';
  const [offSessionMandateEnabled, setOffSessionMandateEnabled] = useState(false);
  const [offSessionMandateOptIn, setOffSessionMandateOptIn] = useState(false);

  useEffect(() => {
    let active = true;
    axios
      .get<{ enabled?: boolean }>(buildApiUrl('/api/public/guest-mandates/config'), { timeout: 5000 })
      .then((res) => {
        if (active && res.data?.enabled === true) {
          setOffSessionMandateEnabled(true);
        }
      })
      .catch(() => {
        if (active) setOffSessionMandateEnabled(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // TASK-10299273: Pet policy + direct booking pet fee per stay
  const [bringingPet, setBringingPet] = useState<boolean>(() => (booking.pets ?? 0) > 0);
  const petsAllowedOnListing = Boolean(checkoutInfo?.petsAllowed);
  const configuredPetFeePerStay = Math.max(0, Math.round(Number(checkoutInfo?.petFeePerStay) || 0));
  const depositRowRef = useRef<HTMLDivElement>(null);
  // TASK-10050 (DPDP guarded consent): transactional WhatsApp must NOT be pre-checked.
  // The previous `true` default meant consent was assumed unless the guest actively
  // opted out — a dark pattern that fails DPDP §6 "free, specific, informed" and
  // left the API with an unverifiable consent record. Default is now false; the
  // guest must explicitly check the box to opt in.
  const [whatsappOptIn, setWhatsappOptIn] = useState(false);
  const [saveUpiConsent, setSaveUpiConsent] = useState(false);
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  // TASK-1039907 (Meta CAPI): optional, UNticked, never persisted. Sent only when ticked (see guestPurposeConsents below).
  const [adsMeasurementOptIn, setAdsMeasurementOptIn] = useState(false);

  // Persist guest PII to sessionStorage so a hard reload / Back nav doesn't lose it.
  // Consent is intentionally NOT persisted — DPDP consent must be actively given each session.
  useEffect(() => {
    try {
      window.sessionStorage.setItem(
        CHECKOUT_DRAFT_KEY,
        JSON.stringify({ ...formData, phoneDialCode }),
      );
    } catch { /* ignore */ }
  }, [formData, phoneDialCode]);

  useEffect(() => {
    // Persist the stay draft from Reserve onward (the hold fields join it once the guest has tapped Pay).
    if (!(holdListingId || holdId) || !booking.checkIn || !booking.checkOut) {
      try { window.sessionStorage.removeItem(CHECKOUT_HOLD_KEY); } catch { /* ignore */ }
      return;
    }
    const payload: CheckoutHoldCache = {
      holdId: holdId ? Number(holdId) : null,
      holdExpiresAt: holdExpiresAt ?? null,
      holdToken: holdToken ?? null,
      savedAt: Date.now(),
      holdListingId: holdListingId ?? null,
      holdPropertySlug: booking.holdPropertySlug ?? propertySlug ?? null,
      holdUnitSlug: booking.holdUnitSlug ?? unitSlug ?? null,
      holdTenantSlug: booking.holdTenantSlug ?? effectiveTenantSlug ?? null,
      holdListingName: booking.holdListingName ?? null,
      holdListingCoverPhotoUrl: rawCheckoutCoverPhotoUrl ?? null,
      holdPriceBreakdown: priceBreakdown ?? null,
      holdCancellationTier: booking.holdCancellationTier ?? null,
      holdCancellationWindowHours: booking.holdCancellationWindowHours ?? null,
      holdRefundFreeUntilUtc: booking.holdRefundFreeUntilUtc ?? null,
      holdGraceHours: booking.holdGraceHours ?? null,
      holdDormGenderPolicy: booking.holdDormGenderPolicy ?? null,
      dormGenderKind: booking.dormGenderKind ?? null,
      holdDormMinAge: booking.holdDormMinAge ?? null,
      holdAllowGuestBunkSelection: booking.holdAllowGuestBunkSelection ?? null,
      holdLowerBunkSurchargePerNight: booking.holdLowerBunkSurchargePerNight ?? null,
      bunkPreference: booking.bunkPreference ?? 'any',
      holdMaxAdults: booking.holdMaxAdults ?? listingMaxAdults ?? null,
      holdMaxChildren: booking.holdMaxChildren ?? listingMaxChildren ?? null,
      holdCotAvailable: booking.holdCotAvailable ?? null,
      holdCotOptionalFeeInr: booking.holdCotOptionalFeeInr ?? null,
      cotRequested: Boolean(booking.cotRequested),
      holdSecurityDepositAmount: booking.holdSecurityDepositAmount ?? null,
      holdBookingChannel: isAiReceptionistCheckout ? 'ai_receptionist' : isInstagramLinkCheckout ? 'instagram_link' : isMarketplaceCheckout ? 'marketplace' : (booking.holdBookingChannel ?? null),
      checkIn: booking.checkIn ?? null,
      checkOut: booking.checkOut ?? null,
      guests: booking.guests,
      listingRatePlanId: booking.listingRatePlanId ?? null,
      ratePlanName: booking.ratePlanName ?? null,
      ...dayEventOf(booking),
    };
    try {
      window.sessionStorage.setItem(CHECKOUT_HOLD_KEY, JSON.stringify(payload));
    } catch { /* ignore */ }
  }, [
    holdId, holdToken, holdExpiresAt, holdListingId, priceBreakdown, booking.checkIn, booking.checkOut,
    booking.guests, booking.holdPropertySlug, booking.holdUnitSlug, booking.holdTenantSlug,
    booking.holdListingName, rawCheckoutCoverPhotoUrl, booking.holdCancellationTier, booking.holdCancellationWindowHours, booking.holdRefundFreeUntilUtc,
    booking.holdGraceHours, booking.holdDormGenderPolicy, booking.dormGenderKind, booking.holdDormMinAge, booking.holdAllowGuestBunkSelection, booking.holdLowerBunkSurchargePerNight, booking.bunkPreference, booking.holdMaxAdults, booking.holdMaxChildren, listingMaxAdults, listingMaxChildren, booking.holdCotAvailable, booking.holdCotOptionalFeeInr, booking.cotRequested, booking.holdSecurityDepositAmount,
    booking.holdBookingChannel, isMarketplaceCheckout, isAiReceptionistCheckout, isInstagramLinkCheckout,
    booking.listingRatePlanId, booking.ratePlanName, propertySlug, unitSlug, effectiveTenantSlug,
    booking.dayEventListingId, booking.dayEventVisitors, booking.dayEventTermsAccepted, booking.dayEventSurchargeInr,
  ]);

  // ── Progressive disclosure state ──────────────────────────────────────────
  const [promoOpen, setPromoOpen] = useState(false);
  const [giftCertOpen, setGiftCertOpen] = useState(false);
  const [referralOpen, setReferralOpen] = useState(false);
  const [addOnsOpen, setAddOnsOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [stayPreferenceTags, setStayPreferenceTags] = useState<string[]>([]);

  // ── Promo / Referral ─────────────────────────────────────────────────────
  const [promoCode, setPromoCode] = useState(() => {
    try { return (window.localStorage.getItem('atlas_guest_promo_code') || '').slice(0, 32); } catch { return ''; }
  });
  const [promoMessage, setPromoMessage] = useState<string | null>(null);
  const [promoValidating, setPromoValidating] = useState(false);
  const [appliedPromoCode, setAppliedPromoCode] = useState<string | null>(null);
  const [promoDiscountAmount, setPromoDiscountAmount] = useState(0);
  /** TASK-2880: true once `/api/Razorpay/order` returned the authoritative promo discount. */
  const [serverPromoLocked, setServerPromoLocked] = useState(false);
  /** AGT-003: a code from a checkout link (`?promo=`) is validated on load and counted in the shown total; a typed code is not. */
  /** AGT-005: the server's own quote for a link code. `reduction` is everything that comes off the total (promo + the fee/tax that shrink with it). */
  const [linkQuote, setLinkQuote] = useState<{ discount: number; reduction: number } | null>(null);
  const linkPromoActive = linkQuote != null;
  const linkPromoCodeRef = useRef<string>(readLinkPromo());
  const linkPromoTriedRef = useRef(false);

  const [referralCode, setReferralCode] = useState(() => {
    try { return (window.localStorage.getItem('atlas_guest_referral_code') || '').slice(0, 32); } catch { return ''; }
  });
  const [referralMessage, setReferralMessage] = useState<string | null>(null);
  const [referralValidating, setReferralValidating] = useState(false);
  const [appliedReferralCode, setAppliedReferralCode] = useState<string | null>(null);
  const [referralDiscountAmount, setReferralDiscountAmount] = useState(0);

  // ── BNB-115: Gift Certificate checkout preview & redemption ───────────────
  const [giftCertCode, setGiftCertCode] = useState('');
  const [giftCertValidating, setGiftCertValidating] = useState(false);
  const [giftCertMessage, setGiftCertMessage] = useState<string | null>(null);
  const [giftCertMessageIsError, setGiftCertMessageIsError] = useState(false);
  const [appliedGiftCert, setAppliedGiftCert] = useState<{
    code: string;
    remainingBalanceInr: number;
    applicableAmountInr: number;
    remainingToPayInr: number;
    expiresOn?: string | null;
  } | null>(null);

  // ── Add-ons ───────────────────────────────────────────────────────────────
  const [availableAddOns, setAvailableAddOns] = useState<AddOnService[]>([]);
  const [selectedAddOns, setSelectedAddOns] = useState<Record<number, number>>({});
  const includedAddOnIds = useMemo(() => {
    const ids = new Set<number>();
    for (const item of booking.holdPackage?.items ?? []) {
      if (item.addOnServiceId != null) ids.add(item.addOnServiceId);
    }
    return ids;
  }, [booking.holdPackage]);
  const visibleAddOns = useMemo(
    () => availableAddOns.filter((ao) => !includedAddOnIds.has(ao.addOnServiceId)),
    [availableAddOns, includedAddOnIds],
  );

  // TASK-1040062: Hydrate holdPriceBreakdown via GET /api/pricing/guest-breakdown when
  // GuestDetailsPage mounts on a deep-link or restored draft without holdPriceBreakdown,
  // or when stay parameters (guests, ratePlanId, checkIn, checkOut) change.
  const hydratedQuoteKeyRef = useRef<string | null>(null);
  // TASK-1040051: the API refused to quote this stay (409 PRICING_NOT_CONFIGURED). Its sentence; null otherwise.
  const [quoteRefusedMessage, setQuoteRefusedMessage] = useState<string | null>(null);
  useEffect(() => {
    const listingIdNum = holdListingId != null ? Number(holdListingId) : NaN;
    if (!Number.isFinite(listingIdNum) || listingIdNum <= 0 || !booking.checkIn || !booking.checkOut) {
      return;
    }
    const checkInDate = /^\d{4}-\d{2}-\d{2}$/.test(booking.checkIn)
      ? booking.checkIn
      : toCalendarISO(getIstCalendarDate(new Date(booking.checkIn)));
    const checkOutDate = /^\d{4}-\d{2}-\d{2}$/.test(booking.checkOut)
      ? booking.checkOut
      : toCalendarISO(getIstCalendarDate(new Date(booking.checkOut)));
    const guestsCount = booking.guests ?? 2;
    const infantsForQuote = Math.max(0, Number(booking.infants ?? urlParams.infants ?? 0) || 0);
    const ratePlanId = booking.listingRatePlanId ?? null;
    const quoteKey = `${listingIdNum}|${checkInDate}|${checkOutDate}|${guestsCount}|${infantsForQuote}|${ratePlanId ?? ''}|${effectiveTenantSlug ?? ''}`;

    if (priceBreakdown != null && hydratedQuoteKeyRef.current === null) {
      hydratedQuoteKeyRef.current = quoteKey;
      return;
    }
    if (priceBreakdown != null && hydratedQuoteKeyRef.current === quoteKey) {
      return;
    }

    hydratedQuoteKeyRef.current = quoteKey;
    const ac = new AbortController();
    fetchGuestPriceBreakdown(
      listingIdNum,
      checkInDate,
      checkOutDate,
      ac.signal,
      ratePlanId,
      guestsCount,
      effectiveTenantSlug,
      null,
      booking.pets ?? null,
      Array.isArray(booking.childAges) && booking.childAges.length > 0 ? booking.childAges : null,
      // GUEST-193: the checkout quote is always fresh; the short cache is for browsing only.
      {
        bypassCache: true,
        ...(infantsForQuote > 0 ? { infants: infantsForQuote } : {}),
      },
    )
      .then((quote) => {
        if (ac.signal.aborted || !quote) return;
        setQuoteRefusedMessage(null);
        const nightsCount = Math.max(
          1,
          Math.round((Date.parse(`${checkOutDate}T00:00:00Z`) - Date.parse(`${checkInDate}T00:00:00Z`)) / 86400000),
        );
        const normalizedFeePct = feePercent(quote.convenienceFeePercent);
        updateBooking({
          holdPriceBreakdown: {
            paymentFeeDisplay: {
              percent: normalizedFeePct,
              amount: feeAmount(quote.convenienceFeeAmount),
            },
            baseAmount: quote.baseAmount,
            discountAmount: quote.discountAmount,
            convenienceFeeAmount: quote.convenienceFeeAmount,
            ...(normalizedFeePct != null ? { convenienceFeePercent: normalizedFeePct } : {}),
            gstAmount: quote.gstAmount != null && quote.gstAmount > 0 ? quote.gstAmount : 0,
            gstPercent:
              quote.gstAmount != null && quote.gstAmount > 0 && quote.gstPercent != null && quote.gstPercent > 0
                ? quote.gstPercent
                : 0,
            finalAmount: quote.finalAmount ?? (quote.baseAmount - quote.discountAmount + (quote.gstAmount ?? 0) + quote.convenienceFeeAmount),
            nights: nightsCount,
            currency: 'INR',
            touristTaxAmount: quote.touristTaxAmount,
            ...(quote.cleaningFee ? { cleaningFee: quote.cleaningFee } : {}),
            ...(quote.petFee ? { petFee: quote.petFee } : {}),
            ...(quote.ratePlanMandatoryFee
              ? { ratePlanMandatoryFee: quote.ratePlanMandatoryFee, ratePlanMandatoryFeeLabel: quote.ratePlanMandatoryFeeLabel }
              : {}),
            ...(quote.extraGuestPortion ? { extraGuestPortion: quote.extraGuestPortion } : {}),
            ...(quote.includedGuests ? { includedGuests: quote.includedGuests } : {}),
            ...(quote.childChargeAmount ? { childChargeAmount: quote.childChargeAmount } : {}),
            ...(quote.childPricingSummary ? { childPricingSummary: quote.childPricingSummary } : {}),
            ...(quote.childPricingConfigured !== undefined ? { childPricingConfigured: quote.childPricingConfigured } : {}),
            ...(quote.pricingAnchorMode ? { pricingAnchorMode: quote.pricingAnchorMode } : {}),
            ...(quote.storefrontChannel ? { storefrontChannel: quote.storefrontChannel } : {}),
            ...(quote.weekendRateAdjustmentAmount
              ? { weekendRateAdjustmentAmount: quote.weekendRateAdjustmentAmount }
              : {}),
            ...(quote.originalNightlyRate != null ? { originalNightlyRate: quote.originalNightlyRate } : {}),
            ...(quote.discountedNightlyRate != null ? { discountedNightlyRate: quote.discountedNightlyRate } : {}),
            ...(quote.appliedPromotionLabel != null ? { appliedPromotionLabel: quote.appliedPromotionLabel } : {}),
            ...(quote.breakfastPricePerPerson ? { breakfastPricePerPerson: quote.breakfastPricePerPerson } : {}),
            ...(quote.includeBreakfast ? { includeBreakfast: quote.includeBreakfast } : {}),
            ...(quote.breakfastExtraAmount ? { breakfastExtraAmount: quote.breakfastExtraAmount } : {}),
            ...(quote.paymentPlans !== undefined ? { paymentPlans: quote.paymentPlans } : {}),
            ...(quote.allowPromoCodeStacking !== undefined
              ? {
                  allowPromoCodeStacking: quote.allowPromoCodeStacking,
                  promoCodeIneligibleReason: quote.promoCodeIneligibleReason ?? null,
                }
              : {}),
          },
        });
      })
      .catch((err: unknown) => {
        if (ac.signal.aborted) return;
        // TASK-1040051: a refusal is final for this stay (no total, no Pay); any other failure stays non-fatal.
        setQuoteRefusedMessage(isPricingNotConfiguredError(err) ? err.message : null);
      });

    return () => ac.abort();
  }, [
    holdListingId,
    booking.checkIn,
    booking.checkOut,
    booking.guests,
    booking.infants,
    urlParams.infants,
    booking.listingRatePlanId,
    priceBreakdown,
    effectiveTenantSlug,
    updateBooking,
  ]);

  const [cotAvailability, setCotAvailability] = useState<PublicCotAvailability | null>(null);
  const [cotRequested, setCotRequested] = useState<boolean>(() => Boolean(booking.cotRequested));

  useEffect(() => {
    const id = holdListingId != null ? Number(holdListingId) : NaN;
    if (!Number.isFinite(id) || id <= 0) return;
    const ac = new AbortController();
    const checkInIso = booking.checkIn ? toCalendarISO(getIstCalendarDate(new Date(booking.checkIn))) : null;
    const checkOutIso = booking.checkOut ? toCalendarISO(getIstCalendarDate(new Date(booking.checkOut))) : null;
    void fetchListingCotAvailability(id, checkInIso, checkOutIso, effectiveTenantSlug, ac.signal).then((result) => {
      if (ac.signal.aborted || !result) return;
      setCotAvailability(result);
      if (!result.cotAvailable || result.freeForDates <= 0) {
        setCotRequested(false);
        updateBooking({ cotRequested: false });
      }
    });
    return () => ac.abort();
  }, [holdListingId, effectiveTenantSlug, booking.checkIn, booking.checkOut, updateBooking]);

  const showCotSection = Boolean(
    cotAvailability?.cotAvailable === true || (booking.holdCotAvailable === true && cotAvailability === null),
  );
  const cotSoldOut = cotAvailability !== null && cotAvailability.freeForDates <= 0;
  const effectiveCotFeeInr = cotAvailability ? cotAvailability.optionalFeeInr : (booking.holdCotOptionalFeeInr ?? null);

  useEffect(() => {
    const id = holdListingId != null ? Number(holdListingId) : NaN;
    if (!Number.isFinite(id) || id <= 0) return;
    void (async () => {
      try {
        const stay = booking.checkIn && booking.checkOut
          ? `?checkIn=${toCalendarISO(getIstCalendarDate(new Date(booking.checkIn)))}&checkOut=${toCalendarISO(getIstCalendarDate(new Date(booking.checkOut)))}`
            + (booking.holdId ? `&holdId=${booking.holdId}` : '')
          : '';
        const url = buildApiUrl(`/listings/${id}/add-ons${stay}`);
        const res = await fetch(url, { headers: getApiHeaders(effectiveTenantSlug) });
        if (res.ok) {
          const data = (await res.json()) as AddOnService[];
          setAvailableAddOns(Array.isArray(data) ? data : []);
        }
      } catch { /* non-critical */ }
    })();
  }, [holdListingId, effectiveTenantSlug, booking.checkIn, booking.checkOut, booking.holdId]);

  const stayGuestCount = booking.guests ?? 1;

  // ── Pricing ───────────────────────────────────────────────────────────────
  const baseAmount = priceBreakdown?.baseAmount ?? 0;
  const globalDiscountAmount = priceBreakdown?.discountAmount ?? 0;
  const convenienceFeeAmount = priceBreakdown?.convenienceFeeAmount ?? 0;
  // The widget's legacy estimate fallback may retain a positive fee for an absorbed hold.
  // Raw hold metadata drives only visible rows; total/payment calculation stays unchanged.
  // GUEST-199: atlastays.com "Message the host" listing: no payment of any kind on this page.
  const messageHost = isMessageHostOnly(checkoutInfo?.messageHostOnly);
  // GUEST-201 / GUEST-211: on atlastays.com when Atlastays collects payment, show the Atlastays collector copy.
  const paidOnAtlastays = isPaidOnAtlastays(checkoutInfo?.paymentCollectedBy);
  const isDirectUpiTenant = typeof hasDirectUpiQrRail === 'function' && hasDirectUpiQrRail(getTenantContext());
  const displayedFeeAmount = (messageHost || isDirectUpiTenant) ? 0 : feeAmount(priceBreakdown?.paymentFeeDisplay?.amount) ?? convenienceFeeAmount;
  const displayedFeePercent = (() => {
    if (isDirectUpiTenant) return null;
    const pct =
      feePercent(priceBreakdown?.paymentFeeDisplay?.percent) ??
      feePercent(priceBreakdown?.convenienceFeePercent);
    return pct != null && pct > 0 ? Number(pct.toFixed(2)) : null;
  })();
  // GCP-028 / GCP-079: from the search the guest came through (kept on the stay) or from a link to this page.
  const infantsCount = booking.infants ?? urlParams.infants;
  const childrenCount = Math.max(
    booking.children ?? 0,
    Array.isArray(booking.childAges) ? booking.childAges.length : 0,
  );
  const effectiveMaxAdults = booking.holdMaxAdults ?? listingMaxAdults ?? null;
  const effectiveMaxChildren = booking.holdMaxChildren ?? listingMaxChildren ?? null;
  const adultsChildrenLimitLabel = formatAdultsChildrenLimitLabel(
    effectiveMaxAdults,
    effectiveMaxChildren,
    t,
  );
  const infantsLine = infantsCount > 0
    ? booking.holdInfantsCountTowardGuestLimit
      ? `${infantsCount} ${infantsCount === 1 ? 'infant' : 'infants'} - counts toward the guest limit (free)`
      : t(infantsCount === 1 ? 'guestCounts.oneInfant' : 'guestCounts.manyInfants', { count: infantsCount })
    : '';
  const nights =
    priceBreakdown?.nights && priceBreakdown.nights > 0
      ? priceBreakdown.nights
      : (booking.checkIn && booking.checkOut
          ? Math.max(1, Math.round((new Date(booking.checkOut).getTime() - new Date(booking.checkIn).getTime()) / 86400000))
          : 0);

  const addOnsTotal = useMemo(
    () =>
      availableAddOns.reduce((sum, ao) => {
        const qty = selectedAddOns[ao.addOnServiceId] ?? 0;
        return sum + addOnLineTotal(ao, qty, nights, stayGuestCount);
      }, 0),
    [availableAddOns, selectedAddOns, nights, stayGuestCount],
  );
  // GUEST-049: honor itemized cleaning fee from server/hold breakdown when present
  const cleaningFeeAmount = Math.max(0, Math.round(Number(priceBreakdown?.cleaningFee) || 0));
  const planFeeAmount = Math.max(0, Math.round(Number(priceBreakdown?.ratePlanMandatoryFee) || 0));
  // CFB-009 / BNB-009 / BNB-010: honor breakfast extra when guest opted in on Room-Only booking
  const includeBreakfast = Boolean(priceBreakdown?.includeBreakfast);
  const breakfastExtraAmount = Math.max(0, Math.round(Number(priceBreakdown?.breakfastExtraAmount) || 0));
  const quotedPetFeeAmount = Math.max(0, Math.round(Number(priceBreakdown?.petFee) || 0));
  const petFeeAmount =
    quotedPetFeeAmount > 0
      ? quotedPetFeeAmount
      : petsAllowedOnListing && bringingPet
        ? configuredPetFeePerStay
        : 0;
  const unquotedPetFeeAmount =
    quotedPetFeeAmount === 0 && petsAllowedOnListing && bringingPet ? configuredPetFeePerStay : 0;
  const extraGuestPortion = Math.max(0, Math.round(Number(priceBreakdown?.extraGuestPortion) || 0));
  // GCP-032: the child charge is in the total but not in baseAmount; its own row must be counted or it is added to the room row too.
  const childChargeAmount = Math.max(0, Math.round(Number(priceBreakdown?.childChargeAmount) || 0));
  const weekendRateAdjustmentAmount = Math.max(0, Math.round(Number(priceBreakdown?.weekendRateAdjustmentAmount) || 0));

  // HSL-119: Reconcile lower-bunk surcharge from router location state, BookingContext, and server hold/order response
  // so Order Summary Grand Total and Pay button match Razorpay charge rupee-for-rupee with zero silent price jump.
  const [serverLowerBunkSurchargeInr, setServerLowerBunkSurchargeInr] = useState<number | null>(null);
  const routeNavState = (location.state && typeof location.state === 'object' ? location.state : null) as {
    holdLowerBunkSurchargePerNight?: number | null;
    bunkPreference?: 'any' | 'lower' | 'upper';
  } | null;
  const resolvedBunkPreference = routeNavState?.bunkPreference ?? booking.bunkPreference ?? 'any';
  const resolvedLowerBunkSurchargePerNight = Number(
    routeNavState?.holdLowerBunkSurchargePerNight ?? booking.holdLowerBunkSurchargePerNight ?? 0,
  ) || 0;
  const isDormForBunkSurcharge = Boolean(
    effectiveDormGenderPolicy ||
      booking.holdDormMinAge != null ||
      booking.holdAllowGuestBunkSelection != null ||
      booking.holdLowerBunkSurchargePerNight != null ||
      routeNavState?.holdLowerBunkSurchargePerNight != null ||
      booking.dormGenderKind ||
      (priceBreakdown?.lowerBunkSurchargeInr ?? 0) > 0,
  );
  const quotedLowerBunkInBreakdown = Math.max(0, Math.round(Number(priceBreakdown?.lowerBunkSurchargeInr) || 0));
  const lowerBunkSurchargeTotal =
    isDormForBunkSurcharge && resolvedBunkPreference === 'lower'
      ? serverLowerBunkSurchargeInr != null
        ? Math.max(0, Math.round(serverLowerBunkSurchargeInr))
        : resolvedLowerBunkSurchargePerNight > 0
          ? Math.round(resolvedLowerBunkSurchargePerNight * nights * Math.max(1, stayGuestCount))
          : quotedLowerBunkInBreakdown
      : 0;
  const unquotedLowerBunkDelta = lowerBunkSurchargeTotal - quotedLowerBunkInBreakdown;

  // CLU-157: a day event planned on this home. The server adds the surcharge to the hold and the order; the
  // browser only sends the visitor count, never an amount.
  const hasDayEvent =
    booking.dayEventListingId != null &&
    String(booking.dayEventListingId) === String(holdListingId) &&
    (booking.dayEventVisitors ?? 0) > 0 &&
    booking.dayEventSurchargeInr != null; // CLU-158: a free event is still sent, so the host's booking records it

  const quotedDayEventInBreakdown = Math.max(0, Math.round(Number(priceBreakdown?.dayEventSurchargeInr) || 0));
  const dayEventTotal =
    quotedDayEventInBreakdown > 0
      ? quotedDayEventInBreakdown
      : hasDayEvent
        ? Math.round(Number(booking.dayEventSurchargeInr))
        : 0;
  const unquotedDayEventDelta = dayEventTotal - quotedDayEventInBreakdown;
  const dayEventDraft = useMemo(
    () =>
      hasDayEvent
        ? { dayVisitorsCount: booking.dayEventVisitors, acceptDayEventTerms: Boolean(booking.dayEventTermsAccepted) }
        : {},
    [hasDayEvent, booking.dayEventVisitors, booking.dayEventTermsAccepted],
  );

  const displayPrice = useCallback((n: number) => formatCurrency(n, { maximumFractionDigits: 0 }), []);

  // TASK-4831: prefer the server-authoritative hold `finalAmount` (base − discount + GST + convenience
  // fee — the same figure the listing widget shows and RazorpayPaymentService charges) over a client-side
  // GST-slab recompute, which diverges from the server near the ₹7,500/night slab boundary and made the
  // /details total disagree with the widget and the Razorpay order until the "tap Pay again" gate.
  // The GST line is backed out of `finalAmount` so the displayed line items reconcile with the total;
  // add-ons / promo / referral (applied only at the final-charge step) are layered on top.
  // TASK-4421: global discount still applies before GST; the slab decision uses the post-discount base.
  const serverFinalAmount =
    typeof priceBreakdown?.finalAmount === 'number' && priceBreakdown.finalAmount > 0
      ? Math.max(1, priceBreakdown.finalAmount + unquotedPetFeeAmount + unquotedLowerBunkDelta + unquotedDayEventDelta)
      : null;
  const touristTaxAmount =
    typeof priceBreakdown?.touristTaxAmount === 'number' && priceBreakdown.touristTaxAmount > 0
      ? priceBreakdown.touristTaxAmount
      : 0;
  const isMultiRoomCheckout = Boolean(
    booking.holdGroupReference &&
    booking.holdMultiRoomSelections &&
    booking.holdMultiRoomSelections.length >= 2,
  );

  // TASK-5204 / GCP-080: client-side promo validate is advisory only — subtract from the total once
  // `/api/Razorpay/order` echoes the authoritative discount (`serverPromoLocked`). Multi-room orders
  // do not support promo, referral, or gift certificate codes, so force all three discounts to 0.
  const confirmedPromoDiscount = isMultiRoomCheckout
    ? 0
    : (linkQuote ? linkQuote.reduction : serverPromoLocked ? promoDiscountAmount : 0);
  // The "Promo discount" line is the promo alone; what the fee and taxes shrink by is its own plain line.
  const promoRowAmount = isMultiRoomCheckout ? 0 : (linkQuote ? linkQuote.discount : confirmedPromoDiscount);
  const promoFeeShrink = isMultiRoomCheckout ? 0 : (linkQuote ? Math.max(0, linkQuote.reduction - linkQuote.discount) : 0);
  const effectiveReferralDiscount = isMultiRoomCheckout ? 0 : referralDiscountAmount;

  // GCP-066: a gift certificate is charged the guest fee on add-ons too, so the gift checkout shows it in the fee row and the total.
  const giftAddOnFee = isMultiRoomCheckout || messageHost ? 0 : addOnGuestFee(addOnsTotal, priceBreakdown?.convenienceFeePercent);
  const addOnFeeShown = !isMultiRoomCheckout && appliedGiftCert ? giftAddOnFee : 0;
  const feeRowAmount = displayedFeeAmount + addOnFeeShown;

  const otherServerChargesAmount =
    cleaningFeeAmount +
    planFeeAmount +
    breakfastExtraAmount +
    lowerBunkSurchargeTotal +
    dayEventTotal +
    petFeeAmount +
    childChargeAmount +
    weekendRateAdjustmentAmount;

  const { perNight, gstSlabPercent, gstLineAmount, displayTotal } =
    computeCheckoutTotal({
      baseAmount: serverFinalAmount == null ? baseAmount + unquotedPetFeeAmount + lowerBunkSurchargeTotal + unquotedDayEventDelta : baseAmount,
      globalDiscountAmount,
      convenienceFeeAmount: displayedFeeAmount,
      nights,
      serverFinalAmount,
      serverGstAmount: priceBreakdown?.gstAmount,
      serverGstPercent: priceBreakdown?.gstPercent,
      otherServerChargesAmount,
      touristTaxAmount,
      isGstRegistered: canIssueGstInvoice,
      addOnsTotal,
      addOnFeeAmount: addOnFeeShown,
      promoDiscountAmount: confirmedPromoDiscount,
      referralDiscountAmount: effectiveReferralDiscount,
    });

  // GUEST-049 / TASK-102392: itemize known fee components (Cleaning fee, Extra guest fee,
  // Weekend rate adjustment) and reconcile any residual server differential into the base
  // accommodation row with an explanatory tooltip so "Other charges" never appears to guests
  // while visible lines always sum 100% to `displayTotal`.
  const hasWeekendNight = useMemo(
    () => stayIncludesWeekendNight(booking.checkIn, booking.checkOut),
    [booking.checkIn, booking.checkOut],
  );
  const {
    effectiveBaseAmount,
    effectivePerNight,
    petFeeRow,
    extraGuestFeeRow,
    weekendAdjustmentRow,
    discountRow,
    reconciledIntoBaseAmount,
  } = resolveCheckoutChargeReconciliation({
    baseAmount,
    cleaningFeeAmount,
    planFeeAmount,
    breakfastExtraAmount,
    lowerBunkSurchargeAmount: lowerBunkSurchargeTotal + dayEventTotal,
    petFeeAmount,
    extraGuestPortion,
    childChargeAmount,
    weekendRateAdjustmentAmount,
    gstLineAmount,
    touristTaxAmount,
    displayedFeeAmount: feeRowAmount,
    addOnsTotal,
    confirmedPromoDiscount,
    referralDiscountAmount: effectiveReferralDiscount,
    displayTotal,
    nights,
    stayGuestCount,
    includedGuests: priceBreakdown?.includedGuests ?? null,
    hasWeekendNight,
    appliedPromotionLabel: priceBreakdown?.appliedPromotionLabel ?? null,
    genuineDiscountAmount: directDiscountFigure(priceBreakdown).amount,
  });

  useEffect(() => {
    if (reconciledIntoBaseAmount > 0) {
      console.warn('[GuestDetailsPage] Reconciled unitemized server rate differential into base accommodation row', {
        reconciledIntoBaseAmount,
        baseAmount,
        displayTotal,
      });
    }
  }, [reconciledIntoBaseAmount, baseAmount, displayTotal]);

  const displayedPerNight = effectiveBaseAmount !== baseAmount ? effectivePerNight : perNight;
  // GUEST-200: atlastays.com shows no crossed-out price, so no percentage against one either.
  const originalNightlyRateForStrike =
    mayShowStruckPrice() &&
    typeof priceBreakdown?.originalNightlyRate === 'number' &&
    Math.round(priceBreakdown.originalNightlyRate) > displayedPerNight &&
    displayedPerNight > 0 &&
    nights > 0
      ? Math.round(priceBreakdown.originalNightlyRate)
      : null;
  const checkoutDealBadgeLabel =
    priceBreakdown?.appliedPromotionLabel?.trim() &&
    (originalNightlyRateForStrike != null || (discountRow != null && discountRow.amount > 0))
      ? originalNightlyRateForStrike != null
        ? promoBadgeLabel(priceBreakdown.appliedPromotionLabel.trim(), originalNightlyRateForStrike, displayedPerNight)
        : promoBadgeLabel(
            priceBreakdown.appliedPromotionLabel.trim(),
            effectiveBaseAmount,
            Math.max(0, effectiveBaseAmount - (discountRow?.amount ?? 0)),
          )
      : null;

  // ── Check-in/out display ─────────────────────────────────────────────────
  const checkInDisplay = useMemo(
    () => (booking.checkIn ? formatDateInTimezone(new Date(booking.checkIn), 'Asia/Kolkata') : '—'),
    [booking.checkIn],
  );
  const checkOutDisplay = useMemo(
    () => (booking.checkOut ? formatDateInTimezone(new Date(booking.checkOut), 'Asia/Kolkata') : '—'),
    [booking.checkOut],
  );
  const feeCopyStr = useMemo(
    () =>
      paymentFeeCopy(
        priceBreakdown?.paymentFeeDisplay ?? {
          percent: displayedFeePercent,
          amount: priceBreakdown?.convenienceFeeAmount,
        },
      ),
    [priceBreakdown?.paymentFeeDisplay, priceBreakdown?.convenienceFeeAmount, displayedFeePercent],
  );
  // propertyName: prefer booking.propertyName (set by BookingContext), fallback to deriving from slug,
  // and map raw Atlas SKUs ("atlas101", "atlas501 ph") to their guest-facing display name ("Studio 101").
  const effectivePropertySlug = propertySlug ?? booking.holdPropertySlug ?? '';
  const rawPropertyName =
    booking.propertyName ?? (effectivePropertySlug ? effectivePropertySlug.replace(/-/g, ' ') : '');
  const propertyName = rawPropertyName ? getListingDisplayName(undefined, rawPropertyName) : '';
  // TASK-2623 / TASK-10299260: prefer holdListingName (the actual listing name passed from UnitBookingWidget),
  // mapped through getListingDisplayName so raw SKU names ("Atlas101") show as "Studio 101".
  // When unitSlug is purely numeric (e.g. "5"), skip the slug→name fallback entirely.
  const rawUnitName =
    booking.holdListingName?.trim() ||
    (unitSlug && /\D/.test(unitSlug) ? unitSlug.replace(/-/g, ' ') : unitSlug ?? '');
  const unitName =
    rawUnitName && /\D/.test(rawUnitName)
      ? getListingDisplayName(booking.holdListingId ?? undefined, rawUnitName)
      : rawUnitName;
  const distinctUnitName =
    unitName && propertyName && unitName.trim().toLowerCase() === propertyName.trim().toLowerCase()
      ? ''
      : unitName;

  // TASK-5179: free-cancellation deadline from resolved listing policy (not a hardcoded 48h).
  const freeCancellationCopy = useMemo(() => {
    if (!booking.checkIn) return null;
    return resolveFreeCancellationTrustCopy({
      checkInDate: new Date(booking.checkIn),
      tier: booking.holdCancellationTier,
      windowHoursOverride: booking.holdCancellationWindowHours,
      bookingCreatedAt: new Date(),
      graceHours: booking.holdGraceHours,
      serverDeadlineUtc: booking.holdRefundFreeUntilUtc ?? null, // TASK-1040050: the date the server quoted at the booking box
    });
  }, [
    booking.checkIn,
    booking.holdCancellationTier,
    booking.holdCancellationWindowHours,
    booking.holdGraceHours,
    booking.holdRefundFreeUntilUtc,
  ]);

  // ── Submit state ──────────────────────────────────────────────────────────
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderError, setOrderError] = useState<string | null>(null);
  const [orderErrorIs409, setOrderErrorIs409] = useState(false);
  /** Heading for the "pick different dates" banner. Null = the default "just booked" race wording; set for the host's own stay rules. */
  const [orderErrorHeading, setOrderErrorHeading] = useState<string | null>(null);
  /** PAY-099: Server-verified phone OTP token required when high-value checkout risk rule triggers HTTP 428. */
  const [phoneVerificationToken, setPhoneVerificationToken] = useState<string | null>(null);
  const [phoneOtpStepUp, setPhoneOtpStepUp] = useState<{
    open: boolean;
    phone: string;
    maskedPhone?: string;
    code: string;
    sending: boolean;
    verifying: boolean;
    error: string | null;
    devOtpHint?: string | null;
  } | null>(null);
  const [phoneVerifiedBanner, setPhoneVerifiedBanner] = useState(false);
  const [paymentCancelled, setPaymentCancelled] = useState(false);
  /** FOUNDER RULED 2026-10-19: set by the first `payment.failed`; drives the "Payment didn't go through" panel. */
  const [paymentFailure, setPaymentFailure] = useState<{
    reasonText: string;
    code: string;
    at: number;
    hostedFallbackUrl?: string | null;
    hostedFallbackLoading?: boolean;
  } | null>(null);
  /** PAY-1182: Calm recovery state for HTTP 503 / PAYMENT_TIMEOUT on order init (5s retry + host WhatsApp fallback). */
  const [paymentTimeoutRecovery, setPaymentTimeoutRecovery] = useState<{
    retrySecondsLeft: number;
  } | null>(null);
  /** BNB-040 / ENG-090: Neutral notice when API rejects checkout for a blocked/do-not-rent guest. */
  const [blockedGuestNotice, setBlockedGuestNotice] = useState<{
    propertyName?: string;
    hostPhone?: string;
    hostEmail?: string;
  } | null>(null);

  useEffect(() => {
    if (!paymentTimeoutRecovery || paymentTimeoutRecovery.retrySecondsLeft <= 0) return;
    const id = window.setInterval(() => {
      setPaymentTimeoutRecovery((prev) => {
        if (!prev) return null;
        if (prev.retrySecondsLeft <= 1) return { retrySecondsLeft: 0 };
        return { retrySecondsLeft: prev.retrySecondsLeft - 1 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [paymentTimeoutRecovery]);
  /** True once the order API said this listing's host cannot take an online payment (422 provider not configured). */
  const [hostOffline, setHostOffline] = useState(false);
  /** Funnel: `enter_contact` fires once per page visit, the first time the guest gets through the form and taps Pay. */
  const contactTrackedRef = useRef(false);
  /** Stable key so a lost response on the hold-start call can be retried without creating a second hold (TASK-8218). */
  const holdIdempotencyKeyRef = useRef<string | null>(null);
  const [razorpayOrderId, setRazorpayOrderId] = useState<string | null>(null);
  // PAISE. The value the API hands us is RUPEES — see razorpayOrderAmountInrToPaise,
  // which is the single boundary where that conversion happens.
  const [razorpayAmountPaise, setRazorpayAmountPaise] = useState<number | null>(null);
  const pendingBookingTokenRef = useRef<string | null>(null);
  // TASK-8219: the Razorpay-order bookingId for the CURRENT in-flight attempt, kept in sync
  // wherever pendingBookingTokenRef is (the two places a server order response is applied).
  // Read by the pagehide/unmount abandon guard below, which runs outside the handleSubmit
  // closure and therefore cannot see its local `bookingId` variable.
  const pendingBookingIdRef = useRef<number | null>(null);
  // TASK-8219: true once this checkout has been explicitly resolved — payment succeeded, the
  // guest dismissed Razorpay, or tapped "back to property" — OR once the automatic
  // pagehide/visibilitychange/unmount guard has already fired an abandon call. Shared by every
  // abandon call site so a single guest departure can only ever produce one abandon-checkout POST.
  const checkoutSettledRef = useRef(false);
  // BNB-120: Track payment completion separately from departure settle so recovery intent capture
  // never fires after a booking succeeds, and deduplicates across email-blur + dismiss/leave/pagehide.
  const paymentCompletedForIntentRef = useRef(false);
  const lastSentIntentKeyRef = useRef<string | null>(null);
  const emailIntentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestIntentSnapshotRef = useRef<{
    listingId: number | null;
    email: string;
    phone: string;
    phoneDialCode: string;
    checkIn: string | null;
    checkOut: string | null;
    tenantSlug: string | null;
  }>({
    listingId: null,
    email: '',
    phone: '',
    phoneDialCode: '+91',
    checkIn: null,
    checkOut: null,
    tenantSlug: null,
  });

  useEffect(() => {
    latestIntentSnapshotRef.current = {
      listingId: holdListingId ? Number(holdListingId) : (urlParams.listingId ?? (unitSlug && !isNaN(Number(unitSlug)) ? Number(unitSlug) : null)),
      email: formData.email,
      phone: formData.phone,
      phoneDialCode,
      checkIn: booking.checkIn ?? urlParams.checkIn ?? null,
      checkOut: booking.checkOut ?? urlParams.checkOut ?? null,
      tenantSlug: effectiveTenantSlug ?? null,
    };
  }, [holdListingId, urlParams.listingId, unitSlug, formData.email, formData.phone, phoneDialCode, booking.checkIn, booking.checkOut, urlParams.checkIn, urlParams.checkOut, effectiveTenantSlug]);

  const fireBookingIntentCapture = useCallback(() => {
    if (paymentCompletedForIntentRef.current) return;
    const snap = latestIntentSnapshotRef.current;
    const email = snap.email.trim();
    const hasValidEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
    const dial = getGuestDialOption(snap.phoneDialCode);
    const natDigits = clampNationalDigits(snap.phone, dial.maxDigits);
    const phoneE164 = natDigits && natDigits.length >= 7 ? toGuestPhoneE164(snap.phoneDialCode, natDigits) : undefined;
    if (!snap.listingId || snap.listingId <= 0 || (!hasValidEmail && !phoneE164)) return;
    const calDay = (v: string | null) => {
      if (!v) return undefined;
      if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v;
      try { return toCalendarISO(getIstCalendarDate(new Date(v))); } catch { return undefined; }
    };
    const checkIn = calDay(snap.checkIn);
    const checkOut = calDay(snap.checkOut);
    const key = `${snap.listingId}|${hasValidEmail ? email.toLowerCase() : ''}|${phoneE164 ?? ''}|${checkIn ?? ''}|${checkOut ?? ''}`;
    if (lastSentIntentKeyRef.current === key) return;
    lastSentIntentKeyRef.current = key;
    if (hasValidEmail) {
      void captureBookingIntent({
        listingId: snap.listingId,
        guestEmail: email,
        guestPhone: phoneE164,
        checkIn,
        checkOut,
        tenantSlug: snap.tenantSlug,
      });
    }
    if (checkIn && checkOut) {
      void captureAbandonedCheckoutContact({
        listingId: snap.listingId,
        checkIn,
        checkOut,
        email: hasValidEmail ? email : undefined,
        phone: phoneE164,
        tenantSlug: snap.tenantSlug,
      });
    }
  }, []);

  // BNB-120: Prefill guest email, phone, and dates from signed recovery link (?intentId=&token=) or direct pass params (?guestEmail=&guestPhone=&guestName=).
  const intentPrefillTriedRef = useRef<string | null>(null);
  useEffect(() => {
    const search = location.search || (typeof window !== 'undefined' ? window.location.search : '');
    const prefill = readCheckoutRecoveryPrefill(search);

    const applyPhoneString = (rawPhone: string) => {
      const trimmed = rawPhone.trim();
      if (!trimmed) return;
      if (trimmed.startsWith('+')) {
        const sortedOptions = [...GUEST_DIAL_OPTIONS].sort((a, b) => b.code.length - a.code.length);
        const matched = sortedOptions.find((o) => trimmed.startsWith(o.code));
        if (matched) {
          setPhoneDialCode(matched.code);
          const digits = clampNationalDigits(trimmed.slice(matched.code.length), matched.maxDigits);
          setFormData((prev) => (prev.phone.trim() ? prev : { ...prev, phone: digits }));
          return;
        }
      }
      const digits = clampNationalDigits(trimmed, GUEST_DIAL_OPTIONS[0].maxDigits);
      setFormData((prev) => (prev.phone.trim() ? prev : { ...prev, phone: digits }));
    };

    if (prefill.name || prefill.email || prefill.phone) {
      setFormData((prev) => ({
        ...prev,
        name: prev.name.trim() ? prev.name : (prefill.name ?? prev.name),
        email: prev.email.trim() ? prev.email : (prefill.email ?? prev.email),
      }));
      if (prefill.phone) applyPhoneString(prefill.phone);
    }

    const effectiveListingId =
      (holdListingId ? Number(holdListingId) : null) ??
      urlParams.listingId ??
      (unitSlug && !isNaN(Number(unitSlug)) ? Number(unitSlug) : null);

    if (!prefill.intentId || !prefill.prefillToken || !effectiveListingId) return;
    const prefillKey = `${effectiveListingId}:${prefill.intentId}:${prefill.prefillToken}`;
    if (intentPrefillTriedRef.current === prefillKey) return;
    intentPrefillTriedRef.current = prefillKey;

    void fetchBookingIntentPrefill(effectiveListingId, prefill.intentId, prefill.prefillToken, effectiveTenantSlug).then(
      (data) => {
        if (!data) return;
        if (data.guestEmail?.trim()) {
          setFormData((prev) => (prev.email.trim() ? prev : { ...prev, email: data.guestEmail!.trim() }));
        }
        if (data.guestPhone?.trim()) {
          applyPhoneString(data.guestPhone);
        }
        const nextCheckIn = data.checkIn ? normalizeDateParam(data.checkIn) : null;
        const nextCheckOut = data.checkOut ? normalizeDateParam(data.checkOut) : null;
        if (nextCheckIn && nextCheckOut) {
          updateBooking({ checkIn: nextCheckIn, checkOut: nextCheckOut });
        }
      },
    );
  }, [location.search, holdListingId, urlParams.listingId, unitSlug, effectiveTenantSlug, updateBooking]);
  // TASK-4536: Track the stable idempotency key for the current attempt so retries reuse it.
  const currentAttemptIdempotencyKeyRef = useRef<string | null>(null);
  // TASK-4537: Track the poll timer so we can clear it on unmount.
  const pollTimerRef = useRef<NodeJS.Timeout | null>(null);
  const chargedUnconfirmedPollTriesRef = useRef(0);
  const [chargedUnconfirmedPollExhausted, setChargedUnconfirmedPollExhausted] = useState(false);
  const [chargedUnconfirmedChecking, setChargedUnconfirmedChecking] = useState(false);
  const chargedUnconfirmedBookingRef = useRef<{ bookingId: number; pollToken: string | null } | null>(null);
  /** TASK-2875: when server total differs from the client quote, require a second Pay tap before Razorpay opens. */
  const [serverTotalConfirmRequired, setServerTotalConfirmRequired] = useState(false);
  const pendingRazorpayLaunchRef = useRef<{
    keyId: string;
    orderId: string;
    bookingId: number;
    /** PAISE — already converted at the order-response boundary. */
    amountPaise: number;
    bookingToken: string | null;
    idempotencyKey: string; // TASK-4536: stable key for retry/resume deduplication
    orderData?: Record<string, unknown>;
  } | null>(null);
  const serverTotalWarnRef = useRef<HTMLDivElement>(null);

  // TASK-2875: scroll the server-total warning into view once a second-tap confirm becomes required.
  // Declared here (after serverTotalConfirmRequired/serverTotalWarnRef) to avoid a used-before-declaration / TDZ error.
  useEffect(() => {
    if (serverTotalConfirmRequired) {
      serverTotalWarnRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [serverTotalConfirmRequired]);

  // TASK-4537: Clear poll timers on unmount so late navigate() doesn't yank the guest off their page.
  const metaInitiateFiredRef = useRef(false);
  useEffect(() => {
    if (metaInitiateFiredRef.current) return;
    const lid = booking.holdListingId ?? (booking as { listingId?: number }).listingId;
    if (!lid) return;
    metaInitiateFiredRef.current = true;
    trackMetaInitiateCheckout({
      listingId: lid,
      value: booking.holdPriceBreakdown?.finalAmount ?? undefined,
      currency: currency || 'INR',
    });
  }, [booking, currency]);
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) {
        clearTimeout(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, []);

  // TASK-1040051: no real price yet (no server quote and no base amount) reads as "Total INR 1" from the estimate's
  // floor. Never show that placeholder: the amount is hidden until a real quote exists.
  const checkoutPriceKnown =
    quoteRefusedMessage == null && (serverFinalAmount != null || baseAmount > 0);

  const [selectedPaymentPlan, setSelectedPaymentPlan] = useState<PaymentPlanChoice>('Full');
  const paymentPlans = priceBreakdown?.paymentPlans ?? null;
  useEffect(() => {
    if (selectedPaymentPlan === 'DepositNow' && !paymentPlans?.rnplEligible) {
      setSelectedPaymentPlan('Full');
    } else if (selectedPaymentPlan === 'ZeroDeposit' && !(paymentPlans?.rnplEligible && paymentPlans?.allowZeroDepositReserve)) {
      setSelectedPaymentPlan('Full');
    } else if (selectedPaymentPlan === 'Monthly' && !(paymentPlans?.monthlyEligible && paymentPlans.monthlyInstalments?.length > 0)) {
      setSelectedPaymentPlan('Full');
    }
  }, [selectedPaymentPlan, paymentPlans]);

  // TASK-4536 / BKG-001: Invalidate the pending order when ANY pricing-affecting cart or option
  // changes (add-ons, promo, referral, gift cert, payment plan, breakfast, pet, bunk/gender).
  // Placed after `selectedPaymentPlan` declaration to avoid TDZ.
  // TASK-4607: Also clear the idempotency key so the next attempt doesn't reuse a stale key
  // with a changed payload, which would cause a 409 "different payload" error.
  useEffect(() => {
    pendingRazorpayLaunchRef.current = null;
    currentAttemptIdempotencyKeyRef.current = null;
    setServerTotalConfirmRequired(false);
  }, [
    selectedAddOns,
    promoCode,
    referralCode,
    appliedGiftCert?.code,
    selectedPaymentPlan,
    includeBreakfast,
    bringingPet,
    resolvedBunkPreference,
    booking.dormGenderKind,
  ]);

  const planChargeNow = useMemo(() => {
    if (selectedPaymentPlan === 'ZeroDeposit' && paymentPlans?.rnplEligible && paymentPlans.allowZeroDepositReserve) {
      return 0;
    }
    if (selectedPaymentPlan === 'DepositNow' && paymentPlans?.rnplEligible) {
      return paymentPlans.depositAmountNow;
    }
    if (selectedPaymentPlan === 'Monthly' && paymentPlans?.monthlyEligible && paymentPlans.monthlyInstalments?.length > 0) {
      return paymentPlans.monthlyInstalments[0].amount;
    }
    return displayTotal;
  }, [selectedPaymentPlan, paymentPlans, displayTotal]);

  const giftCertAppliedAmount = useMemo(() => {
    if (isMultiRoomCheckout || !appliedGiftCert || appliedGiftCert.applicableAmountInr <= 0) return 0;
    // GCP-066: up to the balance, not the figure first checked: the fee on add-ons and add-ons ticked later are taken too.
    const covers = Math.max(appliedGiftCert.applicableAmountInr, appliedGiftCert.remainingBalanceInr);
    return Math.min(covers, Math.max(0, planChargeNow));
  }, [isMultiRoomCheckout, appliedGiftCert, planChargeNow]);

  const netPayableAfterGiftCert = useMemo(
    () => Math.max(0, Math.round((planChargeNow - giftCertAppliedAmount) * 100) / 100),
    [planChargeNow, giftCertAppliedAmount],
  );

  const netDisplayTotal = useMemo(
    () => Math.max(0, Math.round((displayTotal - giftCertAppliedAmount) * 100) / 100),
    [displayTotal, giftCertAppliedAmount],
  );

  // BNB-115 / GCP-080: Only switch to zero-balance /complete-booking when the gift certificate covers the ENTIRE stay
  // (netDisplayTotal === 0) on single-room checkouts, NOT on multi-room orders or partial DepositNow/Monthly instalments.
  const isZeroBalanceGiftCert = Boolean(
    !isMultiRoomCheckout &&
      appliedGiftCert &&
      giftCertAppliedAmount > 0 &&
      netDisplayTotal === 0 &&
      netPayableAfterGiftCert === 0,
  );

  /** TASK-2875: when the server total differs, the Pay CTA shows the authoritative charge (INR). */
  const chargeInr =
    serverTotalConfirmRequired && razorpayAmountPaise != null && razorpayAmountPaise > 0
      ? razorpayAmountPaise / 100
      : netPayableAfterGiftCert;

  // ── Form validation ───────────────────────────────────────────────────────
  const validateForm = useCallback(() => {
    const errors = { name: '', email: '', phone: '' };
    let valid = true;

    if (!formData.name.trim()) { errors.name = 'Name is required'; valid = false; }

    if (!formData.email) { errors.email = 'Email is required'; valid = false; }
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email.trim())) {
      errors.email = 'Please enter a valid email address'; valid = false;
    }

    const dial = getGuestDialOption(phoneDialCode);
    const national = clampNationalDigits(formData.phone, dial.maxDigits);
    if (!national) { errors.phone = 'Phone number is required'; valid = false; }
    else if (!dial.validate(national)) { errors.phone = dial.invalidMessage; valid = false; }

    if (!consentAccepted) { setConsentError(t('r5.guestDetails.consentRequired')); valid = false; }
    else { setConsentError(''); }

    // FOUNDER RULED 2026-10-19: "I accept the house rules" is required before Pay — when the host wrote rules.
    if (houseRulesRequired && !houseRulesAccepted) { setHouseRulesError(t('r5.guestDetails.houseRulesRequired')); valid = false; }
    else { setHouseRulesError(''); }

    // HSL-011: women-only / men-only dorm - the guest must confirm the rule before Pay.
    if (dormAckRequired && !dormAckAccepted) { setDormAckError(t('r5.guestDetails.dormRuleRequired')); valid = false; }
    else { setDormAckError(''); }

    // HSL-034: age-restricted dorm - block underage guests and require confirmation tick before Pay.
    if (dormIsUnderage) {
      setDormAgeAckError(t('r5.guestDetails.dormUnderage', { minAge: effectiveDormMinAge }));
      valid = false;
    } else if (dormAgeAckRequired && !dormAgeAckAccepted) {
      setDormAgeAckError(t('r5.guestDetails.dormAgeConfirm', { minAge: effectiveDormMinAge }));
      valid = false;
    } else {
      setDormAgeAckError('');
    }

    // TASK-1039977 / PAY-006: refundable security deposit consent
    if (depositRequired && !depositAccepted) { setDepositError(t('r5.guestDetails.depositRequired')); valid = false; }
    else { setDepositError(''); }

    setFormErrors(errors);
    if (valid) {
      setValidationSummary('');
    } else {
      const problems: string[] = [];
      if (errors.name) problems.push('your name');
      if (errors.email) problems.push('a valid email address');
      if (errors.phone) problems.push('a valid phone number');
      if (dormAckRequired && !dormAckAccepted) problems.push('the dorm rule');
      if (depositRequired && !depositAccepted) problems.push('the security deposit terms');
      if (houseRulesRequired && !houseRulesAccepted) problems.push('the house rules');
      if (!consentAccepted) problems.push('the booking consent');
      const list = problems.length > 1 ? `${problems.slice(0, -1).join(', ')} and ${problems[problems.length - 1]}` : problems[0];
      setValidationSummary(`Payment has not started. Please check ${list} above, then tap Pay again.`);
      requestAnimationFrame(() => {
        // Focus and scroll to first failing field (WCAG 3.3 error identification)
        if (errors.name) {
          const el = document.getElementById('gd-name');
          el?.focus();
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        if (errors.email) {
          const el = document.getElementById('gd-email');
          el?.focus();
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        if (errors.phone) {
          const el = document.getElementById('gd-phone');
          el?.focus();
          el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        if (dormAckRequired && !dormAckAccepted) {
          dormAckRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          dormAckRowRef.current?.querySelector('input')?.focus();
          return;
        }
        if (depositRequired && !depositAccepted) {
          depositRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          depositRowRef.current?.querySelector('input')?.focus();
          return;
        }
        if (houseRulesRequired && !houseRulesAccepted) {
          houseRulesRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          houseRulesRowRef.current?.querySelector('input')?.focus();
          return;
        }
        if (!consentAccepted) {
          consentRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          consentRowRef.current?.querySelector('input')?.focus();
        }
      });
    }
    return valid;
  }, [formData, phoneDialCode, consentAccepted, houseRulesRequired, houseRulesAccepted, dormAckRequired, dormAckAccepted, depositRequired, depositAccepted]);

  // MRP-123: Per-rate-plan promo stacking guard — surface clear reason and block invalid promo stacking.
  const promoStackingBlocked = priceBreakdown?.allowPromoCodeStacking === false;
  const promoStackingIneligibleReason = promoStackingBlocked
    ? (priceBreakdown?.promoCodeIneligibleReason?.trim() || t('ratePlans.promoNotStackableReason'))
    : null;

  // ── Promo blur handler ────────────────────────────────────────────────────
  const validatePromo = useCallback(async (rawCode: string, fromLink: boolean) => {
    const code = rawCode.trim();
    if (!code || !holdListingId) return;
    if (promoStackingBlocked) {
      setPromoMessage(promoStackingIneligibleReason);
      setAppliedPromoCode(null);
      setPromoDiscountAmount(0);
      setLinkQuote(null);
      if (fromLink) {
        setPromoOpen(true);
        setPromoCode('');
        clearStoredPromo();
      }
      return;
    }
    setPromoValidating(true);
    setPromoMessage(null);
    const trimmedEmail = formData.email.trim();
    const calendarDay = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : toCalendarISO(getIstCalendarDate(new Date(v))));
    // AGT-003: a link code that cannot be used says so in one plain sentence, drops the code (so a dead
    // discount never follows the guest to another home) and leaves the normal price. Checkout is never blocked.
    const rejectLinkCode = () => {
      setPromoMessage(t('r5.guestDetails.linkCodeRejected'));
      setPromoOpen(true);
      setPromoCode('');
      setAppliedPromoCode(null);
      setPromoDiscountAmount(0);
      setLinkQuote(null);
      clearStoredPromo();
    };
    try {
      if (fromLink && booking.checkIn && booking.checkOut) {
        // AGT-005: the server prices the stay with the code (fee, GST and tourist tax included): use its numbers as they are.
        const qres = await fetch(buildApiUrl('/api/promo-codes/quote'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getApiHeaders(effectiveTenantSlug) },
          body: JSON.stringify({
            code,
            listingId: Number(holdListingId),
            checkIn: calendarDay(booking.checkIn),
            checkOut: calendarDay(booking.checkOut),
            guests: booking.guests ?? 2,
            ...(booking.listingRatePlanId != null ? { listingRatePlanId: booking.listingRatePlanId } : {}),
          ...(booking.assignedUnitLabel ? { assignedUnitLabel: booking.assignedUnitLabel } : {}),
          ...(resolvedBunkPreference === 'lower'
            ? { bunkPreference: 'Lower' }
            : resolvedBunkPreference === 'upper'
              ? { bunkPreference: 'Upper' }
              : {}),
          }),
        });
        if (!qres.ok) { rejectLinkCode(); return; }
        const q = (await qres.json()) as { valid?: boolean; message?: string; discountAmount?: number; totalReduction?: number };
        if (!q.valid) { rejectLinkCode(); return; }
        const discount = Number(q.discountAmount) || 0;
        const reduction = Math.max(discount, Number(q.totalReduction) || 0);
        // MKTG-027: a creator tracking-only code (0% discount) is still applied for attribution; price stays the same.
        if (discount <= 0 && reduction <= 0) {
          setPromoMessage(q.message || t('r5.guestDetails.promoApplied'));
          setAppliedPromoCode(code);
          setServerPromoLocked(false);
          setPromoDiscountAmount(0);
          setLinkQuote({ discount: 0, reduction: 0 });
          return;
        }
        if (!(discount > 0)) { rejectLinkCode(); return; }
        setPromoMessage(q.message || null);
        setAppliedPromoCode(code);
        setServerPromoLocked(false);
        setPromoDiscountAmount(discount);
        setLinkQuote({ discount, reduction });
        return;
      }
      const res = await fetch(buildApiUrl('/api/promo-codes/validate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getApiHeaders(effectiveTenantSlug) },
        body: JSON.stringify({
          code,
          listingId: Number(holdListingId),
          subtotal: baseAmount,
          guestEmail: trimmedEmail || undefined,
        }),
      });
      if (!res.ok) {
        if (fromLink) rejectLinkCode(); else setPromoMessage(t('r5.guestDetails.promoValidateRetry'));
        return;
      }
      const data = (await res.json()) as { valid: boolean; message: string; discountAmount?: number };
      setPromoMessage(data.message);
      if (data.valid) {
        setAppliedPromoCode(code);
        setServerPromoLocked(false);
        if (typeof data.discountAmount === 'number' && data.discountAmount > 0) {
          setPromoDiscountAmount(data.discountAmount);
        }
      } else if (code === (window.localStorage.getItem('atlas_guest_promo_code') || '').toUpperCase()) {
        // A remembered code that fails for this home must not keep following the guest.
        clearStoredPromo();
      }
    } catch {
      if (fromLink) rejectLinkCode(); else setPromoMessage(t('r5.guestDetails.promoValidateNetwork'));
    } finally {
      setPromoValidating(false);
    }
  }, [holdListingId, baseAmount, effectiveTenantSlug, formData.email, booking.checkIn, booking.checkOut, booking.guests, booking.listingRatePlanId, resolvedBunkPreference, promoStackingBlocked, promoStackingIneligibleReason]);

  const handlePromoBlur = useCallback(() => validatePromo(promoCode, false), [validatePromo, promoCode]);

  // GCP-080: multi-room orders do not support promo, referral, or gift certificate codes — clear any cached/URL state.
  useEffect(() => {
    if (!isMultiRoomCheckout) return;
    setPromoOpen(false);
    setGiftCertOpen(false);
    setReferralOpen(false);
    setPromoCode('');
    setPromoMessage(null);
    setAppliedPromoCode(null);
    setPromoDiscountAmount(0);
    setServerPromoLocked(false);
    setLinkQuote(null);
    setReferralCode('');
    setReferralMessage(null);
    setAppliedReferralCode(null);
    setReferralDiscountAmount(0);
    setGiftCertCode('');
    setGiftCertMessage(null);
    setAppliedGiftCert(null);
  }, [isMultiRoomCheckout]);

  // AGT-003: apply a code that came from a checkout link, once, as soon as the quote gives a subtotal.
  useEffect(() => {
    if (isMultiRoomCheckout || linkPromoTriedRef.current) return;
    const linkCode = linkPromoCodeRef.current;
    if (!linkCode || promoCode !== linkCode || !holdListingId || !(baseAmount > 0)) return;
    linkPromoTriedRef.current = true;
    void validatePromo(linkCode, true);
  }, [isMultiRoomCheckout, promoCode, holdListingId, baseAmount, validatePromo]);

  // ── Promo remove (TASK-102118) ──────────────────────────────────────────
  // 1-click remove behind the savings chip's (x) button. No dedicated
  // coupon-remove path exists — the input's onChange clearing IS the remove
  // path — so this replays exactly those state transitions, plus releases
  // the server-promo lock and drops the persisted seed so a reload cannot
  // reseed a deliberately-removed code. Pricing math untouched:
  // confirmedPromoDiscount derives from this same state.
  const handlePromoRemove = useCallback(() => {
    setPromoCode('');
    setPromoMessage(null);
    setAppliedPromoCode(null);
    setPromoDiscountAmount(0);
    setServerPromoLocked(false);
    setLinkQuote(null);
    clearStoredPromo();
  }, []);

  // ── BNB-115: Gift certificate preview & remove ───────────────────────────
  const handleGiftCertPreview = useCallback(async () => {
    const code = giftCertCode.trim().toUpperCase();
    if (!code) {
      setAppliedGiftCert(null);
      setGiftCertMessage(null);
      setGiftCertMessageIsError(false);
      return;
    }
    setGiftCertValidating(true);
    setGiftCertMessage(null);
    setGiftCertMessageIsError(false);
    try {
      const res = await fetch(buildApiUrl('/api/public/gift-certificates/preview'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getApiHeaders(effectiveTenantSlug) },
        body: JSON.stringify({
          code,
          // GCP-066: ask about the total the page will show once the certificate is on, fee on add-ons included.
          stayTotalInr: Math.max(0, planChargeNow + (!appliedGiftCert && selectedPaymentPlan === 'Full' ? giftAddOnFee : 0)),
          ...(effectiveTenantSlug ? { tenantSlug: effectiveTenantSlug } : {}),
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        valid?: boolean;
        code?: string;
        remainingBalanceInr?: number;
        applicableAmountInr?: number;
        remainingToPayInr?: number;
        expiresOn?: string | null;
        message?: string;
        error?: string;
      } | null;
      if (!res.ok || !data?.valid) {
        setAppliedGiftCert(null);
        setGiftCertMessageIsError(true);
        setGiftCertMessage(serverReason(data) ?? t('r5.guestDetails.giftCertNotApplied'));
        return;
      }
      const applicable = Math.max(0, Number(data.applicableAmountInr) || 0);
      const remainingToPay = Math.max(0, Number(data.remainingToPayInr) || 0);
      setAppliedGiftCert({
        code: data.code || code,
        remainingBalanceInr: Math.max(0, Number(data.remainingBalanceInr) || 0),
        applicableAmountInr: applicable,
        remainingToPayInr: remainingToPay,
        expiresOn: data.expiresOn ?? null,
      });
      setGiftCertMessageIsError(false);
      setGiftCertMessage(
        remainingToPay === 0
          ? t('r5.guestDetails.giftCertCoversTotal', { code: data.code || code })
          : t('r5.guestDetails.giftCertApplied', { code: data.code || code, credit: displayPrice(applicable) }),
      );
    } catch {
      setAppliedGiftCert(null);
      setGiftCertMessageIsError(true);
      setGiftCertMessage(t('r5.guestDetails.giftCertCheckFailed'));
    } finally {
      setGiftCertValidating(false);
    }
  }, [giftCertCode, effectiveTenantSlug, planChargeNow, appliedGiftCert, selectedPaymentPlan, giftAddOnFee, displayPrice]);

  const handleGiftCertRemove = useCallback(() => {
    setGiftCertCode('');
    setAppliedGiftCert(null);
    setGiftCertMessage(null);
    setGiftCertMessageIsError(false);
  }, []);

  const handleReferralBlur = useCallback(() => {
    const code = referralCode.trim();
    if (!code) {
      setReferralMessage(null);
      if (referralDiscountAmount <= 0) setAppliedReferralCode(null);
      return;
    }
    setReferralValidating(true);
    setTimeout(() => {
      if (/^[A-Z0-9]{1,32}$/.test(code)) {
        // TASK-5201: format-only check — server validates eligibility at checkout; no fake "Applied" state.
        if (referralDiscountAmount <= 0) setAppliedReferralCode(null);
        setReferralMessage(t('r5.guestDetails.referralVerifyLater'));
      } else {
        setAppliedReferralCode(null);
        setReferralMessage(t('r5.guestDetails.referralFormat'));
      }
      setReferralValidating(false);
    }, 300);
  }, [referralCode, referralDiscountAmount]);

  // ── Start the hold (at Pay) ──────────────────────────────────────────────────
  // FOUNDER RULED 2026-10-19: the 10-minute hold — which also closes the night on every OTA — starts when the guest taps Pay,
  // after the details and the required house-rules tick. The API re-checks the nights under the listing row lock and starts
  // the hold in one step; if the nights are gone it answers 409 AVAILABILITY_CONFLICT, which handleSubmit turns into
  // "Sorry, these dates were just booked" BEFORE any money moves. Errors propagate as the axios error so the caller's
  // catch can map them.
  const startHoldAtPay = useCallback(async (): Promise<{ holdId: number; holdToken: string | null; holdExpiresAt: string }> => {
    const listingIdNum = Number(holdListingId);
    if (!Number.isFinite(listingIdNum) || listingIdNum <= 0 || !booking.checkIn || !booking.checkOut) {
      throw new Error(t('r5.guestDetails.stayNotFound'));
    }
    // The context carries IST-midnight instants (see UnitBookingWidget); read them back as the IST civil date.
    const checkinDate = toCalendarISO(getIstCalendarDate(new Date(booking.checkIn)));
    const checkoutDate = toCalendarISO(getIstCalendarDate(new Date(booking.checkOut)));
    let key = holdIdempotencyKeyRef.current;
    if (!key) {
      key = crypto.randomUUID();
      holdIdempotencyKeyRef.current = key;
    }
    const originHost = getCurrentOriginHost();
    const response = await axios.post(
      buildApiUrl('/api/Razorpay/order'),
      {
        bookingDraft: {
          listingId: listingIdNum,
          checkinDate,
          checkoutDate,
          guests: booking.guests ?? 1,
          ...(childrenCount > 0 ? { children: childrenCount } : {}),
          ...(Array.isArray(booking.childAges) && booking.childAges.length > 0 ? { childAges: booking.childAges } : {}),
          // GCP-028: stored for the host; changes no price and no limit.
          ...(infantsCount > 0 ? { infants: infantsCount } : {}),
          ...(!cotSoldOut && cotRequested ? { cotRequested: true } : {}),
          ...(includeBreakfast ? { includeBreakfast: true } : {}),
          ...(bringingPet ? { pets: 1, hasPets: true } : {}),
          ...(booking.listingRatePlanId != null ? { listingRatePlanId: booking.listingRatePlanId } : {}),
          ...(booking.assignedUnitLabel ? { assignedUnitLabel: booking.assignedUnitLabel } : {}),
          ...(resolvedBunkPreference === 'lower'
            ? { bunkPreference: 'Lower' }
            : resolvedBunkPreference === 'upper'
              ? { bunkPreference: 'Upper' }
              : {}),
          ...(booking.dormGenderKind ? { dormGenderKind: booking.dormGenderKind } : {}),
          ...dayEventDraft,
          ...(canIssueGstInvoice && gstInvoiceEnabled && companyName.trim() && guestGstin.trim()
            ? { companyName: companyName.trim(), guestGstin: normalizeGstin(guestGstin) }
            : {}),
          ...(bookingForSomeoneElse && stayingGuestName.trim() && stayingGuestPhone.trim()
            ? {
                stayingGuestName: stayingGuestName.trim(),
                stayingGuestPhone: stayingGuestPhone.trim(),
                ...(stayingGuestEmail.trim() ? { stayingGuestEmail: stayingGuestEmail.trim() } : {}),
              }
            : {}),
          ...(isMarketplaceCheckout ? { channel: 'marketplace', bookingSource: 'marketplace' } : {}),
          ...(isAiReceptionistCheckout ? { channel: 'ai_receptionist', bookingSource: 'ai_receptionist' } : {}),
          ...(isInstagramLinkCheckout ? { channel: 'instagram_link', bookingSource: 'instagram_link' } : {}),
          ...(originHost ? { originHost } : {}),
        },
        ...(isMarketplaceCheckout ? { channel: 'marketplace', bookingSource: 'marketplace' } : {}),
        ...(isAiReceptionistCheckout ? { channel: 'ai_receptionist', bookingSource: 'ai_receptionist' } : {}),
        ...(isInstagramLinkCheckout ? { channel: 'instagram_link', bookingSource: 'instagram_link' } : {}),
        ...(originHost ? { originHost } : {}),
        currency: currency || 'INR',
        // GuestInfo absent => init-hold mode on the API (it creates the hold; no Razorpay order yet).
        guestConsentAccepted: false,
      },
      { headers: getOrderRequestHeaders(key, effectiveTenantSlug), timeout: 15000 },
    );
    const { holdId: newHoldId, holdExpiresAt: newExpiry, prepToken, lowerBunkSurchargeInr: holdSurcharge } = response.data ?? {};
    if (typeof holdSurcharge === 'number' && Number.isFinite(holdSurcharge) && holdSurcharge >= 0) {
      setServerLowerBunkSurchargeInr(Math.round(holdSurcharge));
    }
    if (!newHoldId || !newExpiry) {
      throw new Error('Hold could not be created. Please try again.');
    }
    holdIdempotencyKeyRef.current = null; // a later hold (after this one lapses) must not reuse this key
    checkoutSettledRef.current = false; // a new hold starts a new abandon/settle cycle
    const expiresIso = typeof newExpiry === 'string' ? newExpiry : new Date(newExpiry).toISOString();
    const token = typeof prepToken === 'string' ? prepToken : null;
    latestHoldRef.current = {
      holdId: Number(newHoldId),
      holdToken: token,
      holdTenantSlug: effectiveTenantSlug ?? null,
      holdExpiresAt: expiresIso,
    };
    updateBooking({ holdId: Number(newHoldId), holdToken: token, holdExpiresAt: expiresIso });
    return { holdId: Number(newHoldId), holdToken: token, holdExpiresAt: expiresIso };
  }, [holdListingId, booking.checkIn, booking.checkOut, booking.guests, booking.listingRatePlanId, resolvedBunkPreference, booking.dormGenderKind, includeBreakfast, bringingPet, cotRequested, cotSoldOut, isMarketplaceCheckout, isAiReceptionistCheckout, isInstagramLinkCheckout, effectiveTenantSlug, updateBooking, dayEventDraft, canIssueGstInvoice]);

  // ── PAY-010: UPI_QR / UPI_DEEPLINK checkout ──────────────────────────────────
  const [upiCheckout, setUpiCheckout] = useState<{
    order: UpiOrder;
    amountInr: number;
    bookingId: number;
    bookingToken: string | null;
    /** PAY-076: the card gateway is down and this is the host's backup UPI. */
    isRailFallback?: boolean;
  } | null>(null);
  const [upiReportBusy, setUpiReportBusy] = useState(false);
  const [upiReportError, setUpiReportError] = useState<string | null>(null);

  /** "I have paid": tell the host, then show the booking page's "waiting for the host to confirm" state. Never marks it paid. */
  const handleUpiIHavePaid = useCallback(async () => {
    if (!upiCheckout || upiReportBusy) return;
    setUpiReportBusy(true);
    setUpiReportError(null);
    try {
      await reportUpiPaid(upiCheckout.bookingId, upiCheckout.bookingToken, effectiveTenantSlug);
      try {
        sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
        sessionStorage.removeItem(CHECKOUT_HOLD_KEY);
      } catch { /* ignore */ }
      updateBooking({
        holdId: null, holdExpiresAt: null, holdPropertySlug: null,
        holdUnitSlug: null, holdTenantSlug: null, holdPriceBreakdown: null, holdListingId: null,
        holdListingName: null, holdCancellationTier: null,
        holdCancellationWindowHours: null, holdGraceHours: null,
        holdSecurityDepositAmount: null, holdBookingChannel: null,
        paymentHoldBookingId: null, paymentHoldToken: null,
      });
      const token = upiCheckout.bookingToken;
      navigate(
        token
          ? `/booking/${upiCheckout.bookingId}?t=${encodeURIComponent(token)}`
          : `/booking/${upiCheckout.bookingId}`,
        { replace: true },
      );
    } catch (err) {
      setUpiReportError(guestErrorText(err, t('r5.guestDetails.upiReportFailed')));
    } finally {
      setUpiReportBusy(false);
    }
  }, [upiCheckout, upiReportBusy, effectiveTenantSlug, updateBooking, navigate]);

  // Real-time observer verification polling: when YouPI PG observer verifies the UPI deposit,
  // the booking transitions to Paid automatically without requiring manual action.
  useEffect(() => {
    if (!upiCheckout || !upiCheckout.bookingId || !upiCheckout.bookingToken) return;

    let active = true;
    const interval = setInterval(async () => {
      try {
        const token = upiCheckout.bookingToken;
        const res = await fetch(
          buildApiUrl(`/bookings/${upiCheckout.bookingId}/payment-status?t=${encodeURIComponent(token || '')}`),
          { headers: getApiHeaders(effectiveTenantSlug) }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { status?: string; bookingStatus?: string };
        if (active && (data?.status === 'Paid' || data?.bookingStatus === 'Confirmed')) {
          clearInterval(interval);
          try {
            sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
            sessionStorage.removeItem(CHECKOUT_HOLD_KEY);
          } catch { /* ignore */ }
          track(TerminalCheckoutOutcomeEvents.PaymentConfirmed, holdListingId ? Number(holdListingId) : 0);
          updateBooking({
            holdId: null, holdExpiresAt: null, holdPropertySlug: null,
            holdUnitSlug: null, holdTenantSlug: null, holdPriceBreakdown: null, holdListingId: null,
            holdListingName: null, holdCancellationTier: null,
            holdCancellationWindowHours: null, holdGraceHours: null,
            holdSecurityDepositAmount: null,
            paymentHoldBookingId: null, paymentHoldToken: null,
          });
          navigate(
            token
              ? `/booking/${upiCheckout.bookingId}?t=${encodeURIComponent(token)}`
              : `/booking/${upiCheckout.bookingId}`,
            { replace: true }
          );
        }
      } catch {
        // ignore network error during polling
      }
    }, 3000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [upiCheckout, effectiveTenantSlug, updateBooking, navigate]);

  // ── Submit ────────────────────────────────────────────────────────────────
  const handleSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      // A lapsed hold (holdExpired) no longer blocks Pay: the next tap simply starts a fresh hold after re-checking the nights.
      if (isSubmitting) return;
      if (isTenantNotTakingBookings(getTenantContext())) {
        setOrderError(NOT_TAKING_BOOKINGS_COPY);
        return;
      }
      if (!validateForm()) return;
      // TASK-8048 / TASK-10298848: fail closed before touching the network — a WHATSAPP / no-provider tenant must not reach POST /api/Razorpay/order.
      // 2026-10-19: also fail closed on the LISTING OWNER's own answer (checkout-info) — on the atlastays.com marketplace the
      // site's tenant is the platform, so a host with no payment provider looked payable and a guest reached the order API.
      if (!hasOnlinePaymentRail(getTenantContext()) || checkoutInfo?.onlinePaymentsAvailable === false) {
        setHostOffline(true);
        setOrderError(null);
        return;
      }

      if (!hasDraft) {
        setOrderError(t('r5.guestDetails.stayNotFound'));
        return;
      }

      // GUEST-084 / TASK-10300080: Validate company name & GSTIN only when host can issue GST invoices and toggle is on.
      if (canIssueGstInvoice && gstInvoiceEnabled) {
        const gstErrs = validateCompanyGstInput({ companyName, guestGstin });
        setCompanyNameError(gstErrs.companyNameError);
        setGstinError(gstErrs.gstinError);
        if (gstErrs.companyNameError || gstErrs.gstinError) {
          setValidationSummary('Enter a valid company name and 15-character GSTIN.');
          return;
        }
      }

      // GUEST-085: Validate staying guest fields if booking for someone else.
      if (bookingForSomeoneElse) {
        const sgErrs = validateStayingGuestInput({
          name: stayingGuestName,
          phone: stayingGuestPhone,
          email: stayingGuestEmail,
        });
        setStayingGuestErrors(sgErrs);
        if (sgErrs.nameError || sgErrs.phoneError || sgErrs.emailError) {
          setValidationSummary('Enter the staying guest’s name and valid phone number.');
          return;
        }
      }

      // PAY-1130: Validate host-configured custom checkout fields (text, number, dropdown) before starting payment.
      let sanitizedCustomFields: Record<string, string> | undefined;
      if (customCheckoutFields.length > 0) {
        const cfValidation = validateCustomCheckoutFieldValues(customCheckoutFields, customFieldValues);
        if (!cfValidation.valid) {
          setCustomFieldErrors(cfValidation.errors);
          setValidationSummary(t('customCheckoutFields.fixFieldsError'));
          return;
        }
        setCustomFieldErrors({});
        if (Object.keys(cfValidation.sanitized).length > 0) {
          sanitizedCustomFields = cfValidation.sanitized;
        }
      }

      setIsSubmitting(true);
      setOrderError(null);
      setOrderErrorIs409(false);
      setOrderErrorHeading(null);
      setPaymentCancelled(false);
      setPaymentFailure(null);
      setPaymentTimeoutRecovery(null);
      setBlockedGuestNotice(null);
      // Funnel: the guest got through name / phone / email / consents / house rules and tapped Pay.
      if (!contactTrackedRef.current) {
        contactTrackedRef.current = true;
        track('enter_contact', holdListingId ? Number(holdListingId) : 0);
      }

      const dial = getGuestDialOption(phoneDialCode);
      const e164Phone = toGuestPhoneE164(phoneDialCode, clampNationalDigits(formData.phone, dial.maxDigits));

      const selectedAddOnsList = availableAddOns
        .filter((ao) => (selectedAddOns[ao.addOnServiceId] ?? 0) > 0)
        .map((ao) => ({ addOnServiceId: ao.addOnServiceId, quantity: selectedAddOns[ao.addOnServiceId] }));

      const originHost = getCurrentOriginHost();
      // The final-charge body. holdId / holdToken are filled in below, once the hold exists (it may be started by this very tap).
      const buildPayload = (activeHoldId: number, activeHoldToken: string | null) => ({
        holdId: activeHoldId,
        // TASK-4354: prove ownership of the hold — server rejects a guessed holdId without this token.
        holdToken: activeHoldToken ?? undefined,
        currency: currency || 'INR',
        ...(isMarketplaceCheckout ? { channel: 'marketplace', bookingSource: 'marketplace' } : {}),
        ...(isAiReceptionistCheckout ? { channel: 'ai_receptionist', bookingSource: 'ai_receptionist' } : {}),
        ...(isInstagramLinkCheckout ? { channel: 'instagram_link', bookingSource: 'instagram_link' } : {}),
        ...(originHost ? { originHost } : {}),
        guestConsentAccepted: consentAccepted,
        // FOUNDER RULED 2026-10-19: the server re-checks this when the listing has house rules.
        houseRulesAccepted,
        // HSL-011: the dorm gender-rule tick. The API requires it (400 DORM_GENDER_ACK_REQUIRED) on women-only / men-only dorms,
        // stores it with the policy it read from the listing, and ignores it everywhere else.
        dormGenderAcknowledged: dormAckAccepted,
        primaryGuestAge: primaryGuestAgeInput ? Number(primaryGuestAgeInput) : undefined,
        partySizeConfirmed,
        guestPurposeConsents: {
          booking_contact: consentAccepted,
          transactional_whatsapp: whatsappOptIn,
          marketing: marketingOptIn,
          // TASK-1039907: only a TICKED box is sent. The API reads `false` as a withdrawal, so an unticked box must send nothing.
          ...(adsMeasurementOptIn ? { ads_measurement: true } : {}),
        },
        securityDepositAccepted: depositRequired ? depositAccepted : false,
        guestInfo: {
          name: formData.name.trim(),
          email: formData.email.trim(),
          phone: e164Phone,
          marketingWhatsAppOptIn: marketingOptIn,
        },
        referralCode: referralCode.trim() || undefined,
        promoCode: promoCode.trim() || undefined,
        ...(appliedGiftCert?.code ? { giftCertificateCode: appliedGiftCert.code } : {}),
        voiceCallId: readVoiceCallId() ?? undefined,
        bookingDraft: {
          notes: formData.notes.trim().slice(0, 500) || undefined,
          ...(stayPreferenceTags.length > 0 ? { stayPreferenceTags } : {}),
          guestNationality: formData.nationality || 'India',
          selectedAddOns: selectedAddOnsList.length > 0 ? selectedAddOnsList : undefined,
          ...(infantsCount > 0 ? { infants: infantsCount } : {}),
          ...(childrenCount > 0 ? { children: childrenCount } : {}),
          ...(Array.isArray(booking.childAges) && booking.childAges.length > 0 ? { childAges: booking.childAges } : {}),
          ...(!cotSoldOut && cotRequested ? { cotRequested: true } : {}),
          ...(includeBreakfast ? { includeBreakfast: true } : {}),
          ...(bringingPet ? { pets: 1, hasPets: true } : {}),
          ...(booking.listingRatePlanId != null ? { listingRatePlanId: booking.listingRatePlanId } : {}),
          ...(resolvedBunkPreference === 'lower'
            ? { bunkPreference: 'Lower' }
            : resolvedBunkPreference === 'upper'
              ? { bunkPreference: 'Upper' }
              : {}),
          ...(booking.dormGenderKind ? { dormGenderKind: booking.dormGenderKind } : {}),
          ...dayEventDraft,
          ...(canIssueGstInvoice && gstInvoiceEnabled && companyName.trim() && guestGstin.trim()
            ? { companyName: companyName.trim(), guestGstin: normalizeGstin(guestGstin) }
            : {}),
          ...(bookingForSomeoneElse && stayingGuestName.trim() && stayingGuestPhone.trim()
            ? {
                stayingGuestName: stayingGuestName.trim(),
                stayingGuestPhone: stayingGuestPhone.trim(),
                ...(stayingGuestEmail.trim() ? { stayingGuestEmail: stayingGuestEmail.trim() } : {}),
              }
            : {}),
          ...(isMarketplaceCheckout ? { channel: 'marketplace', bookingSource: 'marketplace' } : {}),
          ...(isAiReceptionistCheckout ? { channel: 'ai_receptionist', bookingSource: 'ai_receptionist' } : {}),
          ...(isInstagramLinkCheckout ? { channel: 'instagram_link', bookingSource: 'instagram_link' } : {}),
          ...(originHost ? { originHost } : {}),
          ...(sanitizedCustomFields && Object.keys(sanitizedCustomFields).length > 0
            ? { customFields: sanitizedCustomFields }
            : {}),
        },
        ...(selectedPaymentPlan !== 'Full' ? { paymentPlan: selectedPaymentPlan } : {}),
        ...(phoneVerificationToken ? { phoneVerificationToken } : {}),
        ...(offSessionMandateEnabled && offSessionMandateOptIn
          ? { offSessionMandateOptIn: true, offSessionMandateConsentText: OFF_SESSION_MANDATE_CONSENT_TEXT }
          : {}),
      });

      try {
        if (customCheckoutFields.length > 0 && checkoutInfo?.customFieldsScopeKey && sanitizedCustomFields) {
          const cfRes = await validateAndStoreCustomCheckoutFields(
            checkoutInfo.customFieldsScopeKey,
            `listing:${holdListingId ?? 0}`,
            sanitizedCustomFields,
            effectiveTenantSlug,
          );
          if (!cfRes.ok && cfRes.status === 400) {
            setOrderError(cfRes.error);
            setIsSubmitting(false);
            return;
          }
          if (cfRes.ok) {
            sanitizedCustomFields = cfRes.values;
          }
        }
        // ── FOUNDER RULED 2026-10-19: the 10-minute hold starts HERE, at Pay ─────────────────────────
        // Details and house rules carried no clock and closed no OTA night. A live hold is reused as is
        // ("Try again" keeps the same hold — no fresh clock per try). Otherwise the nights are re-checked and the
        // hold started right now; if the nights are gone the 409 below says so BEFORE any money moves.
        let activeHoldId: number | null = (holdId != null ? Number(holdId) : null) ?? latestHoldRef.current.holdId;
        let activeHoldToken: string | null = holdToken ?? latestHoldRef.current.holdToken;
        let activeHoldExpiresAt: string | null = holdExpiresAt ?? latestHoldRef.current.holdExpiresAt;
        const holdIsLive =
          activeHoldId != null &&
          activeHoldExpiresAt != null &&
          new Date(activeHoldExpiresAt).getTime() > Date.now() + 5_000;
        if (!holdIsLive && !isMultiRoomCheckout) {
          // A lapsed hold takes its order with it: never reuse an order or a launch stashed for a released hold.
          pendingRazorpayLaunchRef.current = null;
          currentAttemptIdempotencyKeyRef.current = null;
          setServerTotalConfirmRequired(false);
          setRazorpayOrderId(null);
          const started = await startHoldAtPay();
          activeHoldId = started.holdId;
          activeHoldToken = started.holdToken;
          activeHoldExpiresAt = started.holdExpiresAt;
        }
        const numericHoldId = (activeHoldId ?? 0) as number;
        // BNB-115: 100% zero-balance completion via gift certificate without opening Razorpay.
        if (isZeroBalanceGiftCert && appliedGiftCert && !isMultiRoomCheckout) {
          const gcRes = await fetch(buildApiUrl('/api/public/gift-certificates/complete-booking'), {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...getApiHeaders(effectiveTenantSlug) },
            body: JSON.stringify({
              holdId: numericHoldId,
              holdToken: activeHoldToken ?? '',
              code: appliedGiftCert.code,
              guestName: formData.name.trim(),
              guestEmail: formData.email.trim(),
              guestPhone: e164Phone,
              // GCP-066: what the guest ticked is added to the booking and paid from the certificate.
              ...(selectedAddOnsList.length > 0 ? { selectedAddOns: selectedAddOnsList } : {}),
              ...(effectiveTenantSlug ? { tenantSlug: effectiveTenantSlug } : {}),
              ...(originHost ? { originHost } : {}),
            }),
          });
          const gcData = (await gcRes.json().catch(() => null)) as {
            bookingId?: number;
            bookingToken?: string | null;
            bookingReference?: string | null;
            message?: string;
            error?: string;
          } | null;
          if (!gcRes.ok || !gcData?.bookingId) {
            setOrderError(serverReason(gcData) ?? t('r5.guestDetails.giftCertBookingFailed'));
            setIsSubmitting(false);
            return;
          }
          checkoutSettledRef.current = true;
          paymentCompletedForIntentRef.current = true;
          if (emailIntentTimerRef.current) { clearTimeout(emailIntentTimerRef.current); emailIntentTimerRef.current = null; }
          currentAttemptIdempotencyKeyRef.current = null;
          try {
            sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
            sessionStorage.removeItem(CHECKOUT_HOLD_KEY);
          } catch { /* ignore */ }
          track(TerminalCheckoutOutcomeEvents.PaymentConfirmed, holdListingId ? Number(holdListingId) : 0);
          updateBooking({
            holdId: null, holdExpiresAt: null, holdPropertySlug: null,
            holdUnitSlug: null, holdTenantSlug: null, holdPriceBreakdown: null, holdListingId: null,
            holdListingName: null, holdCancellationTier: null,
            holdCancellationWindowHours: null, holdGraceHours: null,
            holdSecurityDepositAmount: null, holdBookingChannel: null,
            paymentHoldBookingId: null, paymentHoldToken: null,
          });
          const tokenStr = typeof gcData.bookingToken === 'string' ? gcData.bookingToken.trim() : '';
          const confirmedId = Number(gcData.bookingId);
          if (confirmedId > 0) {
            trackMetaPurchase({
              bookingId: confirmedId,
              listingId: holdListingId ? Number(holdListingId) : undefined,
              value: booking.holdPriceBreakdown?.finalAmount ?? 0,
              currency: currency || 'INR',
            });
          }
          navigate(tokenStr ? `/booking/${confirmedId}?t=${encodeURIComponent(tokenStr)}` : `/booking/${confirmedId}`, { replace: true });
          setIsSubmitting(false);
          return;
        }
        const payload = buildPayload(numericHoldId, activeHoldToken);

        let keyId: string;
        let orderId: string;
        let bookingId: number;
        // PAISE throughout this function. The API returns RUPEES; the single conversion
        // sits at the order-response boundary below (razorpayOrderAmountInrToPaise).
        let amountPaise: number;
        let bookingToken: string | null = null;
        let idempotencyKey: string;
        let orderData: Record<string, unknown> | undefined;

        const pendingLaunch = pendingRazorpayLaunchRef.current;
        if (pendingLaunch) {
          pendingRazorpayLaunchRef.current = null;
          setServerTotalConfirmRequired(false);
          ({ keyId, orderId, bookingId, amountPaise, bookingToken, idempotencyKey } = pendingLaunch);
          orderData = pendingLaunch.orderData;
          currentAttemptIdempotencyKeyRef.current = idempotencyKey;
          pendingBookingTokenRef.current = bookingToken;
          pendingBookingIdRef.current = bookingId; // TASK-8219: available to the pagehide/unmount abandon guard
          setRazorpayOrderId(orderId);
          setRazorpayAmountPaise(amountPaise);
        } else {
          // TASK-4536: Generate stable idempotency key for this attempt (same key across retries).
          let idempotencyKey = currentAttemptIdempotencyKeyRef.current;
          if (!idempotencyKey) {
            idempotencyKey = crypto.randomUUID();
            currentAttemptIdempotencyKeyRef.current = idempotencyKey;
          }
          // (start_checkout is tracked ONCE per stay, at Reserve — re-firing it on every Pay tap inflated "checkouts started".)

          let responseData: Record<string, unknown> | undefined;
          if (isMultiRoomCheckout && booking.holdMultiRoomSelections) {
            const mrCheckIn = toCalendarISO(getIstCalendarDate(new Date(booking.checkIn!)));
            const mrCheckOut = toCalendarISO(getIstCalendarDate(new Date(booking.checkOut!)));
            const selectionsHaveExplicitChildren = booking.holdMultiRoomSelections.some(
              (r) => (Array.isArray(r.childAges) && r.childAges.length > 0) || (typeof r.children === 'number' && r.children > 0),
            );
            const fallbackChildAllocations = selectionsHaveExplicitChildren
              ? null
              : allocateChildrenAcrossMultiRooms(
                  booking.holdMultiRoomSelections.map((r) => r.guests),
                  booking.childAges,
                  booking.children,
                );
            const mrResp = await createMultiRoomOrder(
              {
                rooms: booking.holdMultiRoomSelections.map((r, idx) => {
                  const roomChildAges = Array.isArray(r.childAges) && r.childAges.length > 0
                    ? r.childAges
                    : fallbackChildAllocations?.[idx]?.childAges;
                  const roomChildrenCount = typeof r.children === 'number' && r.children > 0
                    ? r.children
                    : fallbackChildAllocations?.[idx]?.children;
                  return {
                    listingId: r.listingId,
                    guests: r.guests,
                    includeBreakfast: r.includeBreakfast,
                    hasPets: r.hasPets,
                    listingRatePlanId: r.listingRatePlanId,
                    ...(roomChildAges && roomChildAges.length > 0 ? { childAges: roomChildAges } : {}),
                    ...(roomChildrenCount && roomChildrenCount > 0 ? { children: roomChildrenCount } : {}),
                    ...(r.bunkPreference && r.bunkPreference !== 'Any'
                      ? { bunkPreference: r.bunkPreference }
                      : resolvedBunkPreference === 'lower'
                        ? { bunkPreference: 'Lower' as const }
                        : resolvedBunkPreference === 'upper'
                          ? { bunkPreference: 'Upper' as const }
                          : {}),
                    ...(r.dormGenderKind ? { dormGenderKind: r.dormGenderKind } : {}),
                  };
                }),
                checkinDate: mrCheckIn,
                checkoutDate: mrCheckOut,
                currency: currency || 'INR',
                ...(selectedAddOnsList.length > 0 ? { selectedAddOns: selectedAddOnsList } : {}),
                ...(infantsCount > 0 ? { infants: infantsCount } : {}),
                ...(isMarketplaceCheckout ? { channel: 'marketplace', bookingSource: 'marketplace' } : {}),
                ...(isAiReceptionistCheckout ? { channel: 'ai_receptionist', bookingSource: 'ai_receptionist' } : {}),
                ...(isInstagramLinkCheckout ? { channel: 'instagram_link', bookingSource: 'instagram_link' } : {}),
                ...(originHost ? { originHost } : {}),
                holdGroupReference: holdIsLive ? booking.holdGroupReference! : undefined,
                holdToken: holdIsLive ? (activeHoldToken ?? undefined) : undefined,
                guestInfo: {
                  name: formData.name.trim(),
                  email: formData.email.trim(),
                  phone: e164Phone,
                  marketingWhatsAppOptIn: marketingOptIn,
                },
                guestConsentAccepted: consentAccepted,
                guestPurposeConsents: {
                  booking_contact: consentAccepted,
                  transactional_whatsapp: whatsappOptIn,
                  marketing: marketingOptIn,
                  ...(adsMeasurementOptIn ? { ads_measurement: true } : {}),
                },
                houseRulesAccepted,
                dormGenderAcknowledged: dormAckRequired ? dormAckAccepted : false,
                primaryGuestAge: primaryGuestAgeInput ? Number(primaryGuestAgeInput) : undefined,
                partySizeConfirmed,
                securityDepositAccepted: depositRequired ? depositAccepted : false,
                ...(offSessionMandateEnabled && offSessionMandateOptIn
                  ? { offSessionMandateOptIn: true, offSessionMandateConsentText: OFF_SESSION_MANDATE_CONSENT_TEXT }
                  : {}),
                notes: formData.notes.trim().slice(0, 500) || undefined,
                guestNationality: formData.nationality || 'India',
              },
              effectiveTenantSlug,
            );
            responseData = {
              keyId: mrResp.keyId,
              orderId: mrResp.orderId,
              bookingId: mrResp.leadBookingId,
              bookingToken: mrResp.bookingToken,
              amount: mrResp.amount,
            };
          } else {
            const orderHeaders = getOrderRequestHeaders(idempotencyKey, effectiveTenantSlug);
            if (currency && currency !== 'INR') {
              orderHeaders['X-Checkout-Currency'] = currency;
            }
            const response = await axios.post(buildApiUrl('/api/Razorpay/order'), payload, {
              headers: orderHeaders,
              timeout: 20000,
            });
            responseData = response.data;
          }
          orderData = responseData as Record<string, unknown> | undefined;

          const {
            keyId: respKeyId,
            orderId: respOrderId,
            bookingId: respBookingId,
            bookingToken: respBookingToken,
            // RUPEES, despite the name — see razorpayOrderAmount.ts for why.
            amount: respAmountInr,
            appliedReferralCode: serverReferralCode,
            referralDiscountAmount: serverReferralDiscount,
            appliedPromoCode: serverPromoCode,
            promoDiscountAmount: serverPromoDiscount,
            confirmedWithoutGateway: respConfirmedWithoutGateway,
          } = responseData ?? {};

          if (respConfirmedWithoutGateway === true && respBookingId) {
            checkoutSettledRef.current = true;
            paymentCompletedForIntentRef.current = true;
            if (emailIntentTimerRef.current) { clearTimeout(emailIntentTimerRef.current); emailIntentTimerRef.current = null; }
            currentAttemptIdempotencyKeyRef.current = null;
            try {
              sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
              sessionStorage.removeItem(CHECKOUT_HOLD_KEY);
            } catch { /* ignore */ }
            updateBooking({
              holdId: null, holdExpiresAt: null, holdPropertySlug: null,
              holdUnitSlug: null, holdTenantSlug: null, holdPriceBreakdown: null, holdListingId: null,
              holdListingName: null, holdCancellationTier: null,
              holdCancellationWindowHours: null, holdGraceHours: null,
              holdSecurityDepositAmount: null, holdBookingChannel: null,
              paymentHoldBookingId: null, paymentHoldToken: null,
            });
            const tokenStr = typeof respBookingToken === 'string' ? respBookingToken.trim() : '';
            const confirmedId = Number(respBookingId);
            if (confirmedId > 0) {
              trackMetaPurchase({
                bookingId: confirmedId,
                listingId: holdListingId ? Number(holdListingId) : undefined,
                value: typeof respAmountInr === 'number' ? respAmountInr : (booking.holdPriceBreakdown?.finalAmount ?? 0),
                currency: currency || 'INR',
              });
            }
            track(TerminalCheckoutOutcomeEvents.PaymentConfirmed, holdListingId ? Number(holdListingId) : 0);
            if (offSessionMandateEnabled && offSessionMandateOptIn && tokenStr && confirmedId > 0) {
              void axios
                .post(
                  buildApiUrl('/api/public/guest-mandates/enroll'),
                  {
                    bookingId: confirmedId,
                    bookingToken: tokenStr,
                    methodType: 'card',
                    consentText: OFF_SESSION_MANDATE_CONSENT_TEXT,
                  },
                  { headers: { ...getApiHeaders(effectiveTenantSlug), 'Content-Type': 'application/json' }, timeout: 8000 },
                )
                .catch(() => { /* non-blocking post-booking mandate enrollment */ });
            }
            navigate(tokenStr ? `/booking/${confirmedId}?t=${encodeURIComponent(tokenStr)}` : `/booking/${confirmedId}`, { replace: true });
            setIsSubmitting(false);
            return;
          }

          if (!respKeyId || typeof respKeyId !== 'string') {
            throw new Error('Checkout error: missing payment key. Please try again.');
          }
          if (!respOrderId || typeof respOrderId !== 'string') {
            throw new Error('Checkout error: missing order ID from backend. Please try again.');
          }
          if (!respBookingId || (typeof respBookingId !== 'number' && typeof respBookingId !== 'string')) {
            throw new Error('Checkout error: missing booking ID. Please try again.');
          }
          if (!respAmountInr || typeof respAmountInr !== 'number' || respAmountInr <= 0) {
            console.error('[GuestDetailsPage] Invalid amount (INR):', respAmountInr);
            throw new Error('Checkout error: invalid payment amount. Please try again.');
          }

          if (typeof serverReferralCode === 'string' && serverReferralCode.trim()) {
            setAppliedReferralCode(serverReferralCode.trim());
            setReferralDiscountAmount(Number(serverReferralDiscount) > 0 ? Number(serverReferralDiscount) : 0);
          }
          if (typeof serverPromoCode === 'string' && serverPromoCode.trim()) {
            const echoedPromo = serverPromoCode.trim();
            setAppliedPromoCode(echoedPromo);
            setPromoDiscountAmount(Number(serverPromoDiscount) > 0 ? Number(serverPromoDiscount) : 0);
            setServerPromoLocked(true);
            const expectedLinkReduction = linkQuote?.reduction ?? promoDiscountAmount;
            if (!(Number(serverPromoDiscount) > 0)) {
              // MKTG-027: zero-discount tracking codes are recorded on the booking with no price change.
              if (expectedLinkReduction > 0) {
                setLinkQuote(null);
                setPromoMessage(t('r5.guestDetails.promoNotApplied', { code: echoedPromo }));
                setPromoOpen(true);
              } else if (linkPromoActive) {
                setLinkQuote({ discount: 0, reduction: 0 });
              }
            }
          } else if (Number(serverPromoDiscount) > 0) {
            setServerPromoLocked(true);
          } else if (appliedPromoCode && promoDiscountAmount > 0) {
            setPromoDiscountAmount(0);
            setAppliedPromoCode(null);
            setLinkQuote(null);
            setServerPromoLocked(true);
            setPromoMessage(t('r5.guestDetails.promoNotApplied', { code: appliedPromoCode }));
            setPromoOpen(true);
          }

          // TASK-4967: mirror the promo rejection branch above — a referral code that
          // the server rejects (or silently drops the discount for) must not fail silently.
          if (typeof serverReferralCode === 'string' && serverReferralCode.trim()) {
            setAppliedReferralCode(serverReferralCode.trim());
            setReferralDiscountAmount(Number(serverReferralDiscount) > 0 ? Number(serverReferralDiscount) : 0);
            if (!(Number(serverReferralDiscount) > 0)) {
              setReferralMessage(t('r5.guestDetails.referralNotApplied', { code: serverReferralCode.trim() }));
              setReferralOpen(true);
            }
          } else if (Number(serverReferralDiscount) > 0) {
            // discount present without an echoed code — nothing to correct.
          } else if (appliedReferralCode && referralDiscountAmount > 0) {
            setReferralDiscountAmount(0);
            setAppliedReferralCode(null);
            setReferralMessage(t('r5.guestDetails.referralNotApplied', { code: appliedReferralCode }));
            setReferralOpen(true);
          }

          keyId = respKeyId;
          orderId = respOrderId;
          bookingId = Number(respBookingId);
          // ── UNIT BOUNDARY ──────────────────────────────────────────────────────
          // The API returns `amount` in RUPEES (RazorpayPaymentService.cs:658) even
          // though the Razorpay order it created is in PAISE
          // (RazorpayPaymentService.cs:575). Convert exactly once, here. Every
          // consumer below — the divergence gate, the "Total updated" banner, the
          // Pay CTA, the resume ref, the Razorpay checkout options — is in paise.
          // Do not "simplify" this call away; see src/utils/razorpayOrderAmount.ts.
          amountPaise = razorpayOrderAmountInrToPaise(Number(respAmountInr));
          bookingToken = typeof respBookingToken === 'string' ? respBookingToken.trim() : null;

          setRazorpayOrderId(orderId);
          setRazorpayAmountPaise(amountPaise);
          pendingBookingTokenRef.current = bookingToken;
          pendingBookingIdRef.current = bookingId; // TASK-8219: available to the pagehide/unmount abandon guard

          // PAY-010: a UPI_QR / UPI_DEEPLINK host gets no Razorpay order — show the UPI link / QR instead of launching
          // Razorpay with the host's UPI address as the key (which failed, so these guests could not pay at all). The
          // panel shows the amount the order charged, so the price shown is the price paid.
          const upiOrder = parseUpiOrder(responseData);
          if (upiOrder) {
            // The guest may pay from their UPI app at any moment from here on: never abandon (release) this hold from
            // the page. The server's 10-minute sweep still releases it if nobody says they paid.
            checkoutSettledRef.current = true;
            currentAttemptIdempotencyKeyRef.current = null;
            setUpiReportError(null);
            setUpiCheckout({
              order: upiOrder,
              amountInr: Number(respAmountInr),
              bookingId,
              bookingToken,
              isRailFallback: (responseData as { isRailFallback?: boolean }).isRailFallback === true,
            });
            track('payment_init', holdListingId ? Number(holdListingId) : 0);
            setIsSubmitting(false);
            return;
          }

          if (isServerTotalConfirmRequired(amountPaise, netPayableAfterGiftCert)) {
            pendingRazorpayLaunchRef.current = {
              keyId,
              orderId,
              bookingId,
              amountPaise,
              bookingToken,
              idempotencyKey, // TASK-4536: stash the idempotency key so retries reuse it
              orderData,
            };
            setServerTotalConfirmRequired(true);
            setIsSubmitting(false);
            return;
          }
        }

        loadRazorpayScript(
          () => {
            // Script loaded successfully, initialize Razorpay
            try {
              let paymentCompleted = false;

              let lastUpiVpa = '';
              try { lastUpiVpa = localStorage.getItem(LAST_UPI_VPA_KEY)?.trim() ?? ''; } catch { /* ignore */ }

              const isMobileCheckout = isMobileCheckoutUserAgent(
                typeof navigator !== 'undefined' ? navigator.userAgent : '',
              );
              const rawOrder = orderData as Record<string, unknown> | undefined;
              const rawTenant = getTenantContext() as Record<string, unknown> | null | undefined;
              const allowedCheckoutMethods = (rawOrder?.allowedCheckoutMethods ??
                rawOrder?.allowedPaymentMethods ??
                rawTenant?.allowedCheckoutMethods ??
                rawTenant?.allowedPaymentMethods ??
                null) as import('@/utils/razorpayCheckoutOptions').AllowedCheckoutMethods | null;
              const checkoutDisplay = buildRazorpayCheckoutDisplayConfig(
                lastUpiVpa,
                isMobileCheckout,
                allowedCheckoutMethods,
              );

              const handleClose = () => {
                if (paymentCompleted) return;
                paymentCompleted = true;
                // GUEST-019: keep active hold on modal dismiss for retry; only abandon if expired.
                const holdStillActive =
                  !holdExpiredRef.current &&
                  (!latestHoldRef.current.holdExpiresAt ||
                    new Date(latestHoldRef.current.holdExpiresAt).getTime() > Date.now());
                if (!holdStillActive) {
                  checkoutSettledRef.current = true;
                  abandonPaymentPendingCheckout(bookingId, bookingToken ?? pendingBookingTokenRef.current, effectiveTenantSlug);
                }
                currentAttemptIdempotencyKeyRef.current = null;
                fireBookingIntentCapture();
                track(TerminalCheckoutOutcomeEvents.PaymentModalDismissed, holdListingId ? Number(holdListingId) : 0);
                setIsSubmitting(false);
                setPaymentCancelled(true);
                setRazorpayOrderId(null);
              };

              const checkoutCurrency = (typeof rawOrder?.currency === 'string' && rawOrder.currency.trim()) ? rawOrder.currency.trim().toUpperCase() : 'INR';
              const options = {
                key: keyId,
                // Razorpay checkout expects the smallest currency unit (paise/cents/pence).
                amount: Number(amountPaise),
                ...(checkoutCurrency !== 'INR' && typeof rawOrder?.amount === 'number' && rawOrder.amount > 0
                  ? { amount: Math.round(rawOrder.amount * 100) }
                  : {}),
                currency: checkoutCurrency,
                name: paidOnAtlastays ? 'Atlastays' : (getTenantContext()?.displayMerchantName ?? brandName),
                description: t('r5.guestDetails.bookingConfirmationDesc'),
                order_id: orderId,
                prefill: {
                  name: formData.name.trim(),
                  email: formData.email.trim(),
                  contact: toRazorpayContactDigits(
                    phoneDialCode,
                    clampNationalDigits(formData.phone, dial.maxDigits),
                  ),
                  ...checkoutDisplay.prefillExtras,
                },
                ...(checkoutDisplay.upi ? { upi: checkoutDisplay.upi } : {}),
                ...(checkoutDisplay.method ? { method: checkoutDisplay.method } : {}),
                config: checkoutDisplay.config,
                theme: { color: checkoutAccent ?? '#b8472f' },
                modal: { ondismiss: handleClose },
                handler: async (res: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
                  paymentCompleted = true;
                  paymentCompletedForIntentRef.current = true;
                  if (emailIntentTimerRef.current) { clearTimeout(emailIntentTimerRef.current); emailIntentTimerRef.current = null; }
                  // TASK-8219: payment succeeded — there is no hold left to abandon, and the
                  // pagehide/unmount guard must not fire a stray abandon-checkout on the
                  // navigate-to-confirmation that follows.
                  checkoutSettledRef.current = true;
                  try {
                    const verifyBody = {
                      bookingId: Number(bookingId),
                      razorpayOrderId: res.razorpay_order_id,
                      razorpayPaymentId: res.razorpay_payment_id,
                      razorpaySignature: res.razorpay_signature,
                      ...(saveUpiConsent ? { saveUpiConsent: true } : {}),
                      ...(offSessionMandateEnabled && offSessionMandateOptIn
                        ? { offSessionMandateOptIn: true, offSessionMandateConsentText: OFF_SESSION_MANDATE_CONSENT_TEXT }
                        : {}),
                      guestInfo: {
                        name: formData.name.trim(),
                        email: formData.email.trim(),
                        phone: e164Phone,
                      },
                    };
                    let verifyRes: { data?: { success?: boolean; message?: string; lastUpiVpa?: string } } | null = null;
                    for (let attempt = 0; attempt < 2; attempt++) {
                      try {
                        verifyRes = await axios.post(
                          buildApiUrl('/api/Razorpay/verify'),
                          verifyBody,
                          { headers: { ...getApiHeaders(effectiveTenantSlug), 'Content-Type': 'application/json' }, timeout: 15000 },
                        );
                        if (verifyRes?.data?.success) break;
                      } catch (verifyErr) {
                        if (attempt === 1) throw verifyErr;
                        await new Promise((r) => setTimeout(r, 800));
                      }
                    }
                    if (verifyRes?.data?.success) {
                      const vpa = typeof verifyRes.data.lastUpiVpa === 'string' ? verifyRes.data.lastUpiVpa.trim() : '';
                      // PAY-073: the UPI ID is remembered (here and by the host) only with the guest's tick.
                      try {
                        if (!saveUpiConsent) localStorage.removeItem(LAST_UPI_VPA_KEY);
                        else if (vpa) localStorage.setItem(LAST_UPI_VPA_KEY, vpa);
                      } catch { /* ignore */ }
                      try {
                        localStorage.setItem('atlas_guest_email', formData.email.trim());
                        if (formData.name.trim()) localStorage.setItem('atlas_guest_name', formData.name.trim());
                        if (e164Phone) localStorage.setItem('atlas_guest_phone', e164Phone);
                      } catch { /* ignore */ }
                      try {
                        sessionStorage.removeItem(CHECKOUT_DRAFT_KEY);
                        sessionStorage.removeItem(CHECKOUT_HOLD_KEY);
                      } catch { /* ignore */ }
                      clearStoredPromo(); // AGT-003: the discount was used; it must not follow the guest to another home.
                      // TASK-4536: Clear the attempt's idempotency key on successful payment.
                      currentAttemptIdempotencyKeyRef.current = null;
                      // TASK-10087: terminal outcome — anonymous identifiers only, no PII.
                      track(TerminalCheckoutOutcomeEvents.PaymentConfirmed, holdListingId ? Number(holdListingId) : 0);
                      if (Number(bookingId) > 0) {
                        trackMetaPurchase({
                          bookingId: Number(bookingId),
                          listingId: holdListingId ? Number(holdListingId) : undefined,
                          value: amountPaise ? Math.round(amountPaise) / 100 : undefined,
                          currency: currency || 'INR',
                        });
                      }
                      updateBooking({
                        holdId: null, holdExpiresAt: null, holdPropertySlug: null,
                        holdUnitSlug: null, holdTenantSlug: null, holdPriceBreakdown: null, holdListingId: null,
                        holdListingName: null, holdCancellationTier: null,
                        holdCancellationWindowHours: null, holdGraceHours: null,
                        holdSecurityDepositAmount: null, holdBookingChannel: null,
                        paymentHoldBookingId: null, paymentHoldToken: null,
                      });
                      const token = pendingBookingTokenRef.current;
                      if (offSessionMandateEnabled && offSessionMandateOptIn && token && Number(bookingId) > 0) {
                        void axios
                          .post(
                            buildApiUrl('/api/public/guest-mandates/enroll'),
                            {
                              bookingId: Number(bookingId),
                              bookingToken: token,
                              methodType: 'card',
                              consentText: OFF_SESSION_MANDATE_CONSENT_TEXT,
                            },
                            { headers: { ...getApiHeaders(effectiveTenantSlug), 'Content-Type': 'application/json' }, timeout: 8000 },
                          )
                          .catch(() => { /* non-blocking post-verify mandate enrollment */ });
                      }
                      navigate(
                        token
                          ? `/booking/${bookingId}?t=${encodeURIComponent(token)}`
                          : `/booking/${bookingId}`,
                        { replace: true },
                      );
                    } else {
                      throw new Error(verifyRes?.data?.message || 'Payment verification failed.');
                    }
                  } catch (err) {
                    console.error('[GuestDetailsPage] verify error:', err);
                    const paymentId = res.razorpay_payment_id;
                    const waText = encodeURIComponent(
                      `Hi, my payment succeeded but booking verification failed. Payment ID: ${paymentId}. Booking ID: ${bookingId}.`,
                    );
                    // TASK-5207: Poll booking-summary for up to ~5 minutes; offer manual re-check when exhausted.
                    setChargedUnconfirmedPollExhausted(false);
                    chargedUnconfirmedPollTriesRef.current = 0;
                    chargedUnconfirmedBookingRef.current = { bookingId, pollToken: pendingBookingTokenRef.current };
                    // TASK-10087: terminal outcome — anonymous identifiers only, no PII
                    // (payment/order IDs stay in the visible recovery message, never in the event).
                    track(TerminalCheckoutOutcomeEvents.ChargedUnconfirmed, holdListingId ? Number(holdListingId) : 0);
                    const waBase = getWhatsAppLink();
                    const waSection = waBase ? ` ${t('r5.guestDetails.whatsappContact', { url: `${waBase}?text=${waText}` })}` : '';
                    setOrderError(
                      t('r5.guestDetails.paymentUnconfirmed', { paymentId, bookingId, waSection, email: getContactEmail() }),
                    );
                    const pollToken = pendingBookingTokenRef.current;
                    const pollStatus = async () => {
                      chargedUnconfirmedPollTriesRef.current += 1;
                      try {
                        const r = await fetch(
                          buildApiUrl(`/api/guest/bookings/${bookingId}/summary?t=${encodeURIComponent(pollToken ?? '')}`),
                          { headers: { Accept: 'application/json', ...getApiHeaders(effectiveTenantSlug) } },
                        );
                        if (r.ok) {
                          const d: { status?: string } = await r.json();
                          const s = d?.status;
                          if (s === 'Confirmed' || s === 'CheckedIn' || s === 'PaymentReceived') {
                            pollTimerRef.current = null;
                            setChargedUnconfirmedPollExhausted(false);
                            clearStoredPromo();
                            navigate(
                              pollToken ? `/booking/${bookingId}?t=${encodeURIComponent(pollToken)}` : `/booking/${bookingId}`,
                              { replace: true },
                            );
                            return;
                          }
                        }
                      } catch { /* ignore, keep polling */ }
                      if (chargedUnconfirmedPollTriesRef.current < 20) {
                        pollTimerRef.current = setTimeout(pollStatus, 15000);
                      } else {
                        pollTimerRef.current = null;
                        setChargedUnconfirmedPollExhausted(true);
                      }
                    };
                    pollTimerRef.current = setTimeout(pollStatus, 15000);
                  } finally {
                    setIsSubmitting(false);
                  }
                },
              };

              // TASK-4541: gate opening Razorpay if the hold has expired or insufficient time remains.
              // Uses the hold THIS tap is working with (it may have been started a moment ago), not the render's stale copy.
              const expiresAtIso = activeHoldExpiresAt as string;
              {
                const remainingMs = new Date(expiresAtIso).getTime() - Date.now();
                // Require ≥ 30 seconds remaining to open checkout (guest has time to pay)
                if (remainingMs < 30000) {
                  throw new Error(`Your hold ends in ${Math.max(0, Math.ceil(remainingMs / 1000))} seconds. Wait a few seconds, then tap Pay to start a fresh one.`);
                }
              }

              if (!window.Razorpay) {
                throw new Error('Razorpay SDK is not available. Please refresh and try again.');
              }

              type RazorpayCheckout = {
                open: () => void;
                close: () => void;
                on: (event: string, handler: (r: unknown) => void) => void;
              };
              const rzp = new window.Razorpay(options) as RazorpayCheckout;

              // TASK-4541: monitor hold expiry while payment modal is open and close on expiry
              // TASK-8222: hard-close the modal on expiry — the hold-expiry gate exists but without
              // closing Razorpay the guest can still pay into a released slot.
              const holdEndedDuringPayment = () => {
                paymentCompleted = true;
                checkoutSettledRef.current = true;
                try { rzp.close(); } catch { /* ignore */ }
                abandonPaymentPendingCheckout(bookingId, bookingToken ?? pendingBookingTokenRef.current, effectiveTenantSlug);
                // TASK-10087: terminal outcome — anonymous identifiers only, no PII.
                track(TerminalCheckoutOutcomeEvents.HoldExpiredDuringPayment, holdListingId ? Number(holdListingId) : 0);
                // The 10 minutes are over and the nights are released: drop the lapsed hold so the next Pay tap re-checks the
                // dates and starts a fresh one (the details the guest typed stay on the page).
                currentAttemptIdempotencyKeyRef.current = null;
                pendingRazorpayLaunchRef.current = null;
                setRazorpayOrderId(null);
                updateBooking({ holdId: null, holdToken: null, holdExpiresAt: null });
                setOrderError(t('r5.guestDetails.holdEndedDuringPayment'));
                setIsSubmitting(false);
              };
              const clearTimers = () => {
                window.clearInterval(expireCheckInterval);
                activeTimersRef.current.intervals.delete(expireCheckInterval);
              };
              const expireCheckInterval = window.setInterval(() => {
                if (paymentCompleted || checkoutSettledRef.current) {
                  clearTimers();
                  return;
                }
                const remainingMs = new Date(expiresAtIso).getTime() - Date.now();
                if (holdExpiredRef.current || remainingMs <= 0) {
                  clearTimers();
                  holdEndedDuringPayment();
                }
              }, 1000);
              activeTimersRef.current.intervals.add(expireCheckInterval);

              rzp.on('payment.failed', (failRes: unknown) => {
                clearTimers();
                paymentCompleted = true;
                const details = failureDetailsFromRazorpayEvent(failRes);
                const code = details.code ?? '';
                const desc = details.description ?? '';
                const isDomainOrBusiness = isRazorpayDomainOrBusinessFailure(details);
                const failurePayload: PaymentFailureDetails = {
                  ...details,
                  orderId: orderId || details.orderId,
                };

                // Do NOT abandon-checkout here: the guest may tap Pay again on the same hold
                // (TASK-2906 resume / re-order). Inventory is released on modal dismiss (handleClose)
                // or back-to-property. TTL worker remains the backstop if they leave mid-failure.
                // TASK-10087: terminal outcome — anonymous identifiers only, no PII.
                track(TerminalCheckoutOutcomeEvents.PaymentFailed, holdListingId ? Number(holdListingId) : 0);
                // GUEST-028: keep what Razorpay said (and which website this ran on), so a refusal that blocks every guest is seen.
                reportPaymentFailure(
                  bookingId,
                  bookingToken ?? pendingBookingTokenRef.current,
                  effectiveTenantSlug,
                  failurePayload,
                );
                // FOUNDER RULED 2026-10-19: after the FIRST failed payment show "Payment didn't go through" with
                // [Try again] and [Message the host on WhatsApp]. The dates stay held until the 10-minute mark.
                const failureAt = Date.now();
                setOrderError(null);
                setPaymentFailure({
                  reasonText: mapRazorpayFailureCode(code, desc, details.reason, details.source),
                  code,
                  at: failureAt,
                  hostedFallbackUrl: null,
                  hostedFallbackLoading: isDomainOrBusiness,
                });
                if (isDomainOrBusiness) {
                  void requestHostedPaymentFallback({
                    bookingId,
                    bookingToken: bookingToken ?? pendingBookingTokenRef.current,
                    holdToken: activeHoldToken ?? latestHoldRef.current.holdToken,
                    tenantSlug: effectiveTenantSlug,
                    failure: failurePayload,
                  }).then((fallback) => {
                    setPaymentFailure((prev) =>
                      prev && prev.at === failureAt
                        ? { ...prev, hostedFallbackLoading: false, hostedFallbackUrl: fallback?.paymentUrl ?? null }
                        : prev,
                    );
                  });
                }
                // TASK-2906: Store the order ID and amount so "Try again" can reuse the same order inside the window
                setRazorpayOrderId(orderId);
                setRazorpayAmountPaise(amountPaise);
                setPaymentCancelled(false);
                setIsSubmitting(false);
              });
              rzp.on('close', () => {
                clearTimers();
                handleClose();
              });

              track('payment_init', holdListingId ? Number(holdListingId) : 0);
              rzp.open();

              // Razorpay's window can die without telling us (an in-app browser that blocks it, an order the gateway rejects): it alerts,
              // hides itself, and fires neither `close` nor `payment.failed`, which would leave Pay on "Securing your booking..." for the
              // rest of the hold. Give the guest the same way out as a failed payment: Try again, or the host on WhatsApp.
              const windowWatch = createRazorpayWindowWatch(Date.now());
              const openWatchdog = window.setInterval(() => {
                // `checkoutSettledRef` also flips when the guest leaves the page, so a departed guest never gets a late failure report.
                if (paymentCompleted || checkoutSettledRef.current) {
                  window.clearInterval(openWatchdog);
                  activeTimersRef.current.intervals.delete(openWatchdog);
                  return;
                }
                if (!windowWatch.tick(isRazorpayContainerVisible(), Date.now())) return;
                window.clearInterval(openWatchdog);
                activeTimersRef.current.intervals.delete(openWatchdog);
                clearTimers();
                paymentCompleted = true;
                track(TerminalCheckoutOutcomeEvents.PaymentFailed, holdListingId ? Number(holdListingId) : 0);
                const watchdogFailure: PaymentFailureDetails = {
                  code: 'CHECKOUT_DID_NOT_OPEN',
                  description: 'The Razorpay payment window did not open or closed without telling the page',
                  orderId,
                };
                reportPaymentFailure(
                  bookingId,
                  bookingToken ?? pendingBookingTokenRef.current,
                  effectiveTenantSlug,
                  watchdogFailure,
                );
                const failureAt = Date.now();
                setOrderError(null);
                setPaymentFailure({
                  reasonText: t('r5.guestDetails.paymentWindowNotOpen'),
                  code: 'CHECKOUT_DID_NOT_OPEN',
                  at: failureAt,
                  hostedFallbackUrl: null,
                  hostedFallbackLoading: true,
                });
                void requestHostedPaymentFallback({
                  bookingId,
                  bookingToken: bookingToken ?? pendingBookingTokenRef.current,
                  holdToken: activeHoldToken ?? latestHoldRef.current.holdToken,
                  tenantSlug: effectiveTenantSlug,
                  failure: watchdogFailure,
                }).then((fallback) => {
                  setPaymentFailure((prev) =>
                    prev && prev.at === failureAt
                      ? { ...prev, hostedFallbackLoading: false, hostedFallbackUrl: fallback?.paymentUrl ?? null }
                      : prev,
                  );
                });
                // The order Razorpay's window refused is not reused: "Try again" starts a fresh order on the SAME hold.
                setRazorpayOrderId(null);
                setPaymentCancelled(false);
                setIsSubmitting(false);
              }, 1000);
              activeTimersRef.current.intervals.add(openWatchdog);
            } catch (err) {
              console.error('[GuestDetailsPage] Razorpay init error:', err);
              setOrderError(t('r5.guestDetails.connectionLostNoPayment'));
              setIsSubmitting(false);
            }
          },
          (errorMsg: string) => {
            // Script loading failed
            setOrderError(errorMsg);
            setIsSubmitting(false);
          },
        );
      } catch (err: unknown) {
        console.error('[GuestDetailsPage] order error:', err);
        const axiosErr = err as { code?: string; message?: string; response?: { status?: number; data?: { message?: string; code?: string } } };
        const status = axiosErr?.response?.status;
        const data = axiosErr?.response?.data;
        const serverMessage = typeof data?.message === 'string' ? data.message : '';
        // What the guest reads: the API's own sentence wherever it put it, never a code or raw text. `serverMessage` only picks the branch.
        const reason = serverReason(data);

        // Detect timeout errors
        const isTimeout = axiosErr?.code === 'ECONNABORTED' || axiosErr?.message?.includes('timeout');
        const apiCode = typeof data?.code === 'string'
          ? data.code
          : typeof (data as { errorCode?: string })?.errorCode === 'string'
            ? (data as { errorCode: string }).errorCode
            : typeof (data as { error?: { code?: string } })?.error?.code === 'string'
              ? (data as { error: { code: string } }).error.code
              : '';

        // 409 PRICING_NOT_CONFIGURED (founder-ruled 2026-11-03): the host has not set this room's pricing yet. The API's own sentence is the
        // answer; it used to reach this page as a 500 and read "Something went wrong".
        const pricingNotConfigured = pricingNotConfiguredMessage(status, data);

        const isProviderNotConfigured =
          isProviderNotConfiguredError(err) ||
          ((status === 422 || status === 503) && (
            apiCode === 'PAYMENT_PROVIDER_NOT_CONFIGURED_TENANT' ||
            apiCode === 'PAYMENT_PROVIDER_NOT_CONFIGURED' ||
            serverMessage.includes('PAYMENT_PROVIDER_NOT_CONFIGURED_TENANT') ||
            serverMessage.includes('PAYMENT_PROVIDER_NOT_CONFIGURED')
          ));

        // PAY-1182: Structured HTTP 503 / PAYMENT_TIMEOUT on checkout order init renders a calm
        // "No money was deducted" card with 5-second Retry Payment + host WhatsApp fallback CTA.
        const normalizedApiCode = apiCode.trim().toUpperCase();
        const isPaymentTimeout503 =
          !isProviderNotConfigured &&
          (normalizedApiCode === 'PAYMENT_TIMEOUT' ||
            (status === 503 &&
              (!normalizedApiCode ||
                normalizedApiCode === 'PAYMENT_TIMEOUT' ||
                normalizedApiCode === 'GATEWAY_TIMEOUT' ||
                normalizedApiCode === 'SERVICE_UNAVAILABLE')));

        // PAY-099: High-value checkout requires server-verified phone OTP (HTTP 428 PHONE_VERIFICATION_REQUIRED).
        if (status === 428 && apiCode === 'PHONE_VERIFICATION_REQUIRED') {
          const targetPhone =
            typeof (data as { phone?: unknown })?.phone === 'string' && (data as { phone: string }).phone.trim()
              ? (data as { phone: string }).phone.trim()
              : e164Phone;
          currentAttemptIdempotencyKeyRef.current = null;
          setOrderError(null);
          setOrderErrorHeading(null);
          setPhoneVerifiedBanner(false);
          setPhoneOtpStepUp({
            open: true,
            phone: targetPhone,
            code: '',
            sending: true,
            verifying: false,
            error: null,
          });
          void axios
            .post(
              buildApiUrl('/api/Razorpay/checkout/phone-otp/send'),
              { phone: targetPhone },
              { headers: getApiHeaders(effectiveTenantSlug), timeout: 15000 },
            )
            .then((otpRes) => {
              const otpData = otpRes.data as { maskedPhone?: string; devOtpHint?: string | null } | undefined;
              setPhoneOtpStepUp((prev) =>
                prev
                  ? {
                      ...prev,
                      sending: false,
                      maskedPhone: otpData?.maskedPhone,
                      devOtpHint: otpData?.devOtpHint ?? null,
                    }
                  : prev,
              );
            })
            .catch(() => {
              setPhoneOtpStepUp((prev) =>
                prev
                  ? {
                      ...prev,
                      sending: false,
                      error: t('r5.guestDetails.otpSendFailed'),
                    }
                  : prev,
              );
            });
        } else if (apiCode === 'GUEST_BOOKING_NOT_PERMITTED' || axiosErr?.code === 'GUEST_BOOKING_NOT_PERMITTED') {
          setOrderError(guestErrorText(err, t('r5.guestDetails.contactPropertyNoPayment')));
          setOrderErrorHeading(t('r5.guestDetails.bookingNotOnlineHeading'));
        } else if (isBlockedGuestError(status, data as BlockedGuestErrorPayload | undefined)) {
          const blockedData = data as BlockedGuestErrorPayload | undefined;
          setOrderError(null);
          setOrderErrorIs409(false);
          setOrderErrorHeading(null);
          setBlockedGuestNotice({
            propertyName: blockedData?.propertyName || checkoutInfo?.hostName || booking.propertyName || undefined,
            hostPhone: blockedData?.hostPhone || checkoutInfo?.hostPhoneDigits || undefined,
            hostEmail: blockedData?.hostEmail || undefined,
          });
        } else if (isPaymentTimeout503) {
          setOrderError(null);
          setOrderErrorIs409(false);
          setOrderErrorHeading(null);
          setPaymentTimeoutRecovery({ retrySecondsLeft: 5 });
        } else if (isTimeout) {
          setOrderError(t('r5.guestDetails.paymentInitTimeout'));
        } else if (isProviderNotConfigured) {
          // TASK-10298848: The host cannot take an online payment (PAYMENT_PROVIDER_NOT_CONFIGURED_TENANT):
          // Immediately hide online pay and gracefully display the WhatsApp / Request to Book fallback CTA.
          setHostOffline(true);
          setOrderError(null);
          setPaymentCancelled(false);
          setPaymentFailure(null);
          setCheckoutInfo((prev) => (prev ? { ...prev, onlinePaymentsAvailable: false } : {
            listingId: Number(holdListingId) || 0,
            hostName: null,
            hasHouseRules: false,
            houseRulesText: null,
            houseRulesPdfUrl: null,
            houseRulesStructuredJson: null,
            hostWhatsAppDigits: null,
            hostPhoneDigits: null,
            bookingMode: 'WHATSAPP',
            onlinePaymentsAvailable: false,
          }));
          // GUEST-199: the host's terms switch may have changed while this page was open. Ask again, so an atlastays.com guest gets
          // "Message the host" with the host's current number.
          if (isMarketplacePricingSurface()) {
            void fetchListingCheckoutInfo(Number(holdListingId), effectiveTenantSlug).then((fresh) => {
              if (fresh && isMessageHostOnly(fresh.messageHostOnly)) setCheckoutInfo(fresh);
            });
          }
        } else if (status === 409 && apiCode === 'CHECKOUT_HOLD_EXPIRED') {
          // The 10 minutes ended before this call: the nights were released. Drop the lapsed hold; the next Pay tap re-checks the
          // dates and starts a fresh one. No money moved.
          updateBooking({ holdId: null, holdToken: null, holdExpiresAt: null });
          pendingRazorpayLaunchRef.current = null;
          currentAttemptIdempotencyKeyRef.current = null;
          setRazorpayOrderId(null);
          setOrderError(t('r5.guestDetails.holdEndedNoPayment'));
        } else if (status === 422 && apiCode === 'HOUSE_RULES_NOT_ACCEPTED') {
          setHouseRulesError(t('r5.guestDetails.houseRulesRequired'));
          setOrderError(t('r5.guestDetails.houseRulesNoPayment'));
        } else if (pricingNotConfigured !== null) {
          // Not a lost-the-dates race and not a payment failure: say what the API says, as the heading, and that nothing was taken. Nothing was held
          // and no money moved. The inline 409 panel keeps the way back to the property.
          setOrderError(t('r5.guestDetails.noPaymentTaken'));
          setOrderErrorHeading(pricingNotConfigured);
          setOrderErrorIs409(true);
        } else if ((status === 400 || status === 422) && apiCode === 'DORM_GENDER_ACK_REQUIRED') {
          setDormAckError(t('r5.guestDetails.dormRuleRequired'));
          setOrderError(t('r5.guestDetails.dormGenderNoPayment'));
        } else if ((status === 400 || status === 422) && resolveAdultsChildrenErrorKey(apiCode)) {
          const limitErrKey = resolveAdultsChildrenErrorKey(apiCode)!;
          setOrderError(reason ?? t(limitErrKey));
        } else if (status === 409 && apiCode === 'STAY_RULE_REFUSED') {
          // The host's own stay rule (minimum stay, closed to arrival, stop-sell, ...): the API's sentence is accurate and readable, and
          // nobody "got there first", so never say that. Nothing was held and no money moved.
          const ruleSentence = (reason ?? t('r5.guestDetails.datesCannotBookedDefault')).replace(/[.!?]+$/, '');
          setOrderError(t('r5.guestDetails.stayRuleFollowUp', { sentence: ruleSentence }));
          setOrderErrorHeading(t('r5.guestDetails.datesCantBookedHeading'));
          setOrderErrorIs409(true);
        } else if (status === 409 && apiCode === 'FLEXIBLE_DORM_GENDER_LOCKED') {
          setOrderError(
            t('r5.guestDetails.dormLockedFollowUp', { sentence: (reason ?? t('r5.guestDetails.dormLockedDefault')).replace(/[.!?]+$/, '') }),
          );
          setOrderErrorHeading(t('r5.guestDetails.dormTypeClosedHeading'));
          setOrderErrorIs409(true);
        } else if (status === 409 && apiCode === 'UNIT_UNAVAILABLE' && !isMultiRoomCheckout) {
          // BNB-105: another guest claimed the picked room first. The dates are still free, so drop the pick: the next Pay tap books any room.
          updateBooking({ assignedUnitLabel: null });
          currentAttemptIdempotencyKeyRef.current = null;
          setOrderError(t('r5.guestDetails.unitRetry'));
          setOrderErrorHeading(t('r5.guestDetails.roomTakenHeading'));
          setOrderErrorIs409(true);
        } else if (isMultiRoomCheckout && status === 409 && apiCode === 'PAYMENT_ALREADY_INITIATED' && reason) {
          // Several rooms only (one room keeps the ruled sentence below, as before). The guest's own payment is running: nobody took the
          // dates, and "No payment was taken" may be untrue.
          setOrderError(reason);
        } else if (isMultiRoomCheckout && status === 409 && apiCode && apiCode !== 'AVAILABILITY_CONFLICT' && reason) {
          // Several rooms only (CPO decision 2026-12-16; this refusal used to read as a lost connection). The API names which room, bunk or
          // rate went, so say that. One room keeps the founder-ruled "someone else got there first" sentence for every coded 409 below.
          setOrderError(`${reason} ${t('r5.guestDetails.noPaymentTaken')}`);
          setOrderErrorHeading(t('r5.guestDetails.datesCantBookedHeading'));
          setOrderErrorIs409(true);
        } else if (status === 409) {
          // TASK-4537: Distinguish the guest's OWN confirmed booking from an availability race.
          // If the message mentions "confirmed booking" or "already exists", this is likely
          // the guest's own booking (e.g., UPI collect approved after modal dismiss, confirmed via webhook).
          const lowerMessage = serverMessage.toLowerCase();
          if (lowerMessage.includes('confirmed booking') || lowerMessage.includes('already exists')) {
            // Guest's own confirmed booking — route to confirmation page, not "pick other dates".
            const datesLabel =
              booking.checkIn && booking.checkOut
                ? `${checkInDisplay} – ${checkOutDisplay}`
                : t('r5.guestDetails.thoseDates');
            setOrderError(
              t('r5.guestDetails.confirmedBookingExists', { dates: datesLabel }),
            );
            setOrderErrorIs409(false); // Not a race; don't show the race-specific UI
          } else {
            // Availability race — dates are no longer available.
            const datesLabel =
              booking.checkIn && booking.checkOut
                ? `${checkInDisplay} – ${checkOutDisplay}`
                : t('r5.guestDetails.thoseDates');
            // FOUNDER RULED 2026-10-19: said at Pay, BEFORE any money moves.
            setOrderError(
              t('r5.guestDetails.datesJustBooked', { dates: datesLabel }),
            );
            setOrderErrorIs409(true);
          }
        } else if (status) {
          const nextStep = t(status >= 500 || status === 429 ? 'r5.guestDetails.serverDefault' : 'r5.guestDetails.validationDefault');
          setOrderError(t('r5.guestDetails.couldntStartPayment', { message: reason ?? nextStep }));
        } else {
          setOrderError(t('r5.guestDetails.connectionLostNoPayment'));
        }
        setIsSubmitting(false);
      }
    },
    [
      isSubmitting, checkoutAccent, validateForm, holdId, holdToken, holdExpiresAt, phoneDialCode, formData,
      availableAddOns, selectedAddOns, referralCode, promoCode, whatsappOptIn, marketingOptIn, adsMeasurementOptIn, consentAccepted,
      houseRulesAccepted, dormAckAccepted, depositRequired, depositAccepted, checkoutInfo, paidOnAtlastays, hasDraft, startHoldAtPay,
      holdListingId, updateBooking, navigate, booking.checkIn, booking.checkOut, booking.listingRatePlanId, resolvedBunkPreference, booking.dormGenderKind,
      isMarketplaceCheckout, isAiReceptionistCheckout, isInstagramLinkCheckout, displayTotal,
      checkInDisplay, checkOutDisplay, brandName, effectiveTenantSlug,
      appliedPromoCode, appliedReferralCode, bringingPet, includeBreakfast, cotRequested, cotSoldOut, selectedPaymentPlan,
      isMultiRoomCheckout, booking.holdGroupReference, booking.holdMultiRoomSelections,
      promoDiscountAmount, referralDiscountAmount, phoneVerificationToken, currency,
      appliedGiftCert, isZeroBalanceGiftCert, netPayableAfterGiftCert,
      offSessionMandateEnabled, offSessionMandateOptIn,
      customCheckoutFields, customFieldValues, canIssueGstInvoice, t,
    ],
  );

  const handleResume = useCallback(() => {
    setPaymentCancelled(false);
    setOrderError(null);
    setOrderErrorIs409(false);
    setPaymentTimeoutRecovery(null);
    // TASK-4536: Keep the idempotency key so the retry uses the same one (deduped by Razorpay).
    // The key is preserved in currentAttemptIdempotencyKeyRef and will be reused on the next Pay tap.
  }, []);

  const handleChargedUnconfirmedRecheck = useCallback(async () => {
    const ctx = chargedUnconfirmedBookingRef.current;
    if (!ctx || chargedUnconfirmedChecking) return;
    setChargedUnconfirmedChecking(true);
    try {
      const r = await fetch(
        buildApiUrl(`/api/guest/bookings/${ctx.bookingId}/summary?t=${encodeURIComponent(ctx.pollToken ?? '')}`),
        { headers: { Accept: 'application/json', ...getApiHeaders(effectiveTenantSlug) } },
      );
      if (r.ok) {
        const d: { status?: string } = await r.json();
        const s = d?.status;
        if (s === 'Confirmed' || s === 'CheckedIn' || s === 'PaymentReceived') {
          setChargedUnconfirmedPollExhausted(false);
          clearStoredPromo();
          navigate(
            ctx.pollToken
              ? `/booking/${ctx.bookingId}?t=${encodeURIComponent(ctx.pollToken)}`
              : `/booking/${ctx.bookingId}`,
            { replace: true },
          );
          return;
        }
      }
      setChargedUnconfirmedPollExhausted(true);
    } catch {
      setChargedUnconfirmedPollExhausted(true);
    } finally {
      setChargedUnconfirmedChecking(false);
    }
  }, [chargedUnconfirmedChecking, navigate, effectiveTenantSlug]);

  // Mobile: the sticky Pay bar can't show the desktop "tick consent" microcopy, so tapping
  // it while consent is unchecked scrolls the consent box into view and flashes it.
  const scrollToConsent = useCallback(() => {
    // HSL-011: the dorm rule tick sits above the house rules, so point at it first.
    if (dormAckRequired && !dormAckAccepted) {
      setDormAckError(t('r5.guestDetails.dormRuleRequired'));
      dormAckRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    // TASK-1039977 / PAY-006: refundable security deposit consent
    if (depositRequired && !depositAccepted) {
      setDepositError(t('r5.guestDetails.depositRequired'));
      depositRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    // The house-rules tick (when the host wrote rules) comes first on the page, so point at it first.
    if (houseRulesRequired && !houseRulesAccepted) {
      setHouseRulesError(t('r5.guestDetails.houseRulesRequired'));
      houseRulesRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setConsentError(t('r5.guestDetails.consentRequired'));
    consentRowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setConsentFlash(true);
    const flashTimer = window.setTimeout(() => {
      activeTimersRef.current.timeouts.delete(flashTimer);
      setConsentFlash(false);
    }, 1200);
    activeTimersRef.current.timeouts.add(flashTimer);
  }, [houseRulesRequired, houseRulesAccepted, dormAckRequired, dormAckAccepted, depositRequired, depositAccepted]);

  // TASK-4537: Determine if the error message indicates a charged-but-unconfirmed state
  // that warrants showing clickable support affordance.
  useEffect(() => {
    setPhoneVerificationToken(null);
    setPhoneVerifiedBanner(false);
    setPhoneOtpStepUp(null);
  }, [formData.phone, phoneDialCode]);

  const handleResendPhoneOtp = useCallback(async () => {
    if (!phoneOtpStepUp?.phone) return;
    setPhoneOtpStepUp((prev) => (prev ? { ...prev, sending: true, error: null } : prev));
    try {
      const otpRes = await axios.post(
        buildApiUrl('/api/Razorpay/checkout/phone-otp/send'),
        { phone: phoneOtpStepUp.phone },
        { headers: getApiHeaders(effectiveTenantSlug), timeout: 15000 },
      );
      const otpData = otpRes.data as { maskedPhone?: string; devOtpHint?: string | null } | undefined;
      setPhoneOtpStepUp((prev) =>
        prev
          ? {
              ...prev,
              sending: false,
              maskedPhone: otpData?.maskedPhone ?? prev.maskedPhone,
              devOtpHint: otpData?.devOtpHint ?? prev.devOtpHint ?? null,
            }
          : prev,
      );
    } catch {
      setPhoneOtpStepUp((prev) =>
        prev ? { ...prev, sending: false, error: t('r5.guestDetails.otpResendFailed') } : prev,
      );
    }
  }, [phoneOtpStepUp?.phone, effectiveTenantSlug]);

  const handleVerifyPhoneOtp = useCallback(async () => {
    if (!phoneOtpStepUp?.phone) return;
    const trimmed = phoneOtpStepUp.code.replace(/\D/g, '').trim();
    if (trimmed.length < 4) {
      setPhoneOtpStepUp((prev) => (prev ? { ...prev, error: t('r5.guestDetails.otpEnterCode') } : prev));
      return;
    }
    setPhoneOtpStepUp((prev) => (prev ? { ...prev, verifying: true, error: null } : prev));
    try {
      const res = await axios.post(
        buildApiUrl('/api/Razorpay/checkout/phone-otp/verify'),
        { phone: phoneOtpStepUp.phone, code: trimmed },
        { headers: getApiHeaders(effectiveTenantSlug), timeout: 15000 },
      );
      const data = res.data as { verified?: boolean; verificationToken?: string } | undefined;
      if (data?.verified && data.verificationToken) {
        setPhoneVerificationToken(data.verificationToken);
        setPhoneOtpStepUp(null);
        setPhoneVerifiedBanner(true);
        currentAttemptIdempotencyKeyRef.current = null;
      } else {
        setPhoneOtpStepUp((prev) =>
          prev ? { ...prev, verifying: false, error: t('r5.guestDetails.otpInvalid') } : prev,
        );
      }
    } catch (err: unknown) {
      setPhoneOtpStepUp((prev) =>
        prev
          ? { ...prev, verifying: false, error: guestErrorText(err, t('r5.guestDetails.otpInvalid')) }
          : prev,
      );
    }
  }, [phoneOtpStepUp?.phone, phoneOtpStepUp?.code, effectiveTenantSlug]);

  const isChargedUnconfirmed = orderError && orderError.startsWith('Payment received but we could not confirm');

  const handleBackToProperty = useCallback(() => {
    // TASK-5183: leaving the details step must free the init-hold inventory.
    // TASK-8219: mark settled first so the pagehide/unmount guard (this click triggers an
    // in-SPA navigate() below, which unmounts the page) doesn't send a second abandon call.
    checkoutSettledRef.current = true;
    fireBookingIntentCapture();
    abandonPaymentPendingCheckout(holdId, holdToken ?? pendingBookingTokenRef.current, effectiveTenantSlug);
    try { window.sessionStorage.removeItem(CHECKOUT_HOLD_KEY); } catch { /* ignore */ }
    updateBooking({
      holdId: null, holdExpiresAt: null, holdPropertySlug: null,
      holdUnitSlug: null, holdTenantSlug: null, holdPriceBreakdown: null, holdListingId: null, holdListingName: null,
      holdCancellationTier: null, holdCancellationWindowHours: null, holdGraceHours: null,
      holdSecurityDepositAmount: null,
    });
    navigate(propertySlug && unitSlug ? `/homes/${propertySlug}/${unitSlug}` : '/', { replace: true });
  }, [updateBooking, navigate, propertySlug, unitSlug, holdId, holdToken, effectiveTenantSlug]);

  // FOUNDER RULED 2026-10-19: the 10 minutes after Pay are over and the nights are released. Drop the lapsed hold and keep
  // every detail on the page; the next Pay tap re-checks the dates and starts a fresh hold.
  const handleRestartHold = useCallback(() => {
    abandonPaymentPendingCheckout(holdId, holdToken ?? pendingBookingTokenRef.current, effectiveTenantSlug);
    pendingRazorpayLaunchRef.current = null;
    currentAttemptIdempotencyKeyRef.current = null;
    setServerTotalConfirmRequired(false);
    setRazorpayOrderId(null);
    setPaymentFailure(null);
    setPaymentCancelled(false);
    setOrderError(null);
    setOrderErrorIs409(false);
    updateBooking({ holdId: null, holdToken: null, holdExpiresAt: null });
  }, [holdId, holdToken, effectiveTenantSlug, updateBooking]);

  // TASK-8219: a guest who leaves /details via browser Back, mobile swipe-back, or tab-close
  // never routed through handleClose or handleBackToProperty, so abandonPaymentPendingCheckout
  // was never called and the 15-minute hold survived the guest's own abandonment.
  //
  //   - `pagehide` fires on real page discard (tab close, navigating to an external URL, or
  //     swipe-back past the app's own history root) and is the reliable signal Safari honours
  //     for a keepalive POST at teardown — NOT `beforeunload`, which mobile Safari drops.
  //   - `visibilitychange` → 'hidden' is the documented fallback for cases where `pagehide`
  //     itself is unreliable (iOS backgrounding a tab that is later evicted without ever
  //     re-foregrounding). It also fires on an ordinary tab switch, so it is debounced: the
  //     abandon only actually fires if the page is still hidden after HIDDEN_ABANDON_DELAY_MS,
  //     and is cancelled if the guest switches back before then.
  //   - The unmount cleanup below is the React-Router-native guard for in-SPA navigation away
  //     from /details (browser Back / swipe-back handled as a `popstate` route change, or any
  //     `navigate()` call) — the component unmounts without the page itself ever being
  //     discarded, so neither of the above fires. `useBlocker` (named in the task spec as the
  //     alternative) requires a data router (`createBrowserRouter`); this app mounts a plain
  //     `<BrowserRouter>` (src/App.tsx), so `useBlocker` would throw here — this cleanup is the
  //     guard that's actually available.
  //
  // All three routes share `checkoutSettledRef` with handleClose/handleBackToProperty/the
  // payment-success handler, so exactly one abandon-checkout call is ever sent per departure —
  // a duplicate on a live payment hold is its own defect.
  useEffect(() => {
    const HIDDEN_ABANDON_DELAY_MS = 3000;
    let hiddenTimer: ReturnType<typeof setTimeout> | null = null;

    const fireAbandonOnce = () => {
      if (checkoutSettledRef.current) return;
      checkoutSettledRef.current = true;
      fireBookingIntentCapture();
      const id = pendingBookingIdRef.current ?? latestHoldRef.current.holdId;
      const token = pendingBookingTokenRef.current ?? latestHoldRef.current.holdToken;
      abandonPaymentPendingCheckout(id, token, latestHoldRef.current.holdTenantSlug);
    };

    const handlePageHide = () => {
      if (hiddenTimer) { clearTimeout(hiddenTimer); hiddenTimer = null; }
      fireAbandonOnce();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        // GUEST-019: Do not abandon an active hold when the browser tab is backgrounded
        // (e.g., mobile guest switching to UPI app or SMS/bank OTP for 15-60s).
        // Real tab closes and navigations away are handled by pagehide and unmount;
        // if the guest never returns, the server-side hold TTL releases the slot automatically.
        const holdStillActive =
          !holdExpiredRef.current &&
          (!latestHoldRef.current.holdExpiresAt ||
            new Date(latestHoldRef.current.holdExpiresAt).getTime() > Date.now());
        if (holdStillActive) return;
        if (hiddenTimer) clearTimeout(hiddenTimer);
        hiddenTimer = setTimeout(fireAbandonOnce, HIDDEN_ABANDON_DELAY_MS);
      } else if (hiddenTimer) {
        clearTimeout(hiddenTimer);
        hiddenTimer = null;
      }
    };

    window.addEventListener('pagehide', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      if (hiddenTimer) clearTimeout(hiddenTimer);
      if (emailIntentTimerRef.current) {
        clearTimeout(emailIntentTimerRef.current);
        emailIntentTimerRef.current = null;
      }
      window.removeEventListener('pagehide', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      // In-SPA navigation away from /details unmounts this component without a pagehide event.
      fireAbandonOnce();
    };
  }, []);

  // ── Render ────────────────────────────────────────────────────────────────
  if (!holdHydrationDone) {
    return (
      <div className="gd-page" aria-busy="true" aria-label={t('r5.guestDetails.loadingReservation')} />
    );
  }

  // No stay draft after rehydrate attempt — show pick-dates card (PII still in sessionStorage).
  if (!hasDraft) {
    return (
      <div className="gd-page">
        <div ref={noHoldDialogRef} className="gd-modal-shade" role="dialog" aria-modal="true" aria-labelledby="gd-nohold-title">
          <div className="gd-modal">
            <div className="gd-modal-icon"><IconClock size={22} /></div>
            <h3 id="gd-nohold-title">{t('checkout.pickDatesAgainTitle')}</h3>
            <p>
              {t('checkout.pickDatesAgainBody')}
            </p>
            <button type="button" className="gd-modal-cta" onClick={handleBackToProperty}>
              {t('checkout.chooseDates')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const tenantCtx = getTenantContext();
  const brandInitial = brandName.charAt(0).toUpperCase();
  const checkoutCoverPhotoUrl = !coverPhotoFailed ? rawCheckoutCoverPhotoUrl : null;
  const handleConsentRowClick = (e: React.MouseEvent<HTMLDivElement>, toggle: () => void) => {
    if ((e.target as HTMLElement).closest('a, button, input, label')) return;
    toggle();
  };
  // GUEST-187: honor explicit per-tenant support-line overrides (e.g. Tenant 1 canonical +91-7032493290)
  // strictly when the checkout listing belongs to the active direct site's own tenant — never on the
  // marketplace or when booking another host's listing.
  // Founder ruling (2026-12-30): on atlastays.com (marketplace surface), Atlas-owned checkouts
  // (e.g. ?tenant=atlas) and any legacy Atlas admin number returned by /checkout-info resolve to the
  // canonical marketplace primary OBA line (+91-70324-31991), while other hosts keep their own numbers.
  const isMarketplaceSurface =
    isMarketplaceMode() ||
    isMarketplaceHostname() ||
    Boolean(tenantCtx?.isMarketplaceRoot) ||
    urlParams.isMarketplaceBrand;
  const ownerSlugForContact = (
    effectiveTenantSlug || (!isMarketplaceMode() ? tenantCtx?.slug : null) || ''
  ).trim().toLowerCase();
  // Only an explicit 'atlas' listing slug identifies an Atlas-owned listing. The marketplace root
  // sentinel ('marketplace' / 'marketplace-root') means no listing-owner slug was in the URL, so a
  // third-party host's own /checkout-info WhatsApp/phone must never be overwritten with Atlas's OBA
  // line (legacy Atlas numbers in /checkout-info are still caught by isLegacyAtlasAdminPhone below).
  const isAtlasOwnedListing = ownerSlugForContact === 'atlas';
  const isDirectSiteSameOwner =
    !isMarketplaceMode() &&
    Boolean(ownerSlugForContact) &&
    (!tenantCtx?.slug || tenantCtx.slug.trim().toLowerCase() === ownerSlugForContact);
  const ownerContactOverride = isDirectSiteSameOwner
    ? getTenantOverrides(ownerSlugForContact).contact
    : undefined;
  const marketplacePrimaryDigits = hostCallDigits(MARKETPLACE_PRIMARY_PHONE);
  const useMarketplacePrimaryWhatsApp =
    isMarketplaceSurface &&
    (isAtlasOwnedListing || isLegacyAtlasAdminPhone(checkoutInfo?.hostWhatsAppDigits));
  const useMarketplacePrimaryPhone =
    isMarketplaceSurface &&
    (isAtlasOwnedListing || isLegacyAtlasAdminPhone(checkoutInfo?.hostPhoneDigits));
  const overrideHostWhatsAppDigits = useMarketplacePrimaryWhatsApp
    ? marketplacePrimaryDigits
    : ownerContactOverride?.whatsappPhone
      ? hostCallDigits(ownerContactOverride.whatsappPhone)
      : null;
  const overrideHostPhoneDigits = useMarketplacePrimaryPhone
    ? marketplacePrimaryDigits
    : ownerContactOverride?.businessPhone || ownerContactOverride?.whatsappPhone
      ? hostCallDigits(ownerContactOverride.businessPhone ?? ownerContactOverride.whatsappPhone)
      : null;

  // The HOST's own WhatsApp: the listing owner's checkout-info first; the site's own tenant number only when the site IS
  // the host's (never on the marketplace, where the site tenant is the platform). Never Atlas's default number.
  const siteHostWhatsapp = isMarketplaceMode() ? '' : (overrideHostWhatsAppDigits ?? tenantCtx?.whatsappBookingPhone ?? '');
  // Once checkout-info has loaded it is the ONLY source (it already falls back to the owner's phone); the site number is used only
  // when checkout-info could not be loaded at all.
  const whatsappNumber = overrideHostWhatsAppDigits ?? (checkoutInfo ? (checkoutInfo.hostWhatsAppDigits ?? '') : siteHostWhatsapp);
  const consentEntityName = getGuestDataProcessingEntityName();
  // TASK-8048: single choke-point — do not offer a Razorpay pay rail when no online provider is configured.
  // hasOnlinePaymentRail() mirrors GET /tenants/from-domain's bookingMode derivation (TENANT vs WHATSAPP).
  // 2026-10-19: the LISTING OWNER's own answer (checkout-info, or the order API's refusal) also closes the rail, because on
  // the marketplace the site's tenant is the platform and says nothing about this host.
  const hasOnlineRail =
    hasOnlinePaymentRail(tenantCtx) && !hostOffline && !messageHost && checkoutInfo?.onlinePaymentsAvailable !== false;
  // TASK-10300106: Only Razorpay card-gateway checkouts show card/netbanking/Razorpay MOR badges.
  const hasRazorpayGateway =
    typeof hasRazorpayRail === 'function' ? hasRazorpayRail(tenantCtx) : hasOnlineRail;
  const hasCardGatewayBadges = hasOnlineRail && !isDirectUpiTenant;
  const notTakingBookings = isTenantNotTakingBookings(tenantCtx);
  const trialPayAtProperty = isTenantTrialPayAtPropertyOnly(tenantCtx);
  const whatsappHandoffUrl = (() => {
    const digits = (whatsappNumber || '').replace(/\D/g, '');
    if (!digits) return null;
    const fullDigits = digits.length === 10 ? `91${digits}` : digits;
    const text = `Hi, I'm interested in booking ${propertyName || 'your property'}${unitName ? ` · ${unitName}` : ''} for ${checkInDisplay} → ${checkOutDisplay} (${nights} ${nights === 1 ? 'night' : 'nights'}, ${booking.guests ?? 1} guest${(booking.guests ?? 1) !== 1 ? 's' : ''}). Can you help me confirm?`;
    return `https://wa.me/${fullDigits}?text=${encodeURIComponent(text)}`;
  })();
  // The site tenant's own number is the host's profile phone (`legalContactPack.contactPhone`); TenantInfo has no top-level `phone`.
  // Never on the marketplace (the site tenant is the platform there), never Atlas's default number.
  const siteHostPhoneDigits = isMarketplaceMode() ? null : (overrideHostPhoneDigits ?? hostCallDigits(tenantCtx?.legalContactPack?.contactPhone));
  const hostDirectPhoneDigits = overrideHostPhoneDigits ?? (checkoutInfo ? checkoutInfo.hostPhoneDigits : siteHostPhoneDigits);
  const hostDirectPhoneLink = hostDirectPhoneDigits ? `tel:+${hostDirectPhoneDigits.replace(/^\+/, '')}` : null;
  // FOUNDER RULED 2026-10-19: the failed-payment contact is the HOST's WhatsApp (pre-written with the room, dates, guests,
  // amount and the guest's name; the guest only taps Send), else a call link to the host's phone, else nothing.
  const failedPaymentContact = buildHostFailureContact({
    hostWhatsAppDigits: whatsappNumber,
    hostPhoneDigits: overrideHostPhoneDigits ?? (checkoutInfo ? checkoutInfo.hostPhoneDigits : (isMarketplaceMode() ? null : getTelLink().replace(/\D/g, ''))),
    roomName: [propertyName, unitName].filter(Boolean).join(' · ') || null,
    checkInLabel: checkInDisplay,
    checkOutLabel: checkOutDisplay,
    nights,
    guests: booking.guests ?? 1,
    amountInr: razorpayAmountPaise != null && razorpayAmountPaise > 0 ? razorpayAmountPaise / 100 : chargeInr,
    guestName: formData.name,
  });
  // Charged-but-unconfirmed (the money WAS taken) keeps the site-level support links below; only the failed-payment panel is host-first.
  const waBase = getWhatsAppLink();
  const paymentFailureWhatsAppUrl = waBase
    ? `${waBase}?text=${encodeURIComponent(
        'Hi, my payment went through but my booking is not confirmed yet. Can you help?',
      )}`
    : '';
  const paymentFailureTelLink = getTelLink();
  const paymentFailureEmail = getContactEmail();
  const paymentFailureMailto = `mailto:${paymentFailureEmail}?subject=${encodeURIComponent('Payment received — booking not confirmed')}`;

  /** Pay needs consent, house rules when present, dorm rule when present, and deposit consent when configured. */
  const readyToPay =
    consentAccepted &&
    (!houseRulesRequired || houseRulesAccepted) &&
    (!dormAckRequired || dormAckAccepted) &&
    (!dormAgeAckRequired || (dormAgeAckAccepted && !dormIsUnderage)) &&
    (!depositRequired || depositAccepted);
  // TASK-1040051: a stay the API refused to price can never be paid for here.
  const payDisabled = isSubmitting || !readyToPay || notTakingBookings || quoteRefusedMessage != null;

  return (
    <div className="gd-page">
      {/* ── Desktop hold strip (ink band below nav) ── */}
      <div className="gd-desktop-strip" data-testid="hold-strip">
        <div className="gd-desktop-strip-inner">
          <div className="gd-desktop-strip-left">
            <IconClock size={15}/>
            {holdLive ? (
              <span>
                {t('checkout.datesReservedForNext')}{' '}
                <b className="gd-strip-timer">{countdown}</b>.
                {'  '}{t('checkout.finishPaymentToConfirmNotice')}
              </span>
            ) : (
              <span data-testid="hold-strip-no-clock">
                {messageHost ? t('checkout.nothingHeldYet') : t('checkout.takeYourTimeHold', { minutes: CHECKOUT_HOLD_MINUTES })}
              </span>
            )}
          </div>
          <div className="gd-desktop-strip-right">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <span
                aria-hidden="true"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <span style={{ width: 16, height: 4, borderRadius: 999, background: 'currentColor', opacity: 0.9 }} />
                <span style={{ width: 16, height: 4, borderRadius: 999, background: 'currentColor', opacity: 0.95 }} />
              </span>
              <span>{t('checkout.stepPrefix')} <b>2</b> {t(messageHost ? 'checkout.confirmYourDetails' : 'checkout.ofTwoDetailsPayment')}</span>
            </span>
            <Link to={propertySlug && unitSlug ? `/homes/${propertySlug}/${unitSlug}` : '/'} className="gd-strip-back">
              ← {t('checkout.backToProperty', { property: propertyName || t('checkout.propertyFallback') })}
            </Link>
          </div>
        </div>
      </div>

      {/* ── Mobile hold header (sticky top) ── */}
      <div className="gd-hold" data-testid="hold-header-mobile">
        <Link
          to={propertySlug && unitSlug ? `/homes/${propertySlug}/${unitSlug}` : '/'}
          className="gd-hold-back"
          aria-label={t('r5.guestDetails.backToProperty')}
        >
          <IconChevronLeft size={18}/>
        </Link>
        <div className="gd-hold-body">
          {holdLive ? (
            <>
              <div className="gd-hold-title">
                {t('checkout.datesHeldForLabel')} <b>{countdown}</b>
              </div>
              <div className="gd-hold-sub">{t('checkout.finishPaymentToLockIn')}</div>
            </>
          ) : (
            <>
              <div className="gd-hold-title" data-testid="hold-header-no-clock">{t('checkout.confirmYourDetails')}</div>
              {!messageHost && <div className="gd-hold-sub">{t('checkout.nothingHeldUntilPay')}</div>}
            </>
          )}
        </div>
        {holdLive && (
          <div className="gd-hold-track">
            <span style={{ width: (holdPct * 100) + '%' }} />
          </div>
        )}
      </div>

      {/* ── Hold expired modal (the 10 minutes after Pay ended) ──
          PAY-010: not over the UPI panel — a guest who already paid by UPI must still be able to tap "I have paid". */}
      {holdExpired && !upiCheckout && (
        <div ref={expiredDialogRef} className="gd-modal-shade" role="dialog" aria-modal="true" aria-labelledby="gd-expired-title">
          <div className="gd-modal">
            <div className="gd-modal-icon"><IconClock size={22}/></div>
            <h3 id="gd-expired-title">{t('checkout.holdMinutesOver', { minutes: CHECKOUT_HOLD_MINUTES })}</h3>
            <p>
              {t('checkout.holdExpiredBody')}
            </p>
            <button type="button" className="gd-modal-cta" onClick={handleRestartHold} data-testid="hold-expired-check-again">
              {t('checkout.checkDatesAgain')}
            </button>
          </div>
        </div>
      )}

      {/* ── Main layout (two-col desktop, single-col mobile) — GUEST-187: div (App.tsx already provides the single top-level <main>) ── */}
      <div className="gd-layout">
        {/* ── Left: form column ── */}
        <div className="gd-main">
          {/* Breadcrumb (desktop only) */}
          <div className="gd-breadcrumb">
            <Link to={propertySlug && unitSlug ? `/homes/${propertySlug}/${unitSlug}` : '/'} className="gd-breadcrumb-link">{propertyName}</Link>
            {distinctUnitName && (
              <>
                <span className="gd-breadcrumb-sep">›</span>
                <Link to={propertySlug && unitSlug ? `/homes/${propertySlug}/${unitSlug}` : '/'} className="gd-breadcrumb-link">{distinctUnitName}</Link>
              </>
            )}
            <span className="gd-breadcrumb-sep">›</span>
            <span className="gd-breadcrumb-current">{t(messageHost ? 'checkout.confirmYourDetails' : 'checkout.confirmAndPay')}</span>
          </div>

          <h1 className="gd-page-title">{t('checkout.almostThere')}</h1>
          {!messageHost && (
            <p className="gd-page-sub">
              {whatsappOptIn ? t('checkout.twoQuickMinutesWithWhatsapp') : t('checkout.twoQuickMinutes')}
            </p>
          )}
          <CheckoutVoiceEntry />

          {/* Stay recap card */}
          <div className="gd-recap" data-testid="booking-recap">
            <div className="gd-recap-thumb">
              {checkoutCoverPhotoUrl ? (
                <img
                  src={checkoutCoverPhotoUrl}
                  alt={propertyName || brandName}
                  className="gd-recap-thumb-img"
                  data-testid="checkout-recap-cover-photo"
                  onError={() => setCoverPhotoFailed(true)}
                />
              ) : (
                <div className="gd-recap-thumb-id">{brandInitial}</div>
              )}
            </div>
            <div className="gd-recap-body">
              <h4 className="gd-recap-name">
                {propertyName}{distinctUnitName ? ` · ${distinctUnitName}` : ''}
              </h4>
              <div className="gd-recap-dates">{checkInDisplay} → {checkOutDisplay} · {nights > 0 ? `${nights} ${nights === 1 ? 'night' : 'nights'}` : ''}</div>
              <div className="gd-recap-guests">
                <span>
                  {(booking.guests ?? 1) === 1
                    ? `${booking.guests ?? 1} ${t('bookingWidget.guest')}`
                    : `${booking.guests ?? 1} ${t('bookingWidget.guestsLower')}`}
                </span>
                {infantsLine && <span data-testid="gd-infants-line">{infantsLine}</span>}
                {adultsChildrenLimitLabel && (
                  <span data-testid="gd-adults-children-limit">{adultsChildrenLimitLabel}</span>
                )}
                <span style={{ color: '#d6c2a8' }}>·</span>
                {propertySlug && unitSlug && (
                  <Link to={`/homes/${propertySlug}/${unitSlug}`} className="gd-recap-edit-link">
                    <IconEdit size={10}/>&nbsp;{t('checkout.editAction')}
                  </Link>
                )}
              </div>
            </div>
          </div>

          {/* GUEST-023: Branded Book Direct Perks (hidden when guest pays on atlastays.com, GUEST-211) */}
          {/* Proposals P16/P29: on phones the card follows the form. */}
          {!paidOnAtlastays && !isPhone && <BookDirectPerks className="my-4" />}

          {/* Guest form */}
          <form onSubmit={handleSubmit} noValidate id="gd-details-form">
            {/* Who's coming */}
            <div className="gd-fset" style={{ marginTop: 0 }}>
              <div className="gd-fset-head" style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <h3>{t('checkout.whosComing')}</h3>
                  <small>{t('checkout.policeRecordsHint')} · <span aria-hidden="true" style={{ color: 'var(--gd-accent-text)' }}>*</span> {t('checkout.requiredLabel')}</small>
                </div>
                {isPrefilledFromSaved && (
                  <button
                    type="button"
                    onClick={handleClearPrefilledGuestDetails}
                    data-testid="clear-prefilled-guest-details"
                    className="gd-pill"
                    style={{ cursor: 'pointer', border: '1px solid var(--gd-border, #e5d5c5)', background: 'transparent', fontSize: 12, padding: '2px 8px' }}
                  >
                    {prefilledFromServerProfile ? 'Filled from your saved profile · Clear' : 'Saved details pre-filled · Clear'}
                  </button>
                )}
              </div>

              {savedVerifiedIdSummary && (
                <div
                  className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs text-emerald-900"
                  data-testid="saved-verified-id-banner"
                >
                  {t('checkout.verifiedIdOnFileLabel')} <strong>{savedVerifiedIdSummary.govtIdType}</strong> {t('checkout.endingInLabel')} <strong>{savedVerifiedIdSummary.maskedLast4}</strong> {t('checkout.readyToReuseOnlineCheckIn')}
                </div>
              )}

              <div className="gd-field">
                <label className="gd-field-label" htmlFor="gd-name">
                  <span>{t('checkout.fullName')} <span aria-hidden="true" style={{ color: 'var(--gd-accent-text)', marginLeft: 4 }}>*</span></span>
                </label>
                <input
                  id="gd-name"
                  type="text"
                  autoComplete="name"
                  aria-required="true"
                  aria-invalid={formErrors.name ? true : undefined}
                  aria-describedby={formErrors.name ? 'gd-name-error' : undefined}
                  className={`gd-input${formErrors.name ? ' gd-input--error' : ''}`}
                  placeholder={t('checkout.namePlaceholder')}
                  value={formData.name}
                  onChange={(e) => { setFormData((p) => ({ ...p, name: e.target.value })); setFormErrors((p) => ({ ...p, name: '' })); }}
                  onFocus={scrollFieldIntoView}
                  data-testid="guest-booking-name"
                />
                {formErrors.name && <div id="gd-name-error" className="gd-input-help error" role="alert">{formErrors.name}</div>}
              </div>

              <div className="gd-field">
                <label className="gd-field-label" htmlFor="gd-email">
                  <span>{t('checkout.email')} <span aria-hidden="true" style={{ color: 'var(--gd-accent-text)', marginLeft: 4 }}>*</span></span>
                </label>
                <input
                  id="gd-email"
                  type="email"
                  autoComplete="email"
                  aria-required="true"
                  aria-invalid={formErrors.email ? true : undefined}
                  aria-describedby={formErrors.email ? 'gd-email-help gd-email-error' : 'gd-email-help'}
                  className={`gd-input${formErrors.email ? ' gd-input--error' : ''}`}
                  placeholder={t('yourBooking.directPassEmailPlaceholder')}
                  value={formData.email}
                  onChange={(e) => { setFormData((p) => ({ ...p, email: e.target.value })); setFormErrors((p) => ({ ...p, email: '' })); }}
                  onFocus={scrollFieldIntoView}
                  onBlur={() => {
                    if (emailIntentTimerRef.current) clearTimeout(emailIntentTimerRef.current);
                    emailIntentTimerRef.current = setTimeout(() => {
                      emailIntentTimerRef.current = null;
                      fireBookingIntentCapture();
                    }, 200);
                  }}
                  data-testid="guest-booking-email"
                />
                <div id="gd-email-help" className="gd-input-help">{t('checkout.emailConfirmationHint')}</div>
                {formErrors.email && <div id="gd-email-error" className="gd-input-help error" role="alert">{formErrors.email}</div>}
              </div>

              <div className="gd-field">
                <label className="gd-field-label" htmlFor="gd-phone">
                  <span>{t('checkout.phone')} <span aria-hidden="true" style={{ color: 'var(--gd-accent-text)', marginLeft: 4 }}>*</span></span>
                </label>
                <div className={`gd-row${formErrors.phone ? ' gd-input--error-wrap' : ''}`}>
                  <div className="gd-dial">
                    <select
                      aria-label={t('r5.guestDetails.countryCallingCode')}
                      value={phoneDialCode}
                      onChange={(e) => {
                        setPhoneDialCode(e.target.value);
                        const dial = getGuestDialOption(e.target.value);
                        setFormData((p) => ({ ...p, phone: clampNationalDigits(p.phone, dial.maxDigits) }));
                      }}
                      data-testid="guest-booking-phone-dial"
                    >
                      {GUEST_DIAL_OPTIONS.map((o) => (
                        <option key={o.code} value={o.code}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                  <input
                    id="gd-phone"
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    aria-required="true"
                    aria-invalid={formErrors.phone ? true : undefined}
                    aria-describedby={formErrors.phone ? 'gd-phone-help gd-phone-error' : 'gd-phone-help'}
                    className="gd-input"
                    placeholder={getGuestDialOption(phoneDialCode).placeholder}
                    maxLength={getGuestDialOption(phoneDialCode).maxDigits}
                    value={formData.phone}
                    onChange={(e) => {
                      setFormErrors((p) => ({ ...p, phone: '' }));
                      const dial = getGuestDialOption(phoneDialCode);
                      setFormData((p) => ({
                        ...p,
                        phone: clampNationalDigits(e.target.value, dial.maxDigits),
                      }));
                    }}
                    onFocus={scrollFieldIntoView}
                    data-testid="guest-booking-phone"
                  />
                </div>
                <div id="gd-phone-help" className="gd-input-help">
                  {whatsappOptIn
                    ? 'Used for booking updates and check-in details when WhatsApp messaging is enabled'
                    : 'Used for booking updates and check-in details'}
                </div>
                {formErrors.phone && <div id="gd-phone-error" className="gd-input-help error" role="alert">{formErrors.phone}</div>}
              </div>

              <div className="gd-field">
                <label className="gd-field-label" htmlFor="gd-nationality">
                  <span>{t('checkout.nationality')} <span aria-hidden="true" style={{ color: 'var(--gd-accent-text)', marginLeft: 4 }}>*</span></span>
                </label>
                <div className="gd-dial">
                  <select
                    id="gd-nationality"
                    aria-label={t('checkout.nationality')}
                    aria-required="true"
                    value={formData.nationality}
                    onChange={(e) => setFormData((p) => ({ ...p, nationality: e.target.value }))}
                    data-testid="guest-booking-nationality"
                  >
                    {['India','Australia','Bangladesh','Bhutan','Canada','China','France','Germany',
                      'Indonesia','Japan','Malaysia','Maldives','Nepal','Pakistan','Philippines',
                      'Russia','Singapore','South Korea','Sri Lanka','Thailand','UAE','UK','USA','Vietnam','Other'
                    ].map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                </div>
                <div className="gd-input-help" style={{ color: 'var(--gd-faint)', fontSize: 11.5 }}>{t('checkout.requiredForPoliceRecords')}</div>
              </div>
            </div>

            {customCheckoutFields.length > 0 && (
              <CustomCheckoutFieldsSection
                fields={customCheckoutFields}
                values={customFieldValues}
                errors={customFieldErrors}
                disabled={isSubmitting}
                idPrefix="gd-custom-field"
                onChange={handleCustomFieldChange}
              />
            )}

            {/* Optional disclosures */}
            <div className="gd-fset">
              <div className="gd-fset-head">
                <h3>{t('checkout.makeItYours')}</h3>
                <small>{t('checkout.allOptional')}</small>
              </div>

              <div className="gd-disclosures">
                {isMultiRoomCheckout ? (
                  <p
                    className="gd-input-help"
                    data-testid="gd-multi-room-codes-note"
                    style={{
                      marginBottom: 12,
                      padding: '10px 12px',
                      borderRadius: 10,
                      background: 'var(--gd-surface-muted, #f8fafc)',
                      border: '1px solid var(--gd-border, #e2e8f0)',
                      color: 'var(--gd-muted, #475569)',
                    }}
                  >
                    {t('checkout.multiRoomCodesNote')}
                  </p>
                ) : (
                  <>
                {/* Promo code */}
                <div className={`gd-disclosure${promoOpen ? ' open' : ''}`}>
                  <button
                    type="button"
                    className="gd-disclosure-trigger"
                    aria-expanded={promoOpen}
                    aria-controls="gd-promo-panel"
                    onClick={() => setPromoOpen((v) => !v)}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ color: 'var(--gd-accent-text)' }}><IconTag size={14}/></span>
                      {t('checkout.promoCode')}
                      {promoStackingBlocked && (
                        <span className="gd-pill" data-testid="checkout-promo-ineligible-pill">
                          {t('ratePlans.promoIneligibleBadge')}
                        </span>
                      )}
                      {!promoStackingBlocked && promoValidating && (
                        <span className="gd-pill">{t('checkout.checkingCode')}</span>
                      )}
                      {!promoStackingBlocked && !promoValidating && (serverPromoLocked || linkPromoActive) && promoDiscountAmount > 0 && (
                        <span className="gd-pill">−{displayPrice(promoDiscountAmount)}</span>
                      )}
                      {!promoStackingBlocked && !promoValidating && !serverPromoLocked && !linkPromoActive && appliedPromoCode && promoDiscountAmount > 0 && (
                        <span className="gd-pill">{t('checkout.pendingConfirmation')}</span>
                      )}
                    </span>
                    <span className="gd-disc-side">
                      {!appliedPromoCode && !promoStackingBlocked && <span>{t('checkout.gotACode')}</span>}
                      <IconChevronDown size={16}/>
                    </span>
                  </button>
                  <div id="gd-promo-panel" className="gd-disclosure-panel gd-disclosure-panel-pad-top" data-testid="gd-promo-panel">
                    {promoStackingBlocked && promoStackingIneligibleReason && (
                      <div
                        data-testid="checkout-promo-ineligible-reason"
                        role="status"
                        className="gd-input-help"
                        style={{
                          marginBottom: 8,
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: '#fffbeb',
                          border: '1px solid #fde68a',
                          color: '#92400e',
                        }}
                      >
                        {promoStackingIneligibleReason}
                      </div>
                    )}
                    <div className="gd-inline-input">
                      <input
                        id="gd-promo-input"
                        type="text"
                        aria-label={t('checkout.promoCode')}
                        aria-describedby={!promoValidating && promoMessage ? 'gd-promo-message' : undefined}
                        aria-invalid={!promoValidating && promoMessage && !appliedPromoCode ? true : undefined}
                        placeholder={t('checkout.enterCode')}
                        value={promoCode}
                        disabled={promoStackingBlocked}
                        onChange={(e) => {
                          setPromoCode(normalizePromoCodeInput(e.target.value));
                          setPromoMessage(null);
                          setAppliedPromoCode(null);
                          setPromoDiscountAmount(0);
                          setLinkQuote(null);
                        }}
                        onBlur={() => void handlePromoBlur()}
                        data-testid="guest-booking-promo"
                      />
                      <button type="button" onClick={() => void handlePromoBlur()} disabled={promoValidating || promoStackingBlocked}>
                        {appliedPromoCode ? t('checkout.applied') : t('checkout.applyPromo')}
                      </button>
                    </div>
                    {/* TASK-102118: celebratory green savings chip. Displays the
                        already-computed discount figure (promoDiscountAmount) —
                        never recomputed here. Remove reuses the existing
                        coupon-clear path (handlePromoRemove). */}
                    {!promoValidating && appliedPromoCode && promoDiscountAmount > 0 && (
                      <div data-testid="promo-savings-chip" role="status" className="gd-promo-chip">
                        <span>{t('checkout.promoAppliedSaved', { code: appliedPromoCode, amount: displayPrice(promoDiscountAmount) })}</span>
                        <button
                          type="button"
                          onClick={handlePromoRemove}
                          aria-label={t('r5.guestDetails.removePromoCode', { code: appliedPromoCode })}
                          data-testid="promo-savings-remove"
                          className="gd-promo-chip-x"
                        >
                          ×
                        </button>
                      </div>
                    )}
                    {promoValidating && <div className="gd-input-help">{t('checkout.checkingCode')}</div>}
                    {!promoValidating && promoMessage && (
                      <div id="gd-promo-message" className={`gd-input-help${appliedPromoCode ? ' success' : ' error'}`} role={appliedPromoCode ? undefined : 'alert'}>
                        {promoMessage}
                      </div>
                    )}
                    {!promoValidating && !promoMessage && promoCode && (
                      <div className="gd-input-help">{t('checkout.codesCaseInsensitive')}</div>
                    )}
                  </div>
                </div>

                {/* BNB-115: Gift certificate */}
                {!messageHost && (
                  <div className={`gd-disclosure${giftCertOpen ? ' open' : ''}`} data-testid="gd-gift-cert-disclosure">
                    <button
                      type="button"
                      className="gd-disclosure-trigger"
                      aria-expanded={giftCertOpen}
                      aria-controls="gd-gift-cert-panel"
                      data-testid="gd-gift-cert-trigger"
                      onClick={() => setGiftCertOpen((v) => !v)}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ color: 'var(--gd-accent-text)' }}><IconGift size={14}/></span>
                        {t('checkout.applyGiftCertificate')}
                        {giftCertValidating && (
                          <span className="gd-pill">{t('selfCheckout.checking')}</span>
                        )}
                        {!giftCertValidating && appliedGiftCert && giftCertAppliedAmount > 0 && (
                          <span className="gd-pill">−{displayPrice(giftCertAppliedAmount)}</span>
                        )}
                      </span>
                      <span className="gd-disc-side">
                        {!appliedGiftCert && <span>{t('checkout.haveAVoucher')}</span>}
                        <IconChevronDown size={16}/>
                      </span>
                    </button>
                    <div id="gd-gift-cert-panel" className="gd-disclosure-panel gd-disclosure-panel-pad-top" data-testid="gd-gift-cert-panel">
                      <div className="gd-inline-input">
                        <input
                          id="gd-gift-cert-input"
                          type="text"
                          aria-label={t('r5.guestDetails.giftCertificateCode')}
                          aria-describedby={!giftCertValidating && giftCertMessage ? 'gd-gift-cert-message' : undefined}
                          aria-invalid={!giftCertValidating && giftCertMessageIsError ? true : undefined}
                          placeholder={t('checkout.enterGiftCertPlaceholder')}
                          value={giftCertCode}
                          onChange={(e) => {
                            setGiftCertCode(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 40));
                            setGiftCertMessage(null);
                            setGiftCertMessageIsError(false);
                            setAppliedGiftCert(null);
                          }}
                          data-testid="guest-booking-gift-cert"
                        />
                        <button
                          type="button"
                          onClick={() => void handleGiftCertPreview()}
                          disabled={giftCertValidating || !giftCertCode.trim()}
                          data-testid="guest-booking-gift-cert-apply"
                        >
                          {appliedGiftCert ? 'Applied' : 'Apply'}
                        </button>
                      </div>
                      {!giftCertValidating && appliedGiftCert && giftCertAppliedAmount > 0 && (
                        <div data-testid="gift-cert-savings-chip" role="status" className="gd-promo-chip">
                          <span>{t('checkout.giftCertAppliedCredit', { code: appliedGiftCert.code, amount: displayPrice(giftCertAppliedAmount) })}</span>
                          <button
                            type="button"
                            onClick={handleGiftCertRemove}
                            aria-label={t('r5.guestDetails.removeGiftCertificate', { code: appliedGiftCert.code })}
                            data-testid="gift-cert-remove"
                            className="gd-promo-chip-x"
                          >
                            ×
                          </button>
                        </div>
                      )}
                      {giftCertValidating && <div className="gd-input-help">{t('checkout.checkingGiftCert')}</div>}
                      {!giftCertValidating && giftCertMessage && (
                        <div
                          id="gd-gift-cert-message"
                          className={`gd-input-help${giftCertMessageIsError ? ' error' : ' success'}`}
                          role={giftCertMessageIsError ? 'alert' : 'status'}
                          data-testid="gift-cert-message"
                        >
                          {giftCertMessage}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Referral code */}
                <div className={`gd-disclosure${referralOpen ? ' open' : ''}`}>
                  <button
                    type="button"
                    className="gd-disclosure-trigger"
                    aria-expanded={referralOpen}
                    aria-controls="gd-referral-panel"
                    onClick={() => setReferralOpen((v) => !v)}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ color: 'var(--gd-accent-text)' }}><IconGift size={14}/></span>
                      {t('checkout.referralCode')}
                      {appliedReferralCode && referralDiscountAmount > 0 && (
                        <span className="gd-pill">{t('checkout.amountApplied', { amount: displayPrice(referralDiscountAmount) })}</span>
                      )}
                    </span>
                    <span className="gd-disc-side">
                      {!appliedReferralCode && <span>{t('checkout.friendSentYouOne')}</span>}
                      <IconChevronDown size={16}/>
                    </span>
                  </button>
                  <div id="gd-referral-panel" className="gd-disclosure-panel gd-disclosure-panel-pad-top" data-testid="gd-referral-panel">
                    <div className="gd-inline-input">
                      <input
                        id="gd-referral-input"
                        type="text"
                        aria-label={t('r5.guestDetails.referralCode')}
                        aria-describedby={!referralValidating && referralMessage ? 'gd-referral-message' : undefined}
                        aria-invalid={!referralValidating && referralMessage && referralMessage.includes('must be') ? true : undefined}
                        placeholder={t('checkout.enterReferralPlaceholder')}
                        value={referralCode}
                        onChange={(e) => {
                          const next = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 32);
                          setReferralCode(next);
                          setReferralMessage(null);
                          setAppliedReferralCode(null);
                          setReferralDiscountAmount(0);
                          if (next) { try { localStorage.setItem('atlas_guest_referral_code', next); } catch { /* ignore */ } }
                        }}
                        onBlur={handleReferralBlur}
                        data-testid="guest-booking-referral"
                      />
                      <button type="button" onClick={handleReferralBlur} disabled={referralValidating}>
                        {referralDiscountAmount > 0 ? 'Applied' : 'Apply'}
                      </button>
                    </div>
                    {referralValidating && <div className="gd-input-help">{t('checkout.validating')}</div>}
                    {!referralValidating && referralMessage && (
                      <div
                        id="gd-referral-message"
                        className={`gd-input-help${referralMessage.includes('must be') ? ' error' : ''}`}
                        role={referralMessage.includes('must be') ? 'alert' : undefined}
                      >
                        {referralMessage}
                      </div>
                    )}
                  </div>
                </div>
                  </>
                )}

                {/* MRP-041: Included package extras */}
                {booking.holdPackage && booking.holdPackage.items?.length > 0 && (
                  <div
                    className="gd-card"
                    data-testid="gd-included-package"
                    style={{ marginBottom: 14, padding: '12px 16px' }}
                  >
                    <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--gd-faint, #64748b)' }}>
                      {t('confirmation.includedInStay')}
                    </div>
                    <div style={{ fontSize: 14, fontWeight: 600, marginTop: 2 }}>{booking.holdPackage.title}</div>
                    <ul style={{ margin: '6px 0 0 18px', padding: 0, fontSize: 13 }}>
                      {booking.holdPackage.items.map((item, idx) => (
                        <li key={idx}>
                          {item.quantity > 1 ? `${item.quantity}× ` : ''}{item.label}
                          {formatPackageItemBasis(item.basis)}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {/* Add-ons (only if available) */}
                {visibleAddOns.length > 0 && (
                  <div className={`gd-disclosure${addOnsOpen ? ' open' : ''}`}>
                    <button
                      type="button"
                      className="gd-disclosure-trigger"
                      aria-expanded={addOnsOpen}
                      aria-controls="gd-addons-panel"
                      onClick={() => setAddOnsOpen((v) => !v)}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ color: 'var(--gd-accent-text)' }}><IconSparkles size={14}/></span>
                        {t('checkout.addOnServices')}
                        {addOnsTotal > 0 && (
                          <span className="gd-pill">+{displayPrice(addOnsTotal)}</span>
                        )}
                      </span>
                      <span className="gd-disc-side">
                        <span>{t('checkout.countAvailable', { count: visibleAddOns.length })}</span>
                        <IconChevronDown size={16}/>
                      </span>
                    </button>
                    <div id="gd-addons-panel" className="gd-disclosure-panel gd-disclosure-panel-pad-top">
                      {visibleAddOns.map((ao) => {
                        const qty = selectedAddOns[ao.addOnServiceId] ?? 0;
                        const lineTotal = addOnLineTotal(ao, qty || 1, nights, stayGuestCount);
                        return (
                          <div key={ao.addOnServiceId} className="gd-addon">
                            <div>
                              <div className="gd-addon-name">{ao.name}</div>
                              {ao.description && <div className="gd-addon-desc">{ao.description}</div>}
                              <div className="gd-addon-desc">
                                {displayPrice(ao.price)} {addOnPriceHint(ao.priceType, nights, stayGuestCount)}
                              </div>
                              {ao.maxQuantity != null && ao.maxQuantity < ADD_ON_MAX_QTY && (
                                <div className="gd-addon-desc" data-testid={`addon-left-${ao.addOnServiceId}`}>
                                  {ao.maxQuantity > 0
                                    ? t('guestCounts.addOnLeftForDates', { count: ao.maxQuantity })
                                    : t('guestCounts.addOnNoneForDates')}
                                </div>
                              )}
                            </div>
                            <div className="gd-addon-price" style={{ textAlign: 'right' }}>
                              {qty > 0 ? displayPrice(lineTotal) : displayPrice(ao.price)}
                              <div className="gd-addon-qty">
                                <button
                                  type="button"
                                  className="gd-addon-qty-btn"
                                  aria-label={t('sweep.decrease', { name: ao.name })}
                                  disabled={qty <= 0}
                                  onClick={() => setSelectedAddOns((p) => ({
                                    ...p,
                                    [ao.addOnServiceId]: Math.max(0, (p[ao.addOnServiceId] ?? 0) - 1),
                                  }))}
                                >
                                  −
                                </button>
                                <span className="gd-addon-qty-val" aria-live="polite">{qty}</span>
                                <button
                                  type="button"
                                  className="gd-addon-qty-btn"
                                  aria-label={t('sweep.increase', { name: ao.name })}
                                  disabled={qty >= addOnMaxQty(ao)}
                                  onClick={() => setSelectedAddOns((p) => ({
                                    ...p,
                                    [ao.addOnServiceId]: Math.min(addOnMaxQty(ao), (p[ao.addOnServiceId] ?? 0) + 1),
                                  }))}
                                >
                                  +
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* NEW-GCP-117: Baby cot availability & request checkbox */}
                {showCotSection && (
                  <div
                    className="gd-card"
                    style={{ padding: '12px 14px', marginBottom: 14 }}
                    data-testid="gd-cot-section"
                  >
                    <p
                      data-testid="gd-cot-availability"
                      style={{
                        margin: 0,
                        fontSize: 13,
                        fontWeight: 600,
                        color: cotSoldOut ? 'var(--support-error, #b91c1c)' : 'var(--gd-ink)',
                      }}
                    >
                      {cotSoldOut
                        ? t('guestCounts.cotNoneFreeForDates')
                        : effectiveCotFeeInr != null && effectiveCotFeeInr > 0
                          ? t('guestCounts.cotAvailableWithFee', { fee: displayPrice(effectiveCotFeeInr) })
                          : t('guestCounts.cotAvailableFree')}
                    </p>
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                        marginTop: 8,
                        minHeight: 44,
                        fontSize: 13,
                        cursor: cotSoldOut ? 'not-allowed' : 'pointer',
                        opacity: cotSoldOut ? 0.6 : 1,
                      }}
                    >
                      <input
                        type="checkbox"
                        data-testid="gd-cot-request-checkbox"
                        disabled={cotSoldOut}
                        checked={!cotSoldOut && cotRequested}
                        onChange={(e) => {
                          const next = e.target.checked;
                          setCotRequested(next);
                          updateBooking({ cotRequested: next });
                        }}
                      />
                      <span>{t('guestCounts.requestBabyCot')}</span>
                    </label>
                  </div>
                )}

                {/* GUEST-090: Quick stay-preference chips */}
                <div style={{ marginBottom: 14 }}>
                  <StayPreferenceChips
                    selected={stayPreferenceTags}
                    onChange={setStayPreferenceTags}
                    testIdPrefix="gd-stay-pref"
                  />
                </div>

                {/* Notes */}
                <div className={`gd-disclosure${notesOpen ? ' open' : ''}`}>
                  <button
                    type="button"
                    className="gd-disclosure-trigger"
                    aria-expanded={notesOpen}
                    aria-controls="gd-notes-panel"
                    onClick={() => setNotesOpen((v) => !v)}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ color: 'var(--gd-accent-text)' }}><IconNote size={14}/></span>
                      {t('checkout.notesOrSpecialRequests')}
                    </span>
                    <span className="gd-disc-side">
                      <span>{t('checkout.anythingWeShouldKnow')}</span>
                      <IconChevronDown size={16}/>
                    </span>
                  </button>
                  <div id="gd-notes-panel" className="gd-disclosure-panel gd-disclosure-panel-pad-top" data-testid="gd-notes-panel">
                    <textarea
                      className="gd-input"
                      rows={3}
                      maxLength={500}
                      placeholder={t('checkout.notesPlaceholder')}
                      value={formData.notes}
                      onChange={(e) => setFormData((p) => ({ ...p, notes: e.target.value }))}
                      style={{ resize: 'vertical' }}
                      data-testid="guest-booking-notes"
                    />
                    <div className="gd-input-help">{t('checkout.maxCharsHint')}</div>
                  </div>
                </div>
              </div>
            </div>

            {/* GUEST-085: "I'm booking for someone else" staying-guest fields */}
            <StayingGuestFields
              enabled={bookingForSomeoneElse}
              onToggle={(next) => {
                setBookingForSomeoneElse(next);
                if (!next) setStayingGuestErrors({});
              }}
              name={stayingGuestName}
              onNameChange={(val) => {
                setStayingGuestName(val);
                if (stayingGuestErrors.nameError) setStayingGuestErrors((p) => ({ ...p, nameError: undefined }));
              }}
              phone={stayingGuestPhone}
              onPhoneChange={(val) => {
                setStayingGuestPhone(val);
                if (stayingGuestErrors.phoneError) setStayingGuestErrors((p) => ({ ...p, phoneError: undefined }));
              }}
              email={stayingGuestEmail}
              onEmailChange={(val) => {
                setStayingGuestEmail(val);
                if (stayingGuestErrors.emailError) setStayingGuestErrors((p) => ({ ...p, emailError: undefined }));
              }}
              nameError={stayingGuestErrors.nameError}
              phoneError={stayingGuestErrors.phoneError}
              emailError={stayingGuestErrors.emailError}
            />

            {/* GUEST-084 / TASK-10300080: Optional B2B GST invoice company name & GSTIN (GST-registered hosts only) */}
            {canIssueGstInvoice && (
              <CompanyGstFields
                enabled={gstInvoiceEnabled}
                onToggle={(next) => {
                  setGstInvoiceEnabled(next);
                  if (!next) {
                    setCompanyNameError(undefined);
                    setGstinError(undefined);
                  }
                }}
                companyName={companyName}
                onCompanyNameChange={(val) => {
                  setCompanyName(val);
                  if (companyNameError) setCompanyNameError(undefined);
                }}
                guestGstin={guestGstin}
                onGuestGstinChange={(val) => {
                  setGuestGstin(val);
                  if (gstinError) setGstinError(undefined);
                }}
                companyNameError={companyNameError}
                gstinError={gstinError}
              />
            )}

            {/* GUEST-179: Optional Indian 6-digit PIN auto-fill for billing city & canonical state */}
            <div className="mb-4">
              <IndianPinAddressFields
                pinCode={billingPinCode}
                city={billingCity}
                state={billingState}
                onPinCodeChange={setBillingPinCode}
                onCityChange={setBillingCity}
                onStateChange={setBillingState}
                idPrefix="gd-billing"
                testIdPrefix="checkout-address"
              />
            </div>

            {/* GUEST-024: Visual cancellation policy milestone timeline */}
            <div className="mb-6">
              <CancellationMilestoneTimeline
                checkInDate={booking.checkIn}
                cancellationTier={booking.holdCancellationTier}
                windowHoursOverride={booking.holdCancellationWindowHours}
                graceHours={booking.holdGraceHours}
                refundFreeUntilUtc={booking.holdRefundFreeUntilUtc}
                cancellationTiers={booking.holdCancellationTiers}
              />
            </div>

            {/* GUEST-025: Clear security deposit terms breakdown */}
            <div
              className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3 mb-6 shadow-xs"
              data-testid="security-deposit-terms"
            >
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600 shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-text-primary">{t('checkout.depositPolicyTermsHeading')}</h3>
              </div>
              <p className="text-xs text-text-secondary">
                {t('checkout.depositPolicyIntro')}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border-subtle text-xs">
                <div className="bg-bg-muted p-3 rounded-xl border border-border-subtle">
                  <span className="font-semibold text-text-primary block mb-0.5">{t('checkout.deposit100RefundableTitle')}</span>
                  <span className="text-text-secondary">{t('checkout.deposit100RefundableBody')}</span>
                </div>
                <div className="bg-bg-muted p-3 rounded-xl border border-border-subtle">
                  <span className="font-semibold text-text-primary block mb-0.5">{t('checkout.depositPaymentMethodTitle')}</span>
                  <span className="text-text-secondary">{t('checkout.depositPaymentMethodBody')}</span>
                </div>
                <div className="bg-bg-muted p-3 rounded-xl border border-border-subtle">
                  <span className="font-semibold text-text-primary block mb-0.5">{t('checkout.depositReturnTimeframeTitle')}</span>
                  <span className="text-text-secondary">{t('checkout.depositReturnTimeframeBody')}</span>
                </div>
              </div>
            </div>

            {/* HSL-011: women-only / men-only dorm - REQUIRED rule tick before Pay. Renders nothing for any other listing. */}
            <div ref={dormAckRowRef}>
              <DormGenderAcknowledgement
                policy={effectiveDormGenderPolicy}
                accepted={dormAckAccepted}
                onChange={(next) => { setDormAckAccepted(next); if (next) setDormAckError(''); }}
                error={dormAckError}
              />
            </div>

            {/* HSL-034: age-restricted dorm (e.g. 18+ only) - REQUIRED age confirmation & optional DOB check before Pay. */}
            <div ref={dormAgeAckRowRef}>
              <DormAgeAcknowledgement
                dormMinAge={effectiveDormMinAge}
                accepted={dormAgeAckAccepted}
                onChange={(next) => { setDormAgeAckAccepted(next); if (next) setDormAgeAckError(''); }}
                youngestDob={dormYoungestDob}
                onYoungestDobChange={(dob) => {
                  setDormYoungestDob(dob);
                  const age = dob ? ageYearsFromDob(dob) : null;
                  if (age != null && effectiveDormMinAge != null && age < effectiveDormMinAge) {
                    setDormAgeAckAccepted(false);
                  }
                }}
                privateRoomsHref={propertySlug ? `/homes/${propertySlug}` : '/search'}
                error={dormAgeAckError}
              />
            </div>

            {/* CLU-132: Villa minimum primary-guest age & party-size suitability confirmation */}
            {((checkoutInfo as unknown as { minimumPrimaryGuestAge?: number | null })?.minimumPrimaryGuestAge ||
              (checkoutInfo as unknown as { requirePartySizeConfirmation?: boolean })?.requirePartySizeConfirmation) && (
              <div
                data-testid="clu132-party-rules-section"
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: 10,
                  padding: 12,
                  marginBottom: 12,
                  background: '#f8fafc',
                }}
              >
                {(checkoutInfo as unknown as { minimumPrimaryGuestAge?: number | null })?.minimumPrimaryGuestAge && (
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 13, marginBottom: 8 }}>
                    <span>
                      {t('checkout.primaryGuestAgeMin', { minAge: (checkoutInfo as unknown as { minimumPrimaryGuestAge?: number }).minimumPrimaryGuestAge ?? '' })}
                    </span>
                    <input
                      type="number"
                      min={18}
                      max={120}
                      value={primaryGuestAgeInput}
                      onChange={(e) => setPrimaryGuestAgeInput(e.target.value)}
                      data-testid="primary-guest-age-input"
                      style={{ padding: '6px 8px', borderRadius: 6, border: '1px solid #94a3b8', maxWidth: 140, fontSize: 16 }}
                    />
                  </label>
                )}
                {(checkoutInfo as unknown as { requirePartySizeConfirmation?: boolean })?.requirePartySizeConfirmation && (
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 13, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={partySizeConfirmed}
                      onChange={(e) => setPartySizeConfirmed(e.target.checked)}
                      data-testid="party-size-confirm-checkbox"
                      style={{ width: 22, height: 22, flexShrink: 0 }}
                    />
                    <span>{t('checkout.partySizeSuitabilityConfirm')}</span>
                  </label>
                )}
              </div>
            )}

            {/* FOUNDER RULED 2026-10-19: the host's own house rules, with a REQUIRED "I accept" tick before Pay.
                Renders nothing when the host wrote no rules (a listing with no rules never blocks a booking). */}
            <div ref={houseRulesRowRef}>
              <HouseRulesAcceptance
                info={checkoutInfo}
                accepted={houseRulesAccepted}
                onChange={(next) => { setHouseRulesAccepted(next); if (next) setHouseRulesError(''); }}
                error={houseRulesError}
                variant="details"
              />
            </div>

            {/* TASK-10299273: Pet policy & per-stay pet fee toggle on direct website bookings */}
            {petsAllowedOnListing && (
              <div
                className="gd-pet-policy-section"
                data-testid="checkout-pet-policy-section"
                style={{
                  marginBottom: '1rem',
                  padding: '0.875rem 1rem',
                  borderRadius: '0.75rem',
                  border: '1px solid var(--gd-line-strong, #e2e8f0)',
                  background: 'var(--gd-surface-muted, #f8fafc)',
                }}
              >
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.75rem',
                    minHeight: 44,
                    cursor: 'pointer',
                  }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.9rem', fontWeight: 500 }}>
                    <input
                      type="checkbox"
                      checked={bringingPet}
                      onChange={(e) => {
                        const next = e.target.checked;
                        setBringingPet(next);
                        updateBooking({ pets: next ? 1 : 0 });
                      }}
                      data-testid="checkout-bringing-pet-checkbox"
                      style={{ width: 22, height: 22, flexShrink: 0 }}
                    />
                    {t('checkout.bringingAPet')}
                  </span>
                  <span style={{ fontSize: '0.85rem', color: 'var(--gd-ink-soft, #475569)' }} data-testid="checkout-pet-fee-label">
                    {configuredPetFeePerStay > 0
                      ? `+${displayPrice(configuredPetFeePerStay)} pet fee per stay`
                      : 'Pets stay free'}
                  </span>
                </label>
              </div>
            )}

            {/* PAY-006 / TASK-1039977: Refundable security deposit disclosure banner & consent */}
            {depositRequired && (
              <div
                ref={depositRowRef}
                className="gd-deposit-section"
                data-testid="security-deposit-banner"
                style={{
                  marginBottom: '1rem',
                  padding: '1rem',
                  borderRadius: '0.75rem',
                  border: '1px solid var(--gd-line-strong, #e2e8f0)',
                  background: 'var(--gd-surface-muted, #f8fafc)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                  <ShieldCheck size={20} style={{ color: 'var(--gd-accent, #0f766e)', marginTop: '2px', flexShrink: 0 }} />
                  <div>
                    <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: 'var(--gd-ink, #0f172a)' }}>
                      {t('checkout.refundableDepositAmountTitle', { amount: displayPrice(effectiveSecurityDepositAmount ?? 0) })}
                    </h4>
                    <p style={{ margin: '0.25rem 0 0.75rem 0', fontSize: '0.85rem', color: 'var(--gd-ink-soft, #475569)', lineHeight: 1.4 }}>
                      {t('checkout.refundableDepositIntroPrefix')} <b>{displayPrice(effectiveSecurityDepositAmount ?? 0)}</b> {t('checkout.refundableDepositIntroSuffix')}
                    </p>
                  </div>
                </div>

                <div
                  className={`gd-consent-row required${depositAccepted ? ' checked' : ''}`}
                  data-testid="guest-booking-deposit-consent-row"
                  style={{ marginTop: '0.5rem' }}
                >
                  <input
                    id="gd-deposit-consent"
                    type="checkbox"
                    checked={depositAccepted}
                    onChange={(e) => {
                      setDepositAccepted(e.target.checked);
                      if (e.target.checked) setDepositError('');
                    }}
                    aria-invalid={Boolean(depositError)}
                    aria-describedby={depositError ? 'gd-deposit-error' : undefined}
                    data-testid="guest-booking-deposit-consent"
                  />
                  <div className="gd-consent-body">
                    <label htmlFor="gd-deposit-consent">
                      {t('checkout.acceptDepositPrefix')}{' '}
                      <b>{displayPrice(effectiveSecurityDepositAmount ?? 0)}</b> {t('checkout.acceptDepositSuffix')}
                    </label>
                    <span className="gd-consent-tag">{t('checkout.requiredRefundableDepositTag')}</span>
                  </div>
                </div>
                {depositError && (
                  <div id="gd-deposit-error" className="gd-input-help error" role="alert" style={{ marginTop: '0.25rem' }}>
                    {depositError}
                  </div>
                )}
              </div>
            )}

            {/* PAY-1125: Optional RBI-compliant off-session payment mandate opt-in (feature-flagged) */}
            {offSessionMandateEnabled && (
              <div
                className={`gd-consent-row${offSessionMandateOptIn ? ' checked' : ''}`}
                data-testid="guest-mandate-optin-row"
                style={{ marginTop: '0.75rem', marginBottom: '0.75rem' }}
              >
                <input
                  id="gd-mandate-optin"
                  type="checkbox"
                  checked={offSessionMandateOptIn}
                  onChange={(e) => setOffSessionMandateOptIn(e.target.checked)}
                  data-testid="guest-mandate-optin-checkbox"
                />
                <div className="gd-consent-body">
                  <label htmlFor="gd-mandate-optin">
                    {t('checkout.savePaymentMandateLabel')}
                  </label>
                  <span className="gd-consent-tag">{t('checkout.optionalRbiMandateTag')}</span>
                </div>
              </div>
            )}

            {!messageHost && (
              <PaymentPlanSelector
                paymentPlans={paymentPlans}
                selectedPlan={selectedPaymentPlan}
                onChange={setSelectedPaymentPlan}
                displayTotal={displayTotal}
                formatPrice={displayPrice}
              />
            )}

            {/* Warm, non-blocking expectation notice for small independent homestays */}
            {!messageHost && <FamilyHomestayPolicyNotice />}

            {/* Phones: the price breakdown lands here (see PhonePriceDetails). */}
            {isPhone && <div ref={setPriceSlot} />}

            {/* Native consent controls keep one focus stop per choice and independent policy links. */}
            <div className="gd-consent">
              <div
                ref={consentRowRef}
                className={`gd-consent-row required${consentAccepted ? ' checked' : ''}${consentFlash ? ' gd-consent-flash' : ''}`}
                data-testid="guest-booking-consent-row"
                onClick={(e) => handleConsentRowClick(e, () => {
                  const next = !consentAccepted;
                  setConsentAccepted(next);
                  if (next) setConsentError('');
                })}
              >
                <input id="gd-consent" type="checkbox" checked={consentAccepted}
                  onChange={(e) => { setConsentAccepted(e.target.checked); if (e.target.checked) setConsentError(''); }}
                  aria-invalid={Boolean(consentError)} aria-describedby={consentError ? 'gd-consent-error' : undefined}
                  data-testid="guest-booking-consent" />
                <div className="gd-consent-body">
                  <label htmlFor="gd-consent">{t('checkout.dpdpConsentPrefix')} <b>{consentEntityName}</b> {t('checkout.dpdpConsentSuffix')}</label>
                  <span className="gd-consent-links">
                    <Link to="/privacy" className="gd-consent-link">{t('footer.privacyPolicyTitle')}</Link>
                    <span aria-hidden="true">&amp;</span>
                    <Link to="/terms" className="gd-consent-link">{t('checkout.guestTerms')}</Link>
                  </span>
                  <span className="gd-consent-tag">{t('checkout.requiredDpdpTag')}</span>
                </div>
              </div>
              {consentError && <div id="gd-consent-error" className="gd-input-help error" role="alert">{consentError}</div>}
              <div
                className={`gd-consent-row${whatsappOptIn ? ' checked' : ''}`}
                data-testid="guest-booking-whatsapp-consent-row"
                onClick={(e) => handleConsentRowClick(e, () => setWhatsappOptIn((prev) => !prev))}
              >
                <input id="gd-whatsapp-consent" type="checkbox" checked={whatsappOptIn} onChange={(e) => setWhatsappOptIn(e.target.checked)} data-testid="guest-booking-whatsapp-consent" />
                <label htmlFor="gd-whatsapp-consent" className="gd-consent-body">{t('checkout.whatsappConsentPrefix')} <b>WhatsApp</b> {t('checkout.whatsappConsentSuffix')}{' '}
                  <span style={{ color: 'var(--gd-faint)' }}>{t('checkout.optionalExplicitConsent')}</span>
                </label>
              </div>
              {!messageHost && (
                <div
                  className={`gd-consent-row${saveUpiConsent ? ' checked' : ''}`}
                  data-testid="guest-booking-save-upi-row"
                  onClick={(e) => handleConsentRowClick(e, () => setSaveUpiConsent((prev) => !prev))}
                >
                  <input id="gd-save-upi" type="checkbox" checked={saveUpiConsent} onChange={(e) => setSaveUpiConsent(e.target.checked)} data-testid="guest-booking-save-upi" />
                  <label htmlFor="gd-save-upi" className="gd-consent-body">{t('checkout.saveUpiConsentLabel')}{' '}
                    <span style={{ color: 'var(--gd-faint)' }}>{t('checkout.optionalOnlyIfUpi')}</span>
                  </label>
                </div>
              )}
              <div
                className={`gd-consent-row${marketingOptIn ? ' checked' : ''}`}
                data-testid="guest-booking-marketing-consent-row"
                onClick={(e) => handleConsentRowClick(e, () => setMarketingOptIn((prev) => !prev))}
              >
                <input id="gd-marketing-consent" type="checkbox" checked={marketingOptIn} onChange={(e) => setMarketingOptIn(e.target.checked)} data-testid="guest-booking-marketing-consent" />
                <label htmlFor="gd-marketing-consent" className="gd-consent-body">{t('checkout.marketingConsentPrefix')} <b>{consentEntityName}</b>.{' '}
                  <span style={{ color: 'var(--gd-faint)' }}>{t('checkout.optionalWithdrawAnytime')}</span>
                </label>
              </div>
              {/* TASK-1039907: optional ads measurement (Meta). Unticked by default; the label is the API's versioned consent text, word for word. */}
              <div
                className={`gd-consent-row${adsMeasurementOptIn ? ' checked' : ''}`}
                data-testid="guest-booking-ads-measurement-consent-row"
                onClick={(e) => handleConsentRowClick(e, () => setAdsMeasurementOptIn((prev) => !prev))}
              >
                <input id="gd-ads-measurement-consent" type="checkbox" checked={adsMeasurementOptIn} onChange={(e) => setAdsMeasurementOptIn(e.target.checked)} data-testid="guest-booking-ads-measurement-consent" />
                <div className="gd-consent-body">
                  <label htmlFor="gd-ads-measurement-consent" data-testid="guest-booking-ads-measurement-consent-text">
                    {ADS_MEASUREMENT_CONSENT_SEGMENTS.beforeFirstWho}<b>{resolveAdsMeasurementWho(consentEntityName)}</b>{ADS_MEASUREMENT_CONSENT_SEGMENTS.beforeSecondWho}<b>{resolveAdsMeasurementWho(consentEntityName)}</b>{ADS_MEASUREMENT_CONSENT_SEGMENTS.afterSecondWho}
                  </label>{' '}
                  <span style={{ color: 'var(--gd-faint)' }}>{t('checkout.optionalWithdrawAnytime')}</span>
                </div>
              </div>
            </div>

            {/* PAY-010: UPI_QR / UPI_DEEPLINK host — pay by UPI link / QR, then "I have paid" (host confirms). */}
            {upiCheckout?.isRailFallback && (
              <p role="status" className="gd-input-help" data-testid="guest-booking-rail-fallback">
                {t('checkout.cardPaymentRailFallback')}
              </p>
            )}
            {upiCheckout && (
              <UpiPaymentPanel
                order={upiCheckout.order}
                amountInr={upiCheckout.amountInr}
                payeeName={getTenantContext()?.displayMerchantName ?? brandName}
                countdown={countdown}
                holdActive={holdLive}
                isMobile={isMobileCheckoutUserAgent(typeof navigator !== 'undefined' ? navigator.userAgent : '')}
                onIHavePaid={() => void handleUpiIHavePaid()}
                busy={upiReportBusy}
                error={upiReportError}
              />
            )}

            {/* FOUNDER RULED 2026-10-19: after the FIRST failed payment — "Payment didn't go through" with [Try again]
                and [Message the host on WhatsApp] (the HOST's number, pre-written; never Atlas's). */}
            {paymentFailure && !isSubmitting && (
              <PaymentFailedPanel
                reasonText={paymentFailure.reasonText}
                countdown={countdown}
                holdActive={holdLive}
                contact={failedPaymentContact}
                hostedFallbackUrl={paymentFailure.hostedFallbackUrl}
                hostedFallbackLoading={paymentFailure.hostedFallbackLoading}
                onHostedFallbackClick={() => {
                  // Once the guest leaves for Razorpay's hosted payment link, never abandon the hold from pagehide.
                  checkoutSettledRef.current = true;
                }}
                onTryAgain={() => {
                  checkoutSettledRef.current = false;
                  setPaymentFailure(null);
                  // Same hold, same window: handleSubmit reuses a live hold and starts a new one only after the 10 minutes ended.
                  void handleSubmit({ preventDefault: () => {} } as React.FormEvent);
                }}
                variant="details"
              />
            )}

            {/* Error banners */}
            {serverTotalConfirmRequired && razorpayAmountPaise != null && (
              <div
                ref={serverTotalWarnRef}
                className="gd-alert gd-alert-warn"
                role="status"
                data-testid="guest-checkout-total-updated"
              >
                <b>{t('checkout.totalUpdatedTitle')}</b> {t('checkout.finalPriceFromServerPrefix')}{' '}
                <b>{displayPrice(razorpayAmountPaise / 100)}</b> {t('checkout.yourEstimateWasPrefix')}{' '}
                {displayPrice(netPayableAfterGiftCert)}{t('checkout.tapPayPrefix')} <b>{t('checkout.payVerb')}</b> {t('checkout.againToConfirmPayment')}
              </div>
            )}
            {validationSummary && (formErrors.name || formErrors.email || formErrors.phone || consentError || houseRulesError || dormAckError || depositError) && (
              <div className="gd-banner" role="alert" data-testid="guest-checkout-validation-summary">
                <IconAlert size={16}/>
                <div>
                  <b>{t('checkout.almostThereShort')}</b><br/>
                  <span>{validationSummary}</span>
                </div>
              </div>
            )}
            {phoneOtpStepUp?.open && (
              <div
                className="gd-banner"
                role="region"
                aria-label={t('r5.guestDetails.phoneVerificationRequired')}
                data-testid="checkout-phone-otp-panel"
                style={{ background: '#eff6ff', borderColor: '#93c5fd', color: '#1e3a8a' }}
              >
                <IconAlert size={16} />
                <div style={{ flex: 1 }}>
                  <b>{t('checkout.verifyPhoneToComplete')}</b>
                  <p style={{ margin: '4px 0 8px', fontSize: 13 }}>
                    {phoneOtpStepUp.sending
                      ? t('checkout.sendingSixDigitCode', { phone: phoneOtpStepUp.maskedPhone || phoneOtpStepUp.phone })
                      : t('checkout.enterSixDigitCodeSent', { phone: phoneOtpStepUp.maskedPhone || phoneOtpStepUp.phone })}
                  </p>
                  {phoneOtpStepUp.devOtpHint && (
                    <p style={{ margin: '0 0 8px', fontSize: 12, opacity: 0.85 }} data-testid="checkout-phone-otp-dev-hint">
                      {t('checkout.testCodeLabel')} <strong>{phoneOtpStepUp.devOtpHint}</strong>
                    </p>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      placeholder={t('checkout.sixDigitCodePlaceholder')}
                      aria-label={t('r5.guestDetails.phoneVerificationCode')}
                      data-testid="checkout-phone-otp-input"
                      value={phoneOtpStepUp.code}
                      onChange={(e) =>
                        setPhoneOtpStepUp((prev) =>
                          prev ? { ...prev, code: e.target.value.replace(/\D/g, '').slice(0, 6), error: null } : prev,
                        )
                      }
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid #93c5fd',
                        width: 140,
                        fontSize: 16,
                        background: '#fff',
                        color: '#0f172a',
                      }}
                    />
                    <button
                      type="button"
                      className="gd-resume-btn"
                      data-testid="checkout-phone-otp-verify-btn"
                      disabled={phoneOtpStepUp.verifying || phoneOtpStepUp.sending}
                      onClick={() => { void handleVerifyPhoneOtp(); }}
                    >
                      {phoneOtpStepUp.verifying ? 'Verifying…' : 'Verify phone'}
                    </button>
                    <button
                      type="button"
                      className="gd-resume-btn"
                      data-testid="checkout-phone-otp-resend-btn"
                      disabled={phoneOtpStepUp.sending || phoneOtpStepUp.verifying}
                      onClick={() => { void handleResendPhoneOtp(); }}
                      style={{ background: 'transparent', border: '1px solid #93c5fd', color: '#1e3a8a' }}
                    >
                      {t('guestLogin.resendCode')}
                    </button>
                  </div>
                  {phoneOtpStepUp.error && (
                    <p role="alert" data-testid="checkout-phone-otp-error" style={{ margin: '8px 0 0', fontSize: 13, color: '#b91c1c' }}>
                      {phoneOtpStepUp.error}
                    </p>
                  )}
                </div>
              </div>
            )}

            {phoneVerifiedBanner && !phoneOtpStepUp?.open && !orderError && (
              <div
                className="gd-banner"
                role="status"
                data-testid="checkout-phone-verified-banner"
                style={{ background: '#ecfdf5', borderColor: '#6ee7b7', color: '#065f46' }}
              >
                <div>
                  <b>{t('checkout.phoneVerifiedTitle')}</b> {t('checkout.tapPayNowToComplete')}
                </div>
              </div>
            )}

            {/* PAY-1182: Calm 503 PAYMENT_TIMEOUT recovery card — "No money was deducted", 5s Retry Payment, host WhatsApp CTA */}
            {paymentTimeoutRecovery && !orderError && !isSubmitting && (
              <div
                className="gd-banner"
                role="alert"
                data-testid="payment-timeout-recovery-card"
                style={{
                  background: '#fffbeb',
                  borderColor: '#fcd34d',
                  color: '#78350f',
                  alignItems: 'flex-start',
                }}
              >
                <IconAlert size={16} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <b data-testid="payment-timeout-heading" style={{ color: '#451a03' }}>
                    {t('r5.guestDetails.paymentTimeoutHeading')}
                  </b>
                  <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.45 }}>
                    {t('r5.guestDetails.paymentTimeoutNoMoneyDeducted')}
                  </p>
                  {holdLive && countdown && countdown !== '0:00' && (
                    <p style={{ margin: '6px 0 0', fontSize: 13 }} data-testid="payment-timeout-hold-line">
                      {t('checkout.datesStillHeldFor')}{' '}
                      <b style={{ fontFamily: 'ui-monospace, monospace', fontVariantNumeric: 'tabular-nums' }}>
                        {countdown}
                      </b>
                      .
                    </p>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 12, alignItems: 'center' }}>
                    <button
                      type="button"
                      className="gd-fail-try"
                      data-testid="payment-timeout-retry-btn"
                      disabled={paymentTimeoutRecovery.retrySecondsLeft > 0 || isSubmitting}
                      style={{ minHeight: 44 }}
                      onClick={() => {
                        setPaymentTimeoutRecovery(null);
                        void handleSubmit({ preventDefault: () => {} } as React.FormEvent);
                      }}
                    >
                      {paymentTimeoutRecovery.retrySecondsLeft > 0
                        ? t('r5.guestDetails.retryPaymentWait', {
                            countdown: `${paymentTimeoutRecovery.retrySecondsLeft}s`,
                          })
                        : t('confirmation.retryPayment')}
                    </button>
                    {failedPaymentContact?.kind === 'whatsapp' && (
                      <a
                        href={failedPaymentContact.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="gd-fail-host"
                        data-testid="payment-timeout-whatsapp-btn"
                        style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                      >
                        <IconWhatsApp size={14} /> {t('confirmation.messageHostWhatsapp')}
                      </a>
                    )}
                  </div>
                </div>
              </div>
            )}

            {blockedGuestNotice && !orderError && (
              <div style={{ marginBottom: 14 }}>
                <BlockedGuestNotice
                  propertyName={blockedGuestNotice.propertyName}
                  hostPhone={blockedGuestNotice.hostPhone}
                  hostEmail={blockedGuestNotice.hostEmail}
                  onDismiss={() => setBlockedGuestNotice(null)}
                />
              </div>
            )}

            {orderError && !orderErrorIs409 && (
              <div className="gd-banner" role="alert" data-testid="guest-checkout-order-error">
                <IconAlert size={16}/>
                <div>
                  <b>
                    {orderErrorHeading
                      ? orderErrorHeading
                      : orderError.startsWith('Couldn')
                      ? 'Payment cancelled — no money taken.'
                      : isChargedUnconfirmed
                        ? 'Payment received — we\'re confirming your booking.'
                        : 'Something went wrong.'}
                  </b><br/>
                  <span>{orderError}</span>
                  {/* TASK-4537: Show a support affordance while a charged-but-unconfirmed payment is monitored.
                      (The plain "payment failed" case now has its own host-first panel above.) */}
                  {isChargedUnconfirmed && (
                    <div style={{ marginTop: 12 }} data-testid="payment-failed-support">
                      <p style={{ margin: '0 0 8px', fontSize: 14 }}>
                        {chargedUnconfirmedPollExhausted
                          ? 'Automatic checks have paused — tap Check again or reach out if you need help.'
                          : 'We\'re still checking automatically — no need to pay again.'}
                      </p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 16px', alignItems: 'center' }}>
                        <button
                          type="button"
                          className="gd-resume-btn"
                          onClick={() => { void handleChargedUnconfirmedRecheck(); }}
                          disabled={chargedUnconfirmedChecking}
                          data-testid="charged-unconfirmed-recheck"
                        >
                          {chargedUnconfirmedChecking ? 'Checking…' : 'Check again'}
                        </button>
                        {paymentFailureWhatsAppUrl ? (
                          <a href={paymentFailureWhatsAppUrl} target="_blank" rel="noopener noreferrer">
                            <IconWhatsApp size={14} /> {t('checkout.whatsappUs')}
                          </a>
                        ) : null}
                        <a href={paymentFailureTelLink}>{t('contactUs.callLabel')} {formatDisplayNumber()}</a>
                        <a href={paymentFailureMailto}>{t('checkout.email')} {paymentFailureEmail}</a>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 409 race — full-page-style inline */}
            {orderError && orderErrorIs409 && (
              <div className="gd-banner" role="alert">
                <IconAlert size={16}/>
                <div>
                  <b>{orderErrorHeading || 'Sorry, these dates were just booked.'}</b><br/>
                  <span>{orderError}</span>
                  <div style={{ marginTop: 10 }}>
                    <button type="button" className="gd-modal-cta" style={{ marginTop: 0 }} onClick={handleBackToProperty}>
                      {t('checkout.backToProperty', { property: propertyName || t('checkout.propertyFallback') })}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Payment cancelled inline banner */}
            {paymentCancelled && !orderError && (
              <div className="gd-banner" style={{ background: 'var(--gd-peach)', borderColor: 'var(--gd-line-strong)', color: 'var(--gd-ink-soft)' }} role="status">
                <IconAlert size={16}/>
                <div>
                  <b style={{ color: 'var(--gd-ink)' }}>{t('checkout.paymentCancelledNoMoneyTaken')}</b><br/>
                  {t('checkout.datesStillHeldFor')}{' '}
                  <b style={{ fontFamily: 'ui-monospace, monospace', color: 'var(--gd-accent-text)', fontVariantNumeric: 'tabular-nums', letterSpacing: '0.04em' }}>{countdown}</b>.
                  {' '}{t('checkout.readyToTryAgain')}
                  {razorpayOrderId && (
                    <span>
                      {' '}<button type="button" className="gd-resume-btn" onClick={handleResume}>
                        {t('checkout.resumePayment')}
                      </button>
                    </span>
                  )}
                </div>
              </div>
            )}
          </form>

          {!paidOnAtlastays && isPhone && <BookDirectPerks className="my-4" />}

          {/* Pay rail (mobile only — desktop in aside). Gated on card-gateway rail:
              never on WhatsApp-handoff or UPI_QR-only hosts. */}
          {hasCardGatewayBadges && (
            <GuestCheckoutPaymentBadges
              className="gd-pay-rail--mobile"
              paymentMethodOrder={checkoutInfo?.paymentMethodOrder}
              defaultPaymentMethod={checkoutInfo?.defaultPaymentMethod}
            />
          )}

          {/* Security badges (mobile only — desktop in aside). Gated on card-gateway rail:
              never on WhatsApp-handoff or UPI_QR-only hosts. */}
          {hasCardGatewayBadges && <SecurityBadges className="gd-sec--mobile" />}

          {/* Trust band (mobile only — desktop in aside) */}
          <TrustBand
            feeCopy={feeCopyStr}
            noOnlinePayment={messageHost}
            paidOnAtlastays={paidOnAtlastays}
            freeCancellationCopy={freeCancellationCopy}
            brandName={brandName}
            whatsappNumber={whatsappNumber}
            className="gd-trust--mobile"
          />
        </div>

        {/* ── Right: sticky aside ── */}
        <aside className="gd-aside">
          {/* Hold chip in aside */}
          {holdLive ? (
            <div className="gd-hold-chip">
              <div className="gd-hold-chip-clock">{countdown}</div>
              <div className="gd-hold-chip-text">
                <b>{t('checkout.datesHeld')}</b><br/>
                {t('checkout.finishToConfirm')}
              </div>
            </div>
          ) : (
            <div className="gd-hold-chip" data-testid="aside-no-hold-chip">
              <div className="gd-hold-chip-text">
                <b>{t('checkout.nothingHeldYet')}</b><br/>
                {!messageHost && t('checkout.holdDatesWhenTapPay', { minutes: CHECKOUT_HOLD_MINUTES })}
              </div>
            </div>
          )}

          {/* Aside recap */}
          <div className="gd-aside-recap">
            <div className="gd-aside-thumb">
              {checkoutCoverPhotoUrl ? (
                <img
                  src={checkoutCoverPhotoUrl}
                  alt={propertyName || brandName}
                  className="gd-aside-thumb-img"
                  data-testid="checkout-aside-cover-photo"
                  onError={() => setCoverPhotoFailed(true)}
                />
              ) : (
                <div className="gd-aside-thumb-id">{brandInitial}</div>
              )}
            </div>
            <div>
              <h4 className="gd-aside-stay-name">{propertyName}{distinctUnitName ? ` · ${distinctUnitName}` : ''}</h4>
              <div className="gd-aside-stay-dates">
                {checkInDisplay} → {checkOutDisplay} · {nights > 0 ? `${nights} ${nights === 1 ? t('bookingWidget.night') : t('bookingWidget.nights')}` : ''} · {(booking.guests ?? 1) === 1 ? `${booking.guests ?? 1} ${t('bookingWidget.guest')}` : `${booking.guests ?? 1} ${t('bookingWidget.guestsLower')}`}
                {infantsLine ? ` · ${infantsLine}` : ''}
              </div>
              {isMultiRoomCheckout && booking.holdMultiRoomSelections && (
                <ul className="mt-2 space-y-1 text-xs text-text-secondary" data-testid="gd-multi-room-list">
                  {booking.holdMultiRoomSelections.map((r) => (
                    <li key={r.listingId} className="flex items-center justify-between gap-2">
                      <span>{r.listingName} ({r.guests}g)</span>
                      <span>{displayPrice(r.finalAmount)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Price block */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
            <h3 style={{ margin: 0, fontSize: 13, fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--gd-faint, #64748b)' }}>
              {t('checkout.priceBreakdown')}
            </h3>
          </div>
          <PhonePriceDetails
            slot={isPhone ? priceSlot : null}
            heading={t('checkout.priceBreakdown')}
            total={checkoutPriceKnown ? displayPrice(chargeInr) : '—'}
          >
          <div className="gd-price-rows">
            {/* TASK-1039948 / TASK-10299208: Direct booking pricing tier public display (plain words only, never internal plan names) */}
            {(booking.ratePlanMealPlan || booking.ratePlanCancellationPolicy) && (
              <div style={{ marginBottom: 6 }}>
                <PricingTierDisplay
                  ratePlanName={null}
                  mealPlanLabel={booking.ratePlanMealPlan}
                  cancellationPolicy={booking.ratePlanCancellationPolicy || freeCancellationCopy?.deadlineFormatted}
                  isCompact
                />
              </div>
            )}
            <div className="gd-price-row" data-testid="price-line-base">
              <div className="desc">
                <span style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'wrap', gap: 4 }}>
                  {originalNightlyRateForStrike != null && (
                    <del
                      data-testid="checkout-original-nightly-rate"
                      style={{ color: 'var(--gd-faint, #8b7b70)', fontWeight: 400 }}
                    >
                      {displayPrice(originalNightlyRateForStrike)}
                    </del>
                  )}
                  <span>
                    {nights > 0 && displayedPerNight > 0 && displayedPerNight * nights !== Math.round(effectiveBaseAmount)
                      ? `${nights} ${nights === 1 ? 'night' : 'nights'}`
                      : nights > 0 && displayedPerNight > 0
                      ? `${displayPrice(displayedPerNight)} × ${nights} ${nights === 1 ? 'night' : 'nights'}`
                      : 'Accommodation'}
                  </span>
                  {reconciledIntoBaseAmount > 0 && (
                    <FeeInfoTip
                      fee="rateAdjustment"
                      label={t('r5.guestDetails.accommodationRateDetails')}
                      testId="fee-info-rate-adjustment"
                    />
                  )}
                </span>
                {checkoutDealBadgeLabel && (
                  <small>
                    <span
                      data-testid="checkout-deal-badge"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        marginTop: 2,
                        padding: '1px 7px',
                        borderRadius: 999,
                        background: 'var(--gd-success-bg, #ecfdf5)',
                        color: 'var(--gd-success, #047857)',
                        fontWeight: 600,
                        fontSize: 11,
                      }}
                    >
                      {checkoutDealBadgeLabel}
                    </span>
                  </small>
                )}
              </div>
              <span className="num">{displayPrice(effectiveBaseAmount)}</span>
            </div>
            {planFeeAmount > 0 && (
              <div className="gd-price-row" data-testid="plan-fee-row">
                <span>{priceBreakdown?.ratePlanMandatoryFeeLabel?.trim() || 'Plan fee'}</span>
                <span className="num">{displayPrice(planFeeAmount)}</span>
              </div>
            )}
            {cleaningFeeAmount > 0 && (
              <div className="gd-price-row" data-testid="cleaning-fee-row">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {t('bookingWidget.cleaningFee')}
                  {/* TASK-102113: (?) tooltip with the generic host-policy explanation — hover on desktop, tap popover on mobile. */}
                  <FeeInfoTip fee="cleaning" label={t('bookingWidget.cleaningFee')} testId="fee-info-cleaning" />
                </span>
                <span className="num">{displayPrice(cleaningFeeAmount)}</span>
              </div>
            )}
            {breakfastExtraAmount > 0 && (
              <div className="gd-price-row" data-testid="breakfast-extra-row">
                <span>
                  {t('checkout.breakfastRowLabel', {
                    guests: stayGuestCount,
                    guestUnit: stayGuestCount === 1 ? t('bookingWidget.guest') : t('bookingWidget.guestsLower'),
                    nights,
                    nightUnit: nights === 1 ? t('bookingWidget.night') : t('bookingWidget.nights'),
                  })}
                </span>
                <span className="num">{displayPrice(breakfastExtraAmount)}</span>
              </div>
            )}
            {lowerBunkSurchargeTotal > 0 && (
              <div className="gd-price-row" data-testid="lower-bunk-surcharge-row">
                <span>{t('checkout.lowerBunkSurcharge')}</span>
                <span className="num">{displayPrice(lowerBunkSurchargeTotal)}</span>
              </div>
            )}
            {dayEventTotal > 0 && (
              <div className="gd-price-row" data-testid="day-event-surcharge-row">
                <span>{t('w4d3.daytimeEventSurcharge')}</span>
                <span className="num">{displayPrice(dayEventTotal)}</span>
              </div>
            )}
            {petFeeRow && (
              <div className="gd-price-row" data-testid="price-breakdown-pet-fee">
                <span>{petFeeRow.label}</span>
                <span className="num">{displayPrice(petFeeRow.amount)}</span>
              </div>
            )}
            {extraGuestFeeRow && (
              <div className="gd-price-row" data-testid="extra-guest-fee-row">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {extraGuestFeeRow.label}
                  <FeeInfoTip fee="extraGuest" label={extraGuestFeeRow.label} testId="fee-info-extra-guest" />
                </span>
                <span className="num">{displayPrice(extraGuestFeeRow.amount)}</span>
              </div>
            )}
            {(priceBreakdown?.childPricingSummary || (priceBreakdown?.childChargeAmount ?? 0) > 0) && (
              <div className="gd-price-row" data-testid="price-breakdown-child-charge">
                <span>{priceBreakdown?.childPricingSummary || 'Child charges'}</span>
                <span className="num">{displayPrice(priceBreakdown?.childChargeAmount ?? 0)}</span>
              </div>
            )}
            {weekendAdjustmentRow && (
              <div className="gd-price-row" data-testid="weekend-adjustment-row">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {weekendAdjustmentRow.label}
                  <FeeInfoTip
                    fee="weekendAdjustment"
                    label={weekendAdjustmentRow.label}
                    testId="fee-info-weekend-adjustment"
                  />
                </span>
                <span className="num">{displayPrice(weekendAdjustmentRow.amount)}</span>
              </div>
            )}
            {addOnsTotal > 0 && (
              <div className="gd-price-row">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {t('checkout.addOnServices')}
                  {/* TASK-102113: (?) tooltip — hover on desktop, tap popover on mobile. */}
                  <FeeInfoTip fee="addOns" label={t('checkout.addOnServices')} testId="fee-info-addons" />
                </span>
                <span className="num">{displayPrice(addOnsTotal)}</span>
              </div>
            )}
            {confirmedPromoDiscount > 0 && (
              <div className="gd-price-row save" data-testid="promo-confirmed-row">
                <span>{t('bookingWidget.promoDiscount')}{appliedPromoCode ? ` · ${appliedPromoCode}` : ''}</span>
                <span className="num">−{displayPrice(promoRowAmount)}</span>
              </div>
            )}
            {promoFeeShrink > 0 && (
              <div className="gd-price-row save" data-testid="promo-fee-shrink-row">
                <span>{t('checkout.feeAndTaxOnLowerPrice')}</span>
                <span className="num">−{displayPrice(promoFeeShrink)}</span>
              </div>
            )}
            {referralDiscountAmount > 0 && (
              <div className="gd-price-row save">
                <span>{appliedReferralCode ? t('checkout.referralWithCode', { code: appliedReferralCode }) : t('checkout.referralLabel')}</span>
                <span className="num">−{displayPrice(referralDiscountAmount)}</span>
              </div>
            )}
            {gstLineAmount > 0 && (
              <div className="gd-price-row gst" data-testid="checkout-gst-row">
                <div className="desc">
                  <span>{gstSlabPercent != null && gstSlabPercent > 0 ? `GST (${gstSlabPercent}%)` : 'GST'}</span>
                </div>
                <span className="num">{displayPrice(gstLineAmount)}</span>
              </div>
            )}
            {touristTaxAmount > 0 && (
              <div className="gd-price-row" data-testid="tourist-tax-row">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {t('bookingWidget.touristTax')}
                  {/* TASK-102113: (?) tooltip — hover on desktop, tap popover on mobile. */}
                  <FeeInfoTip fee="touristTax" label={t('bookingWidget.touristTax')} testId="fee-info-tourist-tax" />
                </span>
                <span className="num">{displayPrice(touristTaxAmount)}</span>
              </div>
            )}
            {feeRowAmount > 0 && (
              <div className="gd-price-row" data-testid="checkout-payment-processing-row" title={t('r5.guestDetails.gatewayFeeTitle')}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {t('bookingWidget.paymentProcessing')}{displayedFeePercent != null && displayedFeePercent > 0 ? ` (${displayedFeePercent}%)` : ''}
                  {/* TASK-102113: (?) tooltip — hover on desktop, tap popover on mobile.
                      The row `title` is kept as a native-hover fallback. */}
                  <FeeInfoTip fee="paymentProcessing" label={t('bookingWidget.paymentProcessing')} testId="fee-info-payment-processing" />
                </span>
                <span className="num">{displayPrice(feeRowAmount)}</span>
              </div>
            )}
            {/* GUEST-049 / TASK-102392: positive discount row only — negative variances are itemized
                above or reconciled into the accommodation rate so "Other charges" never appears. */}
            {discountRow && (
              <div className="gd-price-row save" data-testid="price-line-discount-plug">
                <span>{discountRow.label}</span>
                <span className="num">−{displayPrice(discountRow.amount)}</span>
              </div>
            )}
            {appliedGiftCert && giftCertAppliedAmount > 0 && (
              <div className="gd-price-row save" data-testid="gift-cert-credit-row">
                <span>{t('checkout.giftCertWithCode', { code: appliedGiftCert.code })}</span>
                <span className="num">−{displayPrice(giftCertAppliedAmount)}</span>
              </div>
            )}
          </div>

          <div className="gd-price-total">
            <span className="label">{appliedGiftCert && giftCertAppliedAmount > 0 ? 'Net Payable' : t('bookingWidget.total')}</span>
            <div style={{ textAlign: 'right' }}>
              <div className="num" data-testid="checkout-total-amount">{checkoutPriceKnown ? displayPrice(netDisplayTotal) : '—'}</div>
              <small className="num-sub" data-testid="checkout-total-gst-note">
                {gstLineAmount > 0 ? `${t('guestWaveFeatures.includesGst')} · INR` : 'INR'}
              </small>
            </div>
          </div>
          </PhonePriceDetails>

          {(!isMarketplaceCheckout || booking.holdPriceBreakdown?.pricingAnchorMode === 'NetDirectBase') && checkoutPriceKnown && displayTotal > 0 && (
            <div className="mt-2.5 w-full min-w-0" data-testid="checkout-direct-booking-callout">
              <DirectBookingTrustCallout
                allInTotalLabel={displayPrice(displayTotal)}
                paidOnAtlastays={paidOnAtlastays}
                pricingAnchorMode={booking.holdPriceBreakdown?.pricingAnchorMode ?? null}
                storefrontChannel={
                  booking.holdPriceBreakdown?.storefrontChannel
                  ?? (isMarketplaceCheckout ? 'AtlastaysMarketplace' : 'DirectSite')
                }
                directDiscountLabel={
                  booking.holdPriceBreakdown?.pricingAnchorMode === 'NetDirectBase'
                    ? null
                    : discountRow && discountRow.amount > 0
                      ? `${discountRow.label} — saves ${displayPrice(discountRow.amount)} on this stay`
                      : null
                }
              />
            </div>
          )}

          {/* PAY-006 / TASK-1039977: Refundable security deposit breakdown line in aside */}
          {depositRequired && (
            <div
              className="gd-deposit-recap"
              data-testid="security-deposit-breakdown"
              style={{
                marginTop: '0.75rem',
                marginBottom: '0.75rem',
                padding: '0.625rem 0.75rem',
                borderRadius: '0.5rem',
                background: 'var(--gd-surface-muted, #f8fafc)',
                border: '1px solid var(--gd-line, #e2e8f0)',
                fontSize: '0.85rem',
                color: 'var(--gd-ink-soft, #475569)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontWeight: 600, color: 'var(--gd-ink, #0f172a)' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  {t('checkout.refundableSecurityDeposit')}
                  <FeeInfoTip fee="securityDeposit" label={t('checkout.refundableSecurityDeposit')} testId="fee-info-security-deposit" />
                </span>
                <span>{displayPrice(effectiveSecurityDepositAmount ?? 0)}</span>
              </div>
              <div style={{ marginTop: '0.25rem', fontSize: '0.78rem', color: 'var(--gd-ink-faint, #64748b)' }}>
                {t('checkout.depositHeldSeparatelyNote')}
              </div>
            </div>
          )}

          {/* TASK-4161 / TASK-10300106: Razorpay on-behalf-of disclosure strictly when Razorpay is active. */}
          {tenantCtx?.legalContactPack?.isCustomDomain && !paidOnAtlastays && hasRazorpayGateway && (
            <p
              data-testid="razorpay-mor-disclosure"
              style={{ fontSize: 11, color: '#64748b', textAlign: 'center', marginBottom: 8, lineHeight: 1.5 }}
            >
              {t('checkout.paymentsProcessedByRazorpay')}{' '}
              <strong>{tenantCtx.legalContactPack.legalName ?? brandName}</strong>.
            </p>
          )}

          {/* Pay CTA — TASK-8048: do not render a Razorpay pay rail when no online provider is configured. */}
          {hasOnlineRail ? (
            <>
              <button
                type="submit"
                form="gd-details-form"
                className="gd-pay"
                disabled={payDisabled}
                data-testid="guest-booking-submit"
              >
                {isSubmitting
                  ? <><IconSpinner size={16}/> {t('checkout.securingBooking')}</>
                  : checkoutPriceKnown && isZeroBalanceGiftCert
                    ? <><IconGift size={14}/> {t('checkout.confirmWithGiftCertificate')}</>
                    : checkoutPriceKnown && selectedPaymentPlan === 'ZeroDeposit'
                      ? <><IconLock size={14}/> {t('checkout.reserveForZero')}</>
                      : checkoutPriceKnown
                        ? <><IconLock size={14}/> {t('checkout.payVerb')} <span className="num">{displayPrice(chargeInr)}</span> {t('checkout.toConfirmSuffix')}</>
                        : <><IconLock size={14}/> {t('checkout.payToConfirm')}</>
                }
              </button>
              {quoteRefusedMessage != null && (
                <div className="gd-pay-microcopy" role="alert" data-testid="checkout-pricing-not-configured">
                  {quoteRefusedMessage}
                </div>
              )}

              {/* Pay microcopy */}
              {!readyToPay && (
                <div className="gd-pay-microcopy">
                  {dormAckRequired && !dormAckAccepted
                    ? 'Confirm the dorm rule and tick the consent box to enable payment.'
                    : depositRequired && !depositAccepted
                      ? 'Tick the refundable security deposit agreement to enable payment.'
                      : houseRulesRequired && !houseRulesAccepted && !consentAccepted
                        ? 'Tick the house rules and the consent box to enable payment.'
                        : houseRulesRequired && !houseRulesAccepted
                          ? 'Tick the house rules to enable payment.'
                          : 'Tick the consent box to enable payment.'}
                </div>
              )}
              {readyToPay && checkoutPriceKnown && (
                <div className="gd-pay-microcopy">
                  {t('checkout.chargedNowPrefix')} <b>{displayPrice(chargeInr)}</b> {t('checkout.chargedNowSuffix')}
                  {freeCancellationCopy?.deadlineFormatted
                    && ` Free cancellation until ${freeCancellationCopy.deadlineFormatted}.`}
                  {freeCancellationCopy?.trustMessage
                    && !freeCancellationCopy.deadlineFormatted
                    && ` ${freeCancellationCopy.trustMessage}`}
                  {/* TASK-7012: lapsed tier deadline but a live grace window — state the window that is
                      actually honoured instead of leaving the charge line with no cancellation terms. */}
                  {!freeCancellationCopy?.deadlineFormatted
                    && !freeCancellationCopy?.trustMessage
                    && freeCancellationCopy?.applicableGraceHours
                    && ` Free cancellation for ${freeCancellationCopy.applicableGraceHours} hours after you book.`}
                  {/* PAY-R12-020: Multi-currency checkout disclosure for non-INR shoppers */}
                  {currency !== 'INR' && (
                    <div style={{ marginTop: 8, fontSize: '0.85em', color: '#64748b' }}>
                      {t('checkout.payingInCurrencyBaseRate', { currency, baseRate: formatINR(chargeInr) })}
                    </div>
                  )}
                </div>
              )}

              {/* Pay rail & security badges (desktop) — omitted on UPI_QR-only hosts (TASK-10300106). */}
              {hasCardGatewayBadges && (
                <>
                  <GuestCheckoutPaymentBadges
                    paymentMethodOrder={checkoutInfo?.paymentMethodOrder}
                    defaultPaymentMethod={checkoutInfo?.defaultPaymentMethod}
                  />
                  <SecurityBadges />
                </>
              )}
            </>
          ) : notTakingBookings ? (
            <>
              <div className="gd-banner" role="status" data-testid="guest-not-taking-bookings-notice">
                <IconAlert size={16}/>
                <div>
                  <b>{NOT_TAKING_BOOKINGS_COPY}</b><br/>
                  <span>{t('checkout.checkoutCurrentlyDisabled')}</span>
                </div>
              </div>
              <button
                type="button"
                className="gd-pay"
                disabled
                data-testid="guest-booking-disabled-cta"
              >
                {t('checkout.notTakingBookingsRightNow')}
              </button>
            </>
          ) : (
            <>
              <div className="gd-banner" role={hostOffline ? 'alert' : 'status'} data-testid="guest-booking-offline-notice">
                <IconWhatsApp size={16}/>
                <div>
                  <b>{t('checkout.onlinePaymentUnavailableTitle')}</b><br/>
                  <span>
                    {t('checkout.onlinePaymentNotEnabledPrefix')}{' '}
                    {whatsappHandoffUrl
                      ? 'Contact the host on WhatsApp to confirm your dates.'
                      : hostDirectPhoneLink
                        ? 'Contact the host directly by phone to confirm your dates.'
                        : 'Please contact the host directly to make a reservation.'}
                  </span>
                  {trialPayAtProperty && (
                    <div data-testid="guest-trial-pay-at-property-notice" style={{ marginTop: 4 }}>
                      {TRIAL_PAY_AT_PROPERTY_COPY}
                    </div>
                  )}
                </div>
              </div>
              {whatsappHandoffUrl ? (
                <>
                  <a
                    href={whatsappHandoffUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="gd-pay"
                    style={{ textDecoration: 'none' }}
                    data-testid="guest-booking-whatsapp-cta"
                    aria-label={t(messageHost ? 'checkout.messageTheHost' : 'r5.guestDetails.contactHostWhatsappRequest')}
                  >
                    <IconWhatsApp size={16}/> {t(messageHost ? 'checkout.messageTheHost' : 'checkout.contactHostWhatsappRequest')}
                    {!messageHost && <span className="sr-only"> {t('checkout.whatsappHostToConfirmSr')}</span>}
                  </a>
                  <div className="gd-pay-microcopy">{t('checkout.connectedDirectlyToHostNote')}</div>
                </>
              ) : hostDirectPhoneLink ? (
                <>
                  <a
                    href={hostDirectPhoneLink}
                    className="gd-pay"
                    style={{ textDecoration: 'none' }}
                    data-testid="guest-booking-phone-cta"
                    aria-label={t('r5.guestDetails.contactHostRequest')}
                  >
                    <IconPhone size={16}/> {t('checkout.contactHostCallRequest')}
                  </a>
                  <div className="gd-pay-microcopy">
                    {t('checkout.callHostDirectlyNote')}
                  </div>
                </>
              ) : messageHost ? (
                <div className="gd-pay-microcopy" data-testid="guest-booking-message-host-unreachable">
                  {t('checkout.notTakingOnlineBookings')}
                </div>
              ) : (
                <>
                  <a
                    href={getContactEmail() ? `mailto:${getContactEmail()}?subject=${encodeURIComponent(`Request to Book: ${propertyName || 'Property'}`)}` : '/contact'}
                    className="gd-pay"
                    style={{ textDecoration: 'none' }}
                    data-testid="guest-booking-request-cta"
                    aria-label={t('r5.guestDetails.requestToBook')}
                  >
                    {t('checkout.requestToBook')}
                  </a>
                  <div className="gd-pay-microcopy" data-testid="guest-booking-no-host-number">
                    {t('checkout.pleaseContactHostDirectly')}
                  </div>
                </>
              )}
            </>
          )}

          {/* GUEST-024: Cancellation policy milestone timeline in checkout summary */}
          <CancellationMilestoneTimeline
            checkInDate={booking.checkIn}
            cancellationTier={booking.holdCancellationTier}
            windowHoursOverride={booking.holdCancellationWindowHours}
            graceHours={booking.holdGraceHours}
            refundFreeUntilUtc={booking.holdRefundFreeUntilUtc}
            cancellationTiers={booking.holdCancellationTiers}
            className="mb-4"
          />

          {/* Trust band (desktop) */}
          <TrustBand
            feeCopy={feeCopyStr}
            noOnlinePayment={messageHost}
            paidOnAtlastays={paidOnAtlastays}
            freeCancellationCopy={freeCancellationCopy}
            brandName={brandName}
            whatsappNumber={whatsappNumber}
          />
        </aside>

        {/* GUEST-194: In-flow DPDP cookie consent slot below checkout form/aside — never floats over guest inputs or Pay CTA */}
        <div className="gd-privacy-slot" data-testid="checkout-inline-cookie-consent">
          <CookieConsentBanner inline />
        </div>
      </div>

      {/* ── Mobile sticky bottom bar — TASK-8048: offline tenants show WhatsApp CTA, not a pay rail. */}
      <div className="gd-mobile-bar" ref={setMobileBarEl}>
        {holdLive && (
          <div className="gd-mobile-bar-clock">
            <b>{countdown}</b>
            <small>{t('checkout.heldShort')}</small>
          </div>
        )}
        {hasOnlineRail ? (
          <button
            type={readyToPay ? 'submit' : 'button'}
            form="gd-details-form"
            className="gd-mobile-bar-cta"
            disabled={isSubmitting || quoteRefusedMessage != null}
            onClick={readyToPay ? undefined : scrollToConsent}
            data-testid="guest-booking-submit-mobile"
          >
            {isSubmitting
              ? <><IconSpinner size={14}/> {t('checkout.securingShort')}</>
              : !checkoutPriceKnown
                ? <><IconLock size={14}/> {t('checkout.payVerb')}</>
                : isZeroBalanceGiftCert
                  ? <><IconGift size={14}/> {t('checkout.confirmWithGiftCertificate')}</>
                  : selectedPaymentPlan === 'ZeroDeposit'
                    ? <><IconLock size={14}/> {t('checkout.reserveForZero')}</>
                    : serverTotalConfirmRequired
                      ? <><IconLock size={14}/> {t('checkout.confirmVerb')} <span className="num">{displayPrice(chargeInr)}</span></>
                      : <><IconLock size={14}/> {t('checkout.payVerb')} <span className="num">{displayPrice(chargeInr)}</span></>
            }
          </button>
        ) : notTakingBookings ? (
          <button
            type="button"
            className="gd-mobile-bar-cta"
            disabled
            data-testid="guest-booking-disabled-cta-mobile"
          >
            {t('checkout.notTakingBookingsRightNow')}
          </button>
        ) : whatsappHandoffUrl ? (
          <a
            href={whatsappHandoffUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="gd-mobile-bar-cta"
            style={{ textDecoration: 'none' }}
            data-testid="guest-booking-whatsapp-cta-mobile"
            aria-label={t(messageHost ? 'checkout.messageTheHost' : 'r5.guestDetails.contactHostWhatsappRequest')}
          >
            <IconWhatsApp size={14}/> {t(messageHost ? 'checkout.messageTheHost' : 'checkout.contactHostWhatsappRequest')}
          </a>
        ) : hostDirectPhoneLink ? (
          <a
            href={hostDirectPhoneLink}
            className="gd-mobile-bar-cta"
            style={{ textDecoration: 'none' }}
            data-testid="guest-booking-phone-cta-mobile"
            aria-label={t('r5.guestDetails.contactHostRequest')}
          >
            <IconPhone size={14}/> {t('checkout.requestToBookCall')}
          </a>
        ) : messageHost ? (
          <button type="button" className="gd-mobile-bar-cta" disabled data-testid="guest-booking-message-host-unreachable-mobile">
            {t('checkout.notTakingOnlineBookings')}
          </button>
        ) : (
          <a
            href={getContactEmail() ? `mailto:${getContactEmail()}?subject=${encodeURIComponent(`Request to Book: ${propertyName || 'Property'}`)}` : '/contact'}
            className="gd-mobile-bar-cta"
            style={{ textDecoration: 'none' }}
            data-testid="guest-booking-no-host-number-mobile"
            aria-label={t('r5.guestDetails.requestToBook')}
          >
            {t('checkout.requestToBook')}
          </a>
        )}
      </div>
    </div>
  );
};

// ── TrustBand atom ────────────────────────────────────────────────────────────
interface TrustBandProps {
  feeCopy: string;
  freeCancellationCopy: FreeCancellationTrustCopy | null;
  brandName: string;
  whatsappNumber: string;
  className?: string;
  noOnlinePayment?: boolean;
  paidOnAtlastays?: boolean;
}
const TrustBand: React.FC<TrustBandProps> = React.memo(({ freeCancellationCopy, brandName, whatsappNumber, className, feeCopy, noOnlinePayment, paidOnAtlastays = false }) => {
  const { t } = useTranslation();
  return (
  <div className={`gd-trust${className ? ` ${className}` : ''}`}>
    <div className="gd-trust-row">
      <IconCheck size={14}/>
      <span>
        {freeCancellationCopy?.deadlineFormatted ? (
          <>
            <b>{t('cancellation.freeCancellation')}</b>
            {` until ${freeCancellationCopy.deadlineFormatted}.`}
          </>
        ) : freeCancellationCopy?.trustMessage ? (
          freeCancellationCopy.trustMessage
        ) : freeCancellationCopy?.applicableGraceHours ? (
          // TASK-7012: tier deadline has lapsed but the universal grace window still applies —
          // disclose the window that IS honoured rather than an unqualified "policy applies".
          <>
            <b>{t('cancellation.freeCancellation')}</b>
            {` for ${freeCancellationCopy.applicableGraceHours} hours after you book.`}
          </>
        ) : (
          // TASK-7012: only reachable before a check-in date is known (no booking context to resolve
          // a policy against). Once dates ARE known, `resolveFreeCancellationTrustCopy` always returns
          // either a live deadline or the standard-policy sentence — never this unqualified claim,
          // which would over-promise a refund the server will not issue on a lapsed policy.
          <>
            <b>{t('cancellation.freeCancellation')}</b>
            {' policy applies.'}
          </>
        )}
      </span>
    </div>
    <div className="gd-trust-row">
      <IconLock size={14}/>
      {/* TASK-7428 / GUEST-211: Payment copy only when an online payment provider is configured,
          and ATLASTAYS-collected listings say the guest pays on atlastays.com rather than direct to the host. */}
      <span>
        {paidOnAtlastays && !noOnlinePayment
          ? t('propertyDetails.payOnAtlastays', { site: 'atlastays.com' })
          : !noOnlinePayment && (typeof hasRazorpayRail === 'function' ? hasRazorpayRail() : hasOnlinePaymentRail())
            ? <>{t('checkout.directBookingRazorpayPrefix')} <b>{t('checkout.noOtaFee')}</b> · {feeCopy}</>
            : !noOnlinePayment && typeof hasDirectUpiQrRail === 'function' && hasDirectUpiQrRail()
              ? <>{t('payLink.trustDirectUpi')} · <b>{t('checkout.noOtaFee')}</b></>
              : !noOnlinePayment && hasOnlinePaymentRail()
                ? <>{t('checkout.directBookingHostPrefix')} <b>{t('checkout.noOtaFee')}</b> · {feeCopy}</>
                : <>{t('checkout.directBookingHostPrefix')} <b>{t('checkout.noOtaFee')}</b></>}
      </span>
    </div>
    {(() => {
      const digits = (whatsappNumber || '').replace(/\D/g, '');
      if (!digits) return null;
      const fullDigits = digits.length === 10 ? `91${digits}` : digits;
      const formattedDisplay =
        fullDigits.length === 12 && fullDigits.startsWith('91')
          ? `+91 ${fullDigits.slice(2, 7)} ${fullDigits.slice(7)}`
          : `+${fullDigits}`;
      const prefill = encodeURIComponent(`Hi ${brandName}, I need help with my booking.`);
      return (
        <div className="gd-trust-row">
          <span style={{ color: '#25D366' }}><IconWhatsApp size={14}/></span>
          <span>
            {t('checkout.stuckPrompt')}{' '}
            <a
              href={`https://wa.me/${fullDigits}?text=${prefill}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {formattedDisplay ? `WhatsApp ${brandName} on ${formattedDisplay}` : `WhatsApp ${brandName}`}
            </a>
          </span>
        </div>
      );
    })()}
  </div>
  );
});

// ── SecurityBadges atom (TASK-102074) ──────────────────────────────────────
// Rendered ONLY while an online payment rail exists (caller gates on hasOnlineRail).
// Claims are tied to the Razorpay gateway (privacy.ts:91 "RBI-regulated"), so rendering
// on the TASK-8048 WhatsApp-handoff branch would be a false security claim.
interface SecurityBadgesProps {
  className?: string;
}
const SecurityBadges: React.FC<SecurityBadgesProps> = React.memo(({ className }) => {
  const { t } = useTranslation();
  return (
  <div className={`gd-sec${className ? ` ${className}` : ''}`} data-testid="guest-checkout-security-badges">
    <span className="gd-sec-label">{t('checkout.secureCheckoutLabel')}</span>
    <div className="gd-sec-row">
      <span className="gd-sec-pill"><Lock size={12}/> {t('checkout.sslEncryptedBadge')}</span>
      <span className="gd-sec-pill"><ShieldCheck size={12}/> {t('checkout.rbiRegulatedBadge')}</span>
      <span className="gd-sec-pill"><IconCheck size={12}/> {t('checkout.instantBookingConfirmationBadge')}</span>
    </div>
  </div>
  );
});

// ── Inline styles — verbatim .gd-* tokens from bundle styles.css ─────────────
const gdStyles = `
@keyframes gd-spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }

:root {
  --gd-ink: #3b1f1e;
  --gd-ink-soft: #5c3d3c;
  --gd-muted: #6b4a48;
  --gd-faint: #8a6a68;
  --gd-ivory: #fefcf9;
  --gd-linen: #fde0c8;
  --gd-peach: #f5c8b0;
  --gd-line: rgba(59, 31, 30, 0.12);
  --gd-line-strong: rgba(59, 31, 30, 0.20);
  --gd-coral: var(--cta-primary, #c04528);
  --gd-accent-text: #a83c22;
  --gd-coral-dark: var(--cta-primary-hover, #a83c22);
  --gd-amber: #d4724e;
  --gd-success: #157046;
  --gd-success-bg: #e9f5ef;
  --gd-success-border: #d2ebde;
  --gd-danger: #b91c1c;
  --gd-danger-bg: #fbeceb;
  --gd-danger-border: #f3cfcc;
}

.gd-page {
  min-height: 100vh;
  background: var(--gd-ivory);
  font-family: "DM Sans", system-ui, -apple-system, sans-serif;
  -webkit-font-smoothing: antialiased;
}

/* Desktop hold strip (ink band, never red) */
.gd-desktop-strip {
  background: var(--gd-ink);
  color: var(--gd-ivory);
  padding: 10px 28px;
  font-size: 13px;
  display: none;
}
@media (min-width: 1024px) { .gd-desktop-strip { display: block; } }
.gd-desktop-strip-inner {
  max-width: 1180px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}
.gd-desktop-strip-left {
  display: flex;
  align-items: center;
  gap: 10px;
  color: rgba(255, 248, 231,0.85);
}
.gd-strip-timer {
  color: var(--gd-amber);
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
}
.gd-desktop-strip-right {
  display: flex;
  align-items: center;
  gap: 14px;
  font-size: 12px;
  color: rgba(255, 248, 231,0.6);
}
.gd-desktop-strip-right b { color: #fff8e7; }
.gd-strip-back {
  color: rgba(255, 248, 231,0.85);
  text-decoration: none;
}

/* Mobile hold header */
.gd-hold {
  background: #fff;
  border-bottom: 1px solid var(--gd-line);
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 16px;
  position: relative;
}
@media (min-width: 1024px) { .gd-hold { display: none; } }
.gd-hold-back {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 44px; height: 44px;
  min-width: 44px; min-height: 44px;
  border-radius: 999px;
  background: var(--gd-ivory);
  border: 1px solid var(--gd-line);
  color: var(--gd-ink);
  flex-shrink: 0;
  text-decoration: none;
}
.gd-hold-body { flex: 1; min-width: 0; }
.gd-hold-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--gd-ink);
  line-height: 1.25;
  display: flex;
  align-items: baseline;
  gap: 8px;
  flex-wrap: wrap;
}
.gd-hold-title b {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-weight: 700;
  font-size: 13.5px;
  color: var(--gd-accent-text);
  letter-spacing: 0.04em;
  font-variant-numeric: tabular-nums;
}
.gd-hold-sub {
  font-size: 11.5px;
  color: var(--gd-faint);
  margin-top: 1px;
  line-height: 1.3;
}
.gd-hold-track {
  position: absolute;
  left: 0; right: 0; bottom: 0;
  height: 2px;
  background: var(--gd-peach);
}
.gd-hold-track > span {
  display: block;
  height: 100%;
  background: var(--gd-coral);
  border-radius: 0 999px 999px 0;
}

/* Hold chip (aside) */
.gd-hold-chip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 14px;
  background: var(--gd-linen);
  border: 1px solid var(--gd-line);
  border-radius: 12px;
  margin-bottom: 18px;
}
.gd-hold-chip-clock {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 16px;
  font-weight: 700;
  color: var(--gd-accent-text);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  flex-shrink: 0;
}
.gd-hold-chip-text {
  font-size: 12.5px;
  color: var(--gd-ink-soft);
  line-height: 1.4;
}
.gd-hold-chip-text b { color: var(--gd-ink); font-weight: 600; }

/* Expired / pick-dates modal — sits strictly above DPDP CookieConsentBanner (z-[60]) and blurs backdrop. */
.gd-modal-shade {
  position: fixed;
  inset: 0;
  background: rgba(26,26,46,0.55);
  backdrop-filter: blur(4px);
  -webkit-backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  z-index: 100;
}
.gd-modal {
  width: 100%;
  max-width: 360px;
  background: #fff;
  border-radius: 20px;
  padding: 28px;
  box-shadow: 0 24px 72px rgba(26,26,46,0.18);
  text-align: left;
}
.gd-modal-icon {
  width: 44px; height: 44px;
  border-radius: 12px;
  background: var(--gd-peach);
  color: var(--gd-accent-text);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 16px;
}
.gd-modal h3 {
  color: var(--gd-ink);
  font-family: "Cormorant Garamond", "Georgia", serif;
  font-weight: 500;
  font-size: 24px;
  line-height: 1.15;
  margin: 0 0 8px;
  letter-spacing: -0.005em;
}
.gd-modal p {
  font-size: 14px;
  color: var(--gd-muted);
  line-height: 1.55;
  margin: 0 0 18px;
}
.gd-modal-cta {
  display: block;
  width: 100%;
  min-height: 44px;
  background: var(--gd-coral);
  color: var(--text-on-cta, #fff);
  border: 0;
  border-radius: 12px;
  padding: 14px 18px;
  font-family: inherit;
  font-size: 14.5px;
  font-weight: 600;
  cursor: pointer;
  text-align: center;
  transition: background-color 160ms ease;
}
.gd-modal-cta:hover {
  background: var(--gd-coral-dark);
}
/* UX-GP-B2: override global :focus-visible --accent-primary (emerald/mint under seasonal themes)
   so scarlet/coral modal CTA never gets a clashing green halo on open/focus. */
.gd-modal-cta:focus-visible {
  outline: 2px solid var(--gd-coral);
  outline-offset: 3px;
  box-shadow: none;
}

/* Main layout */
.gd-layout {
  max-width: 1180px;
  margin: 0 auto;
  padding: 32px 20px calc(112px + var(--pp-sticky-bar-offset, 0px) + var(--atlas-cookie-bar-h, 0px) + env(safe-area-inset-bottom, 0px));
  display: grid;
  grid-template-columns: 1fr;
  gap: 32px;
  align-items: start;
}
@media (min-width: 1024px) {
  .gd-layout {
    grid-template-columns: minmax(0, 560px) 380px;
    gap: 56px;
    padding: 32px 28px calc(88px + var(--atlas-cookie-bar-h, 0px));
  }
}

/* GUEST-194: In-flow DPDP cookie consent slot spanning checkout grid width without floating overlay or ghost gap */
.gd-privacy-slot {
  grid-column: 1 / -1;
  min-width: 0;
  width: 100%;
}
.gd-privacy-slot:empty {
  display: none;
}
.gd-privacy-slot .home-privacy-choice {
  max-width: 100%;
  margin: 0;
  padding: 0;
}
.gd-privacy-slot .home-privacy-choice > div {
  max-width: none;
  box-shadow: none;
  border-color: var(--gd-line);
}
.gd-privacy-slot .home-privacy-choice button {
  white-space: normal;
}

/* Breadcrumb (desktop only) */
.gd-breadcrumb {
  display: none;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  color: var(--gd-faint);
  margin-bottom: 14px;
}
@media (min-width: 1024px) { .gd-breadcrumb { display: flex; } }
.gd-breadcrumb-link { color: var(--gd-faint); text-decoration: none; }
.gd-breadcrumb-sep { color: #d6c2a8; }
.gd-breadcrumb-current { color: var(--gd-ink); font-weight: 600; }

/* Page title */
.gd-page-title {
  font-family: "Cormorant Garamond", "Georgia", serif;
  font-weight: 500;
  font-size: 28px;
  line-height: 1.1;
  letter-spacing: -0.005em;
  color: var(--gd-ink);
  margin: 0 0 4px;
}
@media (min-width: 1024px) { .gd-page-title { font-size: 36px; } }
.gd-page-sub {
  font-size: 13.5px;
  color: var(--gd-muted);
  margin: 0 0 22px;
  line-height: 1.55;
}

/* Recap card */
.gd-recap {
  display: grid;
  grid-template-columns: 72px 1fr;
  gap: 14px;
  background: #fff;
  border: 1px solid var(--gd-line);
  border-radius: 14px;
  padding: 14px;
  align-items: center;
  margin-bottom: 22px;
}
.gd-recap-thumb {
  width: 72px; height: 72px;
  border-radius: 10px;
  background: radial-gradient(120% 100% at 25% 0%, #fdf2e9 0%, #ffe4d6 55%, #f6dcc2 100%);
  position: relative;
  overflow: hidden;
  flex-shrink: 0;
}
.gd-recap-thumb-img,
.gd-aside-thumb-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.gd-recap-thumb-id {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: "Cormorant Garamond", "Georgia", serif;
  font-size: 48px;
  color: rgba(196, 90, 63,0.32);
  line-height: 1;
}
.gd-recap-body { min-width: 0; }
.gd-recap-name {
  font-family: "Cormorant Garamond", "Georgia", serif;
  font-weight: 500;
  font-size: 19px;
  line-height: 1.15;
  margin: 0 0 4px;
  color: var(--gd-ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.gd-recap-dates {
  font-size: 13px;
  color: var(--gd-ink);
  font-weight: 600;
  line-height: 1.35;
}
.gd-recap-guests {
  font-size: 12px;
  color: var(--gd-muted);
  margin-top: 2px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.gd-recap-edit-link {
  color: var(--gd-accent-text);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 3px;
  font-size: 13px;
  min-height: 44px;
  min-width: 44px;
  padding: 8px 10px;
  margin: -8px 0;
  border-radius: 8px;
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

/* Form sections */
.gd-fset { margin-top: 28px; }
.gd-fset:first-child { margin-top: 0; }
.gd-fset-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}
.gd-fset-head h3 {
  color: var(--gd-ink);
  font-family: "Cormorant Garamond", "Georgia", serif;
  font-weight: 500;
  font-size: 22px;
  line-height: 1.15;
  margin: 0;
  letter-spacing: -0.005em;
}
.gd-fset-head small { font-size: 12px; color: var(--gd-faint); }

.gd-field { margin-bottom: 12px; }
.gd-field-label {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 600;
  color: var(--gd-muted);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  margin-bottom: 6px;
}
.gd-input {
  width: 100%;
  background: #fff;
  border: 1.5px solid var(--gd-line-strong);
  border-radius: 12px;
  padding: 13px 14px;
  min-height: 48px;
  font-family: inherit;
  font-size: 16px;
  color: var(--gd-ink);
  outline: none;
  transition: border-color .18s ease, box-shadow .18s ease;
  -webkit-appearance: none;
  box-sizing: border-box;
}
.gd-input::placeholder { color: #aaa097; }
.gd-input:focus {
  border-color: var(--gd-accent-text);
  box-shadow: 0 0 0 4px rgba(196, 90, 63,0.12);
}
.gd-input--error { border-color: var(--gd-danger) !important; }
.gd-input-help {
  font-size: 11.5px;
  color: var(--gd-faint);
  margin-top: 4px;
  line-height: 1.4;
}
.gd-input-help.error { color: var(--gd-danger); }
.gd-input-help.success { color: var(--gd-success); font-weight: 600; }

/* Phone row */
.gd-row { display: grid; grid-template-columns: 110px 1fr; gap: 8px; }
.gd-input--error-wrap .gd-dial select,
.gd-input--error-wrap .gd-input { border-color: var(--gd-accent-text); }

.gd-dial { position: relative; }
.gd-dial select {
  width: 100%;
  background: #fff;
  border: 1.5px solid var(--gd-line-strong);
  border-radius: 12px;
  padding: 13px 28px 13px 14px;
  min-height: 48px;
  font-family: inherit;
  font-size: 16px;
  color: var(--gd-ink);
  font-weight: 600;
  appearance: none;
  -webkit-appearance: none;
  cursor: pointer;
  outline: none;
  box-sizing: border-box;
}
.gd-dial select:focus {
  border-color: var(--gd-accent-text);
  box-shadow: 0 0 0 4px rgba(196, 90, 63,0.12);
}
.gd-dial::after {
  content: "";
  position: absolute;
  right: 12px; top: 50%;
  width: 8px; height: 8px;
  border-right: 1.5px solid var(--gd-ink);
  border-bottom: 1.5px solid var(--gd-ink);
  transform: translateY(-75%) rotate(45deg);
  pointer-events: none;
}

/* Progressive disclosure */
.gd-disclosures { display: grid; gap: 8px; }
.gd-disclosure {
  background: #fff;
  border: 1px solid var(--gd-line);
  border-radius: 12px;
  overflow: hidden;
}
.gd-disclosure-trigger {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  background: transparent;
  border: 0;
  padding: 13px 16px;
  font-family: inherit;
  font-size: 14px;
  font-weight: 600;
  color: var(--gd-ink);
  cursor: pointer;
  text-align: left;
  gap: 12px;
}
.gd-disc-side {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 12.5px;
  font-weight: 500;
  color: var(--gd-faint);
  flex-shrink: 0;
}
.gd-disclosure-trigger svg { color: var(--gd-faint); transition: transform .2s ease; }
.gd-disclosure.open .gd-disclosure-trigger svg { transform: rotate(180deg); }
.gd-disclosure-panel {
  display: none;
  padding: 0 16px 16px;
  border-top: 1px solid var(--gd-line);
}
.gd-disclosure.open .gd-disclosure-panel { display: block; }
.gd-disclosure-panel-pad-top { padding-top: 14px; }
/* Phones: title on one line, hint under it, arrow at the right. The hint and arrow leave their wrapper to join the row grid. */
@media (max-width: 639px) {
  .gd-disclosure-trigger { display: grid; grid-template-columns: minmax(0, 1fr) auto; row-gap: 2px; align-content: center; min-height: 44px; }
  .gd-disclosure-trigger > span:first-child { grid-column: 1; grid-row: 1; }
  .gd-disclosure-trigger .gd-disc-side { display: contents; }
  .gd-disclosure-trigger .gd-disc-side > span { grid-column: 1; grid-row: 2; padding-left: 24px; font-size: 12.5px; font-weight: 500; line-height: 18px; color: var(--gd-faint); }
  .gd-disclosure-trigger .gd-disc-side > svg { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
}

/* Pill badge */
.gd-pill {
  background: var(--gd-peach);
  color: var(--gd-accent-text);
  font-size: 11px;
  font-weight: 700;
  padding: 3px 8px;
  border-radius: 999px;
  letter-spacing: 0.04em;
}

/* TASK-102118: celebratory green savings chip after a coupon applies */
.gd-promo-chip {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 10px;
  padding: 10px 12px 10px 14px;
  background: var(--gd-success-bg);
  border: 1px solid var(--gd-success-border);
  border-radius: 12px;
  color: var(--gd-success);
  font-size: 13.5px;
  font-weight: 700;
  animation: gd-chip-pop .25s ease-out;
}
.gd-promo-chip-x {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 32px;
  min-height: 32px;
  border: 1px solid var(--gd-success-border);
  border-radius: 999px;
  background: #fff;
  color: var(--gd-success);
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
  font-family: inherit;
}
@keyframes gd-chip-pop {
  from { opacity: 0; transform: scale(.96) translateY(-2px); }
  to { opacity: 1; transform: scale(1) translateY(0); }
}
@media (prefers-reduced-motion: reduce) {
  .gd-promo-chip { animation: none; }
}

/* Inline input (promo/referral) */
.gd-inline-input {
  display: flex;
  border: 1.5px solid var(--gd-line-strong);
  border-radius: 12px;
  overflow: hidden;
  background: #fff;
}
.gd-inline-input input {
  flex: 1;
  border: 0;
  padding: 12px 14px;
  min-height: 44px;
  font-family: inherit;
  font-size: 16px;
  color: var(--gd-ink);
  outline: none;
  background: transparent;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}
.gd-inline-input input::placeholder { text-transform: none; letter-spacing: 0; color: #aaa097; }
.gd-inline-input button {
  background: var(--gd-ink);
  color: var(--gd-ivory);
  border: 0;
  padding: 0 18px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  white-space: nowrap;
}
.gd-inline-input button[disabled] { background: var(--gd-line-strong); color: var(--gd-faint); cursor: not-allowed; }

/* Add-on checklist */
.gd-addon {
  display: grid;
  grid-template-columns: 22px 1fr auto;
  gap: 12px;
  padding: 12px 0;
  border-top: 1px solid var(--gd-line);
  align-items: center;
}
.gd-addon:first-child { border-top: 0; }
.gd-addon-name { font-size: 14px; font-weight: 600; color: var(--gd-ink); line-height: 1.3; }
.gd-addon-desc { font-size: 12px; color: var(--gd-faint); line-height: 1.4; margin-top: 2px; }
.gd-addon-price { font-size: 14px; color: var(--gd-ink); font-weight: 600; font-variant-numeric: tabular-nums; }
/* TASK-1775: add-on +/- tap targets ≥48px (moved from UnitBookingWidget) */
.gd-addon-qty {
  display: flex;
  align-items: center;
  gap: 8px;
  justify-content: flex-end;
  margin-top: 6px;
}
.gd-addon-qty-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 48px;
  min-height: 48px;
  padding: 0;
  border: 1px solid var(--gd-line, #e8e0d8);
  border-radius: 10px;
  background: #fff;
  color: var(--gd-ink);
  font-size: 20px;
  font-weight: 600;
  line-height: 1;
  cursor: pointer;
  font-family: inherit;
}
.gd-addon-qty-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.gd-addon-qty-val {
  min-width: 1.5rem;
  text-align: center;
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

/* Custom checkbox */
.gd-check {
  width: 22px; height: 22px;
  border: 1.5px solid var(--gd-line-strong);
  border-radius: 6px;
  background: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  cursor: pointer;
  transition: all .15s ease;
}
.gd-check.checked {
  background: var(--gd-coral);
  border-color: var(--gd-coral);
  color: var(--text-on-cta, #fff);
}
.gd-check svg { opacity: 0; }
.gd-check.checked svg { opacity: 1; }

/* Consent block */
.gd-consent { margin-top: 22px; display: grid; gap: 12px; }
/* TASK-102395: consent rows are full-card tap targets — never less than 48px
   even if padding is restyled, so touch users can't hit a 12px-hitbox trap. */
.gd-consent-row {
  display: grid;
  grid-template-columns: 22px 1fr;
  gap: 12px;
  padding: 14px 16px;
  min-height: 48px;
  align-items: center;
  border: 1.5px solid var(--gd-line-strong);
  border-radius: 12px;
  background: #fff;
  cursor: pointer;
  transition: border-color .18s ease;
  position: relative;
}
.gd-consent-row input { width: 22px; height: 22px; accent-color: var(--gd-coral); cursor: pointer; }
.gd-consent-row label { cursor: pointer; display: inline-block; min-height: 44px; align-content: center; }
.gd-consent-row:focus-within { outline: 2px solid var(--gd-ink); outline-offset: 3px; }
/* Phones: the label's hit area covers the whole row, so every consent row ticks wherever it is tapped. Links and buttons stay on top and only do their own job. */
@media (max-width: 639px) {
  .gd-consent-row label::after { content: ''; position: absolute; inset: 0; }
  .gd-consent-row :is(a, button, input, summary) { position: relative; z-index: 1; }
}
.gd-consent-row.required { border-color: var(--gd-accent-text); background: #fff8f2; }
.gd-consent-row.checked { border-color: var(--gd-success); background: var(--gd-success-bg); }
.gd-consent-flash { animation: gd-consent-flash 1.2s ease-out; }
@keyframes gd-consent-flash {
  0%   { box-shadow: 0 0 0 0 rgba(196, 90, 63, 0); }
  25%  { box-shadow: 0 0 0 4px rgba(196, 90, 63, 0.35); }
  100% { box-shadow: 0 0 0 0 rgba(196, 90, 63, 0); }
}
.gd-consent-body { font-size: 13px; color: var(--gd-ink-soft); line-height: 1.5; }
.gd-consent-body b { color: var(--gd-ink); font-weight: 600; }
.gd-consent-links { display: flex; flex-wrap: wrap; align-items: center; gap: 0 8px; margin-top: 2px; }
.gd-consent-link {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding-inline: 2px;
  color: var(--gd-accent-text);
  font-weight: 600;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.gd-consent-tag {
  display: inline-flex;
  align-items: center;
  font-size: 10px;
  font-weight: 700;
  color: var(--gd-accent-text);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  margin-top: 2px;
}

/* Aside (desktop sticky) */
.gd-aside {
  display: none;
  background: #fff;
  border: 1px solid var(--gd-line);
  border-radius: 18px;
  padding: 22px;
  box-shadow: 0 12px 28px rgba(26,26,46,0.07), 0 4px 12px rgba(26,26,46,0.04);
  position: sticky;
  /* The site navbar is position:fixed (116px, measured live into --measured-nav-height). A bare 24px stuck the aside UNDER it,
     so the Pay button could sit behind the navbar where a tap landed on the navbar and did nothing. */
  top: calc(var(--measured-nav-height, var(--nav-height, 116px)) + 16px);
}
@media (min-width: 1024px) { .gd-aside { display: block; } }
/* Anything the page scrolls or focuses (keyboard Tab, scrollIntoView after a failed check) lands BELOW the fixed navbar and ABOVE sticky Pay + DPDP cookie bars. */
.gd-page :is(.gd-pay, .gd-consent-row, input, select, textarea, button, [tabindex="-1"]) {
  scroll-margin-top: calc(var(--measured-nav-height, var(--nav-height, 116px)) + 16px);
  scroll-margin-bottom: calc(var(--pp-sticky-bar-offset, 0px) + var(--atlas-cookie-bar-h, 0px) + 24px);
}
/* GUEST-184: Enforce 16px mobile font-size on Checkout inputs/selects/textareas to prevent iOS Safari auto-zoom. */
@media (max-width: 767px) {
  .gd-page input:not([type="checkbox"]):not([type="radio"]),
  .gd-page textarea,
  .gd-page select {
    font-size: 16px;
  }
}

.gd-aside-recap {
  display: grid;
  grid-template-columns: 56px 1fr;
  gap: 12px;
  padding-bottom: 16px;
  margin-bottom: 16px;
  border-bottom: 1px solid var(--gd-line);
  align-items: center;
}
.gd-aside-thumb {
  width: 56px; height: 56px;
  border-radius: 10px;
  background: radial-gradient(120% 100% at 25% 0%, #fdf2e9 0%, #ffe4d6 55%, #f6dcc2 100%);
  position: relative;
  overflow: hidden;
}
.gd-aside-thumb-id {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: "Cormorant Garamond", "Georgia", serif;
  font-size: 36px;
  color: rgba(196, 90, 63,0.32);
  line-height: 1;
}
.gd-aside-stay-name {
  color: var(--gd-ink);
  font-family: "Cormorant Garamond", "Georgia", serif;
  font-weight: 500;
  font-size: 17px;
  line-height: 1.15;
  margin: 0;
}
.gd-aside-stay-dates { font-size: 12.5px; color: var(--gd-muted); margin-top: 2px; }

/* Price rows */
.gd-price-details { margin-bottom: 14px; border: 1px solid var(--gd-line); border-radius: 14px; background: var(--bg-surface); padding: 0 12px; }
.gd-price-details > summary { min-height: 44px; display: flex; align-items: center; justify-content: space-between; gap: 12px; cursor: pointer; font-size: 13px; font-weight: 700; color: var(--gd-ink); }
.gd-price-details > summary::before { content: '▸'; }
.gd-price-details[open] > summary::before { content: '▾'; }
.gd-price-details > summary > span { flex: 1; }
.gd-price-details .gd-price-total { padding-bottom: 12px; }
@media (max-width: 639px) {
  .gd-page .gd-page-title { font-size: 22px; line-height: 28px; }
  .gd-page .gd-page-sub { font-size: 13px; line-height: 18px; }
  .gd-page .gd-recap { padding: 12px; grid-template-columns: 56px 1fr; }
  .gd-page .gd-recap-thumb { width: 56px; height: 56px; }
  .gd-page [data-testid="book-direct-perks"] { padding: 10px 12px; }
  .gd-page [data-testid="book-direct-perks"] .grid { font-size: 13px; line-height: 18px; }
}
.gd-price-rows { display: grid; gap: 10px; font-size: 13.5px; color: var(--gd-muted); }
.gd-price-row {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 10px;
}
.gd-price-row .num { font-variant-numeric: tabular-nums; }
.gd-price-row .desc { display: flex; flex-direction: column; }
.gd-price-row .desc small { font-size: 11.5px; color: var(--gd-faint); line-height: 1.3; }
.gd-price-row.save { color: var(--gd-success); font-weight: 600; }
.gd-price-row.gst { color: var(--gd-muted); }

.gd-price-total {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1.5px solid var(--gd-line);
}
.gd-price-total .label {
  font-family: "Cormorant Garamond", "Georgia", serif;
  font-weight: 500;
  font-size: 22px;
  color: var(--gd-ink);
  letter-spacing: -0.005em;
}
.gd-price-total .num {
  font-size: 28px;
  font-weight: 700;
  color: var(--gd-ink);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.005em;
  line-height: 1;
}
.gd-price-total .num-sub {
  display: block;
  font-size: 11px;
  color: var(--gd-faint);
  font-weight: 500;
  text-align: right;
  margin-top: 4px;
  letter-spacing: 0.02em;
}

/* Pay CTA — use tenant fill/label together; neutral body and error text stay readable. */
.gd-pay {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: 100%;
  margin-top: 20px;
  background: var(--gd-coral);
  color: var(--text-on-cta, #fff);
  border: 0;
  border-radius: 14px;
  padding: 16px 20px;
  font-family: inherit;
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.005em;
  cursor: pointer;
  box-shadow: 0 4px 14px rgba(196, 90, 63,0.28), 0 1px 3px rgba(196, 90, 63,0.12);
  transition: all .2s ease;
}
.gd-pay:hover:not(:disabled) { background: var(--gd-coral-dark); }
.gd-pay:focus-visible { outline: 2px solid var(--gd-coral); outline-offset: 3px; box-shadow: none; }
.gd-pay[disabled] { background: #d4c6b8; color: #493a32; cursor: not-allowed; box-shadow: none; }
.gd-pay .num { font-variant-numeric: tabular-nums; }
.gd-pay-microcopy {
  margin-top: 12px;
  font-size: 12px;
  color: var(--gd-muted);
  line-height: 1.5;
  text-align: center;
}
.gd-pay-microcopy b { color: var(--gd-ink); font-weight: 600; }

/* Trust band */
.gd-trust {
  margin-top: 18px;
  padding-top: 16px;
  border-top: 1px solid var(--gd-line);
  display: grid;
  gap: 10px;
}
.gd-trust-row {
  display: grid;
  grid-template-columns: 18px 1fr;
  gap: 10px;
  align-items: flex-start;
  font-size: 12.5px;
  line-height: 1.45;
  color: var(--gd-ink-soft);
}
.gd-trust-row svg { color: var(--gd-success); flex-shrink: 0; margin-top: 2px; }
.gd-trust-row b { color: var(--gd-ink); font-weight: 600; }
.gd-trust-row a { color: var(--gd-accent-text); font-weight: 600; text-decoration: none; }
@media (max-width: 1023px) {
  .gd-trust-row a { display: inline-flex; align-items: center; min-height: 44px; }
}
.gd-trust--mobile { display: none; }
@media (max-width: 1023px) { .gd-trust--mobile { display: grid; } }

/* Security badges (TASK-102074) */
.gd-sec {
  margin-top: 14px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
}
.gd-sec-label {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #765b45;
}
.gd-sec-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
}
.gd-sec-pill {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  background: var(--gd-ivory);
  border: 1px solid var(--gd-line);
  border-radius: 999px;
  font-size: 10.5px;
  font-weight: 600;
  color: var(--gd-ink-soft);
  line-height: 1.2;
  white-space: nowrap;
}
.gd-sec-pill svg { color: var(--gd-success); flex-shrink: 0; }
.gd-sec--mobile { display: none; }
@media (max-width: 1023px) { .gd-sec--mobile { display: flex; } }

/* Pay rail */
.gd-pay-rail {
  margin-top: 14px;
  padding: 10px 12px;
  background: var(--gd-ivory);
  border: 1px solid var(--gd-line);
  border-radius: 10px;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 11px;
}
.gd-pay-rail-label {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #765b45;
}
.gd-pay-rail-badges {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.gd-pay-mark {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  background: #fff;
  border: 1px solid var(--gd-line);
  border-radius: 5px;
  font-size: 10px;
  font-weight: 700;
  color: var(--gd-ink);
  letter-spacing: 0.04em;
}
.gd-pay-mark.razorpay { color: #072654; }
.gd-pay-mark--upi { color: #5f259f; font-weight: 800; }
.gd-pay-mark--gpay { color: #1a73e8; }
.gd-pay-mark--phonepe { color: #5f259f; }
.gd-pay-mark--paytm { color: #002e6e; }
.gd-pay-mark--bhim { color: #00796b; }
.gd-pay-mark--cards { color: #4a5568; }
.gd-pay-mark--visa { color: #1a1f71; }
.gd-pay-mark--mastercard { color: #eb001b; }
.gd-pay-mark--rupay { color: #097939; }
.gd-pay-mark--netbanking { color: #2d3748; }
.gd-pay-rail--mobile { display: flex; }
@media (min-width: 1024px) { .gd-pay-rail--mobile { display: none; } }

/* Inline error banner */
.gd-banner {
  padding: 14px 16px;
  background: var(--gd-danger-bg);
  border: 1px solid var(--gd-danger-border);
  border-radius: 12px;
  display: grid;
  grid-template-columns: 20px 1fr;
  gap: 10px;
  font-size: 13px;
  color: #6b1e1a;
  line-height: 1.45;
  align-items: start;
  margin-top: 16px;
}
.gd-banner svg { color: var(--gd-danger); margin-top: 2px; }
.gd-banner b { color: #6b1e1a; font-weight: 700; }
.gd-banner a { color: var(--gd-danger); font-weight: 600; text-decoration: underline; }

/* Founder ruling 2026-10-19: house rules card (required tick before Pay) */
.gd-rules {
  margin-top: 22px;
  padding: 16px;
  border: 1px solid var(--gd-line-strong);
  border-radius: 14px;
  background: #fff;
  display: grid;
  gap: 10px;
}
.gd-rules-title { margin: 0; font-size: 15px; font-weight: 700; color: var(--gd-ink); }
.gd-rules-chips { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.gd-rules-chip {
  font-size: 12.5px; font-weight: 600; padding: 4px 10px; border-radius: 999px;
  border: 1px solid var(--gd-line-strong); color: var(--gd-ink-soft); background: var(--gd-ivory);
}
.gd-rules-chip--no { color: #8a2a17; background: #fff1ec; border-color: #f1c2b3; }
.gd-rules-chip--ok { color: var(--gd-success); background: var(--gd-success-bg); border-color: var(--gd-success-border); }
.gd-rules-text { margin: 0; font-size: 13.5px; line-height: 1.55; color: var(--gd-ink-soft); white-space: pre-line; }
.gd-rules-more { display: inline-flex; align-items: center; min-height: 44px; background: none; border: none; padding: 10px 0; color: var(--gd-accent-text); font-weight: 600; font-size: 13px; cursor: pointer; text-decoration: underline; vertical-align: middle; }
.gd-rules-pdf { margin: 0; font-size: 13px; }
.gd-rules-pdf a { color: var(--gd-accent-text); font-weight: 600; }
.gd-rules .gd-consent-row { margin-top: 2px; }

/* Founder ruling 2026-10-19: "Payment didn't go through" panel (Try again + message the host) */
.gd-banner.gd-fail { grid-template-columns: 1fr; padding: 16px; }
.gd-fail-title { display: block; font-size: 16px; margin-bottom: 2px; }
.gd-fail-sub, .gd-fail-hold, .gd-fail-note { display: block; }
.gd-fail-hold { margin-top: 4px; font-weight: 600; }
.gd-fail-note { margin-top: 8px; font-size: 12px; color: var(--gd-muted); }
.gd-fail-actions { margin-top: 12px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.gd-fail-try {
  min-height: 44px; padding: 0 20px; border-radius: 10px; border: none; cursor: pointer;
  background: var(--gd-coral); color: #fff; font-weight: 700; font-size: 14px;
}
.gd-fail-try:disabled { opacity: .6; cursor: default; }
.gd-banner a.gd-fail-fallback {
  min-height: 44px; padding: 0 20px; border-radius: 10px; display: inline-flex; align-items: center;
  background: #047857; color: #fff; text-decoration: none; font-weight: 700; font-size: 14px;
}
.gd-banner a.gd-fail-host {
  min-height: 44px; padding: 0 18px; border-radius: 10px; display: inline-flex; align-items: center;
  border: 1.5px solid var(--gd-ink); color: var(--gd-ink); background: #fff; text-decoration: none; font-weight: 700; font-size: 14px;
}

/* Resume payment button */
.gd-resume-btn {
  background: none;
  border: none;
  color: var(--gd-accent-text);
  font-weight: 600;
  font-size: 13px;
  cursor: pointer;
  text-decoration: underline;
  padding: 0;
  font-family: inherit;
}

/* Mobile sticky bottom bar */
.gd-mobile-bar {
  position: fixed;
  left: 0; right: 0; bottom: 0;
  z-index: 50;
  background: rgba(255, 248, 231,0.97);
  backdrop-filter: blur(10px);
  border-top: 1px solid var(--gd-line);
  padding: 12px 16px max(12px, env(safe-area-inset-bottom));
  display: flex;
  gap: 12px;
  align-items: center;
  box-shadow: 0 -8px 24px rgba(26,26,46,0.08);
}
@media (min-width: 1024px) { .gd-mobile-bar { display: none; } }
/* Tablet: the bar is the Pay button here; keep it in the page so it never floats over a form field. */
@media (min-width: 768px) and (max-width: 1023px) {
  .gd-mobile-bar { position: static; }
  .gd-layout { padding-bottom: 32px; }
}
.gd-mobile-bar-clock {
  display: flex;
  flex: 0 0 auto;
  flex-direction: column;
  align-items: flex-start;
  gap: 0;
}
.gd-mobile-bar-clock b {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-weight: 700;
  font-size: 15px;
  color: var(--gd-accent-text);
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.04em;
  line-height: 1;
}
.gd-mobile-bar-clock small {
  font-size: 10px;
  color: var(--gd-faint);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  font-weight: 600;
  margin-top: 3px;
}
.gd-mobile-bar-cta {
  flex: 1 1 auto;
  width: 100%;
  min-height: 48px;
  background: var(--gd-coral);
  color: var(--text-on-cta, #fff);
  border: 0;
  border-radius: 12px;
  padding: 14px 16px;
  font-family: inherit;
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  box-shadow: 0 4px 12px rgba(196, 90, 63,0.28);
}
.gd-mobile-bar-cta:focus-visible { outline: 2px solid var(--gd-coral); outline-offset: 2px; box-shadow: none; }
.gd-mobile-bar-cta[disabled] { background: #d4c6b8; color: #493a32; box-shadow: none; cursor: not-allowed; }
.gd-mobile-bar-cta .num { font-variant-numeric: tabular-nums; }
`;

export default GuestDetailsPage;
