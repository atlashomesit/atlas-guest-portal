import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Clock, DoorOpen, Search } from 'lucide-react';
import { getTenantContext } from "../tenant/tenantContext";
import { getTenantListingAddress, getTenantOverrides } from "../tenant/tenantOverrides";
import { useLocation, useParams, useSearchParams, Link } from "react-router-dom";
import { useRegisterGuestStayMeta } from "@/contexts/GuestStayContext";
import { QRCodeSVG } from "qrcode.react"; // TASK-1476
import { CopyableInfoRow, WifiScanToConnect } from "@/components/stay/StayAccessCopy"; // GUEST-039
import GuestDepositHoldCard, { type GuestDepositHold } from "@/components/stay/GuestDepositHoldCard"; // PAY-006
import SEO from "../components/SEO";
import WeatherWidget from "../components/WeatherWidget";
import ErrorDisplay, { type ErrorResponse as ApiErrorResponse, type RecoveryAction as ApiRecoveryAction } from "../components/ErrorDisplay";
import { track } from "../lib/events";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { MidStayPulseCard } from "../components/booking/MidStayPulseCard";
import { getRuntimeConfig, hasRuntimeConfig } from "../runtime-config";
import { buildHomeUnitPath, getPropertySlug } from "../utils/navigation";
import { messageFromApiResponse } from "../utils/serverErrorFromResponse";
import { getContactEmail, getContactPhone, hasHostContact } from "../config/contact";
import { RatePlanCancellationTimeline } from "@/components/booking/CancellationMilestoneTimeline";
import type { RatePlanCancellationTierDto } from "@/api/pricingClient";
import {
  REFUND_CANCELLATION_RECEIVED_MESSAGE,
  REFUND_CANCELLATION_REQUEST_DISCLOSURE,
} from "../config/refundPolicyTimelines";
import { useGuestBookingQrToken } from "../hooks/useGuestBookingQrToken";
import ArrivalPassCard from "../components/booking/ArrivalPassCard"; // GUEST-140
import { formatCurrency } from "../utils/formatting";
import { formatPackageItemBasis } from "../utils/packageBasisLabel";
import { DormGenderAckLine } from "../components/hostel/DormGenderAckLine";
import { resolveBookingPlanTerms } from "../utils/bookingPlanTerms";
import GuestMessageThread from "../components/messaging/GuestMessageThread";
import GuestGuidebook from "../components/GuestGuidebook"; // TASK-4510
import EmergencySafetyCard, { type SafetyEmergencyData } from "../components/booking/EmergencySafetyCard";
import CustomWelcomePoliciesCard, { type CustomWelcomePoliciesData } from "../components/booking/CustomWelcomePoliciesCard";
import type { GuidebookLocalPin } from "../components/GuestGuidebookLocalArea";
import AddToHomeScreenCard from "../components/booking/AddToHomeScreenCard";
import GuestDietarySelector, { type GuestMealPreferences } from "../components/bnb/GuestDietarySelector"; // BNB-002 / BNB-009
import DailyCleaningOptOutCard from "../components/booking/DailyCleaningOptOutCard"; // BNB-035 / ENG-090
import PreArrivalRoomPreferencesCard from "../components/booking/PreArrivalRoomPreferencesCard"; // BNB-036 / ENG-090
import RefundStatusTracker, { type GuestRefund } from "../components/booking/RefundStatusTracker"; // PAY-009
import StayExtensionCard from "../components/booking/StayExtensionCard"; // GUEST-089
import StayModifyCard from "../components/booking/StayModifyCard"; // BNB-103
import { getAvailableLanguages, getLanguageName, translate, type Language } from "../i18n/i18n"; // GUEST-094
import { useTranslation } from "../i18n";
import { BookingGstDetailsCard } from "../components/booking/BookingGstDetailsCard"; // GUEST-084
import { CoTravellersCard, type BookingCoTraveller } from "../components/booking/CoTravellersCard"; // GUEST-086
import { PhoneFold } from "../components/booking/PhoneFold";
import { SelfCheckoutCard } from "../components/booking/SelfCheckoutCard"; // GUEST-087 / GUEST-105
import { GiftCertificateRedeemCard } from "../components/booking/GiftCertificateRedeemCard"; // BNB-085
import { ArrivalPhotoGuideCard, type ArrivalGuidePhoto } from "../components/booking/ArrivalPhotoGuideCard"; // GUEST-113
import { InstantRescheduleCard } from "../components/booking/InstantRescheduleCard"; // GUEST-117
import ListingMismatchClaimDialog from "../components/booking/ListingMismatchClaimDialog"; // MKT-125 / marketplace#1
import BunkPinReleaseGateBanner from "../components/booking/BunkPinReleaseGateBanner"; // HSL-058
import ExpressMobileCheckoutCard, { type ExpressCheckoutLineItem } from "../components/booking/ExpressMobileCheckoutCard"; // HTL-068
import { CompanionArrivalHub } from "../components/booking/CompanionArrivalHub"; // GUEST-106
import { StayServiceRequestsCard } from "../components/booking/StayServiceRequestsCard"; // GUEST-102
import { StaffTipCard } from "../components/booking/StaffTipCard"; // GUEST-108
import { PreArrivalExtrasCard } from "../components/booking/PreArrivalExtrasCard"; // GUEST-104
import { PreArrivalChecklistBar } from "../components/booking/PreArrivalChecklistBar"; // GUEST-139
import { PostBookingExtras } from "../components/booking/PostBookingExtras";
import { LuggageRequestCard } from "../components/booking/LuggageRequestCard";
import { PrivateGuestCheckInLinksCard, type PrivateCheckInGuestLink } from "../components/booking/PrivateGuestCheckInLinksCard";
import { RegisterExtraGuestCard } from "../components/booking/RegisterExtraGuestCard";
import {
  DeviceTrustOtpPrompt,
  GuestPortalWave20Section,
  SignedRegistrationPdfButton,
} from "../components/booking/GuestPortalWave20Cards";
import { WalletStayPassCard } from "../components/booking/WalletStayPassCard"; // GUEST-092 / STAY-018-FE
import { ArrivalEtaLiveCard, SpecialRequestsEditorCard } from "../components/booking/GuestPortalWave21Cards";
import { LostItemReportCard, type LostItemReport } from "../components/booking/LostItemReportCard"; // GUEST-093
import { TripSummaryShareCard } from "../components/booking/TripSummaryShareCard"; // GUEST-098
import BookingPaymentPlanCard, { type GuestBookingInstalment } from "../components/booking/BookingPaymentPlanCard";
import { guestErrorText, serverReason } from "@/utils/serverReason";
import { useIsGuestLinkPage } from "@/utils/guestLinkPage";
import {
  buildStayGuideHtml,
  openPrintableHtml,
  type StayGuidePrintArgs,
} from "../components/booking/StayGuidePrint"; // TASK-102057
import { resolveGoogleMapsLink } from "../utils/mapsUrl"; // TASK-10300076 / TASK-10300081

const GuestAssistant = lazy(() => import("../components/GuestAssistant")); // TASK-4415

/** Minimal shape of the non-standard `beforeinstallprompt` event — only `prompt()` is used here. */
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

/**
 * G3 journey 12: the API stores a guest's cancellation reason as "CANCELLATION_REQUEST — <reason>" (an internal marker for the host
 * queue), and "Guest requested cancellation" when none was typed. The guest sees only what they typed.
 */
function guestFacingRequestNote(note: string | null | undefined): string | null {
  const raw = (note ?? "").trim();
  if (!raw) return null;
  const stripped = raw.replace(/^CANCELLATION_REQUEST\s*[—–-]\s*/, "").trim();
  if (!stripped || stripped === "Guest requested cancellation") return null;
  return stripped;
}

/** Guest summary API returns ISO dates or formatted strings (e.g. "Sat, 3 May 2026") — normalize for ICS. */
function summaryDisplayDateToIso(displayDate: string): string {
  const t = displayDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const d = new Date(t);
  if (!Number.isNaN(d.getTime())) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
  return t;
}

function listingTimeToIcsHHMM(t: string | undefined, fallback: string): string {
  if (!t?.trim()) return fallback;
  const s = t.trim();
  const m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (m) return `${m[1].padStart(2, "0")}:${m[2]}`;
  return fallback;
}

/** TASK-102114: shared calendar-export model. Both the Google Calendar 1-click
 *  link and the .ics download (TASK-333) are built from the booking data
 *  already on screen — check-in time / property address / booking id are
 *  passed in, never invented. Stamps are floating IST local time. */
interface BookingCalendarEvent {
  checkinStamp: string;
  checkoutStamp: string;
  title: string;
  details: string;
  location: string;
}

function formatCalendarStamp(dateIso: string, timeHHMM: string): string {
  // dateIso is YYYY-MM-DD, timeHHMM is HH:MM (24h IST).
  const [y, m, d] = dateIso.split("-");
  const [h, min] = timeHHMM.split(":");
  return `${y}${m}${d}T${h}${min}00`;
}

function buildBookingCalendarEvent(args: {
  propertyName: string;
  bookingId: number | string;
  checkinDate: string;
  checkoutDate: string;
  checkInTime?: string;
  checkOutTime?: string;
  propertyAddress: string;
  hostPhone: string;
}): BookingCalendarEvent {
  const cinIso = summaryDisplayDateToIso(args.checkinDate);
  const coutIso = summaryDisplayDateToIso(args.checkoutDate);
  const cinTime = listingTimeToIcsHHMM(args.checkInTime, "14:00");
  const coutTime = listingTimeToIcsHHMM(args.checkOutTime, "12:00");
  const location = args.propertyAddress || args.propertyName;
  return {
    checkinStamp: formatCalendarStamp(cinIso, cinTime),
    checkoutStamp: formatCalendarStamp(coutIso, coutTime),
    title: translate('r5.bookingConfirm.calendarTitle', { propertyName: args.propertyName }),
    details:
      `Booking #${args.bookingId}. Check-in ${args.checkinDate} ${cinTime}. ` +
      `Check-out on ${args.checkoutDate}. Host: ${args.hostPhone}.`,
    location,
  };
}

function buildGoogleCalendarUrl(event: BookingCalendarEvent): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${event.checkinStamp}/${event.checkoutStamp}`,
    details: event.details,
    location: event.location,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function buildBookingIcsContent(args: {
  propertyName: string;
  bookingId: number | string;
  checkinDate: string;
  checkoutDate: string;
  checkInTime?: string;
  checkOutTime?: string;
  propertyAddress: string;
  hostPhone: string;
  uid: string;
  prodName: string;
}): string {
  const event = buildBookingCalendarEvent(args);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    `PRODID:-//${args.prodName}//BookingConfirmation//EN`,
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${args.uid}`,
    `DTSTART:${event.checkinStamp}`,
    `DTEND:${event.checkoutStamp}`,
    `SUMMARY:${event.title}`,
    `DESCRIPTION:${event.details}`,
    `LOCATION:${event.location}`,
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
}

/**
 * TASK-103121: Clean phone formatting with dial code / international format (+91 for India).
 */
// eslint-disable-next-line react-refresh/only-export-components -- co-located phone formatter
export function formatCleanInternationalPhone(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return trimmed;
  // If bare 10-digit Indian national number, format with +91
  if (digits.length === 10) {
    return `+91${digits}`;
  }
  // If 12 digits starting with 91
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+${digits}`;
  }
  if (trimmed.startsWith("+")) {
    return trimmed;
  }
  return `+${digits}`;
}

/**
 * TASK-103121: Standard clean phone digits for wa.me links:
 * - Digits only (no spaces, hyphens, plus signs or special characters)
 * - Standard international format without +
 * - Prepends 91 for 10-digit Indian numbers
 */
// eslint-disable-next-line react-refresh/only-export-components -- co-located phone formatter
export function cleanWaPhoneDigits(raw?: string | null): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

interface BookingSummary {
  bookingId: number;
  /** Omitted on very old API responses; pre-arrival link hidden if missing. */
  listingId?: number;
  guestId?: number;
  guestName: string;
  guestPhone?: string;
  guestEmail?: string;
  /** GUEST-172: booking creation timestamp (ISO) for 24h device-trust OTP step-up evaluation. */
  createdAtUtc?: string | null;
  createdAt?: string | null;
  bookingCreatedAtUtc?: string | null;
  requiresOtpStepUp?: boolean;
  /** GUEST-085: Actual staying guest when booked on someone else's behalf. */
  stayingGuestName?: string | null;
  stayingGuestPhone?: string | null;
  stayingGuestEmail?: string | null;
  propertyName: string;
  listingName: string;
  checkinDate: string;
  checkoutDate: string;
  nights: number;
  /** GUEST-143: guest count the server multiplies per-guest extras by. */
  guestsPlanned?: number;
  status: string;
  propertyAddress: string;
  propertyPhone: string;
  checkinInstructions: string;
  currency: string;
  totalAmount: number;
  hasSmartLock?: boolean;
  wifiVisible: boolean;
  wifiName?: string;
  wifiPassword?: string;
  /** GUEST-113: Step-by-step arrival guide photos revealed only when arrival reveal window is open. */
  arrivalGuidePhotos?: ArrivalGuidePhoto[] | null;
  canRevealArrivalSecrets?: boolean;
  /** Present when a non-voided GST invoice exists for this booking. */
  hasGstInvoice?: boolean;
  gstInvoiceNumber?: string | null;
  gstInvoiceTotal?: number | null;
  /** GUEST-084: B2B GST invoice company name & GSTIN. */
  companyName?: string | null;
  guestGstin?: string | null;
  gstLocked?: boolean;
  /** TASK-10300077: True when the host is GST-registered and guests may submit B2B GSTIN details. */
  canEditB2bGst?: boolean;
  /** STAY-004 / STAY-007: Booking-level GST invoice eligibility (host GSTIN + non-OTA prepaid). */
  canIssueGstInvoice?: boolean;
  /** STAY-004: Guest document availability metadata (proforma, POS orders, hostel split folio slots). */
  hasProformaInvoice?: boolean;
  posOrderCount?: number;
  hasPosOrders?: boolean;
  posOrders?: Array<{ id: number; orderNumber?: string | null }> | null;
  splitFolioSlots?: Array<{ slotIndex: number; sleeperName?: string | null; bedLabel?: string | null }> | null;
  bedsBooked?: number | null;
  /** STAY-013: Persisted opaque privacy-safe trip-summary share token. */
  tripSummaryShareToken?: string | null;
  /** STAY-017: Property IANA/Windows timezone ID & server departure-day flag for self-checkout. */
  propertyTimezoneId?: string | null;
  isDepartureDay?: boolean;
  /** STAY-019: Server flag indicating whether self-service stay extension is eligible. */
  canExtendStay?: boolean;
  /** TASK-10300105 / TASK-10300108: Server capability flags for self-service modification, reschedule, and cancellation. */
  canRequestModification?: boolean;
  canInstantReschedule?: boolean;
  canRequestCancellation?: boolean;
  /** TASK-10300077: Host business brand name for white-label stay display. */
  hostBrandName?: string | null;
  /** TASK-10300076: Host-configured Google Maps share/pin URL (preferred over raw address search). */
  googleMapsUrl?: string | null;
  /** GUEST-086: Co-travellers with shareable arrival-hub links. */
  coTravellers?: BookingCoTraveller[] | null;
  maxGuests?: number | null;
  maxAllowedCoTravellers?: number | null;
  /** GUEST-087: Timestamp when guest tapped "I have checked out". */
  guestReportedCheckoutAtUtc?: string | null;
  /** GUEST-089: Booking channel/source and online payment rail flag for self-service stay extension. */
  bookingSource?: string | null;
  isOtaBooking?: boolean;
  onlinePaymentEnabled?: boolean;
  /** TASK-1888: server-computed; show pre-arrival checklist when true. */
  preArrivalBriefingVisible?: boolean;
  /** GUEST-139: server flags for the pre-arrival checklist bar. */
  hasIdDocument?: boolean;
  hasArrivalTime?: boolean;
  houseRulesPending?: boolean;
  /** STAY-020: true only when a registration/house-rules signature actually exists on the server. */
  hasRegistrationSignature?: boolean;
  /** GUEST-005: server owns the near-checkout timing policy; absent means hidden. */
  checkoutBriefingVisible?: boolean;
  hoursUntilCheckin?: number;
  checkInTime?: string;
  checkOutTime?: string;
  nearbyLandmarks?: string[];
  /** GUEST-029: plan terms on the booking; rendered as plain words, ratePlanName is never shown. */
  ratePlanName?: string | null;
  mealPlanCode?: string | null;
  cancellationPolicy?: string | null;
  /** GUEST-068: the server's one wording of this booking's cancellation rule (same as the "Your booking" page). */
  cancellationHeadline?: string | null;
  cancellationDetail?: string | null;
  /** MRP-121: snapshotted multi-step tiered cancellation schedule for this booking. */
  cancellationTiers?: RatePlanCancellationTierDto[] | null;
  /** BNB-009: saved meal choices + whether to ask + the API's one list of options. Absent on older API builds (selector hidden). */
  mealPreferences?: GuestMealPreferences | null;
  /** PAY-009: refunds on this booking (newest first); empty/absent = no tracker. */
  refunds?: GuestRefund[];
  /** PAY-006: the refundable security-deposit card hold on this booking (status, amount, expiry); absent = no hold, no card. */
  depositHold?: GuestDepositHold | null;
  /** Generic listing house rules & refundable security deposit info from /api/guest/bookings/{id}/summary. */
  houseRulesText?: string | null;
  securityDepositAmount?: number | null;
  securityDepositCollectionMethod?: string | null;
  securityDepositNotice?: string | null;
  /** PAY-010: the guest said they paid the host's UPI link / QR; the host has not confirmed yet. NOT paid. */
  awaitingHostPaymentConfirmation?: boolean;
  /** PAY-097: the payment is held, not taken, until the host approves; the last moment they can. Absent otherwise. */
  hostApprovalDeadlineUtc?: string | null;
  /** TASK-1296: guest referral code (e.g. FRIEND42) for the WhatsApp share button. */
  guestReferralCode?: string;
  /** TASK-1490: ISO dates + coordinates for Open-Meteo weather widget. */
  checkinDateIso?: string;
  checkoutDateIso?: string;
  propertyLatitude?: number | null;
  propertyLongitude?: number | null;
  /** TASK-1254: Booking reference for self check-in flow (ExternalReservationId or neutral BK-{id} fallback). */
  bookingRef?: string;
  /** GUEST-053: Assigned smart-lock door code & key access on Stay Hub upon check-in completion. */
  doorCodeVisible?: boolean;
  /** MRP-041: Frozen package snapshot captured when booked on a website package rate plan. */
  includedPackage?: {
    title: string;
    description?: string | null;
    items: Array<{
      addOnServiceId?: number | null;
      label: string;
      basis: string;
      quantity: number;
    }>;
  } | null;
  doorCode?: string | null;
  /** HSL-102: why the door code is held back (hostel check-in gate); null when shown or nothing to hold. */
  doorCodeLockedReason?: string | null;
  doorCodeLabel?: string | null;
  /** MKT-125 / marketplace#1: Rebooking Assist & listing-mismatch claim fields. */
  rebookingAssistToken?: string | null;
  rebookingAssistUrl?: string | null;
  hasListingMismatchClaim?: boolean | null;
  listingMismatchCategory?: string | null;
  canClaimListingMismatch?: boolean | null;
  /** GUEST-138: not_applicable | preparing | ready; the server only sets the last two on check-in day. */
  roomReadinessStatus?: "not_applicable" | "preparing" | "ready" | null;
  /** TASK-2071: ISO 639-1 language code from guest profile. Null defaults to "en". */
  preferredLanguage?: string | null;
  // TASK-4510: Digital Guest Guidebook
  guidebookAppliancesText?: string | null;
  guidebookWifiTroubleshootingText?: string | null;
  guidebookTrashParkingText?: string | null;
  guidebookCheckoutChecklistText?: string | null;
  guidebookFoodThingsTodoText?: string | null;
  guidebookLocalAreaPins?: GuidebookLocalPin[] | null;
  /** CRM-150: reachability & repeat-stay opt-in booleans only (never raw phone). */
  guestHasDeliverablePhone?: boolean;
  marketingWhatsAppOptIn?: boolean;
  safetyEmergency?: SafetyEmergencyData | null;
  /** NOTIF-219: Per-tenant custom post-booking welcome, house policies & contacts (null when disabled or cancelled). */
  customWelcomePolicies?: CustomWelcomePoliciesData | null;
  /** HSL-011: when the guest confirmed the dorm gender rule (ISO) and which rule. */
  dormGenderAckAtUtc?: string | null;
  dormGenderAckPolicy?: "FemaleOnly" | "MaleOnly" | null;
  /** HSL-058: hostel bunk & door PIN pre-arrival check-in gate. */
  isDormBooking?: boolean;
  bunkPinReleaseGateEnabled?: boolean;
  bunkLabel?: string | null;
  doorPin?: string | null;
  /** HTL-068: express mobile checkout on departure day. */
  expressCheckoutEnabled?: boolean;
  expressCheckoutItems?: ExpressCheckoutLineItem[] | null;
  expressCheckoutPaidInr?: number | null;
  /** GUEST-133: staff UPI tipping only rendered when host configured a tip UPI VPA. */
  staffTipEnabled?: boolean;
  staffTipAllowedRoles?: Array<"caretaker" | "cook" | "housekeeping" | "team"> | null;
  /** GUEST-076 / GUEST-077: payment plan + monthly instalments. */
  paymentPlan?: string | null;
  balanceDueAtUtc?: string | null;
  depositPercent?: number | null;
  amountReceived?: number;
  balanceDue?: number;
  payLinkToken?: string | null;
  instalments?: GuestBookingInstalment[] | null;
  /** CLU-038: multi-room group booking reference & rooms list. */
  groupBookingId?: string | null;
  groupRooms?: Array<{
    bookingId: number;
    listingName: string;
    guests: number;
    totalAmount: number;
    status: string;
  }> | null;
}

const statusLabel: Record<string, { label?: string; labelKey?: string; color: string }> = {
  Confirmed: { get label() { return translate('sweep.confirmed'); }, color: "text-green-700 bg-green-50 border-green-200" },
  "Awaiting approval": { labelKey: 'r5.bookingConfirm.statusAwaitingApproval', color: "text-amber-800 bg-amber-50 border-amber-200" },
  CheckedIn: { labelKey: 'r5.bookingConfirm.statusCheckedIn', color: "text-blue-700 bg-blue-50 border-blue-200" },
  CheckedOut: { labelKey: 'r5.bookingConfirm.statusCheckedOut', color: "text-gray-700 bg-gray-50 border-gray-200" },
  Cancelled: { get label() { return translate('myBookings.tabCancelled'); }, color: "text-red-700 bg-red-50 border-red-200" },
};

function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation();
  const s = statusLabel[status] ?? { label: status, color: "text-gray-700 bg-gray-50 border-gray-200" };
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-sm font-medium border ${s.color}`}>
      {s.labelKey ? t(s.labelKey) : s.label}
    </span>
  );
}

function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  if (!value) return null;
  return (
    <div className="flex flex-col gap-0.5 py-3 border-b border-border-subtle last:border-0">
      <span className="text-xs text-text-muted uppercase tracking-wider font-medium">{label}</span>
      <span className={`text-sm text-text-primary ${mono ? "font-mono" : ""}`}>{value}</span>
    </div>
  );
}

// TASK-2071: pre-arrival UI strings by language
const PRE_ARRIVAL_STRINGS: Record<string, {
  heading: string; intro: string; checkinLabel: string; addressLabel: string;
  hostLabel: string; hostDesc: string; chatBtn: string; wifiLabel: string;
  landmarksLabel: string; viewListing: string; t1Hint: (date: string) => string; t1Fallback: string;
}> = {
  en: {
    get heading() { return translate('r5.bookingConfirm.beforeYouArrive'); }, intro: "You are checking in soon. Here is a quick reference for your stay — save this page or add to calendar below.",
    checkinLabel: "Check-in & check-out times", addressLabel: "Address", hostLabel: "Host contact",
    hostDesc: "Questions before you arrive? Message the property team.", chatBtn: "Send message",
    wifiLabel: "WiFi", landmarksLabel: "Nearby landmarks", viewListing: "View full listing & photos",
    t1Hint: (d) => `🏠 If you've opted in to stay reminders, we'll remind you on ${d} with check-in details by email.`,
    t1Fallback: "🏠 If you've opted in to stay reminders, we'll remind you the day before your stay with check-in details.",
  },
  hi: {
    heading: "आगमन से पहले", intro: "आप जल्द ही चेक-इन कर रहे हैं। यहाँ आपके प्रवास का त्वरित संदर्भ है — यह पृष्ठ सहेजें या नीचे कैलेंडर में जोड़ें।",
    checkinLabel: "चेक-इन और चेक-आउट का समय", addressLabel: "पता", hostLabel: "होस्ट से संपर्क करें",
    hostDesc: "आगमन से पहले प्रश्न हैं? संपत्ति टीम को संदेश करें।", chatBtn: "संदेश भेजें",
    wifiLabel: "WiFi", landmarksLabel: "नज़दीकी स्थान", viewListing: "पूरी लिस्टिंग और फ़ोटो देखें",
    t1Hint: (d) => `🏠 यदि आपने स्टे रिमाइंडर ऑप्ट-इन किया है, तो हम आपको ${d} को ईमेल द्वारा चेक-इन विवरण के साथ याद दिलाएंगे।`,
    t1Fallback: "🏠 यदि आपने स्टे रिमाइंडर ऑप्ट-इन किया है, तो हम आपके प्रवास के एक दिन पहले चेक-इन विवरण के साथ याद दिलाएंगे।",
  },
  te: {
    heading: "రాక ముందు", intro: "మీరు త్వరలో చెక్-ఇన్ చేస్తున్నారు. ఇది మీ వసతికి త్వరిత సూచన — ఈ పేజీని సేవ్ చేయండి లేదా క్రింద క్యాలెండర్‌కు జోడించండి।",
    checkinLabel: "చెక్-ఇన్ మరియు చెక్-అవుట్ సమయాలు", addressLabel: "చిరునామా", hostLabel: "హోస్ట్ సంపర్కం",
    hostDesc: "రాకముందు ప్రశ్నలు ఉన్నాయా? ఆస్తి బృందాన్ని సందేశించండి।", chatBtn: "సందేశం పంపండి",
    wifiLabel: "WiFi", landmarksLabel: "సమీప ప్రదేశాలు", viewListing: "పూర్తి లిస్టింగ్ & ఫోటోలు చూడండి",
    t1Hint: (d) => `🏠 మీరు స్టే రిమైండర్‌లకు ఆప్ట్-ఇన్ చేసినట్లయితే, మేము ${d}న ఇమెయిల్ ద్వారా చెక్-ఇన్ వివరాలతో మీకు గుర్తు చేస్తాము.`,
    t1Fallback: "🏠 మీరు స్టే రిమైండర్‌లకు ఆప్ట్-ఇన్ చేసినట్లయితే, మేము మీ వసతికి ముందు రోజు చెక్-ఇన్ వివరాలతో గుర్తు చేస్తాము.",
  },
};

interface ListingAddOnPublic {
  addOnServiceId: number;
  name: string;
  description?: string | null;
  price: number;
  priceType: string;
  category?: string | null;
  /** NEW-GCP-118: Date-scoped remaining stock returned by GET /listings/{id}/add-ons?checkIn&checkOut. */
  maxQuantity?: number | null;
  availableForDates?: number | null;
  maxPerNight?: number | null;
}

interface BookingPaymentStatusResponse {
  status: "Pending" | "Failed" | "Paid";
  failureReason?: string;
  failedAtUtc?: string;
  retryUrl?: string;
  bookingStatus?: string;
  holdExpiresAtUtc?: string | null;
}

type ApiErrorEnvelope = ApiErrorResponse & {
  recoveryActions?: ApiRecoveryAction[];
};

/** Why there is no booking on screen. Only the API's 404 means "not found"; every other failure is ours to own. */
type LoadFailure = "incompleteLink" | "notFound" | "unavailable";

const TERMINAL_OR_CONFIRMED_BOOKING_STATUSES = new Set([
  "confirmed",
  "checkedin",
  "checkedout",
  "cancelled",
  "canceled",
  "noshow",
]);

function isTerminalOrConfirmedBookingStatus(status?: string | null): boolean {
  const normalized = (status ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  return TERMINAL_OR_CONFIRMED_BOOKING_STATUSES.has(normalized);
}

function isInactiveStayCacheStatus(status?: string | null): boolean {
  const normalized = (status ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  return (
    normalized === "cancelled" ||
    normalized === "canceled" ||
    normalized === "checkedout" ||
    normalized === "noshow"
  );
}

function isCheckoutDateInPast(checkoutDateIso?: string | null): boolean {
  const iso = (checkoutDateIso ?? "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const todayIst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  return todayIst > iso;
}

function sanitizeOfflineCachedBooking(cached: BookingSummary): BookingSummary {
  const resolvedCheckoutIso = cached.checkoutDateIso ?? summaryDisplayDateToIso(cached.checkoutDate);
  if (isInactiveStayCacheStatus(cached.status) || isCheckoutDateInPast(resolvedCheckoutIso)) {
    return {
      ...cached,
      wifiVisible: false,
      wifiPassword: undefined,
      doorCodeVisible: false,
      doorCode: null,
      canRevealArrivalSecrets: false,
    };
  }
  return cached;
}

export default function BookingConfirmationPage() {
  const { t, language, intlLocale, formatNumber } = useTranslation();
  const [coTravellerCount, setCoTravellerCount] = useState<number | null>(null);
  const location = useLocation();
  const { bookingId } = useParams<{ bookingId: string }>();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("t");
  const bookingIdNum = bookingId ? Number(bookingId) : undefined;
  const [booking, setBooking] = useState<BookingSummary | null>(null);
  // STAY-026: Defer secondary /qr-token minting until /summary has resolved so the Arrival Hub renders first.
  const { qrToken, expiresAtUtc: qrExpiresAtUtc, loading: qrTokenLoading } = useGuestBookingQrToken(
    booking && Number.isFinite(bookingIdNum) ? bookingIdNum : undefined,
    booking ? (token ?? undefined) : undefined,
  );
  // TASK-4437: only encode the rotating qrToken, never the durable access token
  const qrEncodeToken = qrToken;
  const isGuestLinkPage = useIsGuestLinkPage();
  const summarySettledRef = useRef<Promise<void>>(Promise.resolve());
  // STAY-001: Never fall back to getTenantBrandName() ("Atlastays") on /booking/:id even when !isGuestLinkPage
  // on marketplace origin — stay documents (.ics, Stay Receipt, Stay Guide) and branding always belong to the host.
  const hostHeaderBrand = booking?.hostBrandName?.trim() || booking?.propertyName?.trim() || "";
  const brandName = hostHeaderBrand || "Your host";
  useRegisterGuestStayMeta(
    booking
      ? {
          hostBrandName: booking.hostBrandName?.trim() || booking.propertyName?.trim() || null,
          hostPhone: booking.propertyPhone?.trim() || null,
        }
      : null,
  );
  const [addOns, setAddOns] = useState<ListingAddOnPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailure, setLoadFailure] = useState<LoadFailure | null>(null);
  const [errorPayload, setErrorPayload] = useState<ApiErrorEnvelope | null>(null);
  const [pushState, setPushState] = useState<"idle" | "loading" | "done" | "error">("idle");
  const [pushMessage, setPushMessage] = useState<string>("");
  const [modCheckin, setModCheckin] = useState("");
  const [modCheckout, setModCheckout] = useState("");
  const [modGuests, setModGuests] = useState("");
  const [modNote, setModNote] = useState("");
  const [modSubmitting, setModSubmitting] = useState(false);
  const [modMessage, setModMessage] = useState<string>("");
  interface ModRequestSummary { id: number; requestedCheckinDateUtc: string; requestedCheckoutDateUtc: string; requestedGuestCount?: number | null; note?: string | null; status: string; decisionNote?: string | null; decisionMadeAtUtc?: string | null; createdAtUtc: string; isCancellation?: boolean; }
  const [modRequests, setModRequests] = useState<ModRequestSummary[]>([]);
  // TASK-350: guest self-service cancellation request
  const [cancelReason, setCancelReason] = useState("");
  const [cancelSubmitting, setCancelSubmitting] = useState(false);
  const [cancelMessage, setCancelMessage] = useState<string>("");
  const [cancelRequested, setCancelRequested] = useState(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [copyRefFeedback, setCopyRefFeedback] = useState(false);
  const [copyRefManual, setCopyRefManual] = useState(false);
  const [doorCodeCopied, setDoorCodeCopied] = useState(false);
  const [isOfflineCachedCopy, setIsOfflineCachedCopy] = useState(false);
  // GUEST-172: Device-trust OTP step-up state for older stay links (>24h) on unrecognized devices.
  const [deviceTrust, setDeviceTrust] = useState<{
    pendingMask: boolean;
    requiresOtpStepUp: boolean;
    maskedTarget: string;
    otpSent: boolean;
    busy: boolean;
    error: string | null;
    statusMessage: string | null;
    revealedDoorCode?: string | null;
    revealedWifiPassword?: string | null;
  }>({
    pendingMask: false,
    requiresOtpStepUp: false,
    maskedTarget: "",
    otpSent: false,
    busy: false,
    error: null,
    statusMessage: null,
  });
  const copyDoorCodeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (copyDoorCodeTimerRef.current) clearTimeout(copyDoorCodeTimerRef.current);
  }, []);
  const [shareLanguage, setShareLanguage] = useState<Language>("en");
  const [paymentStatus, setPaymentStatus] = useState<"pending" | "success" | "failed" | "settled">("pending");
  const [paymentFailureReason, setPaymentFailureReason] = useState<string | null>(null);
  const [paymentFailedAt, setPaymentFailedAt] = useState<string | null>(null);
  const [paymentRetryUrl, setPaymentRetryUrl] = useState<string | null>(null);
  const [holdExpiresAtUtc, setHoldExpiresAtUtc] = useState<string | null>(null);
  const [holdCountdown, setHoldCountdown] = useState<string | null>(null);
  const [paymentCheckManual, setPaymentCheckManual] = useState(false);
  const [paymentPollAttempt, setPaymentPollAttempt] = useState(0);
  const [paymentPollExhausted, setPaymentPollExhausted] = useState(false);
  const [lastPaymentCheckAt, setLastPaymentCheckAt] = useState<Date | null>(null);
  const [relativeNowMs, setRelativeNowMs] = useState(() => Date.now());
  // PAY-1125: Feature-flagged RBI off-session mandate opt-in for BookingPaymentPlanCard.
  const [offSessionMandateEnabled, setOffSessionMandateEnabled] = useState(false);
  const [mandateOptInAccepted, setMandateOptInAccepted] = useState(false);

  const hasSensitiveAccessInfo = Boolean(
    booking?.doorCode || booking?.wifiPassword || booking?.doorPin || booking?.hasIdDocument,
  );
  const bookingCreatedAtIso = booking?.createdAtUtc ?? booking?.createdAt ?? booking?.bookingCreatedAtUtc ?? null;
  const deviceTrustBookingRef = booking?.bookingId ? String(booking.bookingId) : (booking?.bookingRef || "");
  const isOlderStayLink = (() => {
    if (!booking) return false;
    if (booking.requiresOtpStepUp === true) return true;
    if (!bookingCreatedAtIso) return false;
    const ms = Date.parse(bookingCreatedAtIso);
    return Number.isFinite(ms) && Date.now() - ms > 24 * 60 * 60 * 1000;
  })();

  useEffect(() => {
    if (
      !booking ||
      !token ||
      searchParams.get("ct") ||
      isOfflineCachedCopy ||
      (booking.status ?? "").toLowerCase() === "cancelled" ||
      !hasSensitiveAccessInfo ||
      !isOlderStayLink ||
      !deviceTrustBookingRef
    ) {
      setDeviceTrust((prev) =>
        prev.pendingMask || prev.requiresOtpStepUp
          ? {
              pendingMask: false,
              requiresOtpStepUp: false,
              maskedTarget: "",
              otpSent: false,
              busy: false,
              error: null,
              statusMessage: null,
            }
          : prev,
      );
      return;
    }

    const storageKey = `atlas_device_trust_v1_${deviceTrustBookingRef}`;
    let storedDeviceToken: string | null = null;
    try {
      storedDeviceToken = localStorage.getItem(storageKey);
    } catch {
      /* ignore storage errors */
    }

    let cancelled = false;
    // Mask sensitive access codes immediately while checking an untrusted older stay link.
    if (!storedDeviceToken) {
      setDeviceTrust((prev) => ({ ...prev, pendingMask: true, error: null }));
    }

    const effectiveCreatedAt =
      bookingCreatedAtIso ?? new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

    fetch(
      buildApiUrl(
        `/api/public/bookings/${encodeURIComponent(deviceTrustBookingRef)}/device-trust/evaluate?t=${encodeURIComponent(token)}`,
      ),
      {
        method: "POST",
        headers: {
          ...getApiHeaders(),
          "Content-Type": "application/json",
          "X-Booking-Token": token,
        },
        body: JSON.stringify({
          bookingCreatedAtUtc: effectiveCreatedAt,
          deviceToken: storedDeviceToken,
          doorCode: booking.doorCode ?? null,
          wifiPassword: booking.wifiPassword ?? null,
          idVerificationSummary: booking.hasIdDocument ? "verified" : null,
          guestPhoneOrEmail: booking.guestPhone || booking.guestEmail || null,
        }),
      },
    )
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`device-trust evaluate ${res.status}`);
        }
        return (await res.json()) as {
          requiresOtpStepUp?: boolean;
          maskedTarget?: string | null;
          doorCode?: string | null;
          wifiPassword?: string | null;
        };
      })
      .then((evalRes) => {
        if (cancelled) return;
        const requiresStepUp = Boolean(evalRes?.requiresOtpStepUp);
        setDeviceTrust((prev) => ({
          ...prev,
          pendingMask: false,
          requiresOtpStepUp: requiresStepUp,
          maskedTarget: evalRes?.maskedTarget || booking.guestPhone || booking.guestEmail || "***",
          revealedDoorCode: requiresStepUp ? null : (evalRes?.doorCode ?? booking.doorCode ?? null),
          revealedWifiPassword: requiresStepUp ? null : (evalRes?.wifiPassword ?? booking.wifiPassword ?? null),
        }));
      })
      .catch(() => {
        if (cancelled) return;
        setDeviceTrust((prev) => ({
          ...prev,
          pendingMask: false,
          requiresOtpStepUp: false,
        }));
      });

    return () => {
      cancelled = true;
    };
  }, [
    booking,
    bookingCreatedAtIso,
    deviceTrustBookingRef,
    hasSensitiveAccessInfo,
    isOfflineCachedCopy,
    isOlderStayLink,
    searchParams,
    token,
  ]);

  const accessCodesMasked = deviceTrust.pendingMask || deviceTrust.requiresOtpStepUp;
  const effectiveDoorCode = accessCodesMasked
    ? null
    : (deviceTrust.revealedDoorCode !== undefined ? deviceTrust.revealedDoorCode : (booking?.doorCode ?? null));
  const visibleWifiPassphrase = accessCodesMasked
    ? undefined
    : (deviceTrust.revealedWifiPassword !== undefined
        ? (deviceTrust.revealedWifiPassword ?? undefined)
        : booking?.wifiPassword);
  const effectiveDoorPin = accessCodesMasked ? null : (booking?.doorPin ?? effectiveDoorCode ?? null);

  async function handleRequestDeviceTrustOtp() {
    if (!booking || !token || !deviceTrustBookingRef) return;
    setDeviceTrust((prev) => ({ ...prev, busy: true, error: null, statusMessage: null }));
    try {
      const res = await fetch(
        buildApiUrl(
          `/api/public/bookings/${encodeURIComponent(deviceTrustBookingRef)}/device-trust/challenge?t=${encodeURIComponent(token)}`,
        ),
        {
          method: "POST",
          headers: {
            ...getApiHeaders(),
            "Content-Type": "application/json",
            "X-Booking-Token": token,
          },
          body: JSON.stringify({
            guestPhoneOrEmail: booking.guestPhone || booking.guestEmail || null,
          }),
        },
      );
      const body = (await res.json().catch(() => null)) as { maskedTarget?: string; error?: string } | null;
      if (!res.ok) {
        setDeviceTrust((prev) => ({
          ...prev,
          busy: false,
          error: body?.error || t("guestWaveFeatures.otpChallengeFailed"),
        }));
        return;
      }
      const target = body?.maskedTarget || deviceTrust.maskedTarget || "***";
      setDeviceTrust((prev) => ({
        ...prev,
        busy: false,
        otpSent: true,
        maskedTarget: target,
        error: null,
        statusMessage: t("guestWaveFeatures.otpSentTo", { target }),
      }));
    } catch {
      setDeviceTrust((prev) => ({
        ...prev,
        busy: false,
        error: t("guestWaveFeatures.otpChallengeFailed"),
      }));
    }
  }

  async function handleVerifyDeviceTrustOtp(otp: string) {
    if (!booking || !token || !deviceTrustBookingRef) return;
    setDeviceTrust((prev) => ({ ...prev, busy: true, error: null, statusMessage: null }));
    try {
      const res = await fetch(
        buildApiUrl(
          `/api/public/bookings/${encodeURIComponent(deviceTrustBookingRef)}/device-trust/verify?t=${encodeURIComponent(token)}`,
        ),
        {
          method: "POST",
          headers: {
            ...getApiHeaders(),
            "Content-Type": "application/json",
            "X-Booking-Token": token,
          },
          body: JSON.stringify({ otp }),
        },
      );
      const body = (await res.json().catch(() => null)) as {
        verified?: boolean;
        trustedDeviceToken?: string;
        error?: string;
      } | null;
      if (!res.ok || !body?.verified) {
        setDeviceTrust((prev) => ({
          ...prev,
          busy: false,
          error: body?.error || t("guestWaveFeatures.otpVerifyFailed"),
        }));
        return;
      }
      if (body.trustedDeviceToken) {
        try {
          localStorage.setItem(`atlas_device_trust_v1_${deviceTrustBookingRef}`, body.trustedDeviceToken);
        } catch {
          /* ignore storage errors */
        }
      }
      // Re-evaluate with the newly trusted device token so server confirms unredacted codes.
      const effectiveCreatedAt =
        bookingCreatedAtIso ?? new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
      let revealedDoor = booking.doorCode ?? null;
      let revealedWifi = booking.wifiPassword ?? null;
      try {
        const evalRes = await fetch(
          buildApiUrl(
            `/api/public/bookings/${encodeURIComponent(deviceTrustBookingRef)}/device-trust/evaluate?t=${encodeURIComponent(token)}`,
          ),
          {
            method: "POST",
            headers: {
              ...getApiHeaders(),
              "Content-Type": "application/json",
              "X-Booking-Token": token,
            },
            body: JSON.stringify({
              bookingCreatedAtUtc: effectiveCreatedAt,
              deviceToken: body.trustedDeviceToken ?? null,
              doorCode: booking.doorCode ?? null,
              wifiPassword: booking.wifiPassword ?? null,
              idVerificationSummary: booking.hasIdDocument ? "verified" : null,
              guestPhoneOrEmail: booking.guestPhone || booking.guestEmail || null,
            }),
          },
        );
        if (evalRes.ok) {
          const evalJson = (await evalRes.json().catch(() => null)) as {
            doorCode?: string | null;
            wifiPassword?: string | null;
          } | null;
          if (evalJson) {
            revealedDoor = evalJson.doorCode ?? revealedDoor;
            revealedWifi = evalJson.wifiPassword ?? revealedWifi;
          }
        }
      } catch {
        /* fall back to already-loaded booking summary values */
      }
      setDeviceTrust({
        pendingMask: false,
        requiresOtpStepUp: false,
        maskedTarget: deviceTrust.maskedTarget,
        otpSent: false,
        busy: false,
        error: null,
        statusMessage: null,
        revealedDoorCode: revealedDoor,
        revealedWifiPassword: revealedWifi,
      });
    } catch {
      setDeviceTrust((prev) => ({
        ...prev,
        busy: false,
        error: t("guestWaveFeatures.otpVerifyFailed"),
      }));
    }
  }

  const hasOutstandingPlanBalance =
    (booking?.paymentPlan === "DepositNow" || booking?.paymentPlan === "ZeroDeposit") &&
    (booking?.balanceDue ?? 0) > 0 &&
    (booking?.status ?? "").toLowerCase() !== "cancelled";

  useEffect(() => {
    if (!hasOutstandingPlanBalance) return;
    let active = true;
    fetch(buildApiUrl("/api/public/guest-mandates/config"), {
      headers: { Accept: "application/json", ...getApiHeaders() },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { enabled?: boolean } | null) => {
        if (active && data?.enabled === true) {
          setOffSessionMandateEnabled(true);
        }
      })
      .catch(() => {
        if (active) setOffSessionMandateEnabled(false);
      });
    return () => {
      active = false;
    };
  }, [hasOutstandingPlanBalance]);

  const handlePaymentPlanMandateOptIn = useCallback(
    (accepted: boolean) => {
      setMandateOptInAccepted(accepted);
      if (accepted && booking && token) {
        void fetch(buildApiUrl("/api/public/guest-mandates/enroll"), {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json", ...getApiHeaders() },
          body: JSON.stringify({
            bookingId: booking.bookingId,
            bookingToken: token,
            methodType: "card",
            consentText:
              "Optional: Authorize an RBI-compliant Razorpay recurring mandate for remaining balance or approved incidentals. Mandatory 24-hour advance pre-debit notice required before any charge.",
          }),
        })
          .then((res) => {
            if (!res.ok) setMandateOptInAccepted(false);
          })
          .catch(() => {
            setMandateOptInAccepted(false);
          });
      }
    },
    [booking, token],
  );

  useEffect(() => {
    if (!holdExpiresAtUtc || paymentStatus === "success") {
      setHoldCountdown(null);
      return;
    }
    const tick = () => {
      const remainingMs = new Date(holdExpiresAtUtc).getTime() - Date.now();
      if (Number.isNaN(remainingMs)) {
        setHoldCountdown(null);
        return;
      }
      if (remainingMs <= 0) {
        setHoldCountdown("0:00");
        return;
      }
      const totalSec = Math.ceil(remainingMs / 1000);
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      setHoldCountdown(`${mins}:${String(secs).padStart(2, "0")}`);
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [holdExpiresAtUtc, paymentStatus]);
  const [pwaInstallDismissed, setPwaInstallDismissed] = useState(() => {
    try { return localStorage.getItem("atlas_guest_pwa_install_dismissed_v1") === "1"; } catch { return false; }
  });
  const pwaInstallPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const pollAttemptsRef = useRef(0);
  const statusKeyRef = useRef<string | null>(null);
  const isPageUnloadRef = useRef(false);

  const isIos = typeof navigator !== "undefined" && /iPhone|iPad|iPod/.test(navigator.userAgent);
  const isStandalone = typeof window !== "undefined" && window.matchMedia("(display-mode: standalone)").matches;
  const isIosNonPwa = isIos && !isStandalone;

  const mapErrorCodeToRecoveryActions = (
    code: string | undefined,
    paymentRetryLink: string | null
  ): ApiRecoveryAction[] => {
    const normalized = (code ?? "").trim().toUpperCase();
    if (normalized === "DATE_NO_LONGER_AVAILABLE") {
      return [{ actionType: "SEARCH_AGAIN", actionLabel: "Search Again", actionUrl: "/search" }];
    }
    if (normalized === "PAYMENT_DECLINED") {
      return paymentRetryLink
        ? [{ actionType: "RETRY_PAYMENT", actionLabel: "Retry Payment", actionUrl: paymentRetryLink }]
        : [{ actionType: "RETRY_PAYMENT", actionLabel: "Retry Payment", delaySeconds: 5 }];
    }
    if (normalized === "PAYMENT_TIMEOUT") {
      return [
        ...(paymentRetryLink ? [{ actionType: "RETRY_PAYMENT" as const, actionLabel: "Retry Payment", actionUrl: paymentRetryLink }] : []),
        { actionType: "CONTACT_SUPPORT", actionLabel: "Contact Support", actionUrl: "/contact" },
      ];
    }
    if (normalized === "LISTING_NOT_FOUND") {
      return [{ actionType: "SEARCH_AGAIN", actionLabel: "Browse All", actionUrl: "/search" }];
    }
    return [{ actionType: "CONTACT_SUPPORT", actionLabel: "Contact Support", actionUrl: "/contact" }];
  };

  const handleRecoveryActionClick = (action: ApiRecoveryAction) => {
    track(`booking_error_action_${action.actionType.toLowerCase()}`);
    if (action.actionType === "RETRY_PAYMENT" && paymentRetryUrl && !action.actionUrl) {
      window.open(paymentRetryUrl, "_blank", "noopener,noreferrer");
    }
  };

  useEffect(() => {
    const handler = (e: Event) => { e.preventDefault(); pwaInstallPromptRef.current = e as BeforeInstallPromptEvent; };
    window.addEventListener("beforeinstallprompt", handler);
    return () => window.removeEventListener("beforeinstallprompt", handler);
  }, []);

  const loadBookingSummary = useCallback(() => {
    let resolveSettled!: () => void;
    summarySettledRef.current = new Promise<void>((resolve) => {
      resolveSettled = resolve;
    });
    if (!bookingId || !token) {
      setLoadFailure("incompleteLink");
      setLoading(false);
      resolveSettled();
      return;
    }

    const scopedCacheKey = `atlas_stay_arrival_cache_${bookingId}_${token.slice(0, 8)}`;
    const legacyCacheKey = `atlas_stay_arrival_cache_${bookingId}`;
    const url = buildApiUrl(`/api/guest/bookings/${bookingId}/summary?t=${encodeURIComponent(token)}`);
    fetch(url, {
      headers: { Accept: "application/json", ...getApiHeaders() },
    })
      .then(async (res) => {
        if (res.status === 404) {
          const parsed404 = await res.clone().json().catch(() => null) as ApiErrorEnvelope | null;
          if (parsed404?.code && parsed404?.message) setErrorPayload(parsed404);
          const err404 = new Error("Booking not found. Please check your confirmation email for the correct link.") as Error & { httpStatus?: number };
          err404.httpStatus = 404;
          throw err404;
        }
        if (!res.ok) {
          const parsed = await res.clone().json().catch(() => null) as ApiErrorEnvelope | null;
          if (parsed?.code && parsed?.message) {
            setErrorPayload(parsed);
          }
          const errHttp = new Error(await messageFromApiResponse(res)) as Error & { httpStatus?: number };
          errHttp.httpStatus = res.status;
          throw errHttp;
        }
        return res.json() as Promise<BookingSummary>;
      })
      .then((b) => {
        const tenantCtx = getTenantContext();
        const overrides = getTenantOverrides(tenantCtx?.slug);
        const overrideAddr = getTenantListingAddress(overrides, b.listingId);
        if (overrideAddr) {
          b.propertyAddress = overrideAddr;
        }
        const rawSecurityDepositAmount =
          typeof b.securityDepositAmount === "number" && Number.isFinite(b.securityDepositAmount)
            ? b.securityDepositAmount
            : null;
        const normalized: BookingSummary = {
          ...b,
          googleMapsUrl: b.googleMapsUrl ?? null,
          canEditB2bGst: b.canEditB2bGst,
          canIssueGstInvoice: b.canIssueGstInvoice,
          hostBrandName: b.hostBrandName ?? null,
          tripSummaryShareToken: b.tripSummaryShareToken ?? null,
          coTravellers: b.coTravellers ?? null,
          maxGuests:
            typeof b.maxGuests === "number" && Number.isFinite(b.maxGuests) && b.maxGuests > 0
              ? b.maxGuests
              : null,
          maxAllowedCoTravellers:
            typeof b.maxAllowedCoTravellers === "number"
            && Number.isFinite(b.maxAllowedCoTravellers)
            && b.maxAllowedCoTravellers >= 0
              ? b.maxAllowedCoTravellers
              : null,
          houseRulesText:
            typeof b.houseRulesText === "string" && b.houseRulesText.trim() ? b.houseRulesText.trim() : null,
          securityDepositAmount:
            rawSecurityDepositAmount !== null && rawSecurityDepositAmount > 0 ? rawSecurityDepositAmount : null,
          securityDepositCollectionMethod:
            typeof b.securityDepositCollectionMethod === "string" && b.securityDepositCollectionMethod.trim()
              ? b.securityDepositCollectionMethod.trim()
              : null,
          securityDepositNotice:
            typeof b.securityDepositNotice === "string" && b.securityDepositNotice.trim()
              ? b.securityDepositNotice.trim()
              : null,
        };
        setBooking(normalized);
        setIsOfflineCachedCopy(false);
        setLoadFailure(null);
        try {
          const resolvedCheckoutIso =
            normalized.checkoutDateIso ?? summaryDisplayDateToIso(normalized.checkoutDate);
          if (isInactiveStayCacheStatus(normalized.status) || isCheckoutDateInPast(resolvedCheckoutIso)) {
            localStorage.removeItem(scopedCacheKey);
            localStorage.removeItem(legacyCacheKey);
          } else {
            const snapshot = {
              bookingId: normalized.bookingId,
              bookingRef: normalized.bookingRef,
              listingId: normalized.listingId,
              guestId: normalized.guestId,
              guestName: normalized.guestName,
              propertyName: normalized.propertyName,
              listingName: normalized.listingName,
              hostBrandName: normalized.hostBrandName,
              checkinDate: normalized.checkinDate,
              checkoutDate: normalized.checkoutDate,
              checkinDateIso: normalized.checkinDateIso,
              checkoutDateIso: normalized.checkoutDateIso,
              nights: normalized.nights,
              guestsPlanned: normalized.guestsPlanned,
              status: normalized.status,
              propertyAddress: normalized.propertyAddress,
              googleMapsUrl: normalized.googleMapsUrl,
              propertyLatitude: normalized.propertyLatitude ?? null,
              propertyLongitude: normalized.propertyLongitude ?? null,
              propertyPhone: normalized.propertyPhone,
              checkinInstructions: normalized.checkinInstructions,
              checkInTime: normalized.checkInTime,
              checkOutTime: normalized.checkOutTime,
              currency: normalized.currency,
              totalAmount: normalized.totalAmount,
              hasGstInvoice: normalized.hasGstInvoice,
              canEditB2bGst: normalized.canEditB2bGst,
              canIssueGstInvoice: normalized.canIssueGstInvoice,
              propertyTimezoneId: normalized.propertyTimezoneId ?? null,
              tripSummaryShareToken: normalized.tripSummaryShareToken ?? null,
              coTravellers: normalized.coTravellers ?? null,
              maxGuests: normalized.maxGuests ?? null,
              maxAllowedCoTravellers: normalized.maxAllowedCoTravellers ?? null,
              companyName: normalized.companyName ?? null,
              guestGstin: normalized.guestGstin ?? null,
              gstLocked: normalized.gstLocked,
              wifiVisible: normalized.wifiVisible,
              wifiName: normalized.wifiName,
              wifiPassword: normalized.wifiPassword,
              doorCodeVisible: normalized.doorCodeVisible,
              doorCode: normalized.doorCode,
              hasSmartLock: normalized.hasSmartLock,
              doorCodeLockedReason: normalized.doorCodeLockedReason,
              doorCodeLabel: normalized.doorCodeLabel,
              rebookingAssistToken: normalized.rebookingAssistToken,
              rebookingAssistUrl: normalized.rebookingAssistUrl,
              roomReadinessStatus: normalized.roomReadinessStatus,
              guidebookAppliancesText: normalized.guidebookAppliancesText,
              guidebookWifiTroubleshootingText: normalized.guidebookWifiTroubleshootingText,
              guidebookTrashParkingText: normalized.guidebookTrashParkingText,
              guidebookCheckoutChecklistText: normalized.guidebookCheckoutChecklistText,
              guidebookFoodThingsTodoText: normalized.guidebookFoodThingsTodoText,
              nearbyLandmarks: normalized.nearbyLandmarks,
              // GUEST-144/147: nearby places and the safety card must still be there with no signal.
              guidebookLocalAreaPins: normalized.guidebookLocalAreaPins,
              safetyEmergency: normalized.safetyEmergency,
              customWelcomePolicies: normalized.customWelcomePolicies ?? null,
              houseRulesText: normalized.houseRulesText ?? null,
              securityDepositAmount: normalized.securityDepositAmount ?? null,
              securityDepositCollectionMethod: normalized.securityDepositCollectionMethod ?? null,
              securityDepositNotice: normalized.securityDepositNotice ?? null,
              mealPlanCode: normalized.mealPlanCode,
              cancellationPolicy: normalized.cancellationPolicy,
              cancellationHeadline: normalized.cancellationHeadline,
              cancellationDetail: normalized.cancellationDetail,
              cancellationTiers: Array.isArray(normalized.cancellationTiers) ? normalized.cancellationTiers : null,
              includedPackage: normalized.includedPackage ?? null,
              savedAtUtc: new Date().toISOString(),
            };
            const serialized = JSON.stringify(snapshot);
            localStorage.setItem(scopedCacheKey, serialized);
            localStorage.removeItem(legacyCacheKey);
          }
        } catch {
          // ignore storage quota/privacy failures
        }
        // TASK-1480: confirmed = guest views booking confirmation page
        track('confirmed', b.listingId);
        // Fetch prior modification requests (best-effort, non-blocking)
        fetch(buildApiUrl(`/api/public/bookings/${bookingId}/modification-requests?t=${encodeURIComponent(token)}`), {
          headers: { Accept: "application/json", ...getApiHeaders() },
        })
          .then((r) => r.ok ? r.json() : Promise.resolve([]))
          .then((data: unknown) => { if (Array.isArray(data)) setModRequests(data); })
          .catch(() => {});
        // TASK-1376 / NEW-GCP-118: fetch date-scoped listing add-ons for post-payment upsell (best-effort, non-blocking)
        if (b.listingId != null && b.listingId > 0) {
          const checkInIso = b.checkinDateIso || (b.checkinDate ? summaryDisplayDateToIso(b.checkinDate) : "");
          const checkOutIso = b.checkoutDateIso || (b.checkoutDate ? summaryDisplayDateToIso(b.checkoutDate) : "");
          const dateQs =
            /^\d{4}-\d{2}-\d{2}$/.test(checkInIso) && /^\d{4}-\d{2}-\d{2}$/.test(checkOutIso)
              ? `?checkIn=${encodeURIComponent(checkInIso)}&checkOut=${encodeURIComponent(checkOutIso)}`
              : "";
          fetch(buildApiUrl(`/listings/${b.listingId}/add-ons${dateQs}`), {
            headers: { Accept: "application/json", ...getApiHeaders() },
          })
            .then((r) => r.ok ? r.json() : Promise.resolve([]))
            .then((data: unknown) => { if (Array.isArray(data)) setAddOns(data as ListingAddOnPublic[]); })
            .catch(() => {});
        }
      })
      .catch((err: Error & { httpStatus?: number }) => {
        console.error(err);
        const status = err?.httpStatus;
        const isExplicitAuthOrNotFound = status === 404 || status === 401 || status === 403;
        if (isExplicitAuthOrNotFound) {
          try {
            localStorage.removeItem(scopedCacheKey);
            localStorage.removeItem(legacyCacheKey);
          } catch {
            // ignore storage errors
          }
        } else if (status === undefined) {
          try {
            const raw = localStorage.getItem(scopedCacheKey);
            if (raw) {
              const cached = JSON.parse(raw) as BookingSummary;
              if (cached && String(cached.bookingId) === String(bookingId)) {
                setBooking(sanitizeOfflineCachedBooking(cached));
                setIsOfflineCachedCopy(true);
                setLoadFailure(null);
                return;
              }
            }
          } catch {
            // fall through to standard error state
          }
        }
        setLoadFailure(status === 404 ? "notFound" : "unavailable");
      })
      .finally(() => {
        setLoading(false);
        resolveSettled();
      });
  }, [bookingId, token]);

  useEffect(() => {
    loadBookingSummary();
  }, [loadBookingSummary]);

  const retryLoad = () => {
    setLoadFailure(null);
    setErrorPayload(null);
    setLoading(true);
    loadBookingSummary();
  };

  useEffect(() => {
    if (!errorPayload?.code) return;
    track(`booking_error_${errorPayload.code.toLowerCase()}`);
  }, [errorPayload]);

  const updatePaymentStateFromBody = useCallback(
    (body: BookingPaymentStatusResponse) => {
      const normalized = (body.status || "Pending").toLowerCase();
      if (normalized === "paid") {
        setPaymentStatus("success");
        setPaymentFailureReason(null);
        setPaymentFailedAt(null);
        setPaymentRetryUrl(null);
        setHoldExpiresAtUtc(null);
        return "success" as const;
      }
      if (body.holdExpiresAtUtc !== undefined) {
        setHoldExpiresAtUtc(body.holdExpiresAtUtc ?? null);
      }
      if (normalized === "failed") {
        setPaymentStatus("failed");
        const reason = body.failureReason ?? "Payment was declined by the bank or gateway.";
        setPaymentFailureReason(reason);
        setPaymentFailedAt(body.failedAtUtc ?? null);
        setPaymentRetryUrl(body.retryUrl ?? null);
        setErrorPayload({
          code: "PAYMENT_DECLINED",
          message: translate('r5.bookingConfirm.cardDeclined'),
          details: reason,
          recoveryActions: mapErrorCodeToRecoveryActions("PAYMENT_DECLINED", body.retryUrl ?? null),
        });
        return "failed" as const;
      }
      // STAY-026: Stop 2-second /payment-status polling immediately when the booking itself is already
      // Confirmed/CheckedIn/CheckedOut/Cancelled/NoShow (e.g. partial-paid or pay-at-property stays
      // returning { status: "Pending", bookingStatus: "Confirmed" }). Keep polling for PaymentPending/Hold.
      if (isTerminalOrConfirmedBookingStatus(body.bookingStatus)) {
        const normStatus = (body.bookingStatus ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
        const nextStatus =
          normStatus === "cancelled" || normStatus === "canceled" || normStatus === "noshow"
            ? ("settled" as const)
            : ("success" as const);
        setPaymentStatus(nextStatus);
        setHoldExpiresAtUtc(null);
        return nextStatus;
      }
      setPaymentStatus("pending");
      return "pending" as const;
    },
    [],
  );

  const fetchPaymentStatus = useCallback(async () => {
    if (!bookingId || !token) return "pending" as const;
    pollAttemptsRef.current += 1;
    setPaymentPollAttempt(pollAttemptsRef.current);
    try {
      const res = await fetch(
        buildApiUrl(`/bookings/${bookingId}/payment-status?t=${encodeURIComponent(token)}`),
        { headers: { Accept: "application/json", ...getApiHeaders() } },
      );
      if (!res.ok) {
        setLastPaymentCheckAt(new Date());
        return "pending" as const;
      }
      const body = (await res.json()) as BookingPaymentStatusResponse;
      setLastPaymentCheckAt(new Date());
      return updatePaymentStateFromBody(body);
    } catch {
      setLastPaymentCheckAt(new Date());
      return "pending" as const;
    }
  }, [bookingId, token, updatePaymentStateFromBody]);

  useEffect(() => {
    if (!bookingId || !token) return;

    const maxAttempts = 150; // 5m / 2s
    let timer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    const storageKey = `booking_${bookingId}_payment_status`;
    statusKeyRef.current = storageKey;
    pollAttemptsRef.current = 0;
    setPaymentPollAttempt(0);
    setPaymentPollExhausted(false);

    try {
      const cached = sessionStorage.getItem(storageKey)?.toLowerCase();
      if (cached === "success") {
        setPaymentStatus("success");
        return;
      }
      if (cached === "settled") {
        setPaymentStatus("settled");
        return;
      }
      if (cached === "failed") {
        setPaymentStatus("failed");
      }
    } catch {
      // ignore unavailable sessionStorage
    }

    const runPoll = async () => {
      // STAY-026: Wait until /summary settles first so /payment-status never starves initial Arrival Hub render.
      await summarySettledRef.current;
      if (cancelled) return;
      const current = await fetchPaymentStatus();
      if (cancelled) return;
      if (current === "success" || current === "failed" || current === "settled") return;
      if (pollAttemptsRef.current >= maxAttempts) {
        setPaymentPollExhausted(true);
        return;
      }
      timer = setTimeout(runPoll, 2000);
    };

    void runPoll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [bookingId, token, fetchPaymentStatus]);

  useEffect(() => {
    const tick = window.setInterval(() => setRelativeNowMs(Date.now()), 30000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    const key = statusKeyRef.current;
    if (!key) return;
    try {
      sessionStorage.setItem(key, paymentStatus);
    } catch {
      // ignore unavailable sessionStorage
    }
  }, [paymentStatus]);

  useEffect(() => {
    const persistBeforeUnload = () => {
      isPageUnloadRef.current = true;
      const key = statusKeyRef.current;
      if (!key) return;
      try {
        sessionStorage.setItem(key, paymentStatus);
      } catch {
        // ignore unavailable sessionStorage
      }
    };
    window.addEventListener("beforeunload", persistBeforeUnload);
    return () => window.removeEventListener("beforeunload", persistBeforeUnload);
  }, [paymentStatus]);

  useEffect(() => {
    return () => {
      if (isPageUnloadRef.current) return;
      const key = statusKeyRef.current;
      if (!key) return;
      try {
        sessionStorage.removeItem(key);
      } catch {
        // ignore unavailable sessionStorage
      }
    };
  }, []);

  async function runManualPaymentStatusCheck() {
    setPaymentCheckManual(true);
    await fetchPaymentStatus();
    setPaymentCheckManual(false);
  }

  function formatRelativeLastCheck(lastChecked: Date | null): string {
    if (!lastChecked) return "Not checked yet";
    const diffMs = Math.max(0, relativeNowMs - lastChecked.getTime());
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return "just now";
    if (mins === 1) return "1 min ago";
    return `${mins} min ago`;
  }

  const modCheckinError = useMemo(() => {
    if (modCheckin.length < 10) return "";
    const todayIst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    if (modCheckin < todayIst) return "Check-in cannot be a past date";
    return "";
  }, [modCheckin]);

  const modCheckoutError = useMemo(() => {
    if (modCheckout.length < 10 || modCheckin.length < 10) return "";
    if (modCheckout <= modCheckin) return "Check-out must be after check-in";
    const a = new Date(`${modCheckin}T12:00:00`).getTime();
    const b = new Date(`${modCheckout}T12:00:00`).getTime();
    if (Number.isNaN(a) || Number.isNaN(b)) return "";
    const nights = (b - a) / 86400000;
    if (nights < 1) return "Minimum stay is 1 night (check-out must be the day after check-in or later).";
    return "";
  }, [modCheckin, modCheckout]);

  const companionToken = searchParams.get("ct");
  if (companionToken && !token && bookingId) {
    return <CompanionArrivalHub bookingId={bookingId} companionToken={companionToken} />;
  }

  const earlyStaySiteName = hostHeaderBrand && !/atlas/i.test(hostHeaderBrand) ? hostHeaderBrand : t("guestLink.documentTitle");

  if (loading) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <SEO title={t("guestLink.documentTitle")} siteName={earlyStaySiteName} noindex />
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-3 border-border-subtle border-t-brand-primary rounded-full animate-spin" />
          <p className="text-sm text-text-secondary">{t("yourBooking.loading")}</p>
        </div>
      </div>
    );
  }

  const pdfUrl =
    bookingId && token
      ? buildApiUrl(`/api/guest/bookings/${bookingId}/invoice/pdf?t=${encodeURIComponent(token)}`)
      : "";

  const voucherUrl =
    bookingId && token
      ? buildApiUrl(`/api/guest/bookings/${bookingId}/voucher?t=${encodeURIComponent(token)}`)
      : "";

  // PAY-090: money is shown to the booking holder only, never on a companion's share link.
  const receiptUrl =
    bookingId && token && !searchParams.get("ct")
      ? buildApiUrl(`/api/guest/bookings/${bookingId}/payment-receipt.pdf?t=${encodeURIComponent(token)}`)
      : "";

  if (loadFailure || !booking) {
    // "Booking not found" is only true when the API said so. A refusal, a server error or no network says nothing about
    // the booking, and no booking detail is shown on this screen.
    if (loadFailure === "notFound") {
      const computedErrorPayload: ApiErrorEnvelope = errorPayload ?? {
        code: "NOT_FOUND",
        message: t('guestLink.notFoundBody'),
      };
      return (
        <div className="mx-auto max-w-lg px-4 py-10 sm:py-16">
          <SEO title={t("guestLink.documentTitle")} siteName={earlyStaySiteName} noindex />
          <div className="rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-6 sm:p-8 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-bg-muted text-cta-primary" aria-hidden="true">
              <Search className="h-6 w-6" />
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-text-primary">{t("confirmation.bookingNotFound")}</h1>
            <ErrorDisplay
              error={{
                ...computedErrorPayload,
                recoveryActions: isGuestLinkPage
                  ? []
                  : computedErrorPayload.recoveryActions?.length
                    ? computedErrorPayload.recoveryActions
                    : mapErrorCodeToRecoveryActions(computedErrorPayload.code, paymentRetryUrl),
              }}
              onActionClick={handleRecoveryActionClick}
            />
            {!isGuestLinkPage && (
              <Link
                to="/"
                className="inline-flex min-h-[44px] items-center justify-center px-4 py-2 text-sm font-semibold text-brand-primary underline underline-offset-2"
              >
                {t("myBookings.returnHomepage")}
              </Link>
            )}
          </div>
        </div>
      );
    }
    const incomplete = loadFailure === "incompleteLink";
    return (
      <div className="mx-auto max-w-lg px-4 py-10 sm:py-16">
        <SEO title={t("guestLink.documentTitle")} siteName={earlyStaySiteName} noindex />
        <div
          role="alert"
          data-testid="booking-load-problem"
          className="rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-6 sm:p-8 text-center space-y-4"
        >
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-bg-muted text-cta-primary" aria-hidden="true">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h1 className="text-xl sm:text-2xl font-bold text-text-primary">{t(incomplete ? 'guestLink.incompleteTitle' : 'guestLink.loadFailedTitle')}</h1>
          <p className="text-sm text-text-secondary leading-relaxed">{t(incomplete ? 'guestLink.incompleteBody' : 'guestLink.loadFailedBody')}</p>
          {!incomplete && (
            <button
              type="button"
              onClick={retryLoad}
              data-testid="booking-load-retry"
              className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center rounded-full bg-[color:var(--cta-primary)] px-6 py-3 text-sm font-semibold text-[var(--text-on-cta)] shadow-level1 hover:opacity-90 transition-opacity"
            >
              {t("yourBooking.tryAgain")}
            </button>
          )}
        </div>
      </div>
    );
  }

  const isCancelled = booking.status === "Cancelled";
  const planTerms = resolveBookingPlanTerms(booking.mealPlanCode, booking.cancellationPolicy, {
    headline: booking.cancellationHeadline,
    detail: booking.cancellationDetail,
  });
  // TASK-2071 / GUEST-134: honor active UI language first, falling back to guest profile preference.
  const langCode = (language !== "en" ? language : (booking.preferredLanguage ?? "en")).toLowerCase();
  const pa = PRE_ARRIVAL_STRINGS[langCode] ?? PRE_ARRIVAL_STRINGS.en;
  const checkoutInstructions = booking.guidebookCheckoutChecklistText?.trim();
  const checkoutBriefingVisible = booking.checkoutBriefingVisible === true
    && (booking.status === 'Confirmed' || booking.status === 'CheckedIn')
    && !!checkoutInstructions;
  const hasRealHostPhone = !!booking.propertyPhone?.trim();
  // getContactPhone() / getContactEmail() return Atlastays platform defaults on the shared marketplace
  // origin — never fall back to Atlas's platform contact on /booking/:id stay pages or printable docs.
  const suppressPlatformFallbackContact = isGuestLinkPage || Boolean(getTenantContext()?.isMarketplaceRoot);
  const resolvedFallbackPhone = suppressPlatformFallbackContact ? "" : getContactPhone();
  const rawHostPhone = hasRealHostPhone
    ? booking.propertyPhone!.trim()
    : resolvedFallbackPhone
      ? `+91${resolvedFallbackPhone}`
      : "";
  const hostPhone = formatCleanInternationalPhone(rawHostPhone);
  const hostPhoneDigits = hostPhone.replace(/[^\d+]/g, "");
  const whatsappDigits = cleanWaPhoneDigits(hostPhone);
  // True when there is a real number to contact (either the property's own phone or the
  // tenant's configured fallback). False for white-label tenants with no number set.
  const hasWhatsAppContact = (hasRealHostPhone || (!suppressPlatformFallbackContact && hasHostContact())) && whatsappDigits.length > 0;
  const supportEmail = suppressPlatformFallbackContact ? "" : getContactEmail();
  const rawGuestPhone =
    booking.guestPhone ||
    (typeof window !== "undefined" ? window.localStorage.getItem("atlas_guest_phone") || "" : "");
  const confirmationNotifyPhone = formatCleanInternationalPhone(rawGuestPhone);
  const whatsappText = encodeURIComponent(`Hi, I have a question about booking #${booking.bookingId}.`);
  const whatsappUrl = hasWhatsAppContact && whatsappDigits ? `https://wa.me/${whatsappDigits}?text=${whatsappText}` : "";
  // Used when the number shown is not the property's own, so on a message link it is not named after the property.
  const supportChatLabel = isGuestLinkPage ? t('guestLink.chatSupport') : `Chat with ${brandName} support`;
  // GUEST-026: Direct pre-filled WhatsApp link with booking reference and guest name
  const awaitingApproval = !isCancelled && Boolean(booking.hostApprovalDeadlineUtc);
  const approvalDeadline = (() => {
    if (!booking.hostApprovalDeadlineUtc) return "";
    const parsed = new Date(
      /[zZ]|[+-]\d\d:\d\d$/.test(booking.hostApprovalDeadlineUtc)
        ? booking.hostApprovalDeadlineUtc
        : `${booking.hostApprovalDeadlineUtc}Z`,
    );
    if (Number.isNaN(parsed.getTime())) return "";
    return `${parsed.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" })} IST`;
  })();
  const isPendingBooking = booking.status === "Pending";
  const messageHostWhatsappText = encodeURIComponent(
    isPendingBooking
      ? `Hi, I have a question about booking #${booking.bookingId}${booking.guestName ? ` under ${booking.guestName}` : ''} at ${booking.propertyName}. Its current status is Pending. Please help me check the booking status.`
      : `Hi, I have a confirmed booking (#${booking.bookingId})${booking.guestName ? ` under ${booking.guestName}` : ''} at ${booking.propertyName}. Looking forward to my stay!`
  );
  const messageHostWhatsappUrl = hasWhatsAppContact && whatsappDigits ? `https://wa.me/${whatsappDigits}?text=${messageHostWhatsappText}` : "";
  // GUEST-031/GUEST-030: canonical check-in deep-link, carries the booking token.
  const effectiveBookingRef = booking.bookingRef || (booking.bookingId ? `BK-${booking.bookingId}` : "");
  const hubCheckinPath = effectiveBookingRef && (token || booking.status === "Confirmed" || booking.status === "CheckedIn")
    ? `/check-in/${encodeURIComponent(effectiveBookingRef)}${token ? `?t=${encodeURIComponent(token)}` : ""}`
    : "";
  const supportsPush = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;
  // GUEST-089 & TASK-10300105 / TASK-10300108: Self-service modification, instant reschedule,
  // cancellation, and extension capability gates (respecting server flags + stay status + OTA).
  const normalizedBookingStatus = (booking.status || "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  const isConfirmedStay = normalizedBookingStatus === "confirmed";
  const isDirectBooking =
    booking.isOtaBooking !== true &&
    !/^(airbnb|booking\.?com|agoda|makemytrip|mmt|goibibo|expedia|channex|ota|vrbo|tripadvisor)/i.test(
      (booking.bookingSource || "").trim()
    );
  const normalizedCancellationPolicy = (booking.cancellationPolicy ?? "").trim().toLowerCase().replace(/[\s_-]+/g, "");
  const canRequestModification =
    !!token &&
    isConfirmedStay &&
    isDirectBooking &&
    booking.canRequestModification !== false;
  const canInstantReschedule =
    !!token &&
    isConfirmedStay &&
    isDirectBooking &&
    booking.canInstantReschedule !== false &&
    (booking.canInstantReschedule === true || normalizedCancellationPolicy === "flexible");
  const canRequestCancellation =
    !!token &&
    isConfirmedStay &&
    isDirectBooking &&
    booking.canRequestCancellation !== false &&
    normalizedCancellationPolicy !== "nonrefundable";
  const canExtendStay =
    !isCancelled &&
    !isOfflineCachedCopy &&
    !companionToken &&
    !!token &&
    (normalizedBookingStatus === "confirmed" ||
      normalizedBookingStatus === "checkedin") &&
    isDirectBooking &&
    booking.onlinePaymentEnabled !== false &&
    booking.canExtendStay !== false;

  // STAY-003 / STAY-004 / STAY-020: Tokenized guest PDF document endpoints
  const resolvedBookingId = booking.bookingId ?? bookingId;
  const supportsGstInvoice =
    typeof booking.canIssueGstInvoice === "boolean"
      ? booking.canIssueGstInvoice
      : booking.canEditB2bGst === true || Boolean(booking.hasGstInvoice);
  const guidebookPdfUrl =
    resolvedBookingId && token
      ? buildApiUrl(`/api/public/bookings/${resolvedBookingId}/guidebook/pdf?t=${encodeURIComponent(token)}`)
      : "";
  const proformaPdfUrl =
    resolvedBookingId && token && !companionToken && booking.hasProformaInvoice === true
      ? buildApiUrl(`/api/public/bookings/${resolvedBookingId}/proforma.pdf?t=${encodeURIComponent(token)}`)
      : "";
  const posOrderReceipts: Array<{ id: number; label: string }> = (() => {
    if (!resolvedBookingId || !token || companionToken) return [];
    const seen = new Set<number>();
    const list: Array<{ id: number; label: string }> = [];
    if (Array.isArray(booking.posOrders) && booking.posOrders.length > 0) {
      for (const po of booking.posOrders) {
        if (typeof po?.id === "number" && po.id > 0 && !seen.has(po.id)) {
          seen.add(po.id);
          list.push({ id: po.id, label: po.orderNumber?.trim() || `#${po.id}` });
        }
      }
    }
    if (Array.isArray(booking.expressCheckoutItems)) {
      for (const item of booking.expressCheckoutItems) {
        if (!item?.category || item.category.toLowerCase() !== "pos") continue;
        const match = /^pos-(\d+)$/i.exec(item.id ?? "");
        if (!match) continue;
        const id = Number(match[1]);
        if (Number.isInteger(id) && id > 0 && !seen.has(id)) {
          seen.add(id);
          const cleaned = (item.label ?? "").replace(/^Food\s*\/\s*POS\s*/i, "").trim();
          list.push({ id, label: cleaned || `#${id}` });
        }
      }
    }
    return list;
  })();
  const hasPosOrdersForDocs =
    posOrderReceipts.length > 0 ||
    (booking.posOrderCount ?? 0) > 0 ||
    booking.hasPosOrders === true ||
    (Array.isArray(booking.expressCheckoutItems) &&
      booking.expressCheckoutItems.some(
        (item) => Boolean(item.category) && item.category.toLowerCase() === "pos",
      ));
  const posReceiptPdfUrl =
    resolvedBookingId && token && !companionToken && hasPosOrdersForDocs
      ? buildApiUrl(`/api/public/bookings/${resolvedBookingId}/pos-receipt.pdf?t=${encodeURIComponent(token)}`)
      : "";
  const splitBillSlots: Array<{ slotIndex: number; label: string | null }> =
    resolvedBookingId && token && !companionToken
      ? Array.isArray(booking.splitFolioSlots) && booking.splitFolioSlots.length > 0
        ? booking.splitFolioSlots
            .filter((s) => Number.isInteger(s.slotIndex) && s.slotIndex >= 1)
            .map((s) => ({
              slotIndex: s.slotIndex,
              label: s.sleeperName?.trim() || s.bedLabel?.trim() || null,
            }))
        : booking.isDormBooking && (booking.bedsBooked ?? 0) > 1
          ? Array.from({ length: Math.min(20, booking.bedsBooked ?? 0) }, (_, idx) => ({
              slotIndex: idx + 1,
              label: null,
            }))
          : []
      : [];
  const registrationPdfBookingRef = effectiveBookingRef || deviceTrustBookingRef;
  const isCancellationRequestRow = (r: ModRequestSummary) => r.isCancellation === true || /^CANCELLATION_REQUEST/.test(r.note ?? "");
  // GUEST-075: only a date or guest change counts as a "change request"; a cancellation request is its own thing.
  const hasPendingModRequest = modRequests.some((r) => r.status === "Pending" && !isCancellationRequestRow(r));
  // G3 journey 12: a cancellation request already sent (this visit or an earlier one) is shown as received; the form is not offered a second time.
  // The guest list endpoint has sent isCancellation=false for these rows, so the stored marker in the note counts too.
  const hasPendingCancellationRequest = modRequests.some((r) => isCancellationRequestRow(r) && r.status === "Pending");

  const modDatesInvalid = Boolean(modCheckinError || modCheckoutError);

  // TASK-333: Generate and download ICS calendar event for check-in.
  // TASK-102114: event content shared with the Google Calendar 1-click link.
  const calendarEventArgs = booking
    ? {
        propertyName: booking.propertyName,
        bookingId: booking.bookingId,
        checkinDate: booking.checkinDate,
        checkoutDate: booking.checkoutDate,
        checkInTime: booking.checkInTime,
        checkOutTime: booking.checkOutTime,
        propertyAddress: booking.propertyAddress,
        hostPhone,
      }
    : null;
  const googleCalendarUrl = calendarEventArgs ? buildGoogleCalendarUrl(buildBookingCalendarEvent(calendarEventArgs)) : "";
  function downloadCalendar() {
    if (!booking || !calendarEventArgs) return;
    const uid = `stay-booking-${booking.bookingId}@stay-booking.local`;
    const tenantName = booking.hostBrandName?.trim() || booking.propertyName?.trim() || "Your host";
    const ics = buildBookingIcsContent({ ...calendarEventArgs, uid, prodName: tenantName });

    const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `stay-booking-${booking.bookingId}.ics`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // GUEST-053: copy door code with 1-tap and clipboard fallback
  async function handleCopyDoorCode() {
    if (!effectiveDoorCode) return;
    try {
      await navigator.clipboard.writeText(effectiveDoorCode);
      setDoorCodeCopied(true);
      if (copyDoorCodeTimerRef.current) clearTimeout(copyDoorCodeTimerRef.current);
      copyDoorCodeTimerRef.current = setTimeout(() => setDoorCodeCopied(false), 2000);
      return;
    } catch {
      /* fallback */
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = effectiveDoorCode;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.left = "-9999px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      if (ok) {
        setDoorCodeCopied(true);
        if (copyDoorCodeTimerRef.current) clearTimeout(copyDoorCodeTimerRef.current);
        copyDoorCodeTimerRef.current = setTimeout(() => setDoorCodeCopied(false), 2000);
      }
    } catch {
      /* ignore */
    }
  }

  // TASK-102057: open a printable Stay Guide (check-in, WiFi, directions, host contacts).
  function openStayGuide() {
    if (!booking) return;
    const args: StayGuidePrintArgs = {
      bookingId: booking.bookingId,
      guestName: booking.guestName,
      propertyName: booking.propertyName,
      listingName: booking.listingName,
      checkinDate: booking.checkinDate,
      checkoutDate: booking.checkoutDate,
      nights: booking.nights,
      propertyAddress: booking.propertyAddress,
      googleMapsUrl: booking.googleMapsUrl,
      propertyLatitude: booking.propertyLatitude,
      propertyLongitude: booking.propertyLongitude,
      propertyPhone: booking.propertyPhone,
      checkInTime: booking.checkInTime,
      checkOutTime: booking.checkOutTime,
      wifiVisible: booking.wifiVisible,
      wifiName: booking.wifiName,
      wifiPassword: visibleWifiPassphrase,
      checkinInstructions: booking.checkinInstructions,
      brandName,
      fallbackPhone: resolvedFallbackPhone,
      fallbackEmail: supportEmail,
      currency: booking.currency,
      houseRulesText: booking.houseRulesText,
      securityDepositAmount: booking.securityDepositAmount,
      securityDepositNotice: booking.securityDepositNotice,
      guidebookCheckoutChecklistText: booking.guidebookCheckoutChecklistText,
      guidebookTrashParkingText: booking.guidebookTrashParkingText,
      nearbyLandmarks: booking.nearbyLandmarks,
    };
    openPrintableHtml(buildStayGuideHtml(args));
  }

  function toBase64UrlUint8Array(base64String: string) {
    const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
    const rawData = window.atob(base64);
    return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)));
  }

  async function subscribePush() {
    setPushState("loading");
    setPushMessage("");
    try {
      const vapidKey = hasRuntimeConfig() ? getRuntimeConfig().webPushPublicKey : undefined;
      if (!vapidKey) throw new Error("Notifications are not configured yet.");
      if (!supportsPush) throw new Error("Push notifications are not supported in this browser.");
      const permission = await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Notification permission was denied.");

      const registration = await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: toBase64UrlUint8Array(vapidKey),
      });

      const res = await fetch(buildApiUrl("/api/public/push/subscribe"), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getApiHeaders() },
        body: JSON.stringify({ subscriptionJson: JSON.stringify(sub.toJSON()) }),
      });
      if (!res.ok) throw new Error(await messageFromApiResponse(res));
      setPushState("done");
      setPushMessage(t('r5.bookingConfirm.pushEnabled'));
    } catch (e) {
      setPushState("error");
      setPushMessage(guestErrorText(e, t('r5.bookingConfirm.pushFailed')));
    }
  }

  async function submitModificationRequest() {
    if (!bookingId || !token) return;
    setModMessage("");
    if (!modCheckin || !modCheckout) {
      setModMessage(t('r5.bookingConfirm.datesRequired'));
      return;
    }
    if (modCheckinError || modCheckoutError) {
      setModMessage(modCheckinError || modCheckoutError);
      return;
    }
    setModSubmitting(true);
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/bookings/${bookingId}/modification-request?t=${encodeURIComponent(token)}`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getApiHeaders() },
          body: JSON.stringify({
            checkinDateUtc: modCheckin,
            checkoutDateUtc: modCheckout,
            guests: modGuests ? Number(modGuests) : undefined,
            note: modNote,
          }),
        },
      );
      if (!res.ok) {
        throw new Error(await messageFromApiResponse(res));
      }
      const created = await res.json() as ModRequestSummary;
      setModRequests((prev) => [created, ...prev]);
      setModMessage(t('r5.bookingConfirm.requestSubmitted'));
      setModCheckin("");
      setModCheckout("");
      setModGuests("");
      setModNote("");
    } catch (e) {
      setModMessage(guestErrorText(e, t('r5.bookingConfirm.requestFailed')));
    } finally {
      setModSubmitting(false);
    }
  }

  // TASK-350: submit guest cancellation request
  async function submitCancellationRequest() {
    if (!bookingId || !token) return;
    setCancelSubmitting(true);
    setCancelMessage("");
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/bookings/${bookingId}/cancellation-request?t=${encodeURIComponent(token)}`),
        {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getApiHeaders() },
          body: JSON.stringify({ reason: cancelReason }),
        },
      );
      if (res.status === 409) {
        setCancelMessage(t('r5.bookingConfirm.alreadyCancelled'));
        return;
      }
      if (!res.ok) {
        throw new Error(await messageFromApiResponse(res));
      }
      setCancelRequested(true);
      setCancelMessage("");
      setShowCancelConfirm(false);
    } catch (e) {
      setCancelMessage(guestErrorText(e, t('r5.bookingConfirm.requestFailedContact')));
    } finally {
      setCancelSubmitting(false);
    }
  }

  const mapsLink = resolveGoogleMapsLink({
    googleMapsUrl: booking.googleMapsUrl,
    latitude: booking.propertyLatitude,
    longitude: booking.propertyLongitude,
    propertyName: booking.propertyName,
    propertyAddress: booking.propertyAddress,
  });
  const mapsHref = mapsLink.href;
  const isApproxMapsPin = Boolean(mapsHref) && mapsLink.precision === "approx";

  const trimmedHouseRules = booking.houseRulesText?.trim() || "";
  const securityDepositAmount =
    typeof booking.securityDepositAmount === "number" &&
    Number.isFinite(booking.securityDepositAmount) &&
    booking.securityDepositAmount > 0
      ? booking.securityDepositAmount
      : null;
  const trimmedSecurityDepositNotice = booking.securityDepositNotice?.trim() || "";
  const securityDepositCollectionMethod = (booking.securityDepositCollectionMethod ?? "").trim().toLowerCase();
  const hasSecurityDepositCallout = securityDepositAmount !== null || Boolean(trimmedSecurityDepositNotice);
  const showHouseRulesCard = !isCancelled && (Boolean(trimmedHouseRules) || hasSecurityDepositCallout);

  const seoHostBrand = booking.hostBrandName?.trim() || booking.propertyName?.trim() || brandName;
  const seoPropertyName = booking.propertyName?.trim() || "";
  const seoTitle =
    booking.hostBrandName?.trim() &&
    seoPropertyName &&
    booking.hostBrandName.trim().toLowerCase() !== seoPropertyName.toLowerCase()
      ? `Booking #${booking.bookingId} — ${seoPropertyName} | ${booking.hostBrandName.trim()}`
      : `Booking #${booking.bookingId} — ${seoHostBrand || t("confirmation.yourBooking")}`;
  const seoDescription = seoHostBrand
    ? `Your stay with ${seoHostBrand}${seoPropertyName && seoPropertyName.toLowerCase() !== seoHostBrand.toLowerCase() ? ` at ${seoPropertyName}` : ""}: ${booking.checkinDate} to ${booking.checkoutDate}.`
    : `Your stay: ${booking.checkinDate} to ${booking.checkoutDate}.`;

  return (
    <>
      <SEO
        title={seoTitle}
        description={seoDescription}
        siteName={seoHostBrand || undefined}
        robots="noindex, nofollow"
      />
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-10 space-y-6 max-sm:flex max-sm:flex-col max-sm:gap-6 max-sm:space-y-0" data-testid="booking-confirmation-page">
        {/* Proposal P30: on phones the order is set by `max-sm:order-*`: header, payment notices, arrival hub (check-in), stay facts, then the rest. */}

        {isOfflineCachedCopy && (
          <div
            data-testid="confirmation-offline-cache-banner"
            role="status"
            className="max-sm:order-[-6] rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 flex items-center justify-between gap-3 flex-wrap"
          >
            <span>{t("confirmation.offlineBanner")}</span>
            <button
              type="button"
              onClick={() => void loadBookingSummary()}
              className="rounded-lg border border-amber-400 bg-white px-3 py-1 text-xs font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
            >
              {t("confirmation.retry")}
            </button>
          </div>
        )}

        {/* Header */}
        <div className="space-y-1 max-sm:order-[-6]">
          {isGuestLinkPage && hostHeaderBrand && (
            <p data-testid="guest-link-host-name" className="text-sm font-semibold uppercase tracking-widest text-text-muted">{hostHeaderBrand}</p>
          )}
          <div className="flex items-center gap-2.5 flex-wrap">
            {awaitingApproval ? (
              <Clock className="h-6 w-6 shrink-0 text-amber-600" aria-hidden="true" />
            ) : booking.status === "Confirmed" ? (
              <CheckCircle2 className="h-6 w-6 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : null}
            <h1 className="text-2xl font-bold text-text-primary">{t("confirmation.yourBooking")}</h1>
            <StatusBadge status={awaitingApproval ? "Awaiting approval" : booking.status} />
          </div>
          <p className="text-sm text-text-secondary flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>
              {t("confirmation.ref")}&nbsp;<span className="font-mono font-semibold text-text-primary" data-testid="booking-reference">#{booking.bookingId}</span>
            </span>
            <button
              type="button"
              data-testid="booking-reference-copy"
              onClick={async () => {
                const refText = String(booking.bookingId);
                setCopyRefManual(false);
                try {
                  await navigator.clipboard.writeText(refText);
                  setCopyRefFeedback(true);
                  window.setTimeout(() => setCopyRefFeedback(false), 2000);
                  return;
                } catch {
                  /* fall through to legacy copy */
                }
                try {
                  const ta = document.createElement('textarea');
                  ta.value = refText;
                  ta.setAttribute('readonly', '');
                  ta.style.position = 'fixed';
                  ta.style.left = '-9999px';
                  document.body.appendChild(ta);
                  ta.select();
                  const ok = document.execCommand('copy');
                  document.body.removeChild(ta);
                  if (ok) {
                    setCopyRefFeedback(true);
                    window.setTimeout(() => setCopyRefFeedback(false), 2000);
                    return;
                  }
                } catch {
                  /* ignore */
                }
                setCopyRefFeedback(false);
                setCopyRefManual(true);
              }}
              className="inline-flex min-h-11 items-center text-sm font-medium text-brand-primary underline underline-offset-2 rounded px-2 hover:bg-brand-primary/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-primary"
            >
              {copyRefFeedback ? t("confirmation.copied") : copyRefManual ? `Select #${booking.bookingId}` : t("confirmation.copyId")}
            </button>
            <span className="hidden sm:inline">&middot;</span>
            <span>{booking.listingName !== booking.propertyName ? booking.listingName : booking.propertyName}</span>
          </p>
          {booking.guestName ? (
            <p className="text-sm text-text-secondary" data-testid="confirmation-guest-name">
              {booking.guestName}
            </p>
          ) : null}
        </div>

        {isCancelled && (
          <div className="max-sm:order-[-6] rounded-xl bg-red-50 border border-red-200 p-4 text-sm text-red-700 space-y-3">
            <p>{t("confirmation.cancelledBanner")}</p>
            {booking.rebookingAssistUrl && (
              <a
                href={booking.rebookingAssistUrl}
                data-testid="confirmation-rebooking-assist-cta"
                className="inline-flex min-h-[44px] items-center rounded-xl bg-red-800 px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
              >
                {t("yourBooking.findSimilarStay")}
              </a>
            )}
          </div>
        )}

        {/* The refund-or-rebook promise is for money paid to us, so never for a booking-site guest. */}
        {!isCancelled && booking.isOtaBooking !== true && token && (
          <ListingMismatchClaimDialog
            canClaim={
              booking.canClaimListingMismatch ??
              (booking.status === "Confirmed" || booking.status === "CheckedIn")
            }
            hasExistingClaim={booking.hasListingMismatchClaim}
            existingRebookingAssistUrl={booking.rebookingAssistUrl}
            testIdPrefix="confirmation-mismatch"
            onSubmitClaim={async (payload) => {
              const res = await fetch(
                buildApiUrl(`/api/guest/bookings/${booking.bookingId}/mismatch-claim?t=${encodeURIComponent(token)}`),
                {
                  method: "POST",
                  headers: { "Content-Type": "application/json", Accept: "application/json", ...getApiHeaders() },
                  body: JSON.stringify(payload),
                },
              );
              const body = (await res.json().catch(() => null)) as {
                rebookingAssistUrl?: string | null;
                marketplaceRebookingAssistUrl?: string | null;
              } | null;
              if (!res.ok) {
                return { ok: false, error: serverReason(body) ?? undefined };
              }
              return {
                ok: true,
                rebookingAssistUrl: body?.rebookingAssistUrl ?? null,
                marketplaceRebookingAssistUrl: body?.marketplaceRebookingAssistUrl ?? null,
              };
            }}
          />
        )}

        {/* GUEST-139: what is still open before arrival, single click each. */}
        {!isCancelled && (
          <PreArrivalChecklistBar
            status={booking.status}
            isOtaBooking={booking.isOtaBooking}
            hasIdDocument={booking.hasIdDocument}
            hasArrivalTime={booking.hasArrivalTime}
            houseRulesPending={booking.houseRulesPending}
            balanceDue={awaitingApproval ? 0 : booking.balanceDue}
            checkinPath={hubCheckinPath || undefined}
            payPath={booking.payLinkToken && !awaitingApproval ? `/pay/${encodeURIComponent(booking.payLinkToken)}` : null}
          />
        )}

        {/* PAY-009: live refund status with the bank reference Razorpay sent (never an invented one). */}
        <RefundStatusTracker refunds={booking.refunds} currency={booking.currency} />

        {awaitingApproval && (
          <div className="max-sm:order-[-5] rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-1" role="status" data-testid="awaiting-host-approval">
            <p className="text-sm text-amber-900 font-semibold">{t("confirmation.awaitingApprovalTitle")}</p>
            <p className="text-sm text-amber-800">
              {t("confirmation.awaitingApprovalBody", { deadline: approvalDeadline })}
            </p>
          </div>
        )}

        {!awaitingApproval && <BookingPaymentPlanCard
          currency={booking.currency}
          paymentPlan={booking.paymentPlan}
          balanceDueAtUtc={booking.balanceDueAtUtc}
          depositPercent={booking.depositPercent}
          amountReceived={booking.amountReceived}
          balanceDue={booking.balanceDue}
          payLinkToken={booking.payLinkToken}
          instalments={booking.instalments}
          isCancelled={isCancelled}
          offSessionMandateEnabled={offSessionMandateEnabled}
          mandateOptInAccepted={mandateOptInAccepted}
          onMandateOptInChange={handlePaymentPlanMandateOptIn}
        />}

        {booking.groupRooms && booking.groupRooms.length > 1 && (
          <section
            className="rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-5 space-y-2.5"
            data-testid="confirmation-group-rooms"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">
                {t("confirmation.roomsInBooking", { count: formatNumber(booking.groupRooms.length) })}
              </h2>
              {booking.groupBookingId && (
                <span className="text-xs font-mono text-text-secondary">{booking.groupBookingId}</span>
              )}
            </div>
            <ul className="divide-y divide-border-subtle text-sm">
              {booking.groupRooms.map((r) => (
                <li key={r.bookingId} className="py-2 flex items-center justify-between gap-2">
                  <span>
                    {r.listingName} · {formatNumber(r.guests)} {r.guests === 1 ? t("bookingWidget.guest") : t("searchPage.guests").toLowerCase()}
                  </span>
                  <span className="font-medium text-text-primary">
                    {formatCurrency(Math.round(r.totalAmount), { locale: intlLocale, currency: booking.currency || "INR" })}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* PAY-010: direct-UPI payment the guest says they made — only the host can confirm it arrived. */}
        {booking.awaitingHostPaymentConfirmation && !isCancelled && (
          <div
            className="max-sm:order-[-5] rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-1"
            role="status"
            data-testid="upi-awaiting-host-confirmation"
          >
            <p className="text-sm text-amber-900 font-semibold">{t("confirmation.waitingHostPaymentTitle")}</p>
            <p className="text-sm text-amber-800">
              {t("confirmation.upiAwaitingHostBody")}
            </p>
          </div>
        )}

        {/* A booking-site guest paid Booking.com or Airbnb, or pays at the property: there is no payment here to confirm. */}
        {booking.isOtaBooking !== true && paymentStatus === "pending" && !booking.awaitingHostPaymentConfirmation && !awaitingApproval && (
          <div
            className="max-sm:order-[-5] rounded-xl border border-amber-200 bg-amber-50 p-4 space-y-1"
            data-testid="payment-polling-status"
            data-poll-attempt={paymentPollAttempt}
          >
            <p className="text-sm text-amber-800 font-medium">{t("confirmation.confirmingPayment")}</p>
            {holdCountdown && (
              <p className="text-xs text-amber-800/90" data-testid="booking-hold-countdown">
                {holdCountdown === "0:00"
                  ? "Reservation hold has expired and dates are released automatically if payment was not completed."
                  : `Dates held for ${holdCountdown} — unpaid holds release automatically when the timer expires.`}
              </p>
            )}
            {paymentPollExhausted && (
              <>
                <p className="text-sm text-amber-800">
                  {t("confirmation.paymentTakingLonger")}
                </p>
                <button
                  type="button"
                  onClick={() => { void runManualPaymentStatusCheck(); }}
                  className="mt-1 text-sm font-medium text-amber-900 underline underline-offset-2"
                >
                  {t("confirmation.checkStatusAgain")}
                </button>
              </>
            )}
          </div>
        )}

        {paymentStatus === "failed" && !awaitingApproval && (
          <div className="max-sm:order-[-5] rounded-xl border border-red-200 bg-red-50 p-4 space-y-3" data-testid="payment-failed-card">
            <h2 className="text-sm font-semibold text-red-800">{t("confirmation.paymentFailed")}</h2>
            <p className="text-sm text-red-700">
              {t("confirmation.paymentFailed")}: {paymentFailureReason ?? "Your payment could not be completed."}
            </p>
            {holdCountdown && (
              <p className="text-xs text-red-800/90" data-testid="booking-hold-countdown">
                {holdCountdown === "0:00"
                  ? "Your reservation hold has expired and the dates have been released automatically."
                  : `Your dates remain held for ${holdCountdown} so you can retry payment. Unpaid holds release automatically when the timer expires.`}
              </p>
            )}
            {paymentFailedAt && (
              <p className="text-sm text-red-700/80">
                {t("confirmation.failedAt")}: {new Date(paymentFailedAt).toLocaleString(intlLocale, {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {paymentStatus === "failed" && paymentRetryUrl ? (
                <button
                  type="button"
                  onClick={() => window.open(paymentRetryUrl, "_blank", "noopener,noreferrer")}
                  className="inline-flex items-center justify-center rounded-lg bg-red-600 text-white text-sm font-medium px-4 py-3 hover:bg-red-700 transition-colors"
                  data-testid="retry-payment-btn-manual"
                >
                  {t("confirmation.retryPayment")}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => { void runManualPaymentStatusCheck(); }}
                disabled={paymentCheckManual}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-red-300 text-red-800 text-sm font-medium px-4 py-3 hover:bg-red-100 transition-colors disabled:opacity-70"
                data-testid="check-payment-status-btn"
              >
                {paymentCheckManual ? (
                  <>
                    <span className="w-4 h-4 border-2 border-red-300 border-t-red-700 rounded-full animate-spin" aria-hidden />
                    {t("searchPage.checking")}
                  </>
                ) : (
                  t("selfCheckout.checkPaymentStatus")
                )}
              </button>
              <span className="text-sm text-red-700/80" data-testid="payment-last-checked">
                {t("confirmation.lastChecked")}: {formatRelativeLastCheck(lastPaymentCheckAt)}
              </span>
              {hasWhatsAppContact && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm font-medium text-red-800 underline underline-offset-2"
                >
                  {t("confirmation.contactSupport")}
                </a>
              )}
            </div>
          </div>
        )}

        {/* Stay dates */}
        <div className="max-sm:order-[-3] rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-5 space-y-0 divide-y divide-border-subtle">
          <div className="pb-4 flex items-start gap-3">
            <span className="text-2xl">🏠</span>
            <div>
              <p className="font-semibold text-text-primary" data-testid="confirmation-property-name">{booking.propertyName}</p>
              {booking.propertyAddress && (
                <p className="text-sm text-text-secondary mt-0.5">{booking.propertyAddress}</p>
              )}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div>
              <p className="text-xs text-text-muted uppercase tracking-wider font-medium">{t("searchPage.checkIn")}</p>
              <p className="text-base font-semibold text-text-primary mt-0.5" data-testid="confirmation-checkin">{booking.checkinDate}</p>
            </div>
            <div>
              <p className="text-xs text-text-muted uppercase tracking-wider font-medium">{t("searchPage.checkOut")}</p>
              <p className="text-base font-semibold text-text-primary mt-0.5" data-testid="confirmation-checkout">{booking.checkoutDate}</p>
            </div>
          </div>
          <DormGenderAckLine ackAtUtc={booking.dormGenderAckAtUtc} policy={booking.dormGenderAckPolicy} />
          {((planTerms && (planTerms.mealLabel || planTerms.cancellationHeadline)) || (Array.isArray(booking.cancellationTiers) && booking.cancellationTiers.length > 0)) && (
            <div className="py-4 space-y-2" data-testid="confirmation-plan-terms">
              {planTerms?.mealLabel && (
                <p className="text-sm font-medium text-text-primary" data-testid="confirmation-meal-plan">
                  <span aria-hidden="true">🍳 </span>{planTerms.mealLabel}
                </p>
              )}
              {(planTerms?.cancellationHeadline || (Array.isArray(booking.cancellationTiers) && booking.cancellationTiers.length > 0)) && (
                <div data-testid="confirmation-cancellation-terms">
                  <p className="text-xs text-text-muted uppercase tracking-wider font-medium">{t("confirmation.cancellation")}</p>
                  {planTerms?.cancellationHeadline && (
                    <p className="text-sm text-text-primary mt-0.5">{planTerms.cancellationHeadline}</p>
                  )}
                  {planTerms?.cancellationDetail && (
                    <p className="text-sm text-text-secondary">{planTerms.cancellationDetail}</p>
                  )}
                  {Array.isArray(booking.cancellationTiers) && booking.cancellationTiers.length > 0 && (
                    <RatePlanCancellationTimeline
                      tiers={booking.cancellationTiers}
                      checkInDate={booking.checkinDate}
                      compact
                      testId="confirmation-cancellation-tiers"
                      className="mt-2"
                    />
                  )}
                </div>
              )}
            </div>
          )}
          {booking.includedPackage && booking.includedPackage.items?.length > 0 && (
            <div className="py-4 border-t border-border-subtle space-y-1.5" data-testid="confirmation-included-package">
              <p className="text-xs text-text-muted uppercase tracking-wider font-medium">{t("confirmation.includedInStay")}</p>
              <p className="text-sm font-semibold text-text-primary">{booking.includedPackage.title}</p>
              <ul className="list-disc pl-5 text-sm text-text-secondary space-y-0.5">
                {booking.includedPackage.items.map((item, idx) => (
                  <li key={idx}>
                    {item.quantity > 1 ? `${item.quantity}× ` : ''}{item.label}
                    {formatPackageItemBasis(item.basis)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div className="pt-4 flex justify-between items-baseline gap-4">
            <div>
              <span className="text-sm font-semibold text-text-primary block">{t("bookingWidget.total")}</span>
              <span className="text-xs text-text-secondary">
                {formatNumber(booking.nights)} {booking.nights === 1 ? t("confirmation.night") : t("bookingWidget.nights")}
              </span>
            </div>
            <span className="text-lg font-bold tabular-nums text-text-primary" data-testid="confirmation-total">
              {formatCurrency(booking.totalAmount ?? 0, { locale: intlLocale, currency: booking.currency })}
            </span>
          </div>
          {canRequestModification && token && (
            <StayModifyCard
              bookingId={booking.bookingId}
              token={token}
              currency={booking.currency || "INR"}
              onChanged={() => void loadBookingSummary()}
            />
          )}
          {canExtendStay && (
            <StayExtensionCard
              bookingId={booking.bookingId}
              token={token}
              currentCheckoutDateIso={booking.checkoutDateIso}
              currentCheckoutDisplay={booking.checkoutDate}
              currency={booking.currency || "INR"}
              guestName={booking.guestName}
              guestPhone={booking.guestPhone}
              propertyName={booking.propertyName}
              onExtended={(nextCheckoutIso, nextTotal) => {
                setBooking((prev) =>
                  prev
                    ? {
                        ...prev,
                        checkoutDateIso: nextCheckoutIso,
                        checkoutDate: nextCheckoutIso,
                        totalAmount: typeof nextTotal === "number" ? nextTotal : prev.totalAmount,
                      }
                    : prev
                );
              }}
            />
          )}
          {canRequestModification && (
            <div className="pt-4 border-t border-border-subtle">
              <button
                type="button"
                onClick={() => document.getElementById("booking-change-request")?.scrollIntoView({ behavior: "smooth", block: "start" })}
                className="inline-flex min-h-11 items-center text-sm font-medium text-brand-primary underline underline-offset-2 rounded px-1 py-3 hover:bg-brand-primary/5"
                data-testid="modify-dates-link"
              >
                {t("stayPage.modifyDates")}
              </button>
            </div>
          )}
        </div>

        {/* GUEST-031: one "Your Stay & Arrival Hub" replaces the duplicate Self Check-In (x2),
            Trip Preparation and Calendar cards. Check-in CTA keeps the GUEST-030 token deep-link. */}
        {!isCancelled && (
          <section
            className="max-sm:order-[-4] rounded-2xl border border-brand-primary/40 bg-brand-primary/5 p-5 space-y-4"
            data-testid="stay-arrival-hub"
            aria-labelledby="stay-arrival-hub-title"
          >
            <div>
              <h2 id="stay-arrival-hub-title" className="text-base font-semibold text-text-primary">{t("stayPage.arrivalHub")}</h2>
              <p className="text-sm text-text-secondary mt-0.5">
                {t("confirmation.arrivalHubDesc")}
              </p>
            </div>
            {/* GUEST-172: Device-trust OTP step-up before revealing door code / Wi-Fi / ID details on older unrecognized devices */}
            {deviceTrust.requiresOtpStepUp && (
              <DeviceTrustOtpPrompt
                requiresOtpStepUp={deviceTrust.requiresOtpStepUp}
                maskedTarget={deviceTrust.maskedTarget}
                onRequestOtp={handleRequestDeviceTrustOtp}
                onVerifyOtp={handleVerifyDeviceTrustOtp}
                otpSent={deviceTrust.otpSent}
                busy={deviceTrust.busy}
                error={deviceTrust.error}
                statusMessage={deviceTrust.statusMessage}
              />
            )}
            {/* GUEST-053: Display assigned smart-lock door code & key access on Stay Hub upon check-in completion */}
            {effectiveDoorCode && (
              <div
                data-testid="access-door-code-card"
                className="rounded-xl border border-border-subtle bg-bg-surface p-4 shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-lg" aria-hidden="true">🔑</span>
                    <h3 className="text-sm font-semibold text-text-primary">{t("confirmation.accessAndDoorCode")}</h3>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyDoorCode}
                    data-testid="copy-door-code-btn"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-border-subtle bg-bg-page px-3 py-1.5 text-xs font-medium text-text-primary hover:bg-bg-surface transition-colors"
                  >
                    {doorCodeCopied ? `✓ ${t("confirmation.copied")}` : t("confirmation.copyCode")}
                  </button>
                </div>
                <div className="flex items-baseline gap-3 bg-bg-page rounded-lg p-3 border border-border-subtle">
                  <span className="text-xs text-text-muted uppercase tracking-wider font-medium">{t("stayPage.doorCode")}:</span>
                  <span className="text-xl font-mono font-bold tracking-widest text-text-primary" data-testid="door-code-value">
                    {effectiveDoorCode}
                  </span>
                  {doorCodeCopied && (
                    <span className="text-xs text-emerald-600 font-medium ml-auto" data-testid="door-code-copied-confirmation">
                      {t("confirmation.copiedToClipboard")}
                    </span>
                  )}
                </div>
                <div className="text-xs text-text-secondary leading-relaxed space-y-1" data-testid="door-lock-instructions">
                  <p>{t("confirmation.doorLockInstruction")}</p>
                  {booking.checkinInstructions && (
                    <p>{booking.checkinInstructions}</p>
                  )}
                </div>
              </div>
            )}
            {(booking.roomReadinessStatus === "ready" || booking.roomReadinessStatus === "preparing") && (
              <div
                data-testid="room-readiness-badge"
                data-status={booking.roomReadinessStatus}
                className={`rounded-xl border p-3 text-sm font-medium ${
                  booking.roomReadinessStatus === "ready"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-amber-200 bg-amber-50 text-amber-800"
                }`}
              >
                {booking.roomReadinessStatus === "ready"
                  ? t("confirmation.roomReady")
                  : t("confirmation.roomPreparing")}
              </div>
            )}
            {bookingId && token && !searchParams.get("ct") && (
              <MidStayPulseCard bookingId={bookingId} token={token} />
            )}
            {!effectiveDoorCode && !accessCodesMasked && booking.doorCodeLockedReason && (
              <div
                data-testid="door-code-locked"
                className="rounded-xl border border-border-subtle bg-bg-surface p-4 text-sm text-text-secondary"
              >
                {booking.doorCodeLockedReason}
              </div>
            )}
            {hubCheckinPath && (
              <Link
                to={hubCheckinPath}
                data-testid="stay-hub-checkin"
                className="flex items-center justify-between gap-4 rounded-xl bg-brand-primary text-white px-4 py-3.5 hover:bg-brand-primary/90 transition-colors"
              >
                <span className="text-sm font-semibold">
                  {booking.doorCode ? `✓ ${t("confirmation.checkedInViewAccess")}` : t("confirmation.completeWebCheckIn")}
                </span>
                <span className="shrink-0 text-lg" aria-hidden>→</span>
              </Link>
            )}
            {hasWhatsAppContact && isPendingBooking && (
              <p className="text-xs leading-relaxed my-2 text-text-secondary" data-testid="stay-hub-whatsapp-status">
                {t("confirmation.whatsappPendingNote", { bookingId: String(booking.bookingId) })}
              </p>
            )}
            <div className="flex flex-wrap gap-2.5 max-sm:flex-col">
              {hasWhatsAppContact && (
                <a
                  href={messageHostWhatsappUrl || whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="stay-hub-whatsapp"
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-emerald-600 bg-emerald-50 text-emerald-800 text-sm font-medium px-4 py-3 hover:bg-emerald-100 transition-colors"
                  aria-label={t("confirmation.messageHostWhatsapp")}
                >
                  💬 {t("confirmation.messageHostWhatsapp")}
                </a>
              )}
              <a
                href={googleCalendarUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="confirmation-add-google-calendar"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3 hover:bg-brand-primary/5 transition-colors"
                aria-label={t('r5.bookingConfirm.addGoogleCalendarAria')}
              >
                🗓️ {t("confirmation.addGoogleCalendar")}
              </a>
              <button
                type="button"
                onClick={downloadCalendar}
                data-testid="confirmation-download-ics"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3 hover:bg-brand-primary/5 transition-colors"
                aria-label={t('r5.bookingConfirm.downloadIcsAria')}
              >
                📅 {t("confirmation.downloadIcs")}
              </button>
              <button
                type="button"
                onClick={openStayGuide}
                data-testid="download-stay-guide-btn"
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3 hover:bg-brand-primary/5 transition-colors"
                aria-label={t('r5.bookingConfirm.printGuideAria', { bookingId: booking.bookingId })}
              >
                🖨️ {t("confirmation.printStayGuide")}
              </button>
              {guidebookPdfUrl && (
                <a
                  href={guidebookPdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  download={`stay-guide-${resolvedBookingId}.pdf`}
                  data-testid="download-guidebook-pdf-btn"
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3 hover:bg-brand-primary/5 transition-colors"
                >
                  📘 {t("confirmation.downloadGuidebookPdf")}
                </a>
              )}
            </div>
          </section>
        )}

        {checkoutBriefingVisible && (
          <section
            aria-labelledby="checkout-briefing-title"
            data-testid="checkout-briefing"
            className="rounded-2xl border border-[color-mix(in_srgb,var(--cta-primary)_30%,var(--border-subtle))] bg-bg-surface p-5 shadow-level1 space-y-4"
          >
            <div className="flex items-start gap-3">
              {/* A door (departure), not a checkmark: nothing here is marked complete for the guest. */}
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[color-mix(in_srgb,var(--cta-primary)_10%,var(--bg-surface))] text-brand-primary">
                <DoorOpen className="h-5 w-5" strokeWidth={1.75} />
              </span>
              <div className="min-w-0 space-y-1">
                <h2 id="checkout-briefing-title" className="text-base font-semibold text-text-primary">{t("confirmation.beforeYouCheckOut")}</h2>
                <p className="text-sm text-text-secondary">{t("confirmation.checkoutBriefingDesc")}</p>
              </div>
            </div>
            {(booking.checkoutDate?.trim() || booking.checkOutTime?.trim()) && (
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-y border-border-subtle py-3 text-sm">
                {booking.checkoutDate?.trim() && <span className="font-medium text-text-primary">{booking.checkoutDate}</span>}
                {booking.checkOutTime?.trim() && <span className="text-text-secondary">{t("confirmation.checkOutBy")} {booking.checkOutTime}</span>}
              </div>
            )}
            {/* Host's own words: a calm quote treatment tinted from the tenant brand, so the most-read text sits on the quietest surface. */}
            <div className="rounded-r-xl border-l-4 border-[var(--cta-primary)] bg-[color-mix(in_srgb,var(--cta-primary)_5%,var(--bg-surface))] py-4 pl-4 pr-4 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">{t("confirmation.fromYourHost")}</p>
              <p data-testid="checkout-briefing-instructions" className="whitespace-pre-wrap break-words text-sm leading-relaxed text-text-primary">{checkoutInstructions}</p>
            </div>
          </section>
        )}

        {!isCancelled && token && bookingId && <ArrivalPassCard bookingId={bookingId} linkToken={token} />}

        {/* STAY-018-FE: White-label Apple Wallet (.pkpass) & Google Wallet / Offline Boarding Pass */}
        {!isCancelled && resolvedBookingId && token && !companionToken && (
          <WalletStayPassCard
            bookingId={resolvedBookingId}
            token={token}
            bookingCode={effectiveBookingRef || `BK-${resolvedBookingId}`}
            hostBrandName={booking.hostBrandName?.trim() || booking.propertyName || brandName}
            propertyName={booking.propertyName}
            checkInDate={booking.checkinDateIso ?? booking.checkinDate}
            checkOutDate={booking.checkoutDateIso ?? booking.checkoutDate}
            guestName={booking.guestName}
            address={booking.propertyAddress}
            googleMapsUrl={booking.googleMapsUrl}
            propertyLatitude={booking.propertyLatitude}
            propertyLongitude={booking.propertyLongitude}
            hostPhone={hasRealHostPhone ? hostPhone : null}
            doorCode={effectiveDoorCode || null}
          />
        )}

        {/* TASK-1476: QR check-in code — guests can scan on arrival to confirm identity
            TASK-4437: only show QR once the rotating qrToken is available; show loading state until then */}
        {!isCancelled && token && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-5 flex flex-col items-center gap-3 max-sm:empty:hidden" data-testid="confirmation-qr-section">
            {qrTokenLoading ? (
              <>
                <div className="w-[180px] h-[180px] bg-gray-100 rounded-lg flex items-center justify-center animate-pulse">
                  <span className="text-text-muted text-xs">{t("common.loading")}</span>
                </div>
                <p className="text-sm text-center text-text-secondary max-w-xs">
                  {t("confirmation.generatingQr")}
                </p>
              </>
            ) : qrEncodeToken ? (
              <>
                <QRCodeSVG
                  value={`${window.location.origin}/booking/${bookingId}?t=${encodeURIComponent(qrEncodeToken)}`}
                  size={180}
                  bgColor="#ffffff"
                  fgColor="#0F172A"
                  level="M"
                  aria-label={t('r5.bookingConfirm.qrAria', { bookingId })}
                />
                <p className="text-sm text-center text-text-secondary max-w-xs">
                  {t("confirmation.showQrOnArrival")}
                </p>
                {qrExpiresAtUtc ? (
                  <p className="text-xs text-center text-text-muted max-w-xs" data-testid="confirmation-qr-expiry">
                    {t("confirmation.qrRefreshesExpires", {
                      time: new Date(qrExpiresAtUtc).toLocaleTimeString(intlLocale, { hour: "2-digit", minute: "2-digit" }),
                    })}
                  </p>
                ) : null}
                <p className="text-xs text-center text-support-error/80 max-w-xs">
                  {t("confirmation.qrDoNotShare")}
                </p>
              </>
            ) : null}
          </div>
        )}

        {/* TASK-1490: Weather forecast for stay dates */}
        {!isCancelled && booking.propertyLatitude != null && booking.propertyLongitude != null &&
          booking.checkinDateIso && booking.checkoutDateIso && (
          <WeatherWidget
            lat={booking.propertyLatitude}
            lng={booking.propertyLongitude}
            fromDate={booking.checkinDateIso}
            toDate={booking.checkoutDateIso}
          />
        )}

        {/* TASK-103053: the TASK-2091 "being generated — within 1 hour" placeholder was removed.
            Since TASK-102031 retired auto-generation, no invoice is ever generated or sent, so the
            promise was a dead end. The Documents card below still shows the invoice when
            hasGstInvoice is true. */}

        {/* Documents: GST invoice + booking voucher + payment receipt PDF + proforma/POS/split/registration PDFs */}
        {!isCancelled && ((booking.hasGstInvoice && pdfUrl) || voucherUrl) && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-4" data-testid="booking-documents-card">
            <h2 className="text-sm font-semibold text-text-primary">{t("confirmation.documents")}</h2>
            {booking.hasGstInvoice && pdfUrl && (
              <div className="space-y-3">
                <p className="text-xs text-text-secondary leading-relaxed">
                  {t("confirmation.gstSacNote")}
                </p>
                <div className="space-y-0 divide-y divide-border-subtle border-t border-border-subtle -mx-5 px-5">
                  {booking.gstInvoiceNumber && (
                    <InfoRow label={t("confirmation.invoiceNumber")} value={booking.gstInvoiceNumber} mono />
                  )}
                  {booking.gstInvoiceTotal != null && (
                    <div className="flex flex-col gap-0.5 py-3 border-b border-border-subtle last:border-0">
                      <span className="text-xs text-text-muted uppercase tracking-wider font-medium">{t("confirmation.invoiceTotalInclGst")}</span>
                      <span className="text-sm font-semibold text-text-primary">
                        {booking.currency}&nbsp;{booking.gstInvoiceTotal.toLocaleString(intlLocale)}
                      </span>
                    </div>
                  )}
                </div>
                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="download-invoice-btn"
                  className="inline-flex items-center justify-center rounded-lg bg-brand-primary text-white text-sm font-medium px-4 py-3.5 hover:opacity-95 transition-opacity"
                >
                  {t("confirmation.downloadGstInvoice")}
                </a>
              </div>
            )}
            {voucherUrl && (
              <div className={`space-y-3 ${booking.hasGstInvoice && pdfUrl ? "pt-4 border-t border-border-subtle" : ""}`}>
                <p className="text-xs text-text-secondary leading-relaxed">
                  {t("confirmation.voucherNote")}
                </p>
                <div className="flex flex-wrap gap-2">
                  <a
                    href={voucherUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="download-voucher-btn"
                    className="inline-flex items-center justify-center rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3.5 hover:bg-brand-primary/5 transition-colors"
                  >
                    {t("confirmation.downloadVoucher")}
                  </a>
                  {receiptUrl && (
                    <a
                      href={receiptUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="download-payment-receipt-btn"
                      className="inline-flex items-center justify-center rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3.5 hover:bg-brand-primary/5 transition-colors"
                    >
                      {t("confirmation.downloadReceiptPdf")}
                    </a>
                  )}
                  {proformaPdfUrl && (
                    <a
                      href={proformaPdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={`proforma-${resolvedBookingId}.pdf`}
                      data-testid="download-proforma-pdf-btn"
                      className="inline-flex items-center justify-center rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3.5 hover:bg-brand-primary/5 transition-colors"
                    >
                      {supportsGstInvoice
                        ? t("confirmation.downloadProformaInvoicePdf")
                        : t("confirmation.downloadBillOfSupplyPdf")}
                    </a>
                  )}
                  {posOrderReceipts.length > 1 ? (
                    posOrderReceipts.map((order, idx) => (
                      <a
                        key={order.id}
                        href={buildApiUrl(
                          `/api/public/bookings/${resolvedBookingId}/pos-receipt.pdf?t=${encodeURIComponent(token!)}&orderId=${order.id}`,
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        download={`pos-receipt-${resolvedBookingId}-${order.id}.pdf`}
                        data-testid={idx === 0 ? "download-pos-receipt-pdf-btn" : `download-pos-receipt-pdf-btn-${order.id}`}
                        className="inline-flex items-center justify-center rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3.5 hover:bg-brand-primary/5 transition-colors"
                      >
                        {`${t("confirmation.downloadPosReceiptPdf")} (${order.label})`}
                      </a>
                    ))
                  ) : posReceiptPdfUrl ? (
                    <a
                      href={
                        posOrderReceipts.length === 1
                          ? buildApiUrl(
                              `/api/public/bookings/${resolvedBookingId}/pos-receipt.pdf?t=${encodeURIComponent(token!)}&orderId=${posOrderReceipts[0].id}`,
                            )
                          : posReceiptPdfUrl
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      download={`pos-receipt-${resolvedBookingId}.pdf`}
                      data-testid="download-pos-receipt-pdf-btn"
                      className="inline-flex items-center justify-center rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3.5 hover:bg-brand-primary/5 transition-colors"
                    >
                      {t("confirmation.downloadPosReceiptPdf")}
                    </a>
                  ) : null}
                  {splitBillSlots.map((slot) => (
                    <a
                      key={slot.slotIndex}
                      href={buildApiUrl(
                        `/api/public/bookings/${resolvedBookingId}/split-folio/${slot.slotIndex}/bill.pdf?t=${encodeURIComponent(token!)}`,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      download={`sleeper-bill-${resolvedBookingId}-slot-${slot.slotIndex}.pdf`}
                      data-testid={`download-split-bill-pdf-btn-${slot.slotIndex}`}
                      className="inline-flex items-center justify-center rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3.5 hover:bg-brand-primary/5 transition-colors"
                    >
                      {slot.label
                        ? t("confirmation.downloadSplitBillNamedPdf", {
                            slot: String(slot.slotIndex),
                            name: slot.label,
                          })
                        : t("confirmation.downloadSplitBillPdf", { slot: String(slot.slotIndex) })}
                    </a>
                  ))}
                  {booking.hasRegistrationSignature === true && registrationPdfBookingRef && token && !companionToken && (
                    <SignedRegistrationPdfButton
                      isSigned
                      bookingRef={registrationPdfBookingRef}
                      token={token}
                      testId="download-registration-agreement-pdf-btn"
                      className="inline-flex items-center justify-center rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3.5 hover:bg-brand-primary/5 transition-colors"
                    />
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Check-in info — TASK-2878: times + map always visible; briefing adds richer near-arrival detail */}
        {!isCancelled && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3">
            <h2 className="text-sm font-semibold text-text-primary mb-1">{t("confirmation.checkInDetails")}</h2>
            {(booking.checkInTime || booking.checkOutTime) && (
              <div className="text-sm text-text-primary">
                {booking.checkInTime ? (
                  <p>
                    {t("confirmation.checkInFrom")} <span className="font-semibold">{booking.checkInTime}</span>
                  </p>
                ) : null}
                {booking.checkOutTime ? (
                  <p className="text-text-secondary mt-0.5">
                    {t("confirmation.checkOutBy")} <span className="font-medium text-text-primary">{booking.checkOutTime}</span>
                  </p>
                ) : null}
              </div>
            )}
            {(booking.propertyAddress || mapsHref) ? (
              <div className="space-y-1">
                {booking.propertyAddress ? (
                  <p className="text-sm text-text-primary whitespace-pre-wrap">{booking.propertyAddress}</p>
                ) : null}
                {mapsHref ? (
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <a
                      href={mapsHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-brand-primary font-medium underline underline-offset-2 w-fit inline-block"
                      data-testid="confirmation-open-maps"
                      data-maps-precision={mapsLink.precision}
                    >
                      {t("confirmation.openInGoogleMaps")}
                    </a>
                    {isApproxMapsPin ? (
                      <span
                        data-testid="confirmation-maps-approx-hint"
                        className="text-xs text-text-muted"
                      >
                        {t("confirmation.mapsApproxHint")}
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}
            <div className="space-y-0">
              {booking.checkinInstructions && (
                <InfoRow label={t("stayPage.checkInInstructions")} value={booking.checkinInstructions} />
              )}
              {booking.propertyPhone && (
                <InfoRow label={t("confirmation.propertyContact")} value={formatCleanInternationalPhone(booking.propertyPhone)} />
              )}
              {!booking.checkinInstructions && !booking.propertyPhone && !booking.propertyAddress && !mapsHref && (
                <p className="text-sm text-text-secondary">{t("confirmation.checkIn24hNotice")}</p>
              )}
            </div>
          </div>
        )}

        {/* House rules & security deposit — white-label arrival card, hidden when empty */}
        {showHouseRulesCard && (
          <section
            className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3 min-w-0 max-w-full overflow-hidden"
            data-testid="booking-house-rules-card"
            aria-labelledby="booking-house-rules-title"
          >
            <h2
              id="booking-house-rules-title"
              className="text-sm font-semibold text-text-primary"
            >
              {t("confirmation.houseRulesTitle")}
            </h2>
            {hasSecurityDepositCallout && (
              <div
                data-testid="booking-security-deposit-callout"
                className="rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 space-y-1"
              >
                <p
                  className="text-sm font-semibold text-amber-950"
                  data-testid="booking-security-deposit-heading"
                >
                  {securityDepositAmount !== null
                    ? t("confirmation.securityDepositWithAmount", {
                        amount: formatCurrency(securityDepositAmount, {
                          locale: intlLocale,
                          currency: booking.currency || "INR",
                        }),
                      })
                    : t("confirmation.securityDepositTitle")}
                </p>
                {trimmedSecurityDepositNotice ? (
                  <p
                    className="text-sm text-amber-900 leading-relaxed whitespace-pre-wrap break-words"
                    data-testid="booking-security-deposit-notice"
                  >
                    {trimmedSecurityDepositNotice}
                  </p>
                ) : (
                  <p
                    className="text-sm text-amber-900 leading-relaxed"
                    data-testid="booking-security-deposit-method"
                  >
                    {securityDepositCollectionMethod === "online"
                      ? t("confirmation.securityDepositOnlineNote")
                      : securityDepositCollectionMethod
                        ? t("confirmation.securityDepositAtPropertyNote")
                        : t("confirmation.securityDepositGenericNote")}
                  </p>
                )}
              </div>
            )}
            {trimmedHouseRules && (
              <div
                data-testid="booking-house-rules-text"
                className="text-sm text-text-primary leading-relaxed whitespace-pre-wrap break-words"
              >
                {trimmedHouseRules}
              </div>
            )}
          </section>
        )}

        {/* TASK-4333: guest-facing messages thread — read + reply to host */}
        {bookingId && token && (
          <GuestMessageThread bookingId={Number(bookingId)} token={token} issueCategory={searchParams.get('issue')} issueRequestKey={location.key} hostPhone={hostPhone} />
        )}

        {/* TASK-4415 / TASK-10298986: guest self-serve FAQ — same as listing detail page */}
        {booking.listingId && (
          <Suspense fallback={null}>
            <GuestAssistant
              listingId={booking.listingId}
              tenantSlug={searchParams.get('tenant')?.trim() || getTenantContext()?.slug || null}
            />
          </Suspense>
        )}

        {/* PAY-006: security-deposit card-hold status (Authorized / Captured / Released) with the bank-authorization countdown */}
        {!isCancelled && <GuestDepositHoldCard hold={booking.depositHold} bookingId={booking.bookingId ?? bookingId ?? ''} token={token} />}

        {/* WiFi */}
        {!isCancelled && booking.wifiVisible && (booking.wifiName || booking.wifiPassword) && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5">
            <h2 className="text-sm font-semibold text-text-primary mb-3">📶 {t("companion.wifi")}</h2>
            <div className="space-y-0">
              {booking.wifiName && (
                <CopyableInfoRow label={t("companion.network")} value={booking.wifiName} copyAriaLabel="Copy Wi-Fi network name" copyTestId="copy-wifi-name-btn" />
              )}
              {visibleWifiPassphrase && (
                <CopyableInfoRow label={t("stayPage.password")} value={visibleWifiPassphrase} mono copyAriaLabel="Copy Wi-Fi password" copyTestId="copy-wifi-password-btn" />
              )}
              {accessCodesMasked && booking.wifiPassword && (
                <div data-testid="wifi-password-masked" className="py-2 text-xs text-amber-800 font-medium">
                  {t("stayPage.password")}: •••••• ({t("guestWaveFeatures.maskedUntilVerified")})
                </div>
              )}
            </div>
            {/* GUEST-039: standard WIFI: QR so a phone camera joins with one scan */}
            {booking.wifiName && !accessCodesMasked && <WifiScanToConnect ssid={booking.wifiName} passphrase={visibleWifiPassphrase} />}
          </div>
        )}

        {!isCancelled && !booking.wifiVisible && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5">
            <h2 className="text-sm font-semibold text-text-primary mb-1">📶 {t("companion.wifi")}</h2>
            <p className="text-sm text-text-secondary">{t("confirmation.wifiCloserNotice")}</p>
          </div>
        )}

        {/* GUEST-084 / TASK-10300077: B2B GST invoice details — shown only when host is GST-registered or invoice/GSTIN already exists */}
        {!isCancelled && (booking.canEditB2bGst === true || Boolean(booking.hasGstInvoice) || Boolean(booking.guestGstin)) && (
          <BookingGstDetailsCard
            bookingId={booking.bookingId ?? bookingId}
            token={token}
            initialCompanyName={booking.companyName}
            initialGuestGstin={booking.guestGstin}
            gstLocked={booking.gstLocked}
          />
        )}

        {/* HSL-058: Pre-arrival check-in gate for hostel bunk label & door PIN */}
        {!isCancelled && (booking.bunkPinReleaseGateEnabled || booking.isDormBooking || Boolean(booking.bunkLabel)) && (
          <BunkPinReleaseGateBanner
            isCheckedIn={normalizedBookingStatus === "checkedin"}
            balanceDueInr={booking.balanceDue ?? Math.max(0, (booking.totalAmount ?? 0) - (booking.amountReceived ?? 0))}
            bunkLabel={booking.bunkLabel ?? booking.doorCodeLabel ?? null}
            doorPin={effectiveDoorPin}
          />
        )}

        {/* HTL-068: Departure-day express mobile check-out with full folio & leave-time selection */}
        {!isCancelled && booking.expressCheckoutEnabled !== undefined && (
          <ExpressMobileCheckoutCard
            bookingId={booking.bookingId ?? bookingId}
            bookingToken={token || String(booking.bookingId ?? bookingId ?? "")}
            items={
              Array.isArray(booking.expressCheckoutItems) && booking.expressCheckoutItems.length > 0
                ? booking.expressCheckoutItems
                : [
                    {
                      id: "room",
                      label: booking.listingName || t('r5.bookingConfirm.roomStay'),
                      amountInr: booking.totalAmount ?? 0,
                      category: "room",
                    },
                  ]
            }
            paidInr={booking.expressCheckoutPaidInr ?? booking.amountReceived ?? 0}
            enabled={booking.expressCheckoutEnabled}
            alreadyCheckedOut={Boolean(booking.guestReportedCheckoutAtUtc) || normalizedBookingStatus === "checkedout"}
            onPayBalance={
              booking.payLinkToken
                ? () => {
                    window.location.href = `/pay/${booking.payLinkToken}`;
                  }
                : undefined
            }
          />
        )}

        {/* GUEST-113: Step-by-step arrival photo guide (revealed only when arrival window is open) */}
        {!isCancelled && (
          <ArrivalPhotoGuideCard
            photos={booking.arrivalGuidePhotos}
            canReveal={booking.canRevealArrivalSecrets ?? booking.wifiVisible}
          />
        )}

        {/* GUEST-117 / TASK-10300105 / TASK-10300108: Instant self-service reschedule for eligible flexible direct bookings */}
        {canInstantReschedule && (
          <InstantRescheduleCard
            bookingId={booking.bookingId ?? bookingId}
            token={token}
            currentCheckIn={booking.checkinDateIso ?? summaryDisplayDateToIso(booking.checkinDate)}
            currentCheckOut={booking.checkoutDateIso ?? summaryDisplayDateToIso(booking.checkoutDate)}
          />
        )}

        {/* GUEST-087 / GUEST-105 / STAY-017-FE: Departure-day "I have checked out" self-checkout card using property-local timezone */}
        {!isCancelled && (
          <SelfCheckoutCard
            bookingId={booking.bookingId ?? bookingId}
            token={token}
            status={booking.status}
            checkoutDateIso={booking.checkoutDateIso ?? summaryDisplayDateToIso(booking.checkoutDate)}
            propertyTimezoneId={booking.propertyTimezoneId}
            isDepartureDay={booking.isDepartureDay}
            guidebookCheckoutChecklistText={booking.guidebookCheckoutChecklistText}
            guestReportedCheckoutAtUtc={booking.guestReportedCheckoutAtUtc}
            balanceDue={booking.balanceDue ?? 0}
            currency={booking.currency}
            paymentUrl={booking.payLinkToken ? `/pay/${encodeURIComponent(booking.payLinkToken)}` : null}
          />
        )}

        {/* GUEST-102 / GUEST-136: During-stay caretaker service requests with visible status */}
        {!isCancelled && (
          <StayServiceRequestsCard
            bookingId={booking.bookingId ?? bookingId}
            token={token}
            hostPhone={booking.propertyPhone || null}
          />
        )}

        {/* GUEST-108 / GUEST-133: Digital UPI tipping for stay staff — hidden unless tip UPI ID configured */}
        {!isCancelled && booking.staffTipEnabled && (
          <StaffTipCard
            bookingId={booking.bookingId ?? bookingId}
            token={token}
            propertyName={booking.propertyName}
            tipEnabled={Boolean(booking.staffTipEnabled)}
            allowedRoles={booking.staffTipAllowedRoles ?? undefined}
          />
        )}

        {/* GUEST-093: Post-checkout "Report a left-behind item" card */}
        {!isCancelled && (
          <LostItemReportCard
            bookingId={booking.bookingId ?? bookingId}
            token={token}
            status={booking.status}
            checkoutDateIso={booking.checkoutDateIso ?? summaryDisplayDateToIso(booking.checkoutDate)}
            guestReportedCheckoutAtUtc={booking.guestReportedCheckoutAtUtc}
            initialReports={(booking as { lostItemReports?: LostItemReport[] }).lostItemReports}
          />
        )}

        {/* GUEST-098 / STAY-013-FE: Privacy-safe read-only trip summary share link (hides codes & prices) */}
        {!isCancelled && !searchParams.get("ct") && (
          <TripSummaryShareCard
            bookingId={booking.bookingId ?? bookingId}
            token={token}
            propertyName={booking.propertyName}
            initialShareToken={booking.tripSummaryShareToken ?? null}
          />
        )}

        {/* GUEST-086: Add/remove co-travellers with shareable arrival-hub link (hidden in companion view) */}
        {!isCancelled && !searchParams.get("ct") && (
          <PhoneFold
            testId="fold-co-travellers"
            title={t("sweep.whoSTravellingWithYou")}
            state={`${coTravellerCount ?? booking.coTravellers?.length ?? 0}/${Math.max(0, booking.maxAllowedCoTravellers ?? Math.max(0, (booking.maxGuests ?? 4) - 1))}`}
          >
            <CoTravellersCard
              bookingId={booking.bookingId ?? bookingId}
              token={token}
              propertyName={booking.propertyName}
              maxCoTravellers={booking.maxAllowedCoTravellers ?? Math.max(0, (booking.maxGuests ?? 4) - 1)}
              initialCoTravellers={booking.coTravellers}
              onCountChange={setCoTravellerCount}
            />
          </PhoneFold>
        )}

        {!isCancelled && (
          <GuestDietarySelector
            bookingId={booking.bookingId ?? bookingId}
            token={token}
            mealPreferences={booking.mealPreferences ?? null}
          />
        )}

        {/* BNB-035 / ENG-090: Daily room cleaning opt-out for multi-night (2+ nights) stays */}
        {!isCancelled && booking.status !== "CheckedOut" && !companionToken && (booking.nights ?? 0) >= 2 && resolvedBookingId > 0 && Boolean(token) && (
          <PhoneFold
            testId="fold-daily-cleaning"
            title={t("sweep.dailyRoomCleaning")}
          >
            <DailyCleaningOptOutCard
              bookingId={resolvedBookingId}
              bookingToken={token!}
            />
          </PhoneFold>
        )}

        {/* BNB-036 / ENG-090: Pre-arrival non-food room preferences persisted to GuestBnbPreferencesController */}
        {!isCancelled && booking.status !== "CheckedOut" && !companionToken && resolvedBookingId > 0 && Boolean(token) && (
          <PhoneFold
            testId="fold-room-preferences"
            title={t("sweep.preArrivalRoomPreferences")}
          >
            <PreArrivalRoomPreferencesCard
              bookingId={resolvedBookingId}
              bookingToken={token!}
            />
          </PhoneFold>
        )}

        {!isGuestLinkPage && !isCancelled && <AddToHomeScreenCard />}

        {/* NOTIF-219: Per-tenant Custom Post-Booking Welcome, Policies & Caretaker Contacts */}
        {!isCancelled && booking.customWelcomePolicies?.body && (
          <CustomWelcomePoliciesCard policies={booking.customWelcomePolicies} />
        )}

        {/* TASK-4510: Digital Guest Guidebook — host-authored content sections */}
        {!isCancelled && booking.safetyEmergency && (
          <EmergencySafetyCard data={booking.safetyEmergency} />
        )}

        {!isCancelled && (
          <GuestGuidebook
            listingId={booking.listingId}
            appliances={booking.guidebookAppliancesText}
            wifiTroubleshooting={booking.guidebookWifiTroubleshootingText}
            trashParking={booking.guidebookTrashParkingText}
            checkoutChecklist={booking.guidebookCheckoutChecklistText}
            foodThingsToDo={booking.guidebookFoodThingsTodoText}
            localAreaPins={booking.guidebookLocalAreaPins}
            propertyLatitude={booking.propertyLatitude ?? undefined}
            propertyLongitude={booking.propertyLongitude ?? undefined}
            bookingRef={effectiveBookingRef || null}
            token={token}
            guestHasDeliverablePhone={booking.guestHasDeliverablePhone}
            marketingWhatsAppOptIn={booking.marketingWhatsAppOptIn}
            isOtaBooking={booking.isOtaBooking}
            hostBrandName={booking.hostBrandName?.trim() || booking.propertyName || brandName}
          />
        )}

        {/* TASK-4086: nearby landmarks — non-sensitive context shown immediately, not gated on 72h window */}
        {!isCancelled && Array.isArray(booking.nearbyLandmarks) && booking.nearbyLandmarks.length > 0 && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5">
            <h2 className="text-sm font-semibold text-text-primary mb-3">📍 {pa.landmarksLabel}</h2>
            <ul className="list-disc pl-5 text-sm text-text-primary space-y-1">
              {booking.nearbyLandmarks.map((line, i) => (
                <li key={`${i}-${line}`}>{line}</li>
              ))}
            </ul>
          </div>
        )}

        {/* TASK-1888: pre-arrival briefing (confirmed stays within 72h) */}
        {!isCancelled && booking.preArrivalBriefingVisible && (
          <section
            className="rounded-2xl border border-amber-200/80 bg-amber-50/50 p-5 space-y-4"
            data-testid="pre-arrival-briefing"
            aria-label={t('r5.bookingConfirm.beforeYouArrive')}
          >
            <h2 className="text-sm font-semibold text-text-primary">{pa.heading}</h2>
            <p className="text-xs text-text-secondary leading-relaxed">{pa.intro}</p>
            <div className="space-y-0 divide-y divide-amber-200/60 border-t border-amber-200/60 -mx-5 px-5">
              {(booking.checkInTime || booking.checkOutTime) && (
                <div className="flex flex-col gap-0.5 py-3">
                  <span className="text-xs text-text-muted uppercase tracking-wider font-medium">{pa.checkinLabel}</span>
                  <span className="text-sm text-text-primary">
                    {booking.checkInTime
                      ? <>{t("confirmation.checkInFrom")} <span className="font-semibold">{booking.checkInTime}</span></>
                      : "Check-in time: your host will confirm (see WhatsApp or instructions)."}
                    {booking.checkOutTime ? (
                      <span className="block mt-1 text-text-secondary">
                        {t("confirmation.checkOutBy")} <span className="font-medium text-text-primary">{booking.checkOutTime}</span>
                      </span>
                    ) : null}
                  </span>
                </div>
              )}
              {(booking.propertyAddress || mapsHref) ? (
                <div className="flex flex-col gap-1.5 py-3">
                  <span className="text-xs text-text-muted uppercase tracking-wider font-medium">{pa.addressLabel}</span>
                  {booking.propertyAddress ? (
                    <p className="text-sm text-text-primary whitespace-pre-wrap">{booking.propertyAddress}</p>
                  ) : null}
                  {mapsHref ? (
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <a
                        href={mapsHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-brand-primary font-medium underline underline-offset-2 w-fit"
                        data-testid="pre-arrival-open-maps"
                        data-maps-precision={mapsLink.precision}
                      >
                        {t("confirmation.openInGoogleMaps")}
                      </a>
                      {isApproxMapsPin ? (
                        <span
                          data-testid="pre-arrival-maps-approx-hint"
                          className="text-xs text-text-muted"
                        >
                          {t("confirmation.mapsApproxHint")}
                        </span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
              <div className="py-3">
                <span className="text-xs text-text-muted uppercase tracking-wider font-medium">
                  {hasRealHostPhone ? pa.hostLabel : 'Support'}
                </span>
                <p className="text-sm text-text-secondary mt-1">{pa.hostDesc}</p>
                <div className="flex flex-wrap gap-2 mt-2">
                  {hasWhatsAppContact && (
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center rounded-lg bg-[#25D366] text-white text-sm font-medium px-4 py-3 hover:opacity-95 transition-opacity"
                      data-testid="pre-arrival-whatsapp"
                    >
                      {hasRealHostPhone ? pa.chatBtn : supportChatLabel}
                    </a>
                  )}
                  {supportEmail && (
                    <a
                      href={`mailto:${encodeURIComponent(supportEmail)}?subject=${encodeURIComponent(`Question before check-in — booking #${booking.bookingId}`)}`}
                      className="inline-flex items-center justify-center rounded-lg border border-border-subtle bg-bg-surface text-text-primary text-sm font-medium px-4 py-3 hover:bg-bg-muted/60 transition-colors"
                      data-testid="pre-arrival-email-host"
                    >
                      {t("confirmation.emailUs")}
                    </a>
                  )}
                </div>
              </div>
              {booking.wifiVisible && (booking.wifiName || booking.wifiPassword) && (
                <div className="py-3">
                  <span className="text-xs text-text-muted uppercase tracking-wider font-medium">{pa.wifiLabel}</span>
                  <p className="text-sm text-text-primary mt-1">
                    {booking.wifiName ? (
                      <>{t("companion.network")} <span className="font-mono font-semibold">{booking.wifiName}</span></>
                    ) : (
                      "Network name is in the WiFi section above."
                    )}
                    {booking.wifiPassword ? (
                      <span className="block text-text-secondary text-xs mt-0.5">{t("confirmation.passwordSeeWifiCard")}</span>
                    ) : null}
                  </p>
                </div>
              )}
            </div>
            {!isGuestLinkPage && booking.listingId != null && booking.listingId > 0 && (
              <Link
                to={buildHomeUnitPath(getPropertySlug({ property_name: booking.propertyName }), booking.listingId)}
                className="inline-flex items-center justify-center rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3 hover:bg-brand-primary/5 transition-colors"
                data-testid="pre-arrival-view-listing"
              >
                {pa.viewListing}
              </Link>
            )}
          </section>
        )}

        {/* TASK-2082: PWA install nudge — only within 72h of check-in, only when prompt is available */}
        {!isGuestLinkPage && !isCancelled && booking.preArrivalBriefingVisible && !pwaInstallDismissed && !isIosNonPwa && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-border-subtle bg-bg-muted/60 px-4 py-3 text-sm">
            <span>📱 {t("confirmation.saveHomeScreen", { brand: brandName })}</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                className="inline-flex items-center justify-center rounded-lg bg-brand-primary text-white text-sm font-medium px-3 py-3 hover:opacity-90 transition-opacity"
                onClick={() => {
                  if (pwaInstallPromptRef.current) {
                    pwaInstallPromptRef.current.prompt();
                  }
                }}
              >
                {t("confirmation.install")}
              </button>
              <button
                type="button"
                className="text-xs text-text-muted underline underline-offset-2 hover:text-text-primary"
                onClick={() => {
                  try { localStorage.setItem("atlas_guest_pwa_install_dismissed_v1", "1"); } catch { /* ignore */ }
                  setPwaInstallDismissed(true);
                }}
              >
                {t("confirmation.dismiss")}
              </button>
            </div>
          </div>
        )}

        {/* What happens next */}
        {!isCancelled && !awaitingApproval && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5">
            <h2 className="text-sm font-semibold text-text-primary mb-3">{t("confirmation.whatHappensNext")}</h2>
            <div className="space-y-2.5 text-sm text-text-secondary">
              {/* TASK-2876: gate the "confirmed" affirmation on payment capture; show "Finalizing" while the poll runs so the page doesn't contradict the amber "Checking payment" banner. */}
              {booking.isOtaBooking === true ? (
                (booking.status === "Confirmed" || booking.status === "CheckedIn") && (
                  <p data-testid="booking-confirmed-affirmation">✅ {t("confirmation.bookingConfirmedNow")}</p>
                )
              ) : paymentStatus === "success" ? (
                <>
                  <p data-testid="booking-confirmed-affirmation">✅ {t("confirmation.bookingConfirmedNow")}</p>
                  <p>
                    📧 {t("confirmation.emailConfirmPrefix")}
                    {confirmationNotifyPhone ? (
                      <> {t("confirmation.emailConfirmAt")} <span className="font-medium text-text-primary" data-testid="guest-confirmation-phone">{confirmationNotifyPhone}</span></>
                    ) : (
                      <> {t("confirmation.emailConfirmAtCheckout")}</>
                    )}
                    . {t("confirmation.smsWhatsappNote")}
                  </p>
                </>
              ) : paymentStatus === "pending" ? (
                <p data-testid="booking-finalizing-payment">
                  {paymentPollExhausted
                    ? "⏳ Payment is taking longer than usual — tap \"Check status again\" above or check your email for a confirmation."
                    : "⏳ Finalizing your booking — we're confirming your payment. This usually takes a few moments."}
                </p>
              ) : paymentStatus === "failed" ? (
                <p>⚠️ {t("confirmation.paymentIncompleteNotice")}</p>
              ) : null}
              <p data-testid="confirmation-t-minus-1">
                {/* TASK-546 + TASK-2071: Explicit T-1 WhatsApp reminder date, language-aware */}
                {(() => {
                  try {
                    const checkinDate = new Date(booking.checkinDate);
                    if (!isNaN(checkinDate.getTime())) {
                      const tMinus1 = new Date(checkinDate.getTime() - 24 * 60 * 60 * 1000);
                      const formatted = tMinus1.toLocaleDateString(intlLocale, {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      });
                      return pa.t1Hint(formatted);
                    }
                  } catch {
                    /* fall through */
                  }
                  return pa.t1Fallback;
                })()}
              </p>
              <p>
                {hasWhatsAppContact ? (
                  <>
                    💬 {t("confirmation.needDetailsSooner")}{" "}
                    <a
                      href={whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-brand-primary font-medium underline underline-offset-2"
                    >
                      {hasRealHostPhone ? t("confirmation.chatHostWhatsapp") : supportChatLabel}
                    </a>
                    {supportEmail && (
                      <>
                        {" "}{t("confirmation.orWord")}{" "}
                        <a
                          href={`mailto:${encodeURIComponent(supportEmail)}?subject=${encodeURIComponent(`Booking #${booking.bookingId} — question`)}`}
                          className="text-brand-primary font-medium underline underline-offset-2"
                        >
                          {t("confirmation.emailUs").toLowerCase()}
                        </a>
                      </>
                    )}
                    .
                  </>
                ) : supportEmail ? (
                  <>
                    💬 {t("confirmation.needDetailsSooner")}{" "}
                    <a
                      href={`mailto:${encodeURIComponent(supportEmail)}?subject=${encodeURIComponent(`Booking #${booking.bookingId} — question`)}`}
                      className="text-brand-primary font-medium underline underline-offset-2"
                    >
                      {t("confirmation.emailUs")}
                    </a>
                    .
                  </>
                ) : null}
              </p>
              {/* TASK-1387: build review expectation at confirmation time */}
              <p>⭐ {t("confirmation.afterStayReviewNote")}</p>
            </div>
          </div>
        )}

        {/* GUEST-104: Pre-arrival one-tap paid extras purchase list */}
        {!isCancelled && (() => {
          const includedIds = new Set(
            (booking.includedPackage?.items ?? [])
              .map((it) => it.addOnServiceId)
              .filter((id): id is number => id != null),
          );
          const unincludedAddOns = addOns.filter((ao) => !includedIds.has(ao.addOnServiceId));
          return unincludedAddOns.length > 0 ? (
            <PreArrivalExtrasCard
              bookingId={booking.bookingId ?? bookingId}
              token={token}
              currency={booking.currency}
              addOns={unincludedAddOns}
              nights={booking.nights}
              guests={booking.guestsPlanned}
              whatsappDigits={hasWhatsAppContact ? cleanWaPhoneDigits(whatsappDigits) : null}
              onStockConflict={() => {
                if (booking.listingId == null || booking.listingId <= 0) return;
                const checkInIso = booking.checkinDateIso || (booking.checkinDate ? summaryDisplayDateToIso(booking.checkinDate) : "");
                const checkOutIso = booking.checkoutDateIso || (booking.checkoutDate ? summaryDisplayDateToIso(booking.checkoutDate) : "");
                const dateQs =
                  /^\d{4}-\d{2}-\d{2}$/.test(checkInIso) && /^\d{4}-\d{2}-\d{2}$/.test(checkOutIso)
                    ? `?checkIn=${encodeURIComponent(checkInIso)}&checkOut=${encodeURIComponent(checkOutIso)}`
                    : "";
                fetch(buildApiUrl(`/listings/${booking.listingId}/add-ons${dateQs}`), {
                  headers: { Accept: "application/json", ...getApiHeaders() },
                })
                  .then((r) => (r.ok ? r.json() : Promise.resolve(null)))
                  .then((data: unknown) => {
                    if (Array.isArray(data)) setAddOns(data as ListingAddOnPublic[]);
                  })
                  .catch(() => {});
              }}
            />
          ) : null;
        })()}

        {!isCancelled && (booking.bookingId ?? bookingId) > 0 && (booking.balanceDue ?? 0) > 0 && (
          <GiftCertificateRedeemCard
            bookingId={Number(booking.bookingId ?? bookingId)}
            bookingReference={booking.bookingRef}
            guestEmail={booking.guestEmail}
            guestPhone={booking.guestPhone}
          />
        )}

        {!isCancelled && (booking.bookingId ?? bookingId) > 0 && (
          <PostBookingExtras bookingId={Number(booking.bookingId ?? bookingId)} />
        )}

        {/* GUEST-127: Early bag drop / post-checkout luggage storage */}
        {!isCancelled && (booking.bookingId ?? bookingId) > 0 && (
          <PhoneFold testId="fold-luggage" title={t("sweep.luggageBagDrop")}>
            <LuggageRequestCard bookingId={Number(booking.bookingId ?? bookingId)} bookingToken={token} />
          </PhoneFold>
        )}

        {/* GUEST-129: Per-adult private check-in links */}
        {!isCancelled && Array.isArray((booking as unknown as { guestCheckInLinks?: PrivateCheckInGuestLink[] }).guestCheckInLinks) && (
          <PrivateGuestCheckInLinksCard
            bookingRef={(booking as unknown as { bookingReference?: string }).bookingReference ?? booking.bookingId ?? bookingId}
            guests={(booking as unknown as { guestCheckInLinks?: PrivateCheckInGuestLink[] }).guestCheckInLinks}
          />
        )}

        {/* GUEST-130: Register daytime visitor or add overnight guest */}
        {!isCancelled && (booking.bookingId ?? bookingId) > 0 && (
          <PhoneFold testId="fold-extra-guest" title={t("sweep.addGuestOrVisitor")}>
            <RegisterExtraGuestCard bookingId={Number(booking.bookingId ?? bookingId)} bookingToken={token} />
          </PhoneFold>
        )}

        {/* GUEST-161..165 / GUEST-173: Remote smart-lock unlock, arrival condition photos, email opt-in/receipt forwarding & signed registration PDF */}
        {!isCancelled && (effectiveBookingRef || deviceTrustBookingRef) && token && !searchParams.get("ct") && (
          <GuestPortalWave20Section
            bookingRef={effectiveBookingRef || deviceTrustBookingRef}
            bookingToken={token}
            hasSmartLock={Boolean(booking.hasSmartLock)}
            isActiveStay={booking.status === "CheckedIn" || Boolean(effectiveDoorCode)}
            doorLabel={booking.doorCodeLabel ?? undefined}
            isRegistrationSigned={booking.hasRegistrationSignature === true}
            canEditB2bGst={booking.canEditB2bGst === true}
            canIssueGstInvoice={supportsGstInvoice}
          />
        )}

        {/* GUEST-176 & GUEST-178: Arrival-day live ETA chips & editable special stay requests */}
        {!isCancelled && (deviceTrustBookingRef || effectiveBookingRef) && !searchParams.get("ct") && (
          <>
            <ArrivalEtaLiveCard
              bookingRef={deviceTrustBookingRef || effectiveBookingRef}
              bookingToken={token}
              checkinDate={booking.checkinDate}
            />
            <PhoneFold testId="fold-special-requests" title={t("w4d3.specialRequestsTitle")}>
              <SpecialRequestsEditorCard
                bookingRef={deviceTrustBookingRef || effectiveBookingRef}
                bookingToken={token}
              />
            </PhoneFold>
          </>
        )}

        {/* Need help — only render contact rows when at least one channel is available */}
        {(hasWhatsAppContact || !!supportEmail) && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-2">
            <h2 className="text-sm font-semibold text-text-primary">{t("stayPage.needHelp")}</h2>
            <p className="text-sm text-text-secondary">
              {hasWhatsAppContact && (
                <>
                  {t("confirmation.callOrWhatsappUsAt")}{" "}
                  <a href={`tel:${hostPhoneDigits.startsWith('+') ? hostPhoneDigits : `+${hostPhoneDigits}`}`} className="text-brand-primary font-medium" data-testid="host-phone-link">{hostPhone}</a>
                  {supportEmail && <>{" "}{t("confirmation.orEmail")}{" "}<a href={`mailto:${supportEmail}`} className="text-brand-primary font-medium">{supportEmail}</a></>}.
                </>
              )}
              {!hasWhatsAppContact && supportEmail && (
                <>
                  {t("confirmation.emailUsAt")}{" "}
                  <a href={`mailto:${supportEmail}`} className="text-brand-primary font-medium">{supportEmail}</a>.
                </>
              )}
            </p>
            {hasWhatsAppContact && (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3 hover:bg-brand-primary/5 transition-colors"
              >
                {hasRealHostPhone ? t("confirmation.chatHostWhatsapp") : supportChatLabel}
              </a>
            )}
          </div>
        )}

        {!isCancelled && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3">
            <h2 className="text-sm font-semibold text-text-primary">{t("confirmation.tripUpdates")}</h2>
            <p className="text-sm text-text-secondary">{t("confirmation.tripUpdatesDesc")}</p>
            {isIosNonPwa ? (
              <p className="text-sm text-text-secondary">
                {t("confirmation.iosHomeScreenPart1", { brand: brandName })}
                <span aria-hidden>⎙</span>
                {t("confirmation.iosHomeScreenPart2")}
              </p>
            ) : (
              <>
                <button
                  type="button"
                  onClick={subscribePush}
                  disabled={pushState === "loading" || !supportsPush}
                  className="inline-flex items-center justify-center rounded-lg border border-brand-primary text-brand-primary text-sm font-medium px-4 py-3 disabled:opacity-50"
                >
                  {pushState === "loading" ? t("confirmation.enabling") : t("confirmation.enableNotifications")}
                </button>
                {pushMessage ? <p className={`text-xs ${pushState === "error" ? "text-red-600" : "text-green-700"}`}>{pushMessage}</p> : null}
                {pushState === "error" && (pushMessage.includes("denied") || pushMessage.includes("not supported") || pushMessage.includes("not configured")) && (
                  <p className="text-xs text-text-muted mt-1">
                    {t("confirmation.tryDifferentBrowser")}
                  </p>
                )}
              </>
            )}
          </div>
        )}

        {canRequestModification && modRequests.length > 0 && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3" data-testid="mod-requests-history">
            <h2 className="text-sm font-semibold text-text-primary">{t("confirmation.changeRequests")}</h2>
            <ul className="space-y-2">
              {modRequests.map((r) => {
                const isPending = r.status === "Pending";
                const isApproved = r.status === "Approved";
                const badgeClass = isPending
                  ? "bg-yellow-100 text-yellow-800 border-yellow-300"
                  : isApproved
                    ? "bg-green-100 text-green-800 border-green-300"
                    : "bg-gray-100 text-gray-600 border-gray-300";
                const fmtDate = (iso: string) => {
                  const parsed = new Date(iso);
                  if (Number.isNaN(parsed.getTime())) return "";
                  return parsed.toLocaleDateString(intlLocale, { timeZone: "Asia/Kolkata", day: "numeric", month: "short", year: "numeric" });
                };
                return (
                  <li key={r.id} className="rounded-lg border border-border-subtle p-3 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-sm font-medium border ${badgeClass}`} data-testid={`mod-status-${r.id}`}>
                        {r.status}
                      </span>
                      <span className="text-xs text-text-muted">{fmtDate(r.createdAtUtc)}</span>
                    </div>
                    <p className="text-xs text-text-secondary">
                      {fmtDate(r.requestedCheckinDateUtc)} – {fmtDate(r.requestedCheckoutDateUtc)}
                      {r.requestedGuestCount ? ` · ${formatNumber(r.requestedGuestCount)} ${t("searchPage.guests").toLowerCase()}` : ""}
                    </p>
                    {guestFacingRequestNote(r.note) && <p className="text-xs text-text-muted">{t("confirmation.yourNote")}: {guestFacingRequestNote(r.note)}</p>}
                    {!isPending && r.decisionNote && (
                      <p className="text-xs text-text-secondary">{t("confirmation.hostNote")}: {r.decisionNote}</p>
                    )}
                    {!isPending && r.decisionMadeAtUtc && (
                      <p className="text-xs text-text-muted">{r.status} on {fmtDate(r.decisionMadeAtUtc)}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {canRequestModification && (
          <div id="booking-change-request" className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-3">
            <h2 className="text-sm font-semibold text-text-primary">{t("confirmation.requestBookingChanges")}</h2>
            {hasPendingModRequest
              ? <p className="text-sm text-yellow-700 bg-yellow-50 rounded-lg px-3 py-2 border border-yellow-200">{t("confirmation.pendingChangeRequest")}</p>
              : (cancelRequested || hasPendingCancellationRequest)
              ? <p className="text-sm text-yellow-700 bg-yellow-50 rounded-lg px-3 py-2 border border-yellow-200" data-testid="change-request-paused-by-cancellation">{t("confirmation.cancellationPausedChanges")}</p>
              : <p className="text-sm text-text-secondary">{t("confirmation.needDifferentDates")}</p>
            }
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* TASK-959: bump booking-modification inputs to py-3 so they meet the 48px
                  minimum tap target. Text is already text-base (16px) which prevents the
                  iOS Safari auto-zoom on focus. */}
              <label className="text-sm text-text-secondary">
                {t("confirmation.newCheckIn")}
                <input
                  type="date"
                  value={modCheckin}
                  onChange={(e) => setModCheckin(e.target.value)}
                  aria-invalid={Boolean(modCheckinError)}
                  className={`mt-1 w-full rounded-md border px-3 py-3 text-base ${modCheckinError ? "border-support-error" : "border-border-subtle"}`}
                />
                {modCheckinError ? (
                  <p className="mt-1 text-xs text-support-error" role="alert">
                    {modCheckinError}
                  </p>
                ) : null}
              </label>
              <label className="text-sm text-text-secondary">
                {t("confirmation.newCheckOut")}
                <input
                  type="date"
                  value={modCheckout}
                  onChange={(e) => setModCheckout(e.target.value)}
                  aria-invalid={Boolean(modCheckoutError)}
                  className={`mt-1 w-full rounded-md border px-3 py-3 text-base ${modCheckoutError ? "border-support-error" : "border-border-subtle"}`}
                />
                {modCheckoutError ? (
                  <p className="mt-1 text-xs text-support-error" role="alert">
                    {modCheckoutError}
                  </p>
                ) : null}
              </label>
              <label className="text-sm text-text-secondary sm:col-span-2">
                {t("confirmation.guestCountOptional")}
                <input type="number" min={1} value={modGuests} onChange={(e) => setModGuests(e.target.value)} className="mt-1 w-full rounded-md border border-border-subtle px-3 py-3 text-base" />
              </label>
              <label className="text-sm text-text-secondary sm:col-span-2">
                {t("confirmation.noteOptional")}
                <textarea value={modNote} onChange={(e) => setModNote(e.target.value)} rows={3} className="mt-1 w-full rounded-md border border-border-subtle px-3 py-3 text-base" />
              </label>
            </div>
            <button
              type="button"
              onClick={submitModificationRequest}
              disabled={modSubmitting || modDatesInvalid || hasPendingModRequest || hasPendingCancellationRequest}
              className="inline-flex items-center justify-center rounded-lg bg-brand-primary text-white text-sm font-medium px-4 py-3.5 disabled:opacity-50"
              data-testid="mod-request-submit"
            >
              {modSubmitting ? t("confirmation.submitting") : t("confirmation.submitRequest")}
            </button>
            {modMessage ? <p className="text-xs text-text-secondary">{modMessage}</p> : null}
          </div>
        )}

        {/* TASK-350 / TASK-10300105 / TASK-10300108: guest self-service cancellation request */}
        {canRequestCancellation && !cancelRequested && !hasPendingCancellationRequest && (
          <div className="rounded-2xl border border-red-100 bg-red-50/40 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-red-800">{t("confirmation.requestCancellation")}</h2>
            <p className="text-sm text-red-700">
              {t("confirmation.cancellationsSubjectTo")}{" "}
              <Link to="/policies#cancellation-refunds" className="font-semibold text-red-900 underline underline-offset-2">
                {t("confirmation.cancellationAndRefundPolicy")}
              </Link>
              . {REFUND_CANCELLATION_REQUEST_DISCLOSURE}
            </p>
            {!showCancelConfirm ? (
              <button
                type="button"
                onClick={() => setShowCancelConfirm(true)}
                className="inline-flex items-center justify-center rounded-lg border border-red-400 text-red-700 text-sm font-medium px-4 py-3 hover:bg-red-100 transition-colors"
                data-testid="request-cancellation-btn"
              >
                {t("confirmation.requestCancellation")}
              </button>
            ) : (
              <div className="space-y-3">
                <label className="text-sm text-red-700 block">
                  {t("confirmation.reasonOptional")}
                  <textarea
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    rows={2}
                    maxLength={500}
                    placeholder={t("confirmation.cancelReasonPlaceholder")}
                    className="mt-1 w-full rounded-md border border-red-200 px-3 py-3 text-base bg-white"
                  />
                  <p className="text-xs text-text-muted">{cancelReason.length}/500</p>
                </label>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={submitCancellationRequest}
                    disabled={cancelSubmitting}
                    aria-busy={cancelSubmitting}
                    className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 text-white text-base font-medium px-4 py-3 disabled:opacity-50 hover:bg-red-700 transition-colors"
                    data-testid="confirm-cancellation-btn"
                  >
                    {cancelSubmitting && (
                      <span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" aria-hidden />
                    )}
                    {cancelSubmitting ? t("confirmation.submitting") : t("confirmation.confirmRequest")}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCancelConfirm(false)}
                    className="inline-flex items-center justify-center rounded-lg border border-gray-300 text-gray-700 text-base font-medium px-4 py-3 hover:bg-gray-50 transition-colors"
                  >
                    {t("common.cancel")}
                  </button>
                </div>
              </div>
            )}
            {cancelMessage && (
              <p
                role="status"
                aria-live="polite"
                className={`text-base font-medium ${cancelMessage.includes("submitted") ? "text-green-700" : "text-red-700"}`}
              >
                {cancelMessage}
              </p>
            )}
          </div>
        )}
        {(cancelRequested || hasPendingCancellationRequest) && (
          <div className="rounded-2xl border border-green-200 bg-green-50/60 p-4 text-base text-green-800 space-y-2" role="status" aria-live="polite">
            <p>✅ {REFUND_CANCELLATION_RECEIVED_MESSAGE}</p>
            <Link
              to="/policies#cancellation-refunds"
              className="inline-block text-brand-primary font-medium underline underline-offset-2 text-base py-1"
              data-testid="cancellation-refund-policy-link"
            >
              {t("confirmation.readRefundPolicy")}
            </Link>
          </div>
        )}

        {!isGuestLinkPage && !isCancelled && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-2">
            <h2 className="text-sm font-semibold text-text-primary">{t("confirmation.exploreMoreStays")}</h2>
            <p className="text-sm text-text-secondary">
              {t("confirmation.acrossIndiaCheckout", { brand: brandName })}
            </p>
            <Link
              to="/search"
              className="inline-flex text-sm font-medium text-brand-primary underline underline-offset-2"
              data-testid="confirmation-explore-search"
            >
              {t("confirmation.browseAllHomes")} →
            </Link>
          </div>
        )}

        {/* TASK-1296: Guest referral share via WhatsApp */}
        {!isGuestLinkPage && !isCancelled && booking.guestReferralCode && (
          <div className="rounded-2xl border border-green-200 bg-green-50/40 p-5 space-y-3">
            <h2 className="text-sm font-semibold text-text-primary">{t("confirmation.giveFriendsOff")}</h2>
            <p className="text-sm text-text-secondary">
              {t("confirmation.referralShareDesc", {
                amount: formatCurrency(500, { locale: intlLocale, currency: booking.currency || "INR" }),
                brand: brandName,
              })}
            </p>
            <div className="flex items-center gap-2 bg-white border border-green-200 rounded-lg px-3 py-2 w-fit">
              <span className="text-base font-mono font-bold text-text-primary tracking-widest" data-testid="referral-code">
                {booking.guestReferralCode}
              </span>
            </div>
            <div className="flex items-center gap-2 text-sm">
              <label className="text-text-muted shrink-0" htmlFor="referral-lang">{t("confirmation.shareIn")}</label>
              <select
                id="referral-lang"
                value={shareLanguage}
                onChange={(e) => setShareLanguage(e.target.value as Language)}
                className="rounded-lg border border-border-subtle bg-bg-surface px-2 py-1 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
              >
                {getAvailableLanguages().map((lang) => (
                  <option key={lang} value={lang}>
                    {getLanguageName(lang)}
                  </option>
                ))}
              </select>
            </div>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                shareLanguage === "hi"
                  ? `मैंने ${booking.propertyName} में अपना प्रवास बेहद पसंद किया! 🏠✨ ${brandName} पर बुक करें और कोड ${booking.guestReferralCode} से ₹500 की छूट पाएं: ${window.location.origin}/search`
                  : shareLanguage === "te"
                  ? `${booking.propertyName}లో నా స్టే చాలా బాగుంది! 🏠✨ ${brandName} లో బుక్ చేసుకోండి మరియు ${booking.guestReferralCode} కోడ్ ఉపయోగించి ₹500 డిస్కౌంట్ పొందండి: ${window.location.origin}/search`
                  : `I loved my stay at ${booking.propertyName}! 🏠✨ Book via ${brandName} and use code ${booking.guestReferralCode} for ₹500 off your first booking: ${window.location.origin}/search`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="referral-share-whatsapp"
              className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg bg-[#25D366] text-white text-base font-medium px-5 py-3 hover:opacity-95 transition-opacity"
            >
              {t("confirmation.shareOnWhatsapp")}
            </a>
          </div>
        )}

        <div className="text-center pt-2 flex flex-col items-center gap-2">
          {bookingId && token && booking?.guestId && (
            <Link
              to={`/my-bookings?guestId=${booking.guestId}&t=${encodeURIComponent(token)}`}
              className="text-sm text-brand-primary underline underline-offset-2 hover:text-brand-primary/80"
            >
              {t("confirmation.viewAllBookings")}
            </Link>
          )}
          {bookingId && token && (
            <Link
              to={`/profile?bookingId=${bookingId}&t=${encodeURIComponent(token)}`}
              className="text-sm text-brand-primary underline underline-offset-2 hover:text-brand-primary/80"
            >
              {t("myBookings.updateContactDetails")}
            </Link>
          )}
          {token && (
            <Link
              to={`/preferences/${encodeURIComponent(token)}`}
              className="text-sm text-brand-primary underline underline-offset-2 hover:text-brand-primary/80"
              data-testid="confirmation-manage-preferences"
            >
              {t("myBookings.managePreferences")}
            </Link>
          )}
          {!isGuestLinkPage && (
            <Link
              to="/"
              data-testid="confirmation-cta"
              className="text-sm text-text-muted underline underline-offset-2 hover:text-text-primary"
            >
              ← {t("confirmation.backToBrand", { brand: brandName })}
            </Link>
          )}
        </div>
      </div>
    </>
  );
}
