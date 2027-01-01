import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { buildApiUrl, getApiHeaders } from "../api/client";
import LateArrivalPanel, { type LateArrivalInfo } from "../components/booking/LateArrivalPanel";
import SEO from "../components/SEO";
import ArrivalDetailsEditor, { type ArrivalDetailsDraft } from "../components/ArrivalDetailsEditor";
import { getTenantBrandName } from "../tenant/displayBrand";
import { canTenantIssueGstInvoice, getTenantContext } from "../tenant/tenantContext";
import PoweredByAtlasLink from "../components/PoweredByAtlasLink";
import { getPoweredBySlug } from "../tenant/poweredByAtlas";
import GuestGuidebook from "../components/GuestGuidebook"; // TASK-4510
import DpdpFiduciaryNotice from "../components/compliance/DpdpFiduciaryNotice"; // NOTIF-208
import GuestDietarySelector from "../components/bnb/GuestDietarySelector"; // BNB-002
import { SelfCheckInStayPreferences } from "../components/booking/StayPreferenceChips"; // GUEST-090
import { SelfCheckInArrivalLogistics, type ParkingNeedOption } from "../components/booking/SelfCheckInArrivalLogistics"; // GUEST-115, GUEST-116
import { GatedCommunityGatePassSection } from "../components/booking/GatedCommunityGatePassSection"; // CLU-121
import DamageWaiverSignature, { type SignatureMode } from "../components/DamageWaiverSignature"; // TASK-1975
import { prepareIdFile } from "../utils/idUploadImage";
import IdScannerDialog, { type IdScanConfirmed } from "../components/idscan/IdScannerDialog";
import { CopyableInfoRow, WifiScanToConnect } from "@/components/stay/StayAccessCopy"; // GUEST-039
import { fetchSignedInGuestProfile, type VerifiedIdSummary } from "@/api/guestAuthProfileClient"; // GUEST-099
import { CustomCheckInQuestions, type CustomCheckInQuestion } from "../components/booking/CustomCheckInQuestions"; // GUEST-137
import BnbCustomQuestionsSection from "../components/checkin/BnbCustomQuestionsSection"; // BNB-101
import ArrivalSlotPickerCard from "../components/checkin/ArrivalSlotPickerCard"; // BNB-134
import CheckinVerificationBanner from "../components/checkin/CheckinVerificationBanner"; // GUEST-177 & GUEST-180
import { useTranslation } from "../i18n";
import { PHONE_QUERY, useIsPhone } from "@/hooks/useIsPhone";
import { PhoneStickyAction } from "@/components/booking/PhoneStickyAction";
import { formatDateInTimezone } from "@/utils/dateHelpers";
import { IndianPinAddressFields } from "@/components/forms/IndianPinAddressFields";
import { lookupIndianPinCode, normalizeIndianPinInput } from "@/utils/indianPinCodeLookup";
import CompanionIdCheckIn from "../components/booking/CompanionIdCheckIn"; // GUEST-137
import { toSafeHttpsUrl } from "../utils/safeUrl";
import { serverReason } from "@/utils/serverReason";
import { useIsGuestLinkPage } from "@/utils/guestLinkPage";
import { useRegisterGuestStayMeta } from "@/contexts/GuestStayContext";
import { resolveGoogleMapsLink } from "../utils/mapsUrl";
import { SignedRegistrationPdfButton } from "../components/booking/GuestPortalWave20Cards";

interface CheckinDetails {
  /** BNB-009: lets the page reach the booking-link-token guest endpoints (meal preferences). */
  bookingId?: number;
  bookingRef: string;
  listingName: string;
  /** NOTIF-208: Host/property guest-facing brand name for DPDP §5 Data Fiduciary notice. */
  propertyBrandName?: string | null;
  hostFiduciaryName?: string | null;
  propertyAddress: string;
  googleMapsUrl?: string | null;
  propertyLatitude?: number | null;
  propertyLongitude?: number | null;
  checkinDate: string;
  checkoutDate: string;
  checkinTime: string;
  checkoutTime: string;
  checkinInstructions: string;
  lateArrival?: LateArrivalInfo | null;
  wifiName: string;
  wifiPassword: string;
  houseRulesText: string;
  emergencyContactPhone: string;
  doorCode: string;
  /** GUEST-158: True only when the booked listing has smart-lock hardware configured. */
  hasSmartLock?: boolean;
  isDoorCodeLocked?: boolean;
  doorCodeLockedReason?: string | null;
  idUploadRequired: boolean;
  /**
   * ISO-8601 UTC timestamp (from atlas-api `SelfCheckinDetailsDto.HouseRulesSignedAt`, a
   * `DateTime?` serialized by `UtcIsoNullableDateTimeJsonConverter`) once the guest has accepted
   * house rules; null until then. Lets a resumed self check-in skip re-showing the checkbox.
   */
  houseRulesSignedAt?: string | null;
  /**
   * GUEST-042: timestamp of check-in submission or completed status from backend.
   */
  checkInSubmittedAtUtc?: string | null;
  isCompleted?: boolean | null;
  /** STAY-020: True only when a persisted registration signature or check-in submission exists (never bare staff CheckedInAtUtc). */
  hasRegistrationSignature?: boolean | null;
  /** GCP-050: the charge for the extra guests declared at check-in, while the host has not decided; null = nothing to pay. */
  extraGuestChargeInr?: number | null;
  guestCount?: number | null;
  guestName?: string | null;
  /**
   * NOTIF-048: whether we can already reach the guest on WhatsApp / email. Booleans only, the API never
   * returns the contact itself. When `guestHasDeliverablePhone` is false the WhatsApp number is required.
   */
  guestHasDeliverablePhone?: boolean;
  guestHasUsableEmail?: boolean;
  /** CRM-150: whether guest already opted in to repeat-stay WhatsApp marketing offers. */
  marketingWhatsAppOptIn?: boolean;
  /** CHX-164: pre-arrival masked OTA contact verification flags. */
  isOtaBooking?: boolean;
  isOtaMaskedPhone?: boolean;
  isOtaMaskedEmail?: boolean;
  needsContactVerification?: boolean;
  /**
   * TASK-102915: split-stay legs, in date order. The public check-in endpoint
   * returns every leg with its dates plus the door code for the CURRENT leg
   * only — a leg the guest has not moved into yet never carries a code, so this
   * UI cannot leak a future room's code. Absent (null/undefined) for today's
   * single-room bookings, which render exactly as before.
   */
  stays?: StayLeg[] | null;
  // TASK-4510: Digital Guest Guidebook
  guidebookAppliancesText?: string | null;
  guidebookWifiTroubleshootingText?: string | null;
  guidebookTrashParkingText?: string | null;
  guidebookCheckoutChecklistText?: string | null;
  guidebookFoodThingsTodoText?: string | null;
  /** Dorm bookings: each guest's ID photo is stored against their own bed. Absent/false for regular bookings. */
  isHostelDorm?: boolean;
  bedsBooked?: number | null;
  occupantIdUploadedSlots?: number[] | null;
  /** GUEST-128 / GUEST-137: Host-configured custom check-in questions & saved answers. */
  customCheckInQuestions?: CustomCheckInQuestion[] | null;
  customCheckInAnswers?: Array<{ questionId: string; value: string }> | null;
  /** GUEST-177: Channel & lead-time conditional pre-arrival ID verification depth. */
  verificationDepth?: string | null;
  requiresSelfie?: boolean;
  skipIdForVerifiedRepeatGuest?: boolean;
  verificationRuleReason?: string | null;
  /** TASK-10300080: True only when the booking's host is GST-registered and can issue GST tax invoices. */
  canIssueGstInvoice?: boolean;
  canEditB2bGst?: boolean;
  /** STAY-020: Signed registration PDF / booking token returned after guest auth (ref+lastName / kiosk) when URL lacked ?t=. */
  registrationPdfToken?: string | null;
  bookingToken?: string | null;
}

/**
 * TASK-102915: one leg of a split stay. Dates are display-ready strings from the
 * API (e.g. "29 Sep"); the portal renders them verbatim and sorts legs by
 * parsed start date with a stable fallback to response order. `isCurrentLeg`
 * marks the room the guest sleeps in tonight — the only leg whose door code is
 * ever returned (as the top-level `doorCode`, not per leg).
 */
export interface StayLeg {
  roomName: string;
  startDate: string;
  endDate: string;
  isCurrentLeg?: boolean;
}

export type DocumentExtractionStatus = "NotScanned" | "Extracted" | "Partial" | "Failed" | "Manual";
export type IdentityVerificationStatus =
  | "Unverified"
  | "DigiLockerVerified"
  | "OAuthOnly"
  | "OtpPhoneVerifiedOnly"
  | "GovtEkycVerified"
  | "VerificationFailed";
export type StaffApprovalStatus = "Pending" | "Approved" | "Rejected" | "ReuploadRequested";

export interface ExtractedIdFieldsDraft {
  fullName?: string;
  dateOfBirth?: string;
  gender?: string;
  maskedIdNumber?: string;
  address?: string;
  pincode?: string;
  expiryDate?: string;
  warnings?: string[];
}

export interface GuestInfo {
  name: string;
  govtIdType: string;
  govtIdNumber: string;
  phoneNumber: string;
  isVerified: boolean;
  verificationMethod?: "DigiLocker" | "OTP" | "Photo";
  documentExtractionStatus?: DocumentExtractionStatus;
  identityVerificationStatus?: IdentityVerificationStatus;
  staffApprovalStatus?: StaffApprovalStatus;
  rejectionReason?: string;
  maskedNumber?: string;
  idFile?: File | null;
  idFilePreview?: string | null;
  uploadedFileUrl?: string | null;
  backIdFile?: File | null;
  backIdFilePreview?: string | null;
  uploadedBackFileUrl?: string | null;
  uploading?: boolean;
  uploadProgress?: number | null;
  uploadError?: string | null;
  digilockerBusy?: boolean;
  digilockerError?: string | null;
  ocrConfirmed?: boolean;
  extractedFields?: ExtractedIdFieldsDraft;
  otpSent?: boolean;
  otpCode?: string;
  enteredOtp?: string;
  otpError?: string;
  activeVerifyTab?: "digilocker" | "otp" | "photo";
}

/**
 * NOTIF-048: quick client-side shape checks so an obvious typo is caught before the long flow finishes.
 * The server (GuestPhoneNormalizer / EmailAddressRules) stays authoritative. Phone: an Indian mobile
 * (10 digits starting 6-9, optionally with 0 or 91 in front) or an international +country-code number.
 */
function isPlausibleGuestPhone(raw: string): boolean {
  const stripped = raw.trim().replace(/[\s\-().]/g, "");
  if (stripped.startsWith("+")) return /^\+[1-9]\d{7,14}$/.test(stripped);
  return /^(?:0|91)?[6-9]\d{9}$/.test(stripped);
}

function isPlausibleGuestEmail(raw: string): boolean {
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(raw.trim());
}

type Step = "auth" | "summary" | "id-upload" | "house-rules" | "damage-waiver" | "done";

/**
 * GUEST-041: Comprehensive alphabetical ISO nationality list for FRRO Form C compliance.
 */
const ISO_NATIONALITIES = [
  "Afghanistan",
  "Albania",
  "Algeria",
  "Andorra",
  "Angola",
  "Argentina",
  "Armenia",
  "Australia",
  "Austria",
  "Azerbaijan",
  "Bahamas",
  "Bahrain",
  "Bangladesh",
  "Barbados",
  "Belarus",
  "Belgium",
  "Belize",
  "Benin",
  "Bhutan",
  "Bolivia",
  "Bosnia and Herzegovina",
  "Botswana",
  "Brazil",
  "Brunei",
  "Bulgaria",
  "Cambodia",
  "Cameroon",
  "Canada",
  "Chile",
  "China",
  "Colombia",
  "Costa Rica",
  "Croatia",
  "Cuba",
  "Cyprus",
  "Czech Republic",
  "Denmark",
  "Dominican Republic",
  "Ecuador",
  "Egypt",
  "El Salvador",
  "Estonia",
  "Ethiopia",
  "Fiji",
  "Finland",
  "France",
  "Georgia",
  "Germany",
  "Ghana",
  "Greece",
  "Guatemala",
  "Honduras",
  "Hong Kong",
  "Hungary",
  "Iceland",
  "India",
  "Indonesia",
  "Iran",
  "Iraq",
  "Ireland",
  "Israel",
  "Italy",
  "Jamaica",
  "Japan",
  "Jordan",
  "Kazakhstan",
  "Kenya",
  "Kuwait",
  "Kyrgyzstan",
  "Laos",
  "Latvia",
  "Lebanon",
  "Lithuania",
  "Luxembourg",
  "Malaysia",
  "Maldives",
  "Malta",
  "Mauritius",
  "Mexico",
  "Monaco",
  "Mongolia",
  "Morocco",
  "Myanmar",
  "Namibia",
  "Nepal",
  "Netherlands",
  "New Zealand",
  "Nigeria",
  "Norway",
  "Oman",
  "Pakistan",
  "Panama",
  "Paraguay",
  "Peru",
  "Philippines",
  "Poland",
  "Portugal",
  "Qatar",
  "Romania",
  "Russia",
  "Rwanda",
  "Saudi Arabia",
  "Senegal",
  "Serbia",
  "Singapore",
  "Slovakia",
  "Slovenia",
  "South Africa",
  "South Korea",
  "Spain",
  "Sri Lanka",
  "Sweden",
  "Switzerland",
  "Taiwan",
  "Tanzania",
  "Thailand",
  "Turkey",
  "UAE",
  "Uganda",
  "Ukraine",
  "United Arab Emirates",
  "United Kingdom",
  "United States",
  "Uruguay",
  "Uzbekistan",
  "Vatican City",
  "Venezuela",
  "Vietnam",
  "Yemen",
  "Zambia",
  "Zimbabwe",
  "Other",
] as const;

export interface RoomUpgradeOffer {
  offerId: number;
  targetListingId: number;
  targetListingName: string;
  leadPhotoUrl?: string | null;
  sleeps: number;
  highlights: string[];
  nights: number;
  pricePerNight: number;
  totalPrice: number;
  roomsLeft?: number | null;
  expiresAtUtc: string;
  status: string;
}

/**
 * GUEST-137: a companion's private link `/check-in/{id}?guestToken=` (no `t` / `token`) shows ONLY the companion's own ID form:
 * no booking lookup, no lead-booker data.
 */
export default function SelfCheckIn() {
  const { bookingRef } = useParams<{ bookingRef: string }>();
  const [searchParams] = useSearchParams();
  const guestToken = (searchParams.get("guestToken") ?? "").trim();
  const bookingToken = (searchParams.get("t") ?? searchParams.get("token") ?? "").trim();
  if (guestToken && !bookingToken && bookingRef) {
    return <CompanionIdCheckIn bookingId={bookingRef} guestToken={guestToken} />;
  }
  return <SelfCheckInBooking />;
}

function SelfCheckInBooking() {
  const { t } = useTranslation();
  // Phones: readable stay dates and ID status; wider screens keep the existing text.
  const isPhone = useIsPhone();
  const stayDate = (iso: string) =>
    isPhone && !Number.isNaN(Date.parse(iso)) ? formatDateInTimezone(new Date(iso), "Asia/Kolkata") : iso;
  const navigate = useNavigate();
  const isGuestLinkPage = useIsGuestLinkPage();
  const tenantBrandName = getTenantBrandName();
  const poweredBySlug = getPoweredBySlug();
  const { bookingRef: urlRef } = useParams<{ bookingRef: string }>();
  const [searchParams] = useSearchParams();
  const guestToken = (searchParams.get("guestToken") ?? "").trim();
  const token = (searchParams.get("t") ?? searchParams.get("token") ?? guestToken).trim();
  const tokenQuery = token
    ? `&t=${encodeURIComponent(token)}${guestToken ? `&guestToken=${encodeURIComponent(guestToken)}` : ""}`
    : "";

  const [bookingRef, setBookingRef] = useState(urlRef ?? "");
  const [lastName, setLastName] = useState("");
  const [details, setDetails] = useState<CheckinDetails | null>(null);
  const [step, setStep] = useState<Step>(urlRef ? "auth" : "auth");
  // Proposal P32: with the tick box and Continue in the phone bar, a step must open at its top, not where the last one ended.
  // "instant": the site sets `html { scroll-behavior: smooth }`, which "auto" would follow.
  useEffect(() => {
    if (window.matchMedia?.(PHONE_QUERY)?.matches) window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [step]);
  const continueFromIdUploadRef = useRef<() => void>(() => {});
  const digilockerOutcome = (searchParams.get("digilocker") ?? "").trim().toLowerCase();
  const [scannerGuestIndex, setScannerGuestIndex] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // GUEST-030: a /check-in/{ref}?t=... link opens straight into the stay summary on the token
  // alone; the last-name form is only the fallback when that link is invalid or expired.
  const [autoVerifying, setAutoVerifying] = useState(Boolean(urlRef && token));
  const [tokenFallbackNotice, setTokenFallbackNotice] = useState(false);
  const autoVerifyStartedRef = useRef(false);
  const [govtIdType, setGovtIdType] = useState("");
  const [govtIdNumber, setGovtIdNumber] = useState("");
  const [rulesAccepted, setRulesAccepted] = useState(false);
  const [alreadySigned, setAlreadySigned] = useState(false);
  const [customQuestions, setCustomQuestions] = useState<CustomCheckInQuestion[]>([]);
  const [customAnswers, setCustomAnswers] = useState<Record<string, string>>({});
  // TASK-1975
  const [waiverPdfUrl, setWaiverPdfUrl] = useState<string | null>(null);
  const [waiverAlreadySigned, setWaiverAlreadySigned] = useState(false);
  const [showSignModal, setShowSignModal] = useState(false);
  const [waiverAgreed, setWaiverAgreed] = useState(false);
  // TASK-4009: Government ID file upload
  const [idFile, setIdFile] = useState<File | null>(null);
  // GUEST-177: Optional selfie capture when channel/lead-time policy requires id_and_selfie
  const [selfieFile, setSelfieFile] = useState<File | null>(null);
  // TASK-102530: setIdFilePreview is still called live from updateGuest() (mirrors the primary
  // guest's preview into this top-level slot), but nothing reads the value back — the UI renders
  // the per-guest g.idFilePreview instead. Kept (not deleted) so that live setter call stays
  // valid; prefixed so the now-dead read doesn't trip no-unused-vars.
  const [_idFilePreview, setIdFilePreview] = useState<string | null>(null);
  // TASK-4514: Collect arrival time and guest count in canonical flow
  const [arrivalTime, setArrivalTime] = useState("");
  const [guestCount, setGuestCount] = useState("");
  // NOTIF-048 / CRM-150: contact details + optional UNCHECKED DPDP repeat-stay consent. Held in memory only (never logged or stored).
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  // GUEST-179: Optional guest residential PIN code with offline city + canonical state auto-fill.
  const [guestPinCode, setGuestPinCode] = useState("");
  const [guestCity, setGuestCity] = useState("");
  const [guestState, setGuestState] = useState("");
  const [marketingWhatsAppOptIn, setMarketingWhatsAppOptIn] = useState(false);
  // BNB-122: DPDP-compliant explicitly UNCHECKED optional repeat-guest Book-Direct pass consent. Held in memory only.
  const [directRebookConsent, setDirectRebookConsent] = useState(false);
  const [contactPhoneError, setContactPhoneError] = useState("");
  const [contactEmailError, setContactEmailError] = useState("");
  // CHX-164 / NOTIF-208: consolidated pre-arrival masked OTA phone/email verification state.
  const [otaVerifySaving, setOtaVerifySaving] = useState(false);
  const [otaVerifyError, setOtaVerifyError] = useState("");
  const [otaVerifySuccess, setOtaVerifySuccess] = useState(false);
  // TASK-5125 / TASK-101110: do not default to India — a blank field must not overwrite a
  // host-set foreign nationality on complete (API also preserves host-set when nationality omitted).
  const [nationality, setNationality] = useState("");
  const [passportNumber, setPassportNumber] = useState("");
  // TASK-10298730: Form III (Form C) mandatory fields for foreign nationals
  const [passportExpiryDate, setPassportExpiryDate] = useState("");
  const [ociCardNumber, setOciCardNumber] = useState("");
  const [visaNumber, setVisaNumber] = useState("");
  const [visaType, setVisaType] = useState("");
  const [visaExpiryDate, setVisaExpiryDate] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const isForeignGuest =
    nationality.trim() !== "" &&
    nationality.trim().toLowerCase() !== "india" &&
    nationality.trim().toLowerCase() !== "in";

  // GUEST-041: Stay-date validation for passport and visa expiry (FRRO Form C compliance)
  const checkoutDateStr = details?.checkoutDate ? details.checkoutDate.slice(0, 10) : "";
  const visaExpiryStr = visaExpiryDate.trim().slice(0, 10);
  const passportExpiryStr = passportExpiryDate.trim().slice(0, 10);

  const isVisaExpiredForStay = Boolean(
    isForeignGuest &&
    checkoutDateStr &&
    visaExpiryStr &&
    visaExpiryStr < checkoutDateStr
  );

  const isPassportExpiredForStay = Boolean(
    isForeignGuest &&
    checkoutDateStr &&
    passportExpiryStr &&
    passportExpiryStr <= checkoutDateStr
  );

  const visaExpiryError = isVisaExpiredForStay
    ? `Visa must be valid through your checkout date (${details?.checkoutDate}) for Indian FRRO compliance.`
    : "";

  const passportExpiryError = isPassportExpiredForStay
    ? `Passport must be valid after your checkout date (${details?.checkoutDate}).`
    : "";
  // TASK-5131: Aadhaar VC preferred; photo upload is explicit fallback only
  const [aadhaarVcVerified, setAadhaarVcVerified] = useState(false);
  // TASK-102530: setAadhaarMasked is still called live from updateGuest() and
  // handleContinueFromIdUpload() (mirrors the primary guest's masked Aadhaar number into this
  // top-level slot), but nothing reads the value back — the UI renders the per-guest
  // g.maskedNumber instead. Kept (not deleted) so those live setter calls stay valid; prefixed
  // so the now-dead read doesn't trip no-unused-vars.
  const [_aadhaarMasked, setAadhaarMasked] = useState("");
  // TASK-5346: auditable skip when ID was collected through another channel
  const [idCollectedElsewhere, setIdCollectedElsewhere] = useState(false);
  // HTL-039: Pre-arrival room upgrade offers (signed link only)
  const [upgradeOffers, setUpgradeOffers] = useState<RoomUpgradeOffer[]>([]);
  const [upgradeLoading, setUpgradeLoading] = useState(false);
  const [upgradeError, setUpgradeError] = useState<string | null>(null);
  const [upgradeDeclinedAll, setUpgradeDeclinedAll] = useState(false);
  const [upgradeAcceptingId, setUpgradeAcceptingId] = useState<number | null>(null);
  const upgradeLoadedForRef = useRef<string>("");

  const loadUpgradeOffers = async (ref: string, signedToken: string) => {
    setUpgradeLoading(true);
    setUpgradeError(null);
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/checkin/${encodeURIComponent(ref)}/upgrade-offers?t=${encodeURIComponent(signedToken)}`),
        { headers: getApiHeaders() },
      );
      if (res.ok) {
        const list = (await res.json()) as RoomUpgradeOffer[];
        setUpgradeOffers(Array.isArray(list) ? list : []);
      } else {
        setUpgradeOffers([]);
      }
    } catch {
      setUpgradeOffers([]);
    } finally {
      setUpgradeLoading(false);
    }
  };

  useEffect(() => {
    if (step !== "summary" || !details || !token) return;
    const ref = (details.bookingRef || bookingRef || urlRef || "").trim();
    if (!ref) return;
    const key = `${ref}|${token}`;
    if (upgradeLoadedForRef.current === key) return;
    upgradeLoadedForRef.current = key;
    void loadUpgradeOffers(ref, token);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, details?.bookingRef, token]);

  const handleAcceptUpgrade = async (offer: RoomUpgradeOffer) => {
    const ref = (details?.bookingRef || bookingRef || urlRef || "").trim();
    if (!ref || !token) return;
    setUpgradeAcceptingId(offer.offerId);
    setUpgradeError(null);
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/checkin/${encodeURIComponent(ref)}/upgrade-offers/${offer.offerId}/accept?t=${encodeURIComponent(token)}`),
        { method: "POST", headers: getApiHeaders() },
      );
      if (res.status === 409) {
        setUpgradeError(t("r5.selfCheckIn.upgradeRoomTaken"));
        return;
      }
      if (!res.ok) {
        setUpgradeError(t("r5.selfCheckIn.upgradeStartFailed"));
        return;
      }
      const data = (await res.json()) as { payUrl?: string };
      if (data.payUrl) {
        navigate(data.payUrl);
      }
    } catch {
      setUpgradeError(t("r5.selfCheckIn.upgradeStartFailed"));
    } finally {
      setUpgradeAcceptingId(null);
    }
  };

  const handleDeclineUpgrades = async () => {
    setUpgradeDeclinedAll(true);
    const ref = (details?.bookingRef || bookingRef || urlRef || "").trim();
    if (!ref || !token) return;
    await Promise.all(
      upgradeOffers.map((o) =>
        fetch(
          buildApiUrl(`/api/public/checkin/${encodeURIComponent(ref)}/upgrade-offers/${o.offerId}/decline?t=${encodeURIComponent(token)}`),
          { method: "POST", headers: getApiHeaders() },
        ).catch(() => undefined),
      ),
    );
  };
  const [guests, setGuests] = useState<GuestInfo[]>([
    {
      name: "",
      govtIdType: "",
      govtIdNumber: "",
      phoneNumber: "",
      isVerified: false,
      activeVerifyTab: "digilocker",
    },
  ]);

  // GUEST-099: Signed-in returning guest's previously verified ID summary for 1-tap reuse.
  const [savedVerifiedId, setSavedVerifiedId] = useState<VerifiedIdSummary | null>(null);
  const [reusedVerifiedId, setReusedVerifiedId] = useState(false);

  useEffect(() => {
    const ac = new AbortController();
    void fetchSignedInGuestProfile(ac.signal).then((profile) => {
      if (!ac.signal.aborted && profile?.verifiedIdSummary) {
        setSavedVerifiedId(profile.verifiedIdSummary);
      }
    });
    return () => ac.abort();
  }, []);

  const handleReuseVerifiedId = () => {
    if (!savedVerifiedId) return;
    setReusedVerifiedId(true);
    setGovtIdType(savedVerifiedId.govtIdType);
    updateGuest(0, {
      govtIdType: savedVerifiedId.govtIdType,
      govtIdNumber: `XXXX${savedVerifiedId.maskedLast4}`,
      maskedNumber: `•••• ${savedVerifiedId.maskedLast4}`,
      isVerified: true,
      verificationMethod: "DigiLocker",
    });
  };

  const stepIndex: Record<Step, number> = {
    auth: 0, summary: 1, "id-upload": 2, "house-rules": 3, "damage-waiver": 4, done: 5,
  };

  const updateGuest = (index: number, patch: Partial<GuestInfo>) => {
    setGuests((prev) => {
      const next = [...prev];
      if (next[index]) {
        next[index] = { ...next[index], ...patch };
      }
      return next;
    });
    if (index === 0) {
      if (patch.govtIdType !== undefined) setGovtIdType(patch.govtIdType);
      if (patch.govtIdNumber !== undefined) setGovtIdNumber(patch.govtIdNumber);
      if (patch.isVerified !== undefined) {
        setAadhaarVcVerified(patch.isVerified);
        if (patch.maskedNumber !== undefined) setAadhaarMasked(patch.maskedNumber);
      }
      if (patch.idFile !== undefined) {
        setIdFile(patch.idFile || null);
        setIdFilePreview(patch.idFilePreview || null);
      }
    }
  };

  const handleSendOtp = async (idx: number) => {
    const guest = guests[idx];
    if (!guest) return;
    const cleanId = (guest.govtIdNumber || "").trim().replace(/\D/g, "");
    if (cleanId.length !== 12) {
      updateGuest(idx, {
        otpError: t("r5.selfCheckIn.otpAadhaarInvalid"),
      });
      return;
    }
    if (!bookingRef.trim()) {
      updateGuest(idx, {
        otpError: t("r5.selfCheckIn.otpBookingRefRequired"),
      });
      return;
    }

    updateGuest(idx, { otpError: "" });
    try {
      const res = await fetch(
        buildApiUrl(`/api/public/checkin/${encodeURIComponent(bookingRef.trim())}/ekyc/aadhaar/otp?lastName=${encodeURIComponent(lastName.trim())}${tokenQuery}`),
        {
          method: "POST",
          headers: { ...getApiHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ aadhaarNumber: cleanId }),
        }
      );
      const data = (await res.json().catch(() => null)) as { success?: boolean; referenceId?: string; message?: string; error?: string } | null;
      if (res.ok && data?.success && data.referenceId) {
        updateGuest(idx, {
          otpSent: true,
          otpCode: data.referenceId,
          otpError: "",
        });
        return;
      }
      updateGuest(idx, {
        otpSent: false,
        otpError: serverReason(data) ?? t("r5.selfCheckIn.otpUnavailable"),
      });
    } catch {
      updateGuest(idx, {
        otpSent: false,
        otpError: t("r5.selfCheckIn.otpServiceUnreachable"),
      });
    }
  };

  const handlePasteOtp = (idx: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const paste = e.clipboardData.getData("text");
    const digits = paste.replace(/\D/g, "").slice(0, 6);
    if (digits) {
      e.preventDefault();
      updateGuest(idx, { enteredOtp: digits, otpError: "" });
    }
  };

  const handleVerifyOtp = async (idx: number) => {
    const guest = guests[idx];
    if (!guest) return;
    const entered = (guest.enteredOtp || "").trim();
    if (!/^\d{6}$/.test(entered)) {
      updateGuest(idx, { otpError: t("r5.selfCheckIn.otpEnter6Digit") });
      return;
    }

    if (!guest.name.trim()) {
      updateGuest(idx, { otpError: t("r5.selfCheckIn.otpNeedName") });
      return;
    }
    if (!guest.govtIdNumber.trim()) {
      updateGuest(idx, { otpError: t("r5.selfCheckIn.otpNeedIdNumber") });
      return;
    }
    if (!bookingRef.trim() || !guest.otpCode) {
      updateGuest(idx, { otpError: t("r5.selfCheckIn.otpRequestFirst") });
      return;
    }

    try {
      const res = await fetch(
        buildApiUrl(`/api/public/checkin/${encodeURIComponent(bookingRef.trim())}/ekyc/aadhaar/verify?lastName=${encodeURIComponent(lastName.trim())}${tokenQuery}`),
        {
          method: "POST",
          headers: { ...getApiHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({ referenceId: guest.otpCode, otp: entered }),
        }
      );
      const data = (await res.json().catch(() => null)) as {
        success?: boolean;
        fullName?: string;
        maskedAadhaar?: string;
        documentUrl?: string;
        isSandboxSimulated?: boolean;
        message?: string;
        error?: string;
      } | null;

      if (res.ok && data?.success) {
        const masked = data.maskedAadhaar || `XXXX-XXXX-${guest.govtIdNumber.trim().slice(-4)}`;
        const genuineVerified = data.isSandboxSimulated !== true;
        updateGuest(idx, {
          name: data.fullName && !guest.name.trim() ? data.fullName : guest.name,
          isVerified: genuineVerified,
          verificationMethod: genuineVerified ? "OTP" : undefined,
          identityVerificationStatus: genuineVerified ? "GovtEkycVerified" : "Unverified",
          staffApprovalStatus: guest.staffApprovalStatus ?? "Pending",
          maskedNumber: masked,
          uploadedFileUrl: data.documentUrl || guest.uploadedFileUrl,
          otpError: genuineVerified
            ? ""
            : t("r5.selfCheckIn.sandboxEkyc"),
        });
        if (idx === 0) {
          setGovtIdType("Aadhaar");
          setGovtIdNumber(masked);
          setAadhaarVcVerified(genuineVerified);
          setAadhaarMasked(masked);
        }
        setError("");
        return;
      }

      updateGuest(idx, {
        identityVerificationStatus: "VerificationFailed",
        otpError: serverReason(data) ?? t("r5.selfCheckIn.otpInvalidOrExpired"),
      });
    } catch {
      updateGuest(idx, {
        identityVerificationStatus: "VerificationFailed",
        otpError: t("r5.selfCheckIn.otpVerifyFailed"),
      });
    }
  };

  const handleVerifyDigiLocker = async (idx: number) => {
    const guest = guests[idx];
    if (!guest) return;
    if (!guest.name.trim()) {
      updateGuest(idx, { digilockerError: `Please enter the full name for Guest ${idx + 1} before verifying.` });
      return;
    }

    updateGuest(idx, { digilockerBusy: true, digilockerError: null });
    try {
      if (details?.bookingId && token) {
        const res = await fetch(
          buildApiUrl(`/api/public/digilocker/authorize?bookingId=${encodeURIComponent(String(details.bookingId))}&t=${encodeURIComponent(token)}`),
          { headers: getApiHeaders() }
        );
        if (res.ok) {
          const data = (await res.json().catch(() => null)) as { authUrl?: string | null; message?: string } | null;
          const safeAuthUrl = toSafeHttpsUrl(data?.authUrl);
          if (safeAuthUrl) {
            window.location.href = safeAuthUrl;
            return;
          }
          updateGuest(idx, {
            digilockerBusy: false,
            digilockerError: serverReason(data) ?? "DigiLocker is not configured for this property. Please scan or upload your ID photo below.",
          });
          return;
        }
      }

      if (bookingRef.trim()) {
        const res = await fetch(
          buildApiUrl(`/api/public/checkin/${encodeURIComponent(bookingRef.trim())}/ekyc/digilocker/initiate?lastName=${encodeURIComponent(lastName.trim())}${tokenQuery}`),
          {
            method: "POST",
            headers: { ...getApiHeaders(), "Content-Type": "application/json" },
            body: JSON.stringify({ redirectUrl: window.location.href }),
          }
        );
        const data = (await res.json().catch(() => null)) as { authUrl?: string | null; message?: string; error?: string } | null;
        const safeAuthUrl = toSafeHttpsUrl(data?.authUrl);
        if (res.ok && safeAuthUrl) {
          window.location.href = safeAuthUrl;
          return;
        }
        updateGuest(idx, {
          digilockerBusy: false,
          digilockerError: serverReason(data) ?? "DigiLocker is currently unavailable. Please scan or upload your ID photo below.",
        });
        return;
      }

      updateGuest(idx, {
        digilockerBusy: false,
        digilockerError: "DigiLocker is unavailable for this session. Please scan or upload your ID photo below.",
      });
    } catch {
      updateGuest(idx, {
        digilockerBusy: false,
        digilockerError: "Could not start DigiLocker verification. Please scan or upload your ID photo below.",
      });
    }
  };

  const uploadGuestDocumentImmediate = async (idx: number, file: File, side: "front" | "back" = "front") => {
    const ref = (details?.bookingRef || bookingRef || urlRef || "").trim();
    if (!ref) return;

    if (side === "front") {
      updateGuest(idx, { uploading: true, uploadProgress: 35, uploadError: null });
    } else {
      updateGuest(idx, { uploading: true, uploadProgress: 35, uploadError: null });
    }

    try {
      const isDormBooking = details?.isHostelDorm === true;
      const bedCount = details?.bedsBooked ?? 0;
      const form = new FormData();
      form.append("file", file);

      let endpoint = `/api/public/checkin/${encodeURIComponent(ref)}/id-document?lastName=${encodeURIComponent(lastName.trim())}${tokenQuery}`;
      if (isDormBooking && idx + 1 <= bedCount && side === "front") {
        const idType = guests[idx]?.govtIdType || govtIdType;
        const idTypeQuery = idType ? `&idType=${encodeURIComponent(idType)}` : "";
        endpoint = `/api/public/checkin/${encodeURIComponent(ref)}/occupants/${idx + 1}/id-document?lastName=${encodeURIComponent(lastName.trim())}${idTypeQuery}${tokenQuery}`;
      }

      updateGuest(idx, { uploadProgress: 70 });
      const res = await fetch(buildApiUrl(endpoint), {
        method: "POST",
        headers: getApiHeaders(),
        body: form,
      });

      if (!res.ok) {
        const reason = serverReason(await res.json().catch(() => null));
        updateGuest(idx, {
          uploading: false,
          uploadProgress: null,
          uploadError: reason ?? "Could not upload ID document. Please retry.",
        });
        return;
      }

      const data = (await res.json().catch(() => null)) as { url?: string } | null;
      if (side === "front") {
        updateGuest(idx, {
          uploading: false,
          uploadProgress: 100,
          uploadError: null,
          uploadedFileUrl: data?.url || "uploaded",
          staffApprovalStatus: guests[idx]?.staffApprovalStatus ?? "Pending",
        });
      } else {
        updateGuest(idx, {
          uploading: false,
          uploadProgress: 100,
          uploadError: null,
          uploadedBackFileUrl: data?.url || "uploaded",
          staffApprovalStatus: guests[idx]?.staffApprovalStatus ?? "Pending",
        });
      }
    } catch {
      updateGuest(idx, {
        uploading: false,
        uploadProgress: null,
        uploadError: "Network error while uploading ID document. Please retry.",
      });
    }
  };

  const handleGuestFileSelect = async (idx: number, e: React.ChangeEvent<HTMLInputElement>, side: "front" | "back" = "front") => {
    const picked = e.target.files?.[0];
    if (!picked) return;

    const prepared = await prepareIdFile(picked);
    if (!prepared.ok) {
      setError(prepared.error);
      updateGuest(idx, { uploadError: prepared.error });
      return;
    }
    const file = prepared.file;

    setError("");
    if (file.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = (evt) => {
        if (side === "front") {
          updateGuest(idx, {
            idFile: file,
            idFilePreview: evt.target?.result as string,
            documentExtractionStatus: guests[idx]?.documentExtractionStatus ?? "Manual",
            identityVerificationStatus: guests[idx]?.identityVerificationStatus ?? "Unverified",
            staffApprovalStatus: guests[idx]?.staffApprovalStatus ?? "Pending",
          });
        } else {
          updateGuest(idx, {
            backIdFile: file,
            backIdFilePreview: evt.target?.result as string,
          });
        }
      };
      reader.readAsDataURL(file);
    } else {
      if (side === "front") {
        updateGuest(idx, {
          idFile: file,
          idFilePreview: null,
          documentExtractionStatus: guests[idx]?.documentExtractionStatus ?? "Manual",
          identityVerificationStatus: guests[idx]?.identityVerificationStatus ?? "Unverified",
          staffApprovalStatus: guests[idx]?.staffApprovalStatus ?? "Pending",
        });
      } else {
        updateGuest(idx, {
          backIdFile: file,
          backIdFilePreview: null,
        });
      }
    }

    void uploadGuestDocumentImmediate(idx, file, side);
  };

  const mapScanDocTypeToGovtIdType = (docType: IdScanConfirmed["documentType"]): string => {
    switch (docType) {
      case "aadhaar_front":
      case "aadhaar_back":
        return "Aadhaar";
      case "passport":
        return "Passport";
      case "driving_licence":
        return "DrivingLicence";
      case "voter_id":
        return "Voter ID";
      default:
        return "";
    }
  };

  const handleScannerConfirm = async (idx: number, result: IdScanConfirmed) => {
    const mappedType = mapScanDocTypeToGovtIdType(result.documentType);
    const hasExtractedCore = Boolean(result.fields.fullName.trim() || result.fields.maskedIdNumber.trim());
    const extractionStatus: DocumentExtractionStatus = !result.scanned
      ? "Manual"
      : (result.fields.fullName.trim() && result.fields.maskedIdNumber.trim())
        ? "Extracted"
        : hasExtractedCore
          ? "Partial"
          : "Failed";

    const readPreview = (file: File): Promise<string | null> =>
      new Promise((resolve) => {
        if (!file.type.startsWith("image/")) {
          resolve(null);
          return;
        }
        const reader = new FileReader();
        reader.onload = (evt) => resolve((evt.target?.result as string) ?? null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(file);
      });

    const [frontPreview, backPreview] = await Promise.all([
      readPreview(result.front),
      result.back ? readPreview(result.back) : Promise.resolve(null),
    ]);

    const current = guests[idx];
    updateGuest(idx, {
      name: result.fields.fullName.trim() || current?.name || "",
      govtIdType: mappedType || current?.govtIdType || "",
      govtIdNumber: result.fields.maskedIdNumber.trim() || current?.govtIdNumber || "",
      maskedNumber: result.fields.maskedIdNumber.trim() || current?.maskedNumber,
      idFile: result.front,
      idFilePreview: frontPreview,
      backIdFile: result.back ?? null,
      backIdFilePreview: backPreview,
      documentExtractionStatus: extractionStatus,
      // OCR extraction never implies government identity verification.
      identityVerificationStatus: current?.identityVerificationStatus === "DigiLockerVerified" || current?.identityVerificationStatus === "GovtEkycVerified"
        ? current.identityVerificationStatus
        : "Unverified",
      staffApprovalStatus: current?.staffApprovalStatus ?? "Pending",
      ocrConfirmed: true,
      extractedFields: {
        fullName: result.fields.fullName,
        dateOfBirth: result.fields.dateOfBirth,
        gender: result.fields.gender,
        maskedIdNumber: result.fields.maskedIdNumber,
        address: result.fields.address,
        pincode: result.fields.pincode,
        expiryDate: result.fields.expiryDate,
        warnings: result.warnings,
      },
    });

    if (idx === 0) {
      if (result.fields.nationalityName.trim()) {
        setNationality(result.fields.nationalityName.trim());
      }
      if (result.fields.dateOfBirth.trim() && !dateOfBirth) {
        setDateOfBirth(result.fields.dateOfBirth.trim());
      }
      if (result.fields.expiryDate.trim() && mappedType === "Passport" && !passportExpiryDate) {
        setPassportExpiryDate(result.fields.expiryDate.trim());
      }
      if (result.fields.pincode?.trim()) {
        const normPin = normalizeIndianPinInput(result.fields.pincode);
        if (normPin) {
          setGuestPinCode(normPin);
          const pinMatch = lookupIndianPinCode(normPin);
          if (pinMatch) {
            setGuestCity((prev) => prev || pinMatch.city);
            setGuestState((prev) => prev || pinMatch.state);
          }
        }
      }
    }

    setScannerGuestIndex(null);
    await uploadGuestDocumentImmediate(idx, result.front, "front");
    if (result.back) {
      await uploadGuestDocumentImmediate(idx, result.back, "back");
    }
  };

  const handleContinueFromSummary = () => {
    const count = parseInt(guestCount, 10);
    if (!guestCount.trim() || isNaN(count) || count < 1) {
      setError(t("r5.selfCheckIn.guestCountRequired"));
      return;
    }
    // NOTIF-048: contact checks. The phone is required only when we have no number we can message.
    let phoneMsg = "";
    let emailMsg = "";
    if (!contactPhone.trim()) {
      if (details?.guestHasDeliverablePhone === false) {
        phoneMsg = "Please enter your WhatsApp mobile number for mandatory local guest registration and stay updates.";
      }
    } else if (!isPlausibleGuestPhone(contactPhone)) {
      phoneMsg = "Please enter a valid WhatsApp mobile number. For a number outside India, start with + and the country code.";
    }
    if (contactEmail.trim() && !isPlausibleGuestEmail(contactEmail)) {
      emailMsg = "Please enter a valid email address, for example name@example.com.";
    }
    setContactPhoneError(phoneMsg);
    setContactEmailError(emailMsg);
    if (phoneMsg || emailMsg) return;
    setError("");
    setGuests((prev) => {
      const updated: GuestInfo[] = [];
      for (let i = 0; i < count; i++) {
        if (prev[i]) {
          updated.push(prev[i]);
        } else {
          updated.push({
            name: i === 0 && details?.guestName ? details.guestName : "",
            govtIdType: "",
            govtIdNumber: "",
            phoneNumber: "",
            isVerified: false,
            activeVerifyTab: "digilocker",
          });
        }
      }
      return updated;
    });
    if (
      details?.skipIdForVerifiedRepeatGuest === true ||
      details?.verificationDepth === "skip_verified_repeat"
    ) {
      setStep("house-rules");
      return;
    }
    setStep("id-upload");
  };

  const applyArrivalCorrection = (next: ArrivalDetailsDraft) => {
    setArrivalTime(next.arrivalTime);
    setGuestCount(next.guestCount);
    setContactPhone(next.contactPhone);
    setContactEmail(next.contactEmail);
    setContactPhoneError("");
    setContactEmailError("");
    setGuests((previous) => Array.from({ length: Number(next.guestCount) }, (_, index) => previous[index] ?? {
      name: "", govtIdType: "", govtIdNumber: "", phoneNumber: "", isVerified: false, activeVerifyTab: "digilocker",
    }));
  };

  const handleContinueFromIdUpload = () => {
    if (idCollectedElsewhere) {
      setError("");
      setStep("house-rules");
      return;
    }

    // GUEST-041: Stay-date validation for foreign guests before proceeding
    if (isForeignGuest && checkoutDateStr) {
      if (isVisaExpiredForStay) {
        setError(visaExpiryError);
        return;
      }
      if (isPassportExpiredForStay) {
        setError(passportExpiryError);
        return;
      }
    }

    for (let i = 0; i < guests.length; i++) {
      const g = guests[i];
      const label = i === 0 ? t("r5.selfCheckIn.guestPrimary") : t("r5.selfCheckIn.guestN", { n: i + 1 });
      if (!g.name.trim()) {
        setError(t("r5.selfCheckIn.nameRequiredFor", { label }));
        return;
      }
      if (!g.govtIdType) {
        setError(t("r5.selfCheckIn.idTypeRequiredFor", { label }));
        return;
      }
      if (!g.govtIdNumber.trim()) {
        setError(t("r5.selfCheckIn.idNumberRequiredFor", { label }));
        return;
      }
    }

    // Sync primary guest values back to top-level states
    if (guests[0]) {
      setGovtIdType(guests[0].govtIdType);
      setGovtIdNumber(guests[0].govtIdNumber);
      if (guests[0].idFile) setIdFile(guests[0].idFile);
      if (guests[0].isVerified) {
        setAadhaarVcVerified(true);
        setAadhaarMasked(guests[0].maskedNumber || "");
      }
    }

    setError("");
    setStep("house-rules");
  };
  continueFromIdUploadRef.current = handleContinueFromIdUpload;

  const proceedFromHouseRules = async () => {
    if (!details) return;
    if (customQuestions.length > 0) {
      const missingRequired = customQuestions.find(
        (q) => q.required && !(customAnswers[q.id] ?? "").trim()
      );
      if (missingRequired) {
        setError(t("r5.selfCheckIn.answerRequired", { label: missingRequired.label }));
        return;
      }
    }
    setBusy(true);
    setError("");
    try {
      if (customQuestions.length > 0 && details.bookingId) {
        const answersPayload = customQuestions
          .map((q) => ({ questionId: q.id, value: (customAnswers[q.id] ?? "").trim() }))
          .filter((a) => a.value.length > 0);
        if (answersPayload.length > 0) {
          const effectiveRef = (details.bookingRef || bookingRef || urlRef || "").trim();
          const effectiveLastName = (
            lastName ||
            (details.guestName ?? "").trim().split(/\s+/).filter(Boolean).pop() ||
            ""
          ).trim();
          const qQs = token
            ? `?token=${encodeURIComponent(token)}`
            : `?bookingRef=${encodeURIComponent(effectiveRef)}&lastName=${encodeURIComponent(effectiveLastName)}`;
          const ansRes = await fetch(
            buildApiUrl(`/api/public/bookings/${details.bookingId}/checkin-questions${qQs}`),
            {
              method: "POST",
              headers: { ...getApiHeaders(), "Content-Type": "application/json" },
              body: JSON.stringify({ answers: answersPayload }),
            }
          );
          if (!ansRes.ok) {
            setError(serverReason(await ansRes.json().catch(() => null)) ?? t("r5.selfCheckIn.answersSaveFailed"));
            setBusy(false);
            return;
          }
        }
      }
      const url = buildApiUrl(
        `/api/public/checkin/${encodeURIComponent(bookingRef.trim())}/damage-waiver?lastName=${encodeURIComponent(lastName.trim())}${tokenQuery}`
      );
      const res = await fetch(url, { headers: getApiHeaders() });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const status = (await res.json()) as {
        required: boolean;
        signed: boolean;
        waiverPdfUrl?: string | null;
      };
      if (status.signed || status.required === false) {
        if (status.signed) setWaiverAlreadySigned(true);
        await handleComplete();
        return;
      }
      setWaiverPdfUrl(status.waiverPdfUrl ?? null);
      setStep("damage-waiver");
    } catch {
      setError(t("r5.selfCheckIn.waiverLoadFailed"));
    } finally {
      setBusy(false);
    }
  };

  const handleSignWaiver = async (payload: {
    signatureType: SignatureMode;
    typedName?: string;
    signatureBlob?: Blob;
  }) => {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.append("signatureType", payload.signatureType);
      const effectiveTypedName = payload.typedName?.trim() || details?.guestName || "";
      if (effectiveTypedName) form.append("typedName", effectiveTypedName);
      if (payload.signatureBlob) form.append("signatureBlob", payload.signatureBlob, "signature.png");

      // STAY-020: Convert drawn signature PNG blob (or typed signature) so /complete hashes & embeds the real guest signature.
      let serializedSignature: string | null = null;
      if (payload.signatureBlob) {
        serializedSignature = await new Promise<string | null>((resolve) => {
          const reader = new FileReader();
          reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : null);
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(payload.signatureBlob!);
        });
      }
      if (!serializedSignature && effectiveTypedName) {
        serializedSignature = effectiveTypedName;
      }

      const res = await fetch(
        buildApiUrl(
          `/api/public/checkin/${encodeURIComponent(bookingRef.trim())}/damage-waiver/sign?lastName=${encodeURIComponent(lastName.trim())}${tokenQuery}`
        ),
        { method: "POST", headers: getApiHeaders(), body: form }
      );
      if (!res.ok) {
        setError(serverReason(await res.json().catch(() => null)) ?? t("r5.selfCheckIn.signatureSaveFailed"));
        setBusy(false);
        return;
      }
      setShowSignModal(false);
      setWaiverAlreadySigned(true);
      await handleComplete({
        damageWaiverSignature: serializedSignature,
        signerName: effectiveTypedName || null,
      });
    } catch {
      setError(t("r5.selfCheckIn.signatureSaveFailed"));
      setBusy(false);
    }
  };
  const applyVerifiedDetails = (data: CheckinDetails) => {
    setDetails(data);
    setAlreadySigned(!!data.houseRulesSignedAt);
    const initialQs = Array.isArray(data.customCheckInQuestions) ? data.customCheckInQuestions : [];
    setCustomQuestions(initialQs);
    if (Array.isArray(data.customCheckInAnswers)) {
      const initialAns: Record<string, string> = {};
      for (const a of data.customCheckInAnswers) {
        if (a?.questionId) initialAns[a.questionId] = a.value ?? "";
      }
      setCustomAnswers(initialAns);
    } else {
      setCustomAnswers({});
    }
    if (data.bookingId && data.customCheckInQuestions === undefined) {
      const effectiveRef = (data.bookingRef || bookingRef || urlRef || "").trim();
      const effectiveLastName = (
        lastName ||
        (data.guestName ?? "").trim().split(/\s+/).filter(Boolean).pop() ||
        ""
      ).trim();
      const qQs = token
        ? `?token=${encodeURIComponent(token)}`
        : effectiveRef && effectiveLastName
          ? `?bookingRef=${encodeURIComponent(effectiveRef)}&lastName=${encodeURIComponent(effectiveLastName)}`
          : "";
      if (qQs) {
        void fetch(
          buildApiUrl(`/api/public/bookings/${data.bookingId}/checkin-questions${qQs}`),
          { headers: getApiHeaders() }
        )
          .then((r) => (r.ok ? r.json() : null))
          .then((payload: { questions?: CustomCheckInQuestion[]; answers?: Array<{ questionId: string; value: string }> } | null) => {
            if (!payload) return;
            if (Array.isArray(payload.questions) && payload.questions.length > 0) {
              setCustomQuestions(payload.questions);
            }
            if (Array.isArray(payload.answers)) {
              const mapped: Record<string, string> = {};
              for (const a of payload.answers) {
                if (a?.questionId) mapped[a.questionId] = a.value ?? "";
              }
              setCustomAnswers((prev) => ({ ...mapped, ...prev }));
            }
          })
          .catch(() => {});
      }
    }
    const countStr = data.guestCount ? String(data.guestCount) : (guestCount || "1");
    setGuestCount(countStr);
    const initialCount = parseInt(countStr, 10) || 1;
    const initialGuests: GuestInfo[] = [];
    for (let i = 0; i < initialCount; i++) {
      const isDigiLockerVerified = i === 0 && digilockerOutcome === "verified";
      const isDigiLockerOAuthOnly = i === 0 && digilockerOutcome === "oauth-only";
      const isDigiLockerError = i === 0 && digilockerOutcome === "error";
      initialGuests.push({
        name: i === 0 && data.guestName ? data.guestName : "",
        govtIdType: isDigiLockerVerified ? "Aadhaar" : "",
        govtIdNumber: "",
        phoneNumber: "",
        isVerified: isDigiLockerVerified,
        verificationMethod: isDigiLockerVerified ? "DigiLocker" : undefined,
        identityVerificationStatus: isDigiLockerVerified
          ? "DigiLockerVerified"
          : isDigiLockerOAuthOnly
            ? "OAuthOnly"
            : isDigiLockerError
              ? "VerificationFailed"
              : "Unverified",
        documentExtractionStatus: "NotScanned",
        staffApprovalStatus: "Pending",
        digilockerError: isDigiLockerOAuthOnly
          ? "DigiLocker sign-in succeeded, but eAadhaar could not be fetched. Please scan or upload your ID photo below."
          : isDigiLockerError
            ? "DigiLocker verification failed or was cancelled. Please try again or scan/upload your ID photo."
            : null,
        activeVerifyTab: "digilocker",
      });
    }
    setGuests(initialGuests);
    if (data.checkInSubmittedAtUtc || data.isCompleted) {
      setStep("done");
    } else {
      setStep("summary");
    }
  };

  const handleVerify = async () => {
    if (!bookingRef.trim() || !lastName.trim()) {
      setError(t("r5.selfCheckIn.refAndLastNameRequired"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      const url = buildApiUrl(`/api/public/checkin/${encodeURIComponent(bookingRef.trim())}?lastName=${encodeURIComponent(lastName.trim())}${tokenQuery}`);
      const res = await fetch(url, { headers: getApiHeaders() });
      if (res.status === 404) {
        setError(t("r5.selfCheckIn.bookingNotFound"));
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: CheckinDetails = await res.json();
      setTokenFallbackNotice(false);
      applyVerifiedDetails(data);
    } catch {
      setError(t("r5.selfCheckIn.bookingVerifyFailed"));
    } finally {
      setBusy(false);
    }
  };

  // GUEST-030: token-only auto-verify on mount. The API resolves the details READ on a valid
  // booking-link token alone. The later steps (ID upload, waiver, complete) still send the last
  // name, so it is taken from the verified booking's guest name the same way the API matches it
  // (last word). Any failure drops quietly to the last-name form with a gentle notice.
  useEffect(() => {
    if (!urlRef || !token || autoVerifyStartedRef.current) return;
    autoVerifyStartedRef.current = true;
    let cancelled = false;
    (async () => {
      try {
        const url = buildApiUrl(`/api/public/checkin/${encodeURIComponent(urlRef.trim())}?t=${encodeURIComponent(token)}`);
        const res = await fetch(url, { headers: getApiHeaders() });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: CheckinDetails = await res.json();
        const derivedLastName = (data.guestName ?? "").trim().split(/\s+/).filter(Boolean).pop() ?? "";
        if (!derivedLastName) throw new Error("no guest name");
        if (cancelled) return;
        setLastName(derivedLastName);
        applyVerifiedDetails(data);
      } catch {
        if (!cancelled) setTokenFallbackNotice(true);
      } finally {
        if (!cancelled) setAutoVerifying(false);
      }
    })();
    return () => {
      cancelled = true;
      autoVerifyStartedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once per link (ref + token)
  }, [urlRef, token]);

  const handleComplete = async (signatureOverride?: {
    damageWaiverSignature?: string | null;
    signerName?: string | null;
  }) => {
    if (!details) return;
    setBusy(true);
    setError("");

    // GUEST-041: Stay-date validation for foreign guests before completing
    if (isForeignGuest && checkoutDateStr) {
      if (isVisaExpiredForStay) {
        setError(visaExpiryError);
        setBusy(false);
        return;
      }
      if (isPassportExpiredForStay) {
        setError(passportExpiryError);
        setBusy(false);
        return;
      }
    }

    try {
      // TASK-4346: Upload ID document if provided and not already uploaded
      let idDocumentUrl: string | null = guests[0]?.uploadedFileUrl || null;
      const primaryFile = guests[0]?.idFile || idFile;
      if (primaryFile && !idDocumentUrl) {
        const formData = new FormData();
        formData.append("file", primaryFile);
        const uploadRes = await fetch(
          buildApiUrl(
            `/api/public/checkin/${encodeURIComponent(bookingRef.trim())}/id-document?lastName=${encodeURIComponent(lastName.trim())}${tokenQuery}`
          ),
          {
            method: "POST",
            headers: getApiHeaders(),
            body: formData,
          }
        );
        if (!uploadRes.ok) {
          setError(t("r5.selfCheckIn.idUploadFailed"));
          setBusy(false);
          return;
        }
        const uploadData = (await uploadRes.json()) as { url?: string };
        idDocumentUrl = uploadData.url || null;
      }

      // Dorm bookings: also store each guest's ID photo against their own bed (guest N -> bed N), where staff see it
      // in the occupants roster. Regular bookings never take this path, so their flow is unchanged.
      const isDormBooking = details?.isHostelDorm === true;
      const bedCount = details?.bedsBooked ?? 0;
      const uploadBedDocument = async (slot: number, file: File, idType: string): Promise<string | null> => {
        const bedForm = new FormData();
        bedForm.append("file", file);
        const idTypeQuery = idType ? `&idType=${encodeURIComponent(idType)}` : "";
        const bedRes = await fetch(
          buildApiUrl(
            `/api/public/checkin/${encodeURIComponent(bookingRef.trim())}/occupants/${slot}/id-document?lastName=${encodeURIComponent(lastName.trim())}${idTypeQuery}${tokenQuery}`
          ),
          { method: "POST", headers: getApiHeaders(), body: bedForm }
        );
        if (!bedRes.ok) return null;
        const bedData = (await bedRes.json()) as { url?: string };
        return bedData.url || "";
      };
      if (isDormBooking && primaryFile && bedCount >= 1) {
        const bedUrl = await uploadBedDocument(1, primaryFile, guests[0]?.govtIdType || govtIdType);
        if (bedUrl === null) {
          setError(t("r5.selfCheckIn.idUploadFailed"));
          setBusy(false);
          return;
        }
      }

      // Upload files for additional guests (Guest 2..N) if any
      const additionalGuestsPayload = [];
      for (let i = 1; i < guests.length; i++) {
        const g = guests[i];
        let fileUrl = g.uploadedFileUrl || null;
        if (isDormBooking && g.idFile && !fileUrl && i + 1 <= bedCount) {
          const bedUrl = await uploadBedDocument(i + 1, g.idFile, g.govtIdType);
          if (bedUrl === null) {
            setError(t("r5.selfCheckIn.idUploadFailedGuest", { n: i + 1 }));
            setBusy(false);
            return;
          }
          fileUrl = bedUrl || null;
        } else if (g.idFile && !fileUrl) {
          const formData = new FormData();
          formData.append("file", g.idFile);
          const uploadRes = await fetch(
            buildApiUrl(
              `/api/public/checkin/${encodeURIComponent(bookingRef.trim())}/id-document?lastName=${encodeURIComponent(lastName.trim())}${tokenQuery}`
            ),
            {
              method: "POST",
              headers: getApiHeaders(),
              body: formData,
            }
          );
          if (uploadRes.ok) {
            const uploadData = (await uploadRes.json()) as { url?: string };
            fileUrl = uploadData.url || null;
          }
        }
        additionalGuestsPayload.push({
          name: g.name.trim() || null,
          govtIdType: g.govtIdType || null,
          govtIdNumber: g.govtIdNumber.trim() || null,
          fileUrl,
          isVerified: g.isVerified,
          verificationMethod: g.verificationMethod || null,
        });
      }

      const primary = guests[0];
      const completeTokenQuery = token ? `?t=${encodeURIComponent(token)}` : "";
      const url = buildApiUrl(`/api/public/checkin/${encodeURIComponent(bookingRef.trim())}/complete${completeTokenQuery}`);
      const res = await fetch(url, {
        method: "POST",
        headers: { ...getApiHeaders(), "Content-Type": "application/json" },
        body: JSON.stringify({
          lastName: lastName.trim(),
          token: token || null,
          idDocumentUrl,
          houseRulesAccepted: rulesAccepted,
          govtIdType: primary?.govtIdType || govtIdType || null,
          govtIdNumber: (primary?.govtIdNumber || govtIdNumber).trim() || null,
          // TASK-4514: include arrival time and guest count from canonical flow
          estimatedArrivalTime: arrivalTime || null,
          guestCount: guestCount ? Number(guestCount) : null,
          nationality: nationality.trim() || null,
          passportNumber:
            isForeignGuest && passportNumber.trim()
              ? passportNumber.trim()
              : null,
          passportExpiryDate:
            isForeignGuest && passportExpiryDate.trim()
              ? passportExpiryDate.trim()
              : null,
          ociCardNumber:
            isForeignGuest && ociCardNumber.trim()
              ? ociCardNumber.trim()
              : null,
          visaNumber:
            isForeignGuest && visaNumber.trim()
              ? visaNumber.trim()
              : null,
          visaType:
            isForeignGuest && visaType.trim()
              ? visaType.trim()
              : null,
          visaExpiryDate:
            isForeignGuest && visaExpiryDate.trim()
              ? visaExpiryDate.trim()
              : null,
          dateOfBirth:
            isForeignGuest && dateOfBirth.trim()
              ? dateOfBirth.trim()
              : null,
          idCollectedElsewhere,
          isVerified: primary ? primary.isVerified : aadhaarVcVerified,
          verificationMethod: primary ? primary.verificationMethod : (aadhaarVcVerified ? "DigiLocker" : null),
          additionalGuests: additionalGuestsPayload.length > 0 ? additionalGuestsPayload : null,
          // NOTIF-048 / CRM-150 / NOTIF-208: only sent when the guest typed something; OTA bookings never opt into direct marketing.
          ...(contactPhone.trim() ? { guestPhone: contactPhone.trim() } : {}),
          ...(contactEmail.trim() ? { guestEmail: contactEmail.trim() } : {}),
          marketingWhatsAppOptIn: details.isOtaBooking === true ? false : marketingWhatsAppOptIn,
          directRebookConsent: details.isOtaBooking === true ? false : directRebookConsent,
          ...(signatureOverride?.damageWaiverSignature
            ? { damageWaiverSignature: signatureOverride.damageWaiverSignature }
            : {}),
          ...(signatureOverride?.signerName ? { signerName: signatureOverride.signerName } : {}),
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        if (res.status === 400) {
          if (
            body?.error === "INVALID_GUEST_PHONE" ||
            body?.error === "INVALID_GUEST_EMAIL" ||
            body?.error === "INVALID_GUEST_CONTACT"
          ) {
            // Nothing was saved. Take the guest back to the field so they can fix it.
            setContactPhoneError(
              body.error === "INVALID_GUEST_PHONE"
                ? t("r5.selfCheckIn.whatsappInvalid")
                : body.error === "INVALID_GUEST_CONTACT"
                  ? (serverReason(body) ?? t("r5.selfCheckIn.contactInvalid"))
                  : "",
            );
            setContactEmailError(
              body.error === "INVALID_GUEST_EMAIL"
                ? t("r5.selfCheckIn.emailInvalid")
                : "",
            );
            setShowSignModal(false);
            setStep("summary");
            return;
          }
        }
        // "Please try again" is true for a server fault or a rate limit (the translated line stays) and false for a refusal (its reason replaces it).
        setError((res.status < 500 && res.status !== 429 ? serverReason(body) : null) ?? t("r5.selfCheckIn.checkinSaveFailed"));
        return;
      }
      // GCP-050: what the extra guests cost, if the server asked the host to approve them. A missing body says nothing.
      try {
        const saved = (await res.json()) as {
          extraGuestChargeInr?: number | null;
          registrationPdfToken?: string | null;
          bookingToken?: string | null;
        };
        setDetails((prev) =>
          prev
            ? {
                ...prev,
                extraGuestChargeInr: saved?.extraGuestChargeInr ?? null,
                hasRegistrationSignature: true,
                registrationPdfToken: saved?.registrationPdfToken ?? prev.registrationPdfToken ?? null,
                bookingToken: saved?.bookingToken ?? prev.bookingToken ?? null,
              }
            : prev,
        );
      } catch {
        // The check-in is saved; mark registration signed for this session so the PDF download button is immediately usable.
        setDetails((prev) => (prev ? { ...prev, hasRegistrationSignature: true } : prev));
      }
      setStep("done");
    } catch {
      setError(t("r5.selfCheckIn.checkinSaveFailed"));
    } finally {
      setBusy(false);
    }
  };

  // On a message link the guest sees their property's name where the site's brand would go (nothing until it loads).
  const brandName = isGuestLinkPage
    ? details?.hostFiduciaryName || details?.propertyBrandName || details?.listingName || ""
    : tenantBrandName;
  useRegisterGuestStayMeta(
    details
      ? {
          hostBrandName:
            details.hostFiduciaryName?.trim() ||
            details.propertyBrandName?.trim() ||
            details.listingName?.trim() ||
            null,
          hostPhone: details.emergencyContactPhone?.trim() || null,
        }
      : null,
  );

  // Proposal P32: a tick box that sits directly above a step's Continue travels with it into the phone bar.
  const idCollectedElsewhereBox = (
    <label className="flex items-start gap-3 cursor-pointer mb-5 max-sm:min-h-11">
      <input
        type="checkbox"
        checked={idCollectedElsewhere}
        onChange={(e) => setIdCollectedElsewhere(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-brand-primary"
        data-testid="checkin-id-collected-elsewhere"
      />
      <span className="text-sm text-text-secondary">
        {t("selfCheckIn.idCollectedElsewhere")}
      </span>
    </label>
  );
  const consentInBar = isPhone && customQuestions.length === 0;
  const rulesConsent = alreadySigned ? (
    <p className="text-sm text-green-700 font-medium mb-4">✓ {t("selfCheckIn.alreadyAcknowledgedRules")}</p>
  ) : (
    <label className="flex items-start gap-3 cursor-pointer mb-5 max-sm:min-h-11">
      <input
        type="checkbox"
        checked={rulesAccepted}
        onChange={e => setRulesAccepted(e.target.checked)}
        className="mt-0.5 h-4 w-4 accent-brand-primary"
      />
      <span className="text-sm text-text-secondary">
        {t("selfCheckIn.agreeHouseRulesLabel")}
      </span>
    </label>
  );

  return (
    <div className="min-h-screen bg-bg-page px-4 py-10">
      <SEO
        title={t("r5.selfCheckIn.seoTitle", { brand: brandName })}
        description={`Complete web check-in for your ${brandName} booking — arrival details, ID, and house rules.`}
      />
      <div className="mx-auto max-w-lg">
        {/* Logo / Brand */}
        <p className="text-center text-sm font-semibold uppercase tracking-widest text-text-muted mb-6">
          {brandName ? `${brandName} · ` : ""}{t("selfCheckIn.selfCheckInLabel")}
        </p>

        {/* Step dots (auth is hidden once verified) */}
        {step !== "auth" && step !== "done" && (
          <div className="flex justify-center gap-2 mb-8">
            {(["summary", "id-upload", "house-rules", "damage-waiver"] as const).map((s, i) => (
              <span
                key={s}
                className={`h-2 rounded-full transition-all ${
                  stepIndex[step] === i + 1
                    ? "w-6 bg-brand-primary"
                    : stepIndex[step] > i + 1
                    ? "w-2 bg-brand-primary opacity-50"
                    : "w-2 bg-border-subtle"
                }`}
              />
            ))}
          </div>
        )}

        {/* ── Step: Auth ─────────────────────────────────────────── */}
        {step === "auth" && autoVerifying && (
          <div
            data-testid="checkin-auto-verifying"
            role="status"
            className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-level1 text-center"
          >
            <h1 className="text-2xl font-bold text-text-primary mb-1">{t("companion.welcome")}</h1>
            <p className="text-text-secondary text-sm">{t("selfCheckIn.openingCheckIn")}</p>
          </div>
        )}

        {step === "auth" && !autoVerifying && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-level1">
            <h1 className="text-2xl font-bold text-text-primary mb-1">{t("companion.welcome")}</h1>
            <p className="text-text-secondary text-sm mb-6">{t("selfCheckIn.enterBookingDetailsPrompt")}</p>

            {tokenFallbackNotice && (
              <p
                data-testid="checkin-token-fallback-notice"
                role="status"
                className="rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-sm px-4 py-3 mb-4"
              >
                {t("selfCheckIn.tokenFallbackNotice")}
              </p>
            )}

            {error && (
              <p id="checkin-auth-error" role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 mb-4">{error}</p>
            )}

            <label htmlFor="checkin-booking-ref" className="block text-sm font-medium text-text-primary mb-1">{t("stayPage.bookingReference")}</label>
            <input
              id="checkin-booking-ref"
              type="text"
              aria-required="true"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "checkin-auth-error" : undefined}
              className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-brand-primary"
              placeholder={t('sweep.egBookingRefLong')}
              value={bookingRef}
              onChange={e => setBookingRef(e.target.value)}
            />

            <label htmlFor="checkin-last-name" className="block text-sm font-medium text-text-primary mb-1">{t("selfCheckIn.lastName")}</label>
            <input
              id="checkin-last-name"
              type="text"
              aria-required="true"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "checkin-auth-error" : undefined}
              className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm mb-6 focus:outline-none focus:ring-2 focus:ring-brand-primary"
              placeholder={t("selfCheckIn.asPerBooking")}
              value={lastName}
              onChange={e => setLastName(e.target.value)}
              onKeyDown={e => e.key === "Enter" && handleVerify()}
            />

            <button
              onClick={handleVerify}
              disabled={busy}
              className="w-full rounded-xl bg-brand-primary py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {busy ? t("selfCheckIn.verifying") : `${t("selfCheckIn.continueAction")} →`}
            </button>
          </div>
        )}

        {/* ── Step: Summary ──────────────────────────────────────── */}
        {step === "summary" && details && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-level1">
            <CheckinVerificationBanner
              bookingRef={details.bookingRef || bookingRef}
              bookingToken={token}
              verificationDepth={details.verificationDepth}
              requiresSelfie={details.requiresSelfie}
              skipIdForVerifiedRepeatGuest={details.skipIdForVerifiedRepeatGuest}
              currentStepIndex={1}
              totalSteps={4}
              trackStart={Boolean(details.bookingId)}
            />
            {details.bookingId ? (
              <ArrivalSlotPickerCard
                bookingRef={details.bookingRef || bookingRef}
                bookingToken={token}
                checkinDate={details.checkinDate}
                onSlotSaved={(slot) => setArrivalTime(slot)}
              />
            ) : null}
            <h1 className="text-2xl font-bold text-text-primary mb-1">{details.listingName}</h1>
            {details.propertyAddress && (
              <p className="text-text-secondary text-sm mb-2">{details.propertyAddress}</p>
            )}
            {(() => {
              const checkinMaps = resolveGoogleMapsLink({
                googleMapsUrl: details.googleMapsUrl,
                latitude: details.propertyLatitude,
                longitude: details.propertyLongitude,
                propertyName: details.listingName,
                propertyAddress: details.propertyAddress,
              });
              if (!checkinMaps.href && checkinMaps.precision !== "approx") return null;
              return (
                <div className="mb-4 flex flex-wrap items-center gap-x-2 gap-y-1">
                  {checkinMaps.href ? (
                    <a
                      href={checkinMaps.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="checkin-open-maps"
                      data-maps-precision={checkinMaps.precision}
                      className="text-sm font-medium text-brand-primary underline underline-offset-2 max-sm:inline-flex max-sm:min-h-[44px] max-sm:items-center"
                    >
                      {t("confirmation.openInGoogleMaps")}
                    </a>
                  ) : null}
                  {checkinMaps.precision === "approx" ? (
                    <span
                      data-testid="checkin-maps-approx-hint"
                      className="text-xs text-text-muted"
                    >
                      {t("confirmation.mapsApproxPinNotSet")}
                    </span>
                  ) : null}
                </div>
              );
            })()}

            <div className="grid grid-cols-2 gap-3 mb-5 text-sm">
              <InfoRow label={t("searchPage.checkIn")} value={`${stayDate(details.checkinDate)} at${isPhone ? "\u00a0" : " "}${details.checkinTime}`} />
              <InfoRow label={t("searchPage.checkOut")} value={`${stayDate(details.checkoutDate)} at${isPhone ? "\u00a0" : " "}${details.checkoutTime}`} />
              {details.emergencyContactPhone && <InfoRow label={t("selfCheckIn.emergencyContact")} value={details.emergencyContactPhone} />}
            </div>
            <StayAccessBlock
              wifiName={details.wifiName}
              wifiPass={details.wifiPassword}
              doorCode={details.doorCode}
              hasSmartLock={details.hasSmartLock}
              isDoorCodeLocked={details.isDoorCodeLocked}
              doorCodeLockedReason={details.doorCodeLockedReason}
            />

            {/* NOTIF-208: Consolidated single contact section at top of Summary step (merges CHX-164 + NOTIF-048). */}
            <div
              className={
                details.needsContactVerification && !otaVerifySuccess
                  ? "mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4"
                  : "mb-5 pt-4 border-t border-border-subtle"
              }
              data-testid="checkin-contact-section"
            >
              <div data-testid={details.needsContactVerification && !otaVerifySuccess ? "ota-verify-contact-card" : undefined}>
                <h3
                  className={
                    details.needsContactVerification && !otaVerifySuccess
                      ? "text-sm font-bold text-amber-950 mb-1"
                      : "text-sm font-semibold text-text-primary mb-3"
                  }
                >
                  {details.needsContactVerification && !otaVerifySuccess
                    ? t("selfCheckIn.verifyWhatsappEmailTitle")
                    : t("selfCheckIn.yourContactDetails")}
                </h3>
                {details.needsContactVerification && !otaVerifySuccess && (
                  <p className="text-xs text-amber-900 mb-3">
                    {t("selfCheckIn.otaMaskedContactNote")}
                  </p>
                )}
                {otaVerifySuccess && (
                  <div
                    data-testid="ota-verify-contact-success"
                    className="mb-3 rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-xs font-medium text-emerald-900"
                  >
                    {t("selfCheckIn.contactDetailsVerified")}
                  </div>
                )}

                <label htmlFor="checkin-contact-phone" className="block text-sm font-medium text-text-primary mb-1">
                  {details.guestHasDeliverablePhone === false ? "WhatsApp mobile number *" : "WhatsApp mobile number (optional)"}
                </label>
                <input
                  id="checkin-contact-phone"
                  data-testid={details.needsContactVerification && !otaVerifySuccess ? "ota-verify-phone-input" : "checkin-contact-phone"}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  required={details.guestHasDeliverablePhone === false}
                  aria-required={details.guestHasDeliverablePhone === false ? true : undefined}
                  aria-invalid={contactPhoneError ? true : undefined}
                  aria-describedby={contactPhoneError ? "checkin-contact-phone-error" : "checkin-contact-phone-help"}
                  value={contactPhone}
                  onChange={(e) => {
                    setContactPhone(e.target.value);
                    if (contactPhoneError) setContactPhoneError("");
                    if (otaVerifyError) setOtaVerifyError("");
                  }}
                  placeholder={t('sweep.egPhoneUkIn')}
                  className="w-full rounded-lg border border-border-subtle bg-white px-4 py-2.5 text-sm mb-1 focus:outline-none focus:ring-2 focus:ring-brand-primary"
                />
                <p id="checkin-contact-phone-help" className="text-xs text-text-secondary mb-1">
                  {details.guestHasDeliverablePhone === false
                    ? t('sweep.whatsappRequiredForArrivalDetails')
                    : t('sweep.whatsappAlreadyOnFileHint')}
                </p>
                {contactPhoneError && (
                  <p id="checkin-contact-phone-error" role="alert" className="text-xs text-red-700 mb-2">{contactPhoneError}</p>
                )}

                <label htmlFor="checkin-contact-email" className="block text-sm font-medium text-text-primary mb-1 mt-3">
                  {t("selfCheckIn.emailOptionalLabel")}
                </label>
                <input
                  id="checkin-contact-email"
                  data-testid={details.needsContactVerification && !otaVerifySuccess ? "ota-verify-email-input" : "checkin-contact-email"}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  aria-invalid={contactEmailError ? true : undefined}
                  aria-describedby={contactEmailError ? "checkin-contact-email-error" : "checkin-contact-email-help"}
                  value={contactEmail}
                  onChange={(e) => {
                    setContactEmail(e.target.value);
                    if (contactEmailError) setContactEmailError("");
                    if (otaVerifyError) setOtaVerifyError("");
                  }}
                  placeholder={t("selfCheckIn.emailExamplePlaceholder")}
                  className="w-full rounded-lg border border-border-subtle bg-white px-4 py-2.5 text-sm mb-1 focus:outline-none focus:ring-2 focus:ring-brand-primary"
                />
                <p id="checkin-contact-email-help" className="text-xs text-text-secondary mb-1">
                  {(() => {
                    const canIssueGst =
                      details.isOtaBooking === true
                        ? false
                        : typeof details.canIssueGstInvoice === "boolean"
                          ? details.canIssueGstInvoice
                          : typeof details.canEditB2bGst === "boolean"
                            ? details.canEditB2bGst
                            : canTenantIssueGstInvoice(getTenantContext());
                    if (details.guestHasUsableEmail === false) {
                      return canIssueGst
                        ? t("selfCheckIn.optionalEmailForGstInvoice")
                        : t("selfCheckIn.optionalEmailForReceipt");
                    }
                    return canIssueGst
                      ? t("selfCheckIn.usedToSendInvoice")
                      : t("selfCheckIn.usedToSendStayUpdates");
                  })()}
                </p>
                {contactEmailError && (
                  <p id="checkin-contact-email-error" role="alert" className="text-xs text-red-700 mb-2">{contactEmailError}</p>
                )}

                {details.needsContactVerification && !otaVerifySuccess && (
                  <div className="mt-3">
                    {otaVerifyError && (
                      <p data-testid="ota-verify-contact-error" role="alert" className="text-xs text-red-700 font-medium mb-2.5">
                        {otaVerifyError}
                      </p>
                    )}
                    <button
                      type="button"
                      data-testid="ota-verify-contact-submit"
                      disabled={otaVerifySaving}
                      onClick={async () => {
                        const phoneVal = contactPhone.trim();
                        const emailVal = contactEmail.trim();
                        if (!phoneVal && !emailVal) {
                          setOtaVerifyError(t("r5.selfCheckIn.otaPhoneOrEmail"));
                          return;
                        }
                        if (phoneVal && !isPlausibleGuestPhone(phoneVal)) {
                          setOtaVerifyError(t("r5.selfCheckIn.otaPhoneInvalid"));
                          return;
                        }
                        if (emailVal && !isPlausibleGuestEmail(emailVal)) {
                          setOtaVerifyError(t("r5.selfCheckIn.otaEmailInvalid"));
                          return;
                        }
                        if (!details.bookingId) {
                          setOtaVerifyError(t("r5.selfCheckIn.otaRefLoading"));
                          return;
                        }
                        setOtaVerifySaving(true);
                        setOtaVerifyError("");
                        try {
                          const qs = token ? `?t=${encodeURIComponent(token)}` : "";
                          const resp = await fetch(
                            buildApiUrl(`/api/public/bookings/${details.bookingId}/verify-contact${qs}`),
                            {
                              method: "PATCH",
                              headers: { ...getApiHeaders(), "Content-Type": "application/json" },
                              body: JSON.stringify({
                                ...(phoneVal ? { phone: phoneVal } : {}),
                                ...(emailVal ? { email: emailVal } : {}),
                                ...(token ? { token } : {}),
                              }),
                            },
                          );
                          const body = await resp.json().catch(() => ({}));
                          if (!resp.ok) {
                            setOtaVerifyError(serverReason(body) ?? t("r5.selfCheckIn.otaRealContact"));
                            return;
                          }
                          setDetails((prev) =>
                            prev
                              ? {
                                  ...prev,
                                  isOtaMaskedPhone: Boolean(body?.isOtaMaskedPhone ?? false),
                                  isOtaMaskedEmail: Boolean(body?.isOtaMaskedEmail ?? false),
                                  needsContactVerification: Boolean(body?.needsContactVerification ?? false),
                                  guestHasDeliverablePhone: body?.guestHasDeliverablePhone ?? (phoneVal ? true : prev.guestHasDeliverablePhone),
                                  guestHasUsableEmail: body?.guestHasUsableEmail ?? (emailVal ? true : prev.guestHasUsableEmail),
                                }
                              : prev,
                          );
                          setOtaVerifySuccess(true);
                        } catch {
                          setOtaVerifyError(t("r5.selfCheckIn.otaVerifyFailed"));
                        } finally {
                          setOtaVerifySaving(false);
                        }
                      }}
                      className="w-full min-h-[44px] rounded-lg bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
                    >
                      {otaVerifySaving ? "Verifying…" : "Save & Verify Contact"}
                    </button>
                  </div>
                )}

                {/* CRM-150 / BNB-122 / NOTIF-208: Hide ALL direct-booking marketing & Book-Direct checkboxes on OTA bookings. */}
                {details.isOtaBooking !== true && !isGuestLinkPage && (
                  <>
                    <label
                      htmlFor="checkin-marketing-optin"
                      className="mt-2.5 flex items-start gap-2.5 min-h-[44px] py-1.5 cursor-pointer select-none"
                    >
                      <input
                        id="checkin-marketing-optin"
                        data-testid="checkin-marketing-optin"
                        type="checkbox"
                        checked={marketingWhatsAppOptIn}
                        onChange={(e) => setMarketingWhatsAppOptIn(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-border-subtle text-brand-primary focus:ring-2 focus:ring-brand-primary"
                      />
                      <span className="text-xs text-text-secondary leading-relaxed">
                        {t("guidebook.marketingOptInLabel")}
                      </span>
                    </label>

                    <label
                      htmlFor="checkin-direct-pass-optin"
                      className="mt-1 flex items-start gap-2.5 min-h-[44px] py-1.5 cursor-pointer select-none"
                    >
                      <input
                        id="checkin-direct-pass-optin"
                        data-testid="checkin-direct-pass-optin"
                        type="checkbox"
                        checked={directRebookConsent}
                        onChange={(e) => setDirectRebookConsent(e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 rounded border-border-subtle text-brand-primary focus:ring-2 focus:ring-brand-primary"
                      />
                      <span className="text-xs text-text-secondary leading-relaxed">
                        {t("yourBooking.directPassConsentLabel")}
                      </span>
                    </label>
                  </>
                )}

                {/* GUEST-179: 6-digit Indian PIN auto-fill for city & canonical state without blocking manual override */}
                <div className="mt-4">
                  <IndianPinAddressFields
                    pinCode={guestPinCode}
                    city={guestCity}
                    state={guestState}
                    onPinCodeChange={setGuestPinCode}
                    onCityChange={setGuestCity}
                    onStateChange={setGuestState}
                    idPrefix="checkin-address"
                    testIdPrefix="checkin-address"
                  />
                </div>
              </div>
            </div>

            {/* HTL-039: Room upgrade offers on signed check-in link */}
            {token && !upgradeDeclinedAll && (upgradeLoading || upgradeOffers.length > 0 || upgradeError) && (
              <section
                className="mb-5 rounded-xl border border-border-subtle bg-bg-page p-4"
                data-testid="checkin-upgrade-card"
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <h2 className="text-base font-semibold text-text-primary">{t("selfCheckIn.upgradeRoom")}</h2>
                  {upgradeOffers.length > 0 && (
                    <button
                      type="button"
                      onClick={() => void handleDeclineUpgrades()}
                      className="text-xs font-medium text-text-secondary underline"
                      data-testid="checkin-upgrade-decline"
                    >
                      {t("selfCheckIn.noThanksKeepRoom")}
                    </button>
                  )}
                </div>

                {upgradeLoading && upgradeOffers.length === 0 && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3" data-testid="checkin-upgrade-loading">
                    <div className="h-36 rounded-lg bg-bg-subtle animate-pulse" />
                    <div className="h-36 rounded-lg bg-bg-subtle animate-pulse" />
                  </div>
                )}

                {upgradeError && (
                  <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900" role="alert" data-testid="checkin-upgrade-error">
                    <p>{upgradeError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        const ref = (details.bookingRef || bookingRef || urlRef || "").trim();
                        if (ref && token) void loadUpgradeOffers(ref, token);
                      }}
                      className="mt-1.5 font-semibold underline"
                      data-testid="checkin-upgrade-refresh"
                    >
                      {t("selfCheckIn.seeWhatsFreeNow")}
                    </button>
                  </div>
                )}

                {upgradeOffers.length > 0 && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {upgradeOffers.map((offer) => (
                      <div
                        key={offer.offerId}
                        className="rounded-xl border border-border-subtle bg-bg-surface p-3 flex flex-col justify-between gap-3"
                        data-testid={`checkin-upgrade-option-${offer.offerId}`}
                      >
                        <div>
                          {offer.leadPhotoUrl && (
                            <img
                              src={offer.leadPhotoUrl}
                              alt={offer.targetListingName}
                              className="w-full h-32 object-cover rounded-lg mb-2.5"
                              loading="lazy"
                            />
                          )}
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-semibold text-text-primary">{offer.targetListingName}</h3>
                            {offer.roomsLeft != null && offer.roomsLeft <= 2 && (
                              <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                                {t("selfCheckIn.onlyCountLeft", { count: offer.roomsLeft })}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-text-secondary mt-1">
                            {[
                              `Sleeps ${offer.sleeps}`,
                              ...offer.highlights.slice(0, 3),
                            ].join(" · ")}
                          </p>
                          <p className="text-xs font-medium text-text-primary mt-2">
                            {offer.nights === 1
                              ? t("selfCheckIn.upgradePriceSingleNight", {
                                  total: `₹${offer.totalPrice.toLocaleString("en-IN")}`,
                                  nights: offer.nights,
                                  perNight: `₹${offer.pricePerNight.toLocaleString("en-IN")}`,
                                })
                              : t("selfCheckIn.upgradePriceMultiNight", {
                                  total: `₹${offer.totalPrice.toLocaleString("en-IN")}`,
                                  nights: offer.nights,
                                  perNight: `₹${offer.pricePerNight.toLocaleString("en-IN")}`,
                                })}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={upgradeAcceptingId === offer.offerId}
                          onClick={() => void handleAcceptUpgrade(offer)}
                          style={{ minHeight: 48 }}
                          className="w-full rounded-xl bg-brand-primary px-4 py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                          data-testid={`checkin-upgrade-accept-${offer.offerId}`}
                        >
                          {upgradeAcceptingId === offer.offerId
                            ? "Holding your upgrade…"
                            : `Upgrade for ₹${offer.totalPrice.toLocaleString("en-IN")}`}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* TASK-102915: split-stay legs in date order. Rendered only when the
                API returns more than one leg; single-room bookings (no `stays`)
                keep the exact view above. The door code shown is tonight's room
                only — future legs never carry a code. */}
            {details.stays && details.stays.length > 1 && (
              <div className="mb-5 rounded-xl bg-bg-page border border-border-subtle p-4 text-sm">
                <h2 className="font-semibold text-text-primary mb-1">{t("selfCheckIn.yourRooms")}</h2>
                <p className="text-text-secondary text-xs mb-3">
                  {t("selfCheckIn.moveRoomsDoorCodeNote")}
                </p>
                <ul data-testid="self-checkin-stay-legs" className="space-y-2">
                  {[...details.stays]
                    .sort((a, b) => {
                      const ta = Date.parse(a.startDate);
                      const tb = Date.parse(b.startDate);
                      if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
                      return ta - tb;
                    })
                    .map((leg, i) => (
                      <li
                        key={`${leg.roomName}-${leg.startDate}-${i}`}
                        data-testid="self-checkin-stay-leg"
                        className="flex items-center justify-between gap-3 rounded-lg border border-border-subtle bg-bg-surface px-3 py-2"
                      >
                        <span className="font-medium text-text-primary">
                          {leg.roomName} · {leg.startDate} → {leg.endDate}
                        </span>
                        {leg.isCurrentLeg && (
                          <span className="shrink-0 rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800">
                            {t("selfCheckIn.tonight")}
                          </span>
                        )}
                      </li>
                    ))}
                </ul>
              </div>
            )}

            {details.checkinInstructions && (
              <div className="mb-5 rounded-xl bg-bg-page border border-border-subtle p-4 text-sm text-text-secondary whitespace-pre-line">
                <p className="font-semibold text-text-primary mb-1">{t("selfCheckIn.accessInstructions")}</p>
                {details.checkinInstructions}
              </div>
            )}

            {/* TASK-4514: Collect arrival time and guest count in canonical flow */}
            <div className="mb-5 pt-4 border-t border-border-subtle">
              <h3 className="text-sm font-semibold text-text-primary mb-3">{t("selfCheckIn.arrivalDetails")}</h3>
              <label htmlFor="checkin-arrival-time" className="block text-sm font-medium text-text-primary mb-1">
                {t("sweep.estimatedArrivalTimeOptional")}
              </label>
              <input
                id="checkin-arrival-time"
                type="time"
                value={arrivalTime}
                onChange={(e) => setArrivalTime(e.target.value)}
                className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-brand-primary"
              />

              {details.lateArrival && (
                <LateArrivalPanel info={details.lateArrival} arrivalTime={arrivalTime} bookingRef={bookingRef.trim()} lastName={lastName.trim()} token={token} />
              )}

              <label htmlFor="checkin-guest-count" className="block text-sm font-medium text-text-primary mb-1">
                {`${t("selfCheckIn.numberOfGuests")} *`}
              </label>
              <input
                id="checkin-guest-count"
                type="number"
                min="1"
                required
                aria-required="true"
                value={guestCount}
                onChange={(e) => {
                  setGuestCount(e.target.value);
                  if (error) setError("");
                }}
                placeholder={t('sweep.egGuestCountTwo')}
                className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm mb-5 focus:outline-none focus:ring-2 focus:ring-brand-primary"
              />
            </div>

            {error && (
              <p role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 mb-4">{error}</p>
            )}

            {/* Proposal P32: on phones the bar holds the DPDP notice and Continue, stuck to the bottom. */}
            <PhoneStickyAction>
              <DpdpFiduciaryNotice
                hostName={details.hostFiduciaryName || details.propertyBrandName || details.listingName}
                includesIdRetention={true}
                testId="checkin-dpdp-notice"
                className="mb-4"
              />
              <button
                onClick={handleContinueFromSummary}
                className="w-full rounded-xl bg-brand-primary py-3 text-sm font-semibold text-white transition hover:opacity-90"
              >
                {t("selfCheckIn.continueLabel")} →
              </button>
            </PhoneStickyAction>
          </div>
        )}

        {/* ── Step: ID ───────────────────────────────────────────── */}
        {step === "id-upload" && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 max-sm:pb-[60px] shadow-level1">
            {details && (
              <CheckinVerificationBanner
                bookingRef={details.bookingRef || bookingRef}
                bookingToken={token}
                verificationDepth={details.verificationDepth}
                requiresSelfie={details.requiresSelfie}
                skipIdForVerifiedRepeatGuest={details.skipIdForVerifiedRepeatGuest}
                currentStepIndex={2}
                totalSteps={4}
                selfieAttached={Boolean(selfieFile)}
                onSelfieSelected={setSelfieFile}
                trackStart={false}
              />
            )}
            <ArrivalDetailsEditor
              value={{ arrivalTime, guestCount, contactPhone, contactEmail }}
              currentGuestCount={guests.length}
              phoneRequired={details?.guestHasDeliverablePhone === false}
              validatePhone={isPlausibleGuestPhone}
              validateEmail={isPlausibleGuestEmail}
              onApply={applyArrivalCorrection}
            />
            <h2 className="text-xl font-bold text-text-primary mb-1">{t("selfCheckIn.govtIdVerificationHeading")}</h2>
            <p className="text-text-secondary text-sm mb-5">
              {guests.length === 1
                ? t("selfCheckIn.provideVerifyIdSingle", { count: guests.length })
                : t("selfCheckIn.provideVerifyIdPlural", { count: guests.length })}
              <span className="block mt-1 text-text-muted">{t("selfCheckIn.idsVerifyMethodHint")}</span>
            </p>

            {/* GUEST-099: 1-tap reuse of previously verified ID for signed-in returning guests */}
            {savedVerifiedId && (
              <div
                className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                data-testid="self-checkin-verified-id-reuse-card"
              >
                <div className="text-sm text-emerald-950">
                  <div className="font-semibold">
                    {reusedVerifiedId
                      ? `Reusing verified ${savedVerifiedId.govtIdType} ending in ${savedVerifiedId.maskedLast4}`
                      : `Verified ${savedVerifiedId.govtIdType} ending in ${savedVerifiedId.maskedLast4} on file`}
                  </div>
                  <p className="text-xs text-emerald-800 mt-0.5">
                    {reusedVerifiedId
                      ? "Your verified ID proof is attached. You can still upload a fresh ID below if needed."
                      : "Skip re-uploading photos by reusing your verified check-in ID from a previous stay."}
                  </p>
                </div>
                {!reusedVerifiedId ? (
                  <button
                    type="button"
                    onClick={handleReuseVerifiedId}
                    data-testid="reuse-verified-id-btn"
                    className="shrink-0 min-h-[44px] rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold px-4 py-2 transition-colors"
                  >
                    {t("selfCheckIn.reuseVerifiedIdBtn", { idType: savedVerifiedId.govtIdType, last4: savedVerifiedId.maskedLast4 })}
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setReusedVerifiedId(false);
                      updateGuest(0, { isVerified: false, maskedNumber: undefined, govtIdNumber: "" });
                    }}
                    data-testid="switch-to-fresh-id-btn"
                    className="shrink-0 min-h-[44px] rounded-lg border border-emerald-300 bg-white text-emerald-900 text-xs font-semibold px-3 py-2 hover:bg-emerald-50 transition-colors"
                  >
                    {t("selfCheckIn.uploadFreshIdInstead")}
                  </button>
                )}
              </div>
            )}

            <label htmlFor="checkin-nationality" className="block text-sm font-medium text-text-primary mb-1">
              {t("checkout.nationality")}
            </label>
            <select
              id="checkin-nationality"
              className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-brand-primary bg-white"
              value={nationality}
              onChange={(e) => {
                const next = e.target.value;
                setNationality(next);
                if (next && next !== "India" && !govtIdType) {
                  setGovtIdType("Passport");
                  updateGuest(0, { govtIdType: "Passport" });
                }
              }}
            >
              <option value="">{t("selfCheckIn.selectNationality")}</option>
              {ISO_NATIONALITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            {isForeignGuest && (
              <div className="mb-5 rounded-xl border border-border-subtle bg-bg-page p-4" data-testid="checkin-foreign-guest-fields">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <p className="text-sm font-semibold text-text-primary">
                    {t("selfCheckIn.frroFormCDetailsTitle")}
                  </p>
                  {passportNumber.trim() &&
                  visaNumber.trim() &&
                  visaType.trim() &&
                  visaExpiryDate.trim() &&
                  dateOfBirth.trim() &&
                  !isVisaExpiredForStay &&
                  !isPassportExpiredForStay ? (
                    <span
                      data-testid="checkin-form-c-badge"
                      className="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-800"
                    >
                      ✓ {t("selfCheckIn.formCReady")}
                    </span>
                  ) : (
                    <span
                      data-testid="checkin-form-c-badge"
                      className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800"
                    >
                      {t("selfCheckIn.formCDetailsRequired")}
                    </span>
                  )}
                </div>

                <label htmlFor="checkin-passport" className="block text-sm font-medium text-text-primary mb-1">
                  {t("selfCheckIn.passportNumber")}
                </label>
                <input
                  id="checkin-passport"
                  type="text"
                  className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-brand-primary bg-white"
                  placeholder={t("selfCheckIn.enterPassportNumberPlaceholder")}
                  value={passportNumber}
                  onChange={(e) => setPassportNumber(e.target.value)}
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                  <div>
                    <label htmlFor="checkin-passport-expiry" className="block text-sm font-medium text-text-primary mb-1">
                      {t("selfCheckIn.passportExpiryDate")}
                    </label>
                    <input
                      id="checkin-passport-expiry"
                      type="date"
                      className={`w-full rounded-lg border ${passportExpiryError ? "border-red-500" : "border-border-subtle"} px-4 py-2.5 text-sm focus:outline-none focus:ring-2 ${passportExpiryError ? "focus:ring-red-500" : "focus:ring-brand-primary"} bg-white`}
                      value={passportExpiryDate}
                      onChange={(e) => setPassportExpiryDate(e.target.value)}
                    />
                    {passportExpiryError && (
                      <p
                        data-testid="checkin-passport-expiry-error"
                        role="alert"
                        className="mt-1 text-xs text-red-600 font-medium"
                      >
                        {passportExpiryError}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="checkin-dob" className="block text-sm font-medium text-text-primary mb-1">
                      {t("selfCheckIn.dateOfBirth")}
                    </label>
                    <input
                      id="checkin-dob"
                      type="date"
                      className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary bg-white"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                  <div>
                    <label htmlFor="checkin-visa-number" className="block text-sm font-medium text-text-primary mb-1">
                      {t("selfCheckIn.visaNumber")}
                    </label>
                    <input
                      id="checkin-visa-number"
                      type="text"
                      className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary bg-white"
                      placeholder={t("selfCheckIn.enterVisaNumberPlaceholder")}
                      value={visaNumber}
                      onChange={(e) => setVisaNumber(e.target.value)}
                    />
                  </div>
                  <div>
                    <label htmlFor="checkin-visa-type" className="block text-sm font-medium text-text-primary mb-1">
                      {t("selfCheckIn.visaType")}
                    </label>
                    <select
                      id="checkin-visa-type"
                      className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary bg-white"
                      value={visaType}
                      onChange={(e) => setVisaType(e.target.value)}
                    >
                      <option value="">{t("selfCheckIn.selectVisaType")}</option>
                      <option value="Tourist">{t("selfCheckIn.visaTourist")}</option>
                      <option value="e-Visa">e-Visa</option>
                      <option value="Business">{t("selfCheckIn.visaBusiness")}</option>
                      <option value="Employment">{t("selfCheckIn.visaEmployment")}</option>
                      <option value="Student">{t("selfCheckIn.visaStudent")}</option>
                      <option value="Medical">{t("selfCheckIn.visaMedical")}</option>
                      <option value="OCI">OCI</option>
                      <option value="Other">{t("selfCheckIn.visaOther")}</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="checkin-visa-expiry" className="block text-sm font-medium text-text-primary mb-1">
                      {t("selfCheckIn.visaExpiryDate")}
                    </label>
                    <input
                      id="checkin-visa-expiry"
                      type="date"
                      className={`w-full rounded-lg border ${visaExpiryError ? "border-red-500" : "border-border-subtle"} px-4 py-2.5 text-sm focus:outline-none focus:ring-2 ${visaExpiryError ? "focus:ring-red-500" : "focus:ring-brand-primary"} bg-white`}
                      value={visaExpiryDate}
                      onChange={(e) => setVisaExpiryDate(e.target.value)}
                    />
                    {visaExpiryError && (
                      <p
                        data-testid="checkin-visa-expiry-error"
                        role="alert"
                        className="mt-1 text-xs text-red-600 font-medium"
                      >
                        {visaExpiryError}
                      </p>
                    )}
                  </div>
                  <div>
                    <label htmlFor="checkin-oci-number" className="block text-sm font-medium text-text-primary mb-1">
                      {t("selfCheckIn.ociCardNumberOptional")}
                    </label>
                    <input
                      id="checkin-oci-number"
                      type="text"
                      className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary bg-white"
                      placeholder={t("selfCheckIn.ifApplicablePlaceholder")}
                      value={ociCardNumber}
                      onChange={(e) => setOciCardNumber(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Guest ID Cards */}
            <div className="space-y-6 mb-6">
              {guests.map((g, idx) => {
                const isFirst = idx === 0;
                const guestLabel = isFirst ? t("r5.selfCheckIn.guestPrimary") : t("r5.selfCheckIn.guestN", { n: idx + 1 });
                const idTypeInputId = isFirst ? "checkin-id-type" : `checkin-id-type-${idx}`;
                const idNumberInputId = isFirst ? "checkin-id-number" : `checkin-id-number-${idx}`;
                const idPhotoInputId = isFirst ? "checkin-id-photo" : `checkin-id-photo-${idx}`;
                const idPhotoHelpId = isFirst ? "checkin-id-photo-help" : `checkin-id-photo-help-${idx}`;

                return (
                  <div
                    key={idx}
                    className="rounded-xl border border-border-subtle bg-bg-page p-5"
                    data-testid={`guest-card-${idx}`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-4 pb-3 border-b border-border-subtle">
                      <h3 className="text-base font-semibold text-text-primary flex items-center gap-2">
                        <span>👤 {guestLabel}</span>
                      </h3>
                      <div className="flex flex-wrap gap-1.5" data-testid={`guest-status-badges-${idx}`}>
                        {/* Tier 1: Document Extraction Status */}
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          g.documentExtractionStatus === "Extracted"
                            ? "bg-emerald-100 text-emerald-800"
                            : g.documentExtractionStatus === "Partial"
                              ? "bg-amber-100 text-amber-800"
                              : g.documentExtractionStatus === "Failed"
                                ? "bg-red-100 text-red-800"
                                : "bg-neutral-100 text-neutral-700"
                        }`}>
                          OCR: {isPhone && (g.documentExtractionStatus ?? "NotScanned") === "NotScanned" ? t("selfCheckIn.documentNotScanned") : g.documentExtractionStatus ?? "NotScanned"}
                        </span>
                        {/* Tier 2: Identity Verification Status */}
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          g.identityVerificationStatus === "DigiLockerVerified" || g.identityVerificationStatus === "GovtEkycVerified"
                            ? "bg-green-100 text-green-800"
                            : g.identityVerificationStatus === "VerificationFailed"
                              ? "bg-red-100 text-red-800"
                              : g.identityVerificationStatus === "OAuthOnly"
                                ? "bg-amber-100 text-amber-800"
                                : "bg-slate-100 text-slate-700"
                        }`}>
                          ID: {
                            g.identityVerificationStatus === "DigiLockerVerified"
                              ? "DigiLocker Verified"
                              : g.identityVerificationStatus === "GovtEkycVerified"
                                ? "Govt e-KYC Verified"
                                : g.identityVerificationStatus === "OAuthOnly"
                                  ? "OAuth Only"
                                  : g.identityVerificationStatus === "VerificationFailed"
                                    ? "Verification Failed"
                                    : "Unverified"
                          }
                        </span>
                        {/* Tier 3: Staff Approval Status */}
                        <span className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          g.staffApprovalStatus === "Approved"
                            ? "bg-green-100 text-green-800"
                            : g.staffApprovalStatus === "Rejected" || g.staffApprovalStatus === "ReuploadRequested"
                              ? "bg-red-100 text-red-800"
                              : "bg-amber-100 text-amber-800"
                        }`}>
                          Review: {g.staffApprovalStatus ?? "Pending"}
                        </span>
                      </div>
                    </div>

                    {/* Scan ID with Camera (OCR Auto-Fill) */}
                    <div className="mb-4">
                      <button
                        type="button"
                        onClick={() => setScannerGuestIndex(idx)}
                        data-testid={`scan-id-button-${idx}`}
                        className="w-full min-h-[44px] rounded-xl border border-brand-primary/30 bg-brand-primary/5 px-4 py-2.5 text-sm font-semibold text-brand-primary hover:bg-brand-primary/10 transition flex items-center justify-center gap-2"
                      >
                        <span>📷</span>
                        <span>{t("selfCheckIn.scanIdWithCamera")}</span>
                      </button>
                      <p className="mt-1 text-[11px] text-text-muted text-center">
                        {t("selfCheckIn.guidedFrameHint")}
                      </p>
                    </div>

                    {/* Extracted Info Preview & Confirmation */}
                    {g.extractedFields && (
                      <div
                        className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs space-y-2"
                        data-testid={`ocr-review-summary-${idx}`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-emerald-900">
                            {t("selfCheckIn.extractedIdDetailsReview")}
                          </span>
                          {g.extractedFields.maskedIdNumber && (
                            <span className="font-mono text-emerald-800 bg-white px-2 py-0.5 rounded border border-emerald-200">
                              {g.extractedFields.maskedIdNumber}
                            </span>
                          )}
                        </div>
                        {g.extractedFields.warnings && g.extractedFields.warnings.length > 0 && (
                          <ul className="text-amber-800 list-disc pl-4 space-y-0.5">
                            {g.extractedFields.warnings.map((w, wi) => (
                              <li key={wi}>{w}</li>
                            ))}
                          </ul>
                        )}
                        <label className="flex items-center gap-2 cursor-pointer text-emerald-950 font-medium pt-1">
                          <input
                            type="checkbox"
                            checked={g.ocrConfirmed !== false}
                            onChange={(e) => updateGuest(idx, { ocrConfirmed: e.target.checked })}
                            className="h-4 w-4 accent-brand-primary"
                          />
                          <span>{t("selfCheckIn.confirmExtractedDetailsMatch")}</span>
                        </label>
                      </div>
                    )}

                    {/* Guest Name */}
                    <label htmlFor={`checkin-guest-name-${idx}`} className="block text-sm font-medium text-text-primary mb-1">
                      {isFirst ? "Full name (as on ID) *" : `Full name (Guest ${idx + 1}) *`}
                    </label>
                    <input
                      id={`checkin-guest-name-${idx}`}
                      type="text"
                      required
                      value={g.name}
                      onChange={(e) => updateGuest(idx, { name: e.target.value })}
                      placeholder={t("selfCheckIn.enterGuestFullNamePlaceholder")}
                      className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-brand-primary bg-white"
                    />

                    {/* ID Type */}
                    <label htmlFor={idTypeInputId} className="block text-sm font-medium text-text-primary mb-1">
                      {isFirst ? "ID type" : `ID type (${guestLabel})`}
                    </label>
                    <select
                      id={idTypeInputId}
                      className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm mb-4 focus:outline-none focus:ring-2 focus:ring-brand-primary bg-white"
                      value={g.govtIdType}
                      onChange={(e) => {
                        const next = e.target.value;
                        updateGuest(idx, {
                          govtIdType: next,
                          isVerified: false,
                          verificationMethod: undefined,
                          identityVerificationStatus: "Unverified",
                          maskedNumber: undefined,
                          otpSent: false,
                          activeVerifyTab: next === "Aadhaar" ? "digilocker" : "otp",
                        });
                      }}
                    >
                      <option value="">{t("selfCheckIn.selectIdType")}</option>
                      <option value="Aadhaar">{t("selfCheckIn.idTypeAadhaar")}</option>
                      <option value="Passport">{t("selfCheckIn.idTypePassport")}</option>
                      <option value="DrivingLicence">{t("selfCheckIn.idTypeDrivingLicence")}</option>
                      <option value="PAN">PAN</option>
                      <option value="Voter ID">{t("selfCheckIn.idTypeVoterId")}</option>
                    </select>

                    {/* ID Number */}
                    <label htmlFor={idNumberInputId} className="block text-sm font-medium text-text-primary mb-1">
                      {isFirst ? "ID number" : `ID number (${guestLabel})`}
                    </label>
                    <input
                      id={idNumberInputId}
                      type="text"
                      className="w-full rounded-lg border border-border-subtle px-4 py-2.5 text-sm mb-1 focus:outline-none focus:ring-2 focus:ring-brand-primary bg-white"
                      placeholder={
                        g.govtIdType === "Aadhaar"
                          ? t('sweep.digitsOrMaskedXxxxXxxx')
                          : g.govtIdType === "Passport"
                            ? t('sweep.eGA')
                            : g.govtIdType === "PAN"
                              ? t('sweep.eGAbcdeF')
                              : t('sweep.enterIdNumber')
                      }
                      value={g.govtIdNumber}
                      onChange={(e) => updateGuest(idx, { govtIdNumber: e.target.value })}
                    />
                    <p className="text-[11px] text-text-muted mb-4">
                      {g.govtIdType === "Aadhaar"
                        ? "12-digit Aadhaar (stored masked as XXXX-XXXX-1234)."
                        : g.govtIdType === "Passport"
                          ? "Passport number (stored masked for privacy)."
                          : "Only the last 4 characters are retained for verification."}
                    </p>

                    {/* Verification Panel */}
                    {g.isVerified ? (
                      <div className="rounded-xl border border-green-200 bg-green-50 p-4 mb-4 flex items-center justify-between">
                        <div className="flex items-center gap-2 text-green-800 text-sm font-medium">
                          <span className="text-lg">✓</span>
                          <span>
                            {t("selfCheckIn.idVerifiedVia", {
                              idType: g.govtIdType || "ID",
                              method: g.verificationMethod ?? "",
                            })}
                            {g.maskedNumber ? ` (${g.maskedNumber})` : ""}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateGuest(idx, {
                              isVerified: false,
                              verificationMethod: undefined,
                              maskedNumber: undefined,
                              otpSent: false,
                            })
                          }
                          className="text-xs text-green-700 underline hover:text-green-900"
                        >
                          {t("selfCheckIn.changeReverify")}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4 mb-4">
                        {/* Digital Verification (DigiLocker & Phone OTP) */}
                        <div
                          className="rounded-xl border border-border-subtle bg-bg-surface p-4 shadow-sm"
                          data-testid={isFirst ? "aadhaar-vc-panel" : undefined}
                        >
                          <p className="text-sm font-semibold text-text-primary mb-1">
                            {t("selfCheckIn.digitalIdVerification")}
                          </p>
                          <p className="text-xs text-text-muted mb-3">
                            {t("selfCheckIn.digitalIdVerificationHint")}
                          </p>

                          {/* Mode toggle */}
                          <div className="flex gap-2 mb-3">
                            <button
                              type="button"
                              onClick={() => updateGuest(idx, { activeVerifyTab: "digilocker" })}
                              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition ${
                                (g.activeVerifyTab ?? "digilocker") === "digilocker"
                                  ? "bg-brand-primary text-white"
                                  : "bg-bg-page text-text-secondary border border-border-subtle hover:text-text-primary"
                              }`}
                            >
                              🏛 {t("selfCheckIn.digiLocker")}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                updateGuest(idx, { activeVerifyTab: "otp" });
                                if (g.phoneNumber && g.phoneNumber.trim().replace(/\D/g, "").length >= 10 && !g.otpSent) {
                                  handleSendOtp(idx);
                                }
                              }}
                              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition flex items-center gap-1.5 ${
                                g.activeVerifyTab === "otp"
                                  ? "bg-brand-primary text-white"
                                  : "bg-bg-page text-text-secondary border border-border-subtle hover:text-text-primary"
                              }`}
                            >
                              <span>📱 {t("selfCheckIn.phoneOtp")}</span>
                              <span className="text-[10px] font-normal opacity-90">{t("selfCheckIn.recommendedParen")}</span>
                            </button>
                          </div>

                          {(g.activeVerifyTab ?? "digilocker") === "digilocker" && (
                            <div>
                              <button
                                type="button"
                                disabled={g.digilockerBusy}
                                onClick={() => handleVerifyDigiLocker(idx)}
                                data-testid={isFirst ? "aadhaar-vc-scan-button" : undefined}
                                className="w-full min-h-[44px] rounded-lg bg-brand-primary py-2.5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-60 mb-2"
                              >
                                {g.digilockerBusy ? "Connecting to DigiLocker…" : "Verify with DigiLocker"}
                              </button>
                              {g.digilockerError && (
                                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mb-2" role="alert">
                                  {g.digilockerError}
                                </p>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const el = document.getElementById(idPhotoInputId) as HTMLInputElement | null;
                                  el?.click();
                                }}
                                data-testid={isFirst ? "aadhaar-photo-fallback-link" : undefined}
                                className="max-sm:min-h-[44px] text-xs text-text-muted underline block text-center mx-auto py-1"
                              >
                                {t("selfCheckIn.cantScanUploadAadhaar")}
                              </button>
                            </div>
                          )}

                          {g.activeVerifyTab === "otp" && (
                            <div>
                              {!g.otpSent ? (
                                <div className="space-y-2">
                                  <label
                                    htmlFor={`checkin-phone-${idx}`}
                                    className="block text-xs font-medium text-text-primary mb-1"
                                  >
                                    {t("selfCheckIn.phoneConnectedToId")}
                                  </label>
                                  <p className="text-xs text-text-muted mb-2">
                                    {t("selfCheckIn.clickSendOtpHint")}
                                  </p>
                                  <div className="flex gap-2">
                                    <input
                                      id={`checkin-phone-${idx}`}
                                      type="tel"
                                      placeholder={t('sweep.egTenDigitPhone')}
                                      value={g.phoneNumber}
                                      onChange={(e) => updateGuest(idx, { phoneNumber: e.target.value })}
                                      className="flex-1 rounded-lg border border-border-subtle px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-primary bg-white"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSendOtp(idx)}
                                      className="rounded-lg bg-brand-primary px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 whitespace-nowrap"
                                    >
                                      {t("guestLogin.sendOtp")}
                                    </button>
                                  </div>
                                  {g.otpError && (
                                    <p className="text-xs text-red-600">{g.otpError}</p>
                                  )}
                                </div>
                              ) : (
                                <div className="space-y-3">
                                  <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5">
                                    <p className="text-xs text-emerald-800 font-medium">
                                      ✓ {t("selfCheckIn.otpSentTo", { phone: g.phoneNumber })}
                                    </p>
                                  </div>
                                  <div>
                                    <div className="flex items-center justify-between mb-1">
                                      <label
                                        htmlFor={`checkin-otp-${idx}`}
                                        className="block text-xs font-medium text-text-primary"
                                      >
                                        {t("selfCheckIn.enterOrPasteOtp")}
                                      </label>
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          try {
                                            const clip = await navigator.clipboard.readText();
                                            const digits = clip.replace(/\D/g, "").slice(0, 6);
                                            if (digits) {
                                              updateGuest(idx, { enteredOtp: digits, otpError: "" });
                                            }
                                          } catch {
                                            // Clipboard read permission error ignored
                                          }
                                        }}
                                        className="text-xs text-brand-primary hover:underline"
                                      >
                                        📋 {t("selfCheckIn.pasteOtp")}
                                      </button>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                      <input
                                        id={`checkin-otp-${idx}`}
                                        type="text"
                                        inputMode="numeric"
                                        autoComplete="one-time-code"
                                        maxLength={6}
                                        placeholder="123456"
                                        value={g.enteredOtp ?? ""}
                                        onChange={(e) => updateGuest(idx, { enteredOtp: e.target.value })}
                                        onPaste={(e) => handlePasteOtp(idx, e)}
                                        className="min-w-[140px] flex-1 min-h-[44px] rounded-lg border border-border-subtle px-3 py-2 text-base tracking-widest text-center font-mono focus:outline-none focus:ring-2 focus:ring-brand-primary bg-white"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => handleVerifyOtp(idx)}
                                        className="min-h-[44px] rounded-lg bg-brand-primary px-4 py-2 text-xs font-semibold text-white transition hover:opacity-90 whitespace-nowrap"
                                      >
                                        {t("selfCheckIn.verifyOtp")}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleSendOtp(idx)}
                                        className="min-h-[44px] rounded-lg border border-border-subtle px-3 py-2 text-xs font-medium text-text-secondary hover:text-text-primary"
                                      >
                                        {t("selfCheckIn.resend")}
                                      </button>
                                    </div>
                                    {g.otpError && (
                                      <p className="text-xs text-red-600 mt-1">{g.otpError}</p>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* ID Document Photo / Fallback Upload */}
                        <div>
                          <label htmlFor={idPhotoInputId} className="block text-sm font-medium text-text-primary mb-1">
                            {isFirst
                              ? (g.govtIdType === "Aadhaar" ? t("r5.selfCheckIn.aadhaarPhotoFallback") : t("r5.selfCheckIn.idPhotoOptional"))
                              : t("r5.selfCheckIn.idPhotoFor", { guestLabel })}
                          </label>
                          <p id={idPhotoHelpId} className="text-xs text-text-muted mb-3">
                            {t("selfCheckIn.idFileFormatsHint")}
                          </p>

                          {/* Upload Progress Bar & Retry */}
                          {g.uploading && (
                            <div className="mb-3 space-y-1" data-testid={`id-upload-progress-${idx}`}>
                              <div className="flex justify-between text-xs text-text-secondary">
                                <span>{t("selfCheckIn.uploadingIdDocument")}</span>
                                <span>{g.uploadProgress ?? 50}%</span>
                              </div>
                              <div
                                role="progressbar"
                                aria-valuenow={g.uploadProgress ?? 50}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                className="h-2 w-full rounded-full bg-neutral-200 overflow-hidden"
                              >
                                <div
                                  className="h-full bg-brand-primary transition-all duration-300"
                                  style={{ width: `${g.uploadProgress ?? 50}%` }}
                                />
                              </div>
                            </div>
                          )}

                          {g.uploadError && (
                            <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 flex items-center justify-between gap-2" role="alert">
                              <span>{g.uploadError}</span>
                              {g.idFile && (
                                <button
                                  type="button"
                                  onClick={() => void uploadGuestDocumentImmediate(idx, g.idFile!, "front")}
                                  className="font-semibold underline whitespace-nowrap"
                                >
                                  {t("confirmation.retry")}
                                </button>
                              )}
                            </div>
                          )}

                          {g.idFilePreview ? (
                            <div className="rounded-lg border border-border-subtle p-4 bg-white text-center">
                              <img src={g.idFilePreview} alt="ID preview" data-testid="id-preview-thumbnail" className="max-h-48 mx-auto rounded-lg object-contain mb-3" />
                              <p className="text-xs text-text-primary font-medium mb-3">{g.idFile?.name}</p>
                              <div className="flex flex-wrap justify-center gap-2">
                                <label className="cursor-pointer min-h-[44px] inline-flex items-center rounded-lg bg-bg-muted px-4 py-2 text-sm font-medium text-text-primary hover:bg-bg-surface border border-border-subtle transition">
                                  📸 {t("selfCheckIn.retakePhoto")}
                                  <input id={idPhotoInputId} type="file" accept="image/*" capture="environment" onChange={(e) => handleGuestFileSelect(idx, e)} className="hidden" />
                                </label>
                                <label className="cursor-pointer min-h-[44px] inline-flex items-center rounded-lg bg-bg-muted px-4 py-2 text-sm font-medium text-text-primary hover:bg-bg-surface border border-border-subtle transition">
                                  📁 {t("selfCheckIn.chooseFile")}
                                  <input type="file" accept="image/*,.pdf" onChange={(e) => handleGuestFileSelect(idx, e)} className="hidden" />
                                </label>
                              </div>
                            </div>
                          ) : g.idFile ? (
                            <div className="rounded-lg border border-border-subtle p-4 bg-white text-center">
                              <p className="text-sm text-text-primary font-medium mb-3">📄 {g.idFile.name}</p>
                              <label className="cursor-pointer min-h-[44px] inline-flex items-center rounded-lg bg-bg-muted px-4 py-2 text-sm font-medium text-text-primary hover:bg-bg-surface border border-border-subtle transition">
                                {t("selfCheckIn.replaceFile")}
                                <input id={idPhotoInputId} type="file" accept="image/*,.pdf" onChange={(e) => handleGuestFileSelect(idx, e)} className="hidden" />
                              </label>
                            </div>
                          ) : (
                            <div className="flex flex-col sm:flex-row gap-3">
                              <label className="flex-1 min-h-[44px] rounded-xl border-2 border-dashed border-border-subtle p-4 text-center cursor-pointer hover:border-brand-primary transition bg-white flex flex-col items-center justify-center gap-2">
                                <span className="text-2xl">📸</span>
                                <span className="text-sm font-medium text-text-primary">{t("selfCheckIn.takePhoto")}</span>
                                <input
                                  id={idPhotoInputId}
                                  type="file"
                                  accept="image/*"
                                  capture="environment"
                                  onChange={(e) => handleGuestFileSelect(idx, e)}
                                  className="hidden"
                                  aria-label={isFirst
                                    ? (g.govtIdType === "Aadhaar" ? t("r5.selfCheckIn.aadhaarPhotoFallback") : t("r5.selfCheckIn.idPhotoOptional"))
                                    : t("r5.selfCheckIn.idPhotoFor", { guestLabel })}
                                  aria-describedby={idPhotoHelpId}
                                />
                              </label>
                              <label className="flex-1 min-h-[44px] rounded-xl border-2 border-dashed border-border-subtle p-4 text-center cursor-pointer hover:border-brand-primary transition bg-white flex flex-col items-center justify-center gap-2">
                                <span className="text-2xl">📁</span>
                                <span className="text-sm font-medium text-text-primary">{t("selfCheckIn.uploadFile")}</span>
                                <input
                                  type="file"
                                  accept="image/*,.pdf"
                                  onChange={(e) => handleGuestFileSelect(idx, e)}
                                  className="hidden"
                                  aria-label={t("r5.selfCheckIn.uploadFileFor", { guestLabel })}
                                  aria-describedby={idPhotoHelpId}
                                />
                              </label>
                            </div>
                          )}

                          {/* Optional Back-Side Upload for two-sided IDs */}
                          {(g.govtIdType === "Aadhaar" || g.govtIdType === "DrivingLicence" || g.govtIdType === "Voter ID") && (
                            <div className="mt-3 pt-3 border-t border-border-subtle/60">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-medium text-text-secondary">
                                  {t("selfCheckIn.backSideOptional", { idType: g.govtIdType })}
                                </span>
                                <label className="cursor-pointer rounded-lg border border-border-subtle bg-white px-3 py-1.5 text-xs font-medium text-text-primary hover:border-brand-primary transition">
                                  {g.backIdFile ? t("selfCheckIn.replaceBack") : t("selfCheckIn.uploadBack")}
                                  <input
                                    type="file"
                                    accept="image/*,.pdf"
                                    onChange={(e) => handleGuestFileSelect(idx, e, "back")}
                                    className="hidden"
                                  />
                                </label>
                              </div>
                              {g.backIdFilePreview && (
                                <img
                                  src={g.backIdFilePreview}
                                  alt={t("r5.selfCheckIn.idBackPreview")}
                                  className="mt-2 max-h-28 rounded border border-border-subtle object-contain"
                                />
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {error && (
              <p id="checkin-id-error" data-testid="checkin-id-error" role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 mb-4">{error}</p>
            )}

            {!isPhone && idCollectedElsewhereBox}

            <div className="flex gap-3">
              <button
                onClick={() => setStep("house-rules")}
                className="flex-1 rounded-xl border border-border-subtle py-3 text-sm font-medium text-text-secondary hover:border-brand-primary transition"
              >
                {t("selfCheckIn.skip")}
              </button>
              <PhoneStickyAction>
                {isPhone && idCollectedElsewhereBox}
                <button
                  onClick={handleContinueFromIdUpload}
                  className="flex-1 max-sm:w-full rounded-xl bg-brand-primary py-3 text-sm font-semibold text-white transition hover:opacity-90"
                >
                  {t("selfCheckIn.continueLabel")} →
                </button>
              </PhoneStickyAction>
            </div>
          </div>
        )}

        {/* ── Step: House Rules ──────────────────────────────────── */}
        {step === "house-rules" && details && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-level1">
            <h2 className="text-xl font-bold text-text-primary mb-1">{t("listingDetail.houseRules")}</h2>
            <p className="text-text-secondary text-sm mb-4">{t("selfCheckIn.pleaseReadHouseRules")}</p>

            {details.houseRulesText ? (
              <div className="rounded-xl bg-bg-page border border-border-subtle p-4 text-sm text-text-secondary whitespace-pre-line max-h-48 overflow-y-auto mb-5">
                {details.houseRulesText}
              </div>
            ) : (
              <p className="text-sm text-text-muted italic mb-5">{t("selfCheckIn.noSpecificRulesFromHost")}</p>
            )}

            {!consentInBar && rulesConsent}

            {customQuestions.length > 0 && (
              <div className="mb-5">
                <CustomCheckInQuestions
                  questions={customQuestions}
                  answers={customAnswers}
                  onChange={(qId, value) => setCustomAnswers((prev) => ({ ...prev, [qId]: value }))}
                />
              </div>
            )}

            {details.bookingId && token ? (
              <BnbCustomQuestionsSection bookingId={details.bookingId} token={token} />
            ) : null}

            {error && (
              <p role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 mb-4">{error}</p>
            )}

            <PhoneStickyAction>
              {consentInBar && rulesConsent}
              <button
                onClick={() => void proceedFromHouseRules()}
                disabled={busy || (!alreadySigned && !rulesAccepted)}
                data-testid="checkin-house-rules-continue"
                className="w-full rounded-xl bg-brand-primary py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
              >
                {busy ? "Loading…" : "Continue →"}
              </button>
            </PhoneStickyAction>
          </div>
        )}

        {/* ── Step: Damage Waiver (TASK-1975) ─────────────────────── */}
        {step === "damage-waiver" && details && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-level1" data-testid="damage-waiver-step">
            <h2 className="text-xl font-bold text-text-primary mb-1">{t("selfCheckIn.damageWaiverHeading")}</h2>
            <p className="text-text-secondary text-sm mb-4">
              {t("selfCheckIn.damageWaiverIntro")}
            </p>

            {waiverPdfUrl ? (
              <iframe
                title={t("r5.selfCheckIn.damageWaiverPdf")}
                src={waiverPdfUrl}
                className="w-full h-64 rounded-xl border border-border-subtle mb-4 bg-white"
                data-testid="damage-waiver-pdf"
              />
            ) : (
              <div className="rounded-xl bg-bg-page border border-border-subtle p-4 text-sm text-text-secondary mb-4" data-testid="damage-waiver-default-copy">
                <p className="font-semibold text-text-primary mb-2">{t("selfCheckIn.standardStayCareAgreement")}</p>
                <p>
                  {t("selfCheckIn.damageWaiverDefaultBody")}
                </p>
              </div>
            )}

            {waiverAlreadySigned ? (
              <p className="text-sm text-green-700 font-medium mb-4">✓ {t("selfCheckIn.waiverAlreadySigned")}</p>
            ) : (
              <label className="flex items-start gap-3 cursor-pointer mb-5">
                <input
                  type="checkbox"
                  checked={waiverAgreed}
                  onChange={(e) => setWaiverAgreed(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-brand-primary"
                  data-testid="damage-waiver-agree"
                />
                <span className="text-sm text-text-secondary">{t("selfCheckIn.agreeDamageWaiverLabel")}</span>
              </label>
            )}

            {error && (
              <p role="alert" className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3 mb-4">{error}</p>
            )}

            <button
              onClick={() => (waiverAlreadySigned ? void handleComplete() : setShowSignModal(true))}
              disabled={busy || (!waiverAlreadySigned && !waiverAgreed)}
              data-testid="damage-waiver-continue"
              className="w-full rounded-xl bg-brand-primary py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
            >
              {busy ? "Saving…" : waiverAlreadySigned ? "Complete check-in →" : "I Agree — Sign"}
            </button>
          </div>
        )}

        {showSignModal && (
          <DamageWaiverSignature
            busy={busy}
            onCancel={() => setShowSignModal(false)}
            onSign={(p) => void handleSignWaiver(p)}
          />
        )}

        {/* ── Step: Done ─────────────────────────────────────────── */}
        {step === "done" && details && (
          <div className="rounded-2xl border border-border-subtle bg-bg-surface p-6 shadow-level1 text-center">
            <p className="text-5xl mb-4">🎉</p>
            <h1 className="text-2xl font-bold text-text-primary mb-2">{t("selfCheckIn.youreCheckedIn")}</h1>
            <p className="text-text-secondary text-sm mb-6">
              {t("selfCheckIn.enjoyStayAt")} <strong>{details.listingName}</strong>.
            </p>

            {Number(details.extraGuestChargeInr) > 0 && (
              <p
                data-testid="checkin-extra-guest-charge"
                className="mb-4 rounded-xl border border-border-subtle bg-bg-page p-3 text-sm font-semibold text-text-primary"
              >
                {t("r5.selfCheckIn.extraGuestCharge", { amount: `₹${Number(details.extraGuestChargeInr).toLocaleString("en-IN")}` })}
              </p>
            )}

            {isForeignGuest && (
              <div
                data-testid="checkin-form-c-status"
                className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-800"
              >
                <span>✓ {t("selfCheckIn.formCSubmitted")}</span>
              </div>
            )}

            {details.lateArrival && (
              <LateArrivalPanel info={details.lateArrival} arrivalTime={arrivalTime} bookingRef={bookingRef.trim()} lastName={lastName.trim()} token={token} />
            )}

            <div className="rounded-xl bg-bg-page border border-border-subtle p-4 text-left text-sm mb-6">
              <StayAccessBlock
              wifiName={details.wifiName}
              wifiPass={details.wifiPassword}
              doorCode={details.doorCode}
              hasSmartLock={details.hasSmartLock}
              isDoorCodeLocked={details.isDoorCodeLocked}
              doorCodeLockedReason={details.doorCodeLockedReason}
            />
              {details.emergencyContactPhone && <InfoRow label={t("r5.selfCheckIn.emergencyContact")} value={details.emergencyContactPhone} />}
            </div>

            {/* GUEST-090: Structured quick stay-preference chips editable before arrival */}
            {details.bookingId != null && (
              <div className="mb-6">
                <SelfCheckInStayPreferences
                  bookingId={details.bookingId}
                  token={token}
                  initialTags={(details as { stayPreferenceTags?: string[] }).stayPreferenceTags ?? []}
                />
              </div>
            )}

            {/* CLU-121: Gated-community villa vehicle plates & passenger list for society security gate pass */}
            {(details as { requireGatedCommunityGatePass?: boolean }).requireGatedCommunityGatePass && (
              <div className="mb-6">
                <GatedCommunityGatePassSection
                  bookingRef={bookingRef.trim()}
                  lastName={lastName.trim()}
                  token={token}
                  initialVehicles={(details as { vehicleRegistrations?: Array<{ plateNumber: string; model?: string | null }> }).vehicleRegistrations}
                  initialPassengerNames={(details as { passengerNames?: string[] }).passengerNames}
                  initialConsentAccepted={Boolean((details as { gatePassConsentAtUtc?: string | null }).gatePassConsentAtUtc)}
                />
              </div>
            )}

            {/* GUEST-115 / GUEST-116: Optional vehicle parking & flight/train pickup details */}
            {details.bookingId != null && (
              <div className="mb-6">
                <SelfCheckInArrivalLogistics
                  bookingId={details.bookingId}
                  token={token}
                  initialVehicleRegistration={(details as { vehicleRegistration?: string | null }).vehicleRegistration}
                  initialParkingNeed={(details as { parkingNeed?: ParkingNeedOption | null }).parkingNeed}
                  initialArrivalTransitNumber={(details as { arrivalTransitNumber?: string | null }).arrivalTransitNumber}
                  initialPickupRequested={(details as { pickupRequested?: boolean | null }).pickupRequested}
                  initialPickupNotes={(details as { pickupNotes?: string | null }).pickupNotes}
                />
              </div>
            )}

            {/* BNB-009: meal choices saved to the host; the selector loads the summary and hides itself unless the server says to ask */}
            <div className="mb-6">
              <GuestDietarySelector bookingId={details.bookingId} token={token} />
            </div>

            {/* TASK-4510: Digital Guest Guidebook — shown after successful check-in */}
            <div className="mb-6">
              <GuestGuidebook
                appliances={details.guidebookAppliancesText}
                wifiTroubleshooting={details.guidebookWifiTroubleshootingText}
                trashParking={details.guidebookTrashParkingText}
                checkoutChecklist={details.guidebookCheckoutChecklistText}
                foodThingsToDo={details.guidebookFoodThingsTodoText}
                isOtaBooking={details.isOtaBooking}
                hostBrandName={details.hostFiduciaryName || details.propertyBrandName || details.listingName}
              />
            </div>

            {/* STAY-020-FE: Downloadable signed registration & rental agreement PDF strictly when signed (never bare staff isCompleted); supports ref+lastName/kiosk check-in via server-issued registrationPdfToken */}
            {(details.bookingRef || bookingRef || urlRef) && (token || details.registrationPdfToken || details.bookingToken) && (
              <div className="mb-6 flex justify-center">
                <SignedRegistrationPdfButton
                  isSigned={Boolean(details.hasRegistrationSignature === true || rulesAccepted || details.houseRulesSignedAt)}
                  bookingRef={(details.bookingRef || bookingRef || urlRef || "").trim()}
                  token={(token || details.registrationPdfToken || details.bookingToken || "").trim()}
                  testId="checkin-signed-registration-pdf-btn"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-brand-primary bg-bg-page px-5 py-2.5 text-sm font-semibold text-brand-primary hover:bg-brand-primary/5 transition"
                />
              </div>
            )}

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setStep("summary")}
                data-testid="update-guest-details-btn"
                className="inline-block rounded-xl border border-border-subtle px-6 py-3 text-sm font-medium text-text-primary hover:border-brand-primary transition"
              >
                {t("selfCheckIn.updateGuestDetails")}
              </button>
              {!isGuestLinkPage && (
                <a
                  href="/"
                  className="inline-block rounded-xl border border-border-subtle px-6 py-3 text-sm font-medium text-text-primary hover:border-brand-primary transition"
                >
                  {t("selfCheckIn.backToHomepage")}
                </a>
              )}
            </div>
          </div>
        )}

        {/* TASK-10299422: one quiet credit line, tagged utm_medium=checkin (the page footer skips this route so there is exactly one). */}
        {!isGuestLinkPage && poweredBySlug && (
          <p className="mt-8 text-center text-xs text-text-muted" data-testid="checkin-powered-by">
            <PoweredByAtlasLink slug={poweredBySlug} medium="checkin" className="underline-offset-2 hover:underline" />
          </p>
        )}
      </div>

      {scannerGuestIndex !== null && (
        <IdScannerDialog
          open={true}
          bookingRef={(details?.bookingRef || bookingRef || urlRef || "").trim()}
          lastName={lastName.trim()}
          token={token}
          currentNationality={nationality}
          onClose={() => setScannerGuestIndex(null)}
          onConfirm={(result) => handleScannerConfirm(scannerGuestIndex, result)}
        />
      )}
    </div>
  );
}

/** GUEST-039 / GUEST-158: Wi-Fi + verified door code/smart-lock PIN with 1-tap Copy. Never shows fabricated PINs. */
function StayAccessBlock({
  wifiName,
  wifiPass,
  doorCode,
  hasSmartLock,
  isDoorCodeLocked,
  doorCodeLockedReason,
}: {
  wifiName?: string | null;
  wifiPass?: string | null;
  doorCode?: string | null;
  hasSmartLock?: boolean;
  isDoorCodeLocked?: boolean;
  doorCodeLockedReason?: string | null;
}) {
  const { t } = useTranslation();
  if (!wifiName && !wifiPass && !doorCode && !(isDoorCodeLocked && doorCodeLockedReason)) return null;
  return (
    <div className="mb-5" data-testid="stay-access-block">
      {wifiName && <CopyableInfoRow label="WiFi" value={wifiName} copyAriaLabel="Copy Wi-Fi network name" copyTestId="copy-wifi-name-btn" />}
      {wifiPass && <CopyableInfoRow label={t('sweep.wifiPassword')} value={wifiPass} mono copyAriaLabel="Copy Wi-Fi password" copyTestId="copy-wifi-password-btn" />}
      {wifiName && <WifiScanToConnect ssid={wifiName} passphrase={wifiPass} />}
      {doorCode && (
        <CopyableInfoRow
          label={hasSmartLock ? t("r5.selfCheckIn.smartLockPin") : t("r5.selfCheckIn.doorCode")}
          value={doorCode}
          mono
          copyLabel="Copy Code"
          copyAriaLabel={hasSmartLock ? "Copy smart lock PIN" : "Copy door code"}
          copyTestId="copy-door-code-btn"
          valueTestId="door-code-value"
        />
      )}
      {!doorCode && isDoorCodeLocked && doorCodeLockedReason && (
        <div
          data-testid="door-code-locked"
          className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
        >
          {doorCodeLockedReason}
        </div>
      )}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-text-muted uppercase tracking-wide">{label}</span>
      <span className="font-medium text-text-primary break-words">{value}</span>
    </div>
  );
}
