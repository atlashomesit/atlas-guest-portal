import React, { useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import {
  Utensils,
  Sparkles,
  Car,
  ShoppingBag,
  CheckCircle2,
  Clock,
  ShieldCheck,
  AlertCircle,
  Plus,
  Minus,
  MessageSquare,
  ArrowRight,
  Receipt,
  Smartphone,
} from "lucide-react";
import { buildApiUrl, getApiHeaders } from "../api/client";
import { useTranslation } from "../i18n";
import SEO from "../components/SEO";
import ModifierPicker from "../components/qrmenu/ModifierPicker";
import OptimizedImage from "../components/ui/OptimizedImage";
import { observeElementResize } from "@/utils/safeResizeObserver";
import { sanitizeGuestImageUrl } from "../utils/guestImageUrl";
import {
  DIETARY_FILTER_CHIPS,
  dietaryMarkColor,
  dietaryMarkLabel,
  hasClassifiedDishes,
  matchesDietaryFilter,
  type DietaryFilterKey,
} from "../components/qrmenu/dietary";
import QrPayNow from "../components/qrmenu/QrPayNow";
import QrTableBillAndRepeatPanel from "../components/qrmenu/QrTableBillAndRepeatPanel";
import {
  QrMenuLanguageSwitcher,
  QR_MENU_LOCALES,
  resolveLocalizedDish,
} from "../components/pos/QrMenuLanguageSwitcher";
import QrQuickServiceBar from "../components/pos/QrQuickServiceBar";
import { canPayNow } from "../components/qrmenu/payNow";
import {
  buildLineKey,
  describeModifiers,
  isOrderable,
  parseModifierGroups,
  selectedModifiers,
  selectionToPayload,
  unitPriceWithModifiers,
  type ModifierGroup,
  type ModifierPick,
  type ModifierSelection,
  type SelectedModifier,
} from "../components/qrmenu/modifiers";
import { guestErrorText, serverReason } from "@/utils/serverReason";

export interface MenuItem {
  id: number;
  name: string;
  description?: string;
  price: number;
  priceType?: string;
  category?: string;
  outletCategory?: string;
  /** POS-013: the host's classification; "NA" = not classified (no mark is shown). */
  dietary?: "VEG" | "NON_VEG" | "EGG" | "VEGAN" | "JAIN" | "NA";
  /** POS-013: allergens the host declared for the dish (free text). */
  allergens?: string | null;
  sacCode?: string;
  gstRatePercent?: number;
  isTaxInclusive?: boolean;
  isSoldOut86?: boolean;
  /** POS-014: the dish photo (https). */
  imageUrl?: string | null;
  /** POS-017: modifier groups the guest can pick from (the API sends only the available options). Read through parseModifierGroups. */
  modifierGroups?: unknown;
  /** POS-137: per-item serving schedule availability. */
  isAvailableNow?: boolean;
  servingWindowLabel?: string | null;
  /** POS-140: daily portion limit and live remaining count (null = unlimited). */
  dailyPortionLimit?: number | null;
  portionsRemaining?: number | null;
  /** POS-201: Per-locale dish name & description translations (hi, te, ta, kn). */
  translations?: Record<string, { name: string; description?: string | null }> | null;
}

export interface MenuCategory {
  categoryKey: string;
  title: string;
  items: MenuItem[];
}

export interface MenuResponse {
  tenantName: string;
  tenantSlug: string;
  brandColor?: string;
  logoUrl?: string;
  currency: string;
  roomLabel?: string | null;
  listingId?: number | null;
  tableCode?: string;
  /**
   * POS-011: what the room link in the URL turned out to be. NONE (no room), KEY (room key accepted), LEGACY (old numeric link, still
   * inside its 30-day window), EXPIRED (old numeric link past the window), INVALID (key not recognised). Absent on an older API.
   */
  roomLinkStatus?: "NONE" | "KEY" | "LEGACY" | "EXPIRED" | "INVALID";
  /** POS-011: the API's friendly "ask the front desk" text for EXPIRED / INVALID. */
  roomLinkMessage?: string | null;
  legacyLinkExpiresAtUtc?: string | null;
  /** POS-011: too many wrong phone last-4 / PIN tries for this room - room charge is paused until roomChargeLockedUntilUtc. */
  roomChargeLocked?: boolean;
  roomChargeLockedUntilUtc?: string | null;
  /** POS-199: host enabled No-Post freeze on this room's folio. */
  roomChargeBlocked?: boolean;
  roomChargeBlockedCode?: string | null;
  roomChargeBlockedReason?: string | null;
  /** POS-011: the settlement methods to offer while room charge is locked or the link is unusable (empty = room charge available). */
  roomChargeFallbackMethods?: string[];
  categories: MenuCategory[];
  /** POS-132: active guest-menu upsell suggestions from the server. */
  suggestions?: MenuSuggestionOffer[];
  /** POS-136: kitchen QR ordering pause / throttle status. */
  orderingPaused?: boolean;
  orderingPausedUntilUtc?: string | null;
  orderingPauseMessage?: string | null;
  estimatedPrepMinutes?: number | null;
  qrPrepTimeBufferMinutes?: number | null;
  /** POS-137: kitchen operating hours status. */
  isKitchenOpen?: boolean;
  kitchenHoursSummary?: string | null;
  nextOpenLabel?: string | null;
  /** POS-185: live closing countdown and last-order cut-off minutes. */
  kitchenClosesInMinutes?: number | null;
  lastOrderCutoffMinutes?: number;
}

export interface MenuSuggestionOffer {
  id: number;
  kind: "Pairing" | "OrderStart" | "Upgrade" | string;
  posOutletId?: number | null;
  offeredAddOnServiceId: number;
  offeredItemName: string;
  offeredItemPrice: number;
  offeredDietary?: string;
  offeredImageUrl?: string | null;
  guestText?: string | null;
  sortOrder?: number;
  triggerAddOnServiceIds?: number[];
  triggerCategories?: string[];
}

export interface OrderStatus {
  orderNumber: string;
  status: string;
  liveStep: "Scheduled" | "Order Received" | "Preparing in Kitchen" | "Out for Delivery" | "Served";
  targetLabel: string;
  /** Verified stay attribution, retained by the API when the tracker is reloaded. No guest identity. */
  chargedStayLabel?: string | null;
  orderedFromLabel?: string | null;
  bedLabel?: string | null;
  settlementMethod: string;
  totalAmount: number;
  gstAmount: number;
  /** POS-067: what the guest still owes on the order (the API's figure). Pay now is offered only while it is above 0. */
  amountDue?: number;
  createdAtUtc: string;
  estimatedMinutes: number;
  /** POS-062: "TAKEAWAY" for a pickup order; absent / null for a table, room or counter order. The API never returns the customer's name or phone. */
  orderType?: string | null;
  kotNumber?: string;
  kotStatus?: string;
  /** POS-003: UTC serve-at time of a "Schedule for Later" order; absent for as soon as possible. */
  scheduledFor?: string | null;
  whatsAppUpdates?: boolean;
  lines: Array<{
    id?: number;
    itemName: string;
    quantity: number;
    unitPrice: number;
    totalPrice: number;
    notes?: string;
    /** POS-017: item price before the chosen modifier deltas (unitPrice already includes them). */
    baseUnitPrice?: number;
    /** POS-017: the API's text for the guest's choices, e.g. "Milk choice: Oat milk (+₹40.00)". */
    modifiersText?: string | null;
  }>;
}

/** POS-017: one line of the guest's cart - the item plus the choices that make it a distinct line. */
interface CartLine {
  key: string;
  item: MenuItem;
  qty: number;
  notes: string;
  picks: ModifierPick[];
  modifiers: SelectedModifier[];
  /** Menu price + the chosen deltas, as the API will price it (display only; the server recomputes). */
  unitPrice: number;
  /** POS-132: Optional suggestion id when this line was added or upgraded via an upsell offer. */
  suggestionId?: number | null;
}


const QR_MENU_LANG_STORAGE_KEY = "atlas_qr_menu_lang";
const VALID_QR_LOCALE_CODES = new Set(QR_MENU_LOCALES.map((l) => l.code));

const QR_CHROME_BY_LOCALE: Record<
  string,
  {
    liveMenu: string;
    add: string;
    choose: string;
    yourOrder: string;
    payNow: string;
    postToRoom: string;
    chargeToRoom: string;
    placeOrder: string;
  }
> = {
  en: {
    liveMenu: "Live Digital Menu",
    add: "ADD +",
    choose: "CHOOSE +",
    yourOrder: "Your Order",
    payNow: "Pay Now (UPI)",
    postToRoom: "Post to Room",
    chargeToRoom: "Charge to Room",
    placeOrder: "Place Order",
  },
  hi: {
    liveMenu: "लाइव डिजिटल मेनू",
    add: "जोड़ें +",
    choose: "चुनें +",
    yourOrder: "आपका ऑर्डर",
    payNow: "अभी भुगतान करें (UPI)",
    postToRoom: "कमरे के बिल में जोड़ें",
    chargeToRoom: "कमरे पर चार्ज करें",
    placeOrder: "ऑर्डर दें",
  },
  te: {
    liveMenu: "లైవ్ డిజిటల్ మెనూ",
    add: "జోడించు +",
    choose: "ఎంచుకోండి +",
    yourOrder: "మీ ఆర్డర్",
    payNow: "ఇప్పుడే చెల్లించండి (UPI)",
    postToRoom: "రూమ్ బిల్లుకు జోడించు",
    chargeToRoom: "రూమ్‌కు ఛార్జ్ చేయండి",
    placeOrder: "ఆర్డర్ చేయండి",
  },
  ta: {
    liveMenu: "நேரலை டிஜிட்டல் மெனு",
    add: "சேர் +",
    choose: "தேர்ந்தெடு +",
    yourOrder: "உங்கள் ஆர்டர்",
    payNow: "இப்போது செலுத்து (UPI)",
    postToRoom: "அறை பில்லில் சேர்",
    chargeToRoom: "அறையில் சேர்",
    placeOrder: "ஆர்டர் செய்",
  },
  kn: {
    liveMenu: "ಲೈವ್ ಡಿಜಿಟಲ್ ಮೆನು",
    add: "ಸೇರಿಸಿ +",
    choose: "ಆಯ್ಕೆಮಾಡಿ +",
    yourOrder: "ನಿಮ್ಮ ಆರ್ಡರ್",
    payNow: "ಈಗ ಪಾವತಿಸಿ (UPI)",
    postToRoom: "ರೂಮ್ ಬಿಲ್‌ಗೆ ಸೇರಿಸಿ",
    chargeToRoom: "ರೂಮ್‌ಗೆ ಚಾರ್ಜ್ ಮಾಡಿ",
    placeOrder: "ಆರ್ಡರ್ ಮಾಡಿ",
  },
};

function readInitialQrLocale(urlLang: string | null): string {
  const fromUrl = urlLang?.trim().toLowerCase();
  if (fromUrl && VALID_QR_LOCALE_CODES.has(fromUrl)) return fromUrl;
  try {
    const stored = window.localStorage?.getItem(QR_MENU_LANG_STORAGE_KEY)?.trim().toLowerCase();
    if (stored && VALID_QR_LOCALE_CODES.has(stored)) return stored;
  } catch {
    // ignore storage failures in private browsing
  }
  return "en";
}

/** "3:45 PM" in the guest's own clock; null when the API gave no usable time. */
function formatRetryTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

const formatRupees = (amount: number): string => amount.toLocaleString("en-IN", { maximumFractionDigits: 2 });

const buildFallbackMenu = (t: (key: string, params?: Record<string, string | number>) => string): MenuResponse => ({
  tenantName: t("r5.qrMenu.fbTenantName"),
  tenantSlug: "demo-resort",
  currency: "INR",
  brandColor: "#9e402a",
  categories: [
    {
      categoryKey: "FNB",
      title: t("r5.qrMenu.fbCatFnb"),
      items: [
        {
          id: 101,
          name: t("r5.qrMenu.fbItemOmeletteName"),
          description: t("r5.qrMenu.fbItemOmeletteDesc"),
          price: 240,
          dietary: "NON_VEG",
          outletCategory: "FNB",
          isSoldOut86: false,
        },
        {
          id: 102,
          name: t("r5.qrMenu.fbItemCoffeeName"),
          description: t("r5.qrMenu.fbItemCoffeeDesc"),
          price: 120,
          dietary: "VEG",
          outletCategory: "FNB",
          isSoldOut86: false,
        },
        {
          id: 103,
          name: t("r5.qrMenu.fbItemPandiName"),
          description: t("r5.qrMenu.fbItemPandiDesc"),
          price: 480,
          dietary: "NON_VEG",
          outletCategory: "FNB",
          isSoldOut86: false,
        },
      ],
    },
    {
      categoryKey: "EXPERIENCE",
      title: t("r5.qrMenu.fbCatExperience"),
      items: [
        {
          id: 201,
          name: t("r5.qrMenu.fbItemWalkName"),
          description: t("r5.qrMenu.fbItemWalkDesc"),
          price: 600,
          dietary: "NA",
          outletCategory: "EXPERIENCE",
          isSoldOut86: false,
        },
        {
          id: 202,
          name: t("r5.qrMenu.fbItemCampfireName"),
          description: t("r5.qrMenu.fbItemCampfireDesc"),
          price: 1500,
          dietary: "NA",
          outletCategory: "EXPERIENCE",
          isSoldOut86: false,
        },
      ],
    },
    {
      categoryKey: "TRANSPORT",
      title: t("r5.qrMenu.fbCatTransport"),
      items: [
        {
          id: 301,
          name: t("r5.qrMenu.fbItemTransferName"),
          description: t("r5.qrMenu.fbItemTransferDesc"),
          price: 2800,
          dietary: "NA",
          outletCategory: "TRANSPORT",
          isSoldOut86: false,
        },
      ],
    },
    {
      categoryKey: "RETAIL",
      title: t("r5.qrMenu.fbCatRetail"),
      items: [
        {
          id: 401,
          name: t("r5.qrMenu.fbItemHoneyName"),
          description: t("r5.qrMenu.fbItemHoneyDesc"),
          price: 420,
          dietary: "VEG",
          outletCategory: "RETAIL",
          isSoldOut86: false,
        },
      ],
    },
  ],
});

// POS-003: "Fulfill At" slots. Times are the guest's local clock; the API receives UTC.
type FulfillAtMode = "NOW" | "LUNCH" | "HIGH_TEA" | "DINNER" | "CUSTOM";
const FULFILL_SLOTS: { mode: Exclude<FulfillAtMode, "NOW" | "CUSTOM">; labelKey: string; time: string }[] = [
  { mode: "LUNCH", labelKey: "r5.qrMenu.slotLunch", time: "13:30" },
  { mode: "HIGH_TEA", labelKey: "r5.qrMenu.slotHighTea", time: "17:00" },
  { mode: "DINNER", labelKey: "r5.qrMenu.slotDinner", time: "20:30" },
];

/** null = as soon as possible; undefined = a custom time was chosen but is missing/invalid; else the next local occurrence as UTC ISO. */
function resolveFulfillAtIso(mode: FulfillAtMode, customTime: string, now: Date = new Date()): string | null | undefined {
  if (mode === "NOW") return null;
  const time = mode === "CUSTOM" ? customTime : FULFILL_SLOTS.find((s) => s.mode === mode)?.time ?? "";
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  if (!m) return undefined;
  const target = new Date(now);
  target.setHours(Number(m[1]), Number(m[2]), 0, 0);
  if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
  return target.toISOString();
}

export default function QrMenuPage() {
  const { tenantSlug = "atlas" } = useParams<{ tenantSlug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();

  // POS-011: the printed room QR is `?rk=<opaque key>`. The old numeric `?room=<listingId>` keeps working while the API allows it.
  const roomKeyParam = searchParams.get("rk")?.trim() || undefined;
  const roomParam = searchParams.get("room");
  const parsedRoom = roomParam ? parseInt(roomParam, 10) : NaN;
  const urlListingId = Number.isFinite(parsedRoom) && parsedRoom > 0 ? parsedRoom : undefined;
  const tableCode = searchParams.get("table") || undefined;
  const orderParam = searchParams.get("order");

  // POS-201: Guest QR menu language preference (?lang= -> localStorage -> "en"), never resets cart/verification/dietary.
  const [locale, setLocale] = useState<string>(() => readInitialQrLocale(searchParams.get("lang")));
  const { t, language } = useTranslation();
  const baseChrome = QR_CHROME_BY_LOCALE[locale];
  const chrome =
    baseChrome && (locale !== "en" || language === "en")
      ? baseChrome
      : {
          liveMenu: t("qrMenu.liveMenu"),
          add: `${t("qrMenu.add")} +`,
          choose: `${t("qrMenu.choose")} +`,
          yourOrder: t("qrMenu.yourOrder"),
          payNow: `${t("qrMenu.payNow")} (UPI)`,
          postToRoom: t("qrMenu.postToRoom"),
          chargeToRoom: t("qrMenu.chargeToRoom"),
          placeOrder: t("qrMenu.placeOrder"),
        };
  const handleLocaleChange = (nextCode: string) => {
    const normalized = VALID_QR_LOCALE_CODES.has(nextCode) ? nextCode : "en";
    setLocale(normalized);
    try {
      window.localStorage?.setItem(QR_MENU_LANG_STORAGE_KEY, normalized);
    } catch {
      // ignore storage failures
    }
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set("lang", normalized);
        return next;
      },
      { replace: true },
    );
  };

  const [_loading, setLoading] = useState(true);
  const [menu, setMenu] = useState<MenuResponse | null>(null);
  const [_error, setError] = useState<string | null>(null);
  // POS-011: bumped only by the guest's own "Check again" tap, to re-read the menu (and with it the room lock).
  const [menuReloadNonce, setMenuReloadNonce] = useState(0);
  // POS-011: set by a 403 ROOM_CHARGE_LOCKED / ROOM_LINK_EXPIRED / ROOM_LINK_INVALID on the order itself.
  const [roomLock, setRoomLock] = useState<{ until: string | null; message: string } | null>(null);
  // POS-199: set by a 409 ROOM_NO_POST_ACTIVE / ROOM_CREDIT_LIMIT_EXCEEDED on the order itself.
  const [roomFolioBlocked, setRoomFolioBlocked] = useState<{ code: string; message: string } | null>(null);
  const [roomLinkProblem, setRoomLinkProblem] = useState<string | null>(null);
  const [attemptsRemaining, setAttemptsRemaining] = useState<number | null>(null);

  // Which room (if any) this page may charge to. A room key is resolved by the API; a legacy numeric link is trusted from the URL
  // until the API says otherwise. An expired / unknown link has no room at all.
  const menuLinkStatus = menu?.roomLinkStatus;
  const roomLinkBroken = roomLinkProblem !== null || menuLinkStatus === "EXPIRED" || menuLinkStatus === "INVALID";
  const roomLinkNoticeText = roomLinkBroken ? roomLinkProblem ?? (menu?.roomLinkMessage || t("r5.qrMenu.askFrontDeskMessage")) : null;
  const menuListingId = typeof menu?.listingId === "number" && menu.listingId > 0 ? menu.listingId : undefined;
  const listingId = roomLinkBroken ? undefined : roomKeyParam ? menuListingId : menuListingId ?? urlListingId;
  const activeLock = roomLock ?? (menu?.roomChargeLocked === true ? { until: menu.roomChargeLockedUntilUtc ?? null, message: t("r5.qrMenu.roomLockMessage") } : null);
  const activeRoomFolioBlocked =
    roomFolioBlocked ??
    (menu?.roomChargeBlocked === true
      ? {
          code: menu.roomChargeBlockedCode || "ROOM_NO_POST_ACTIVE",
          message:
            menu.roomChargeBlockedReason ||
            t("r5.qrMenu.roomChargingDisabled"),
        }
      : null);
  const roomChargeBlockedByNoPost = activeRoomFolioBlocked?.code === "ROOM_NO_POST_ACTIVE";
  const roomChargeAvailable = Boolean(listingId) && activeLock === null && !roomChargeBlockedByNoPost;
  // While room charge is unavailable the API names the methods to offer; an empty list means no restriction.
  const menuFallbackMethods = menu?.roomChargeFallbackMethods;
  const fallbackList = !roomChargeAvailable && Array.isArray(menuFallbackMethods) ? menuFallbackMethods : [];
  const restrictFallback = fallbackList.includes("PAY_NOW_UPI") || fallbackList.includes("PAY_ON_DELIVERY");
  const offerPayNow = !restrictFallback || fallbackList.includes("PAY_NOW_UPI");
  const offerPayOnDelivery = !restrictFallback || fallbackList.includes("PAY_ON_DELIVERY");

  // POS-136: kitchen QR ordering pause / busy-kitchen prep-time buffer
  const pauseUntilMs = menu?.orderingPausedUntilUtc ? new Date(menu.orderingPausedUntilUtc).getTime() : NaN;
  const isOrderingPaused =
    menu?.orderingPaused === true &&
    (Number.isNaN(pauseUntilMs) || pauseUntilMs > Date.now());
  const pauseResumeLabel = formatRetryTime(menu?.orderingPausedUntilUtc);
  const orderingPausedBannerText = isOrderingPaused
    ? menu?.orderingPauseMessage?.trim() ||
      (pauseResumeLabel
        ? `Kitchen is busy — phone ordering resumes at ${pauseResumeLabel}.`
        : "Kitchen is busy — phone ordering is temporarily paused.")
    : null;
  const hasPrepBuffer =
    !isOrderingPaused &&
    ((typeof menu?.qrPrepTimeBufferMinutes === "number" && menu.qrPrepTimeBufferMinutes > 0) ||
      (typeof menu?.estimatedPrepMinutes === "number" &&
        menu.estimatedPrepMinutes > 0 &&
        Boolean(menu?.orderingPauseMessage?.trim())));
  const prepBufferBannerText = hasPrepBuffer
    ? menu?.orderingPauseMessage?.trim() ||
      (typeof menu?.estimatedPrepMinutes === "number" && menu.estimatedPrepMinutes > 0
        ? `Kitchen is busy — estimated prep time is ~${menu.estimatedPrepMinutes} mins (+${menu?.qrPrepTimeBufferMinutes ?? 0} min extra wait).`
        : `Kitchen is busy — please allow +${menu?.qrPrepTimeBufferMinutes} mins extra prep time.`)
    : null;

  // Category filter
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  // POS-013: dietary chip (All / Pure Veg / Jain / Non-Veg). Narrows what is shown; the order cart is untouched.
  const [dietaryFilter, setDietaryFilter] = useState<DietaryFilterKey>("ALL");

  // Cart: line key (item id, plus the chosen modifiers when it has any) -> line
  const [cart, setCart] = useState<{ [lineKey: string]: CartLine }>({});
  // POS-017: the item whose modifier picker is open
  const [pickerItemId, setPickerItemId] = useState<number | null>(null);
  // POS-132: upsell suggestions state (dismissed for this order, shown log, last triggered item, pending suggestion if modifier picker opens)
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<number[]>([]);
  const [shownSuggestionIds, setShownSuggestionIds] = useState<number[]>([]);
  const [lastTriggeredItemId, setLastTriggeredItemId] = useState<number | null>(null);
  const [pendingSuggestionByItem, setPendingSuggestionByItem] = useState<Record<number, number>>({});
  const [pendingUpgradeFromItemId, setPendingUpgradeFromItemId] = useState<number | null>(null);

  // Checkout Form State
  // POS-047 L3: an optional host promo code typed on the order. The server checks it and takes the amount off the food bill before GST.
  const [promoCode, setPromoCode] = useState("");
  const [settlementMethod, setSettlementMethod] = useState<"POST_TO_ROOM" | "PAY_NOW_UPI" | "PAY_ON_DELIVERY">(
    listingId ? "POST_TO_ROOM" : "PAY_NOW_UPI"
  );

  useEffect(() => {
    setSettlementMethod((prev) => {
      if (roomChargeAvailable) return "POST_TO_ROOM";
      if (prev === "PAY_NOW_UPI" && offerPayNow) return prev;
      if (prev === "PAY_ON_DELIVERY" && offerPayOnDelivery) return prev;
      return offerPayNow ? "PAY_NOW_UPI" : "PAY_ON_DELIVERY";
    });
  }, [roomChargeAvailable, offerPayNow, offerPayOnDelivery]);
  const [verificationCode, setVerificationCode] = useState<string>("");
  const [verifiedRoom, setVerifiedRoom] = useState<{ chargedStayLabel: string; bedOptions: string[] } | null>(null);
  const [selectedBed, setSelectedBed] = useState("");
  // A bed choice belongs to this verified code and QR, never to the next stay opened on the same page.
  useEffect(() => {
    setVerifiedRoom(null);
    setSelectedBed("");
  }, [tenantSlug, roomKeyParam, urlListingId, verificationCode]);
  const [guestName, setGuestName] = useState<string>("");
  const [guestPhone, setGuestPhone] = useState<string>("");
  // POS-062: takeaway PICKUP is offered on the plain menu link only (no room, no table), where today's order is a counter walk-in. It is paid at the
  // counter when collecting; delivery is deliberately not offered here (the API refuses it from an anonymous caller).
  const takeawayOffered = !roomKeyParam && !urlListingId && !tableCode && !listingId;
  const [takeaway, setTakeaway] = useState<boolean>(false);
  const takeawayActive = takeawayOffered && takeaway;
  const [whatsAppUpdates, setWhatsAppUpdates] = useState<boolean>(true);
  const [orderNotes, setOrderNotes] = useState<string>("");
  // POS-003: "Fulfill At" - as soon as possible, or a time slot / custom time later (local clock).
  const [fulfillAt, setFulfillAt] = useState<FulfillAtMode>("NOW");
  const [customFulfillTime, setCustomFulfillTime] = useState<string>("");

  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [verificationError, setVerificationError] = useState<string | null>(null);

  // Live order tracker
  const [activeOrder, setActiveOrder] = useState<OrderStatus | null>(null);
  // POS-067: set when verify-payment settled the order, so the "Payment received" note stays after the reloaded order no longer owes anything.
  const [paidNow, setPaidNow] = useState(false);

  // Fetch menu on load
  useEffect(() => {
    let cancelled = false;

    async function loadMenu() {
      setLoading(true);
      setError(null);

      try {
        const query = new URLSearchParams();
        // POS-011: the room key wins; the numeric link is only sent when there is no key.
        if (roomKeyParam) query.set("rk", roomKeyParam);
        else if (urlListingId) query.set("room", urlListingId.toString());
        if (tableCode) query.set("table", tableCode);

        const url = buildApiUrl(`/api/public/qr-menu/${encodeURIComponent(tenantSlug)}?${query.toString()}`);
        const res = await fetch(url, {
          headers: getApiHeaders(tenantSlug),
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const data: MenuResponse = await res.json();
        if (!cancelled) {
          setMenu(data);
        }
      } catch {
        if (!cancelled) {
          // Graceful fallback with room/table context
          setMenu({
            ...buildFallbackMenu(t),
            tenantSlug,
            roomLabel: urlListingId ? t("r5.qrMenu.fbRoomLabel", { id: urlListingId }) : undefined,
            listingId: urlListingId,
            tableCode,
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadMenu();
    return () => {
      cancelled = true;
    };
  }, [tenantSlug, roomKeyParam, urlListingId, tableCode, menuReloadNonce]);

  // A reload (or the back button) must bring the guest's order tracker back instead of an empty menu that invites a second order.
  // The order number goes into this page's own address, replacing the entry, so the existing `?order=` recovery below does the rest.
  const placedOrderNumber = useRef<string | null>(null);
  const rememberOrderInUrl = (orderNumber: string | null) => {
    placedOrderNumber.current = orderNumber;
    setSearchParams(prev => {
      const next = new URLSearchParams(prev);
      if (orderNumber) next.set("order", orderNumber); else next.delete("order");
      return next;
    }, { replace: true });
  };

  // If order param is provided, load initial order tracking
  useEffect(() => {
    // An order this page just placed is already on screen; only an order arriving through the address is fetched.
    if (!orderParam || placedOrderNumber.current === orderParam) return;
    let cancelled = false;

    async function loadOrder() {
      try {
        const url = buildApiUrl(`/api/public/qr-menu/${encodeURIComponent(tenantSlug)}/order/${encodeURIComponent(orderParam!)}`);
        const res = await fetch(url, { headers: getApiHeaders(tenantSlug) });
        if (res.ok) {
          const data: OrderStatus = await res.json();
          if (!cancelled) setActiveOrder(data);
        }
      } catch {
        // Ignored
      }
    }

    loadOrder();
    return () => {
      cancelled = true;
    };
  }, [tenantSlug, orderParam]);

  // POS-067: after a verified payment, re-read the order so the tracker shows it as paid.
  const reloadActiveOrder = async () => {
    if (!activeOrder) return;
    try {
      const res = await fetch(buildApiUrl(`/api/public/qr-menu/${encodeURIComponent(tenantSlug)}/order/${encodeURIComponent(activeOrder.orderNumber)}`), { headers: getApiHeaders(tenantSlug) });
      if (res.ok) setActiveOrder(await res.json());
    } catch {
      /* the next poll picks it up */
    }
  };

  // Polling tracker for active order
  useEffect(() => {
    if (!activeOrder || activeOrder.liveStep === "Served") return;
    let cancelled = false;
    const ac = new AbortController();

    const interval = setInterval(async () => {
      try {
        const url = buildApiUrl(`/api/public/qr-menu/${encodeURIComponent(tenantSlug)}/order/${encodeURIComponent(activeOrder.orderNumber)}`);
        const res = await fetch(url, { headers: getApiHeaders(tenantSlug), signal: ac.signal });
        if (res.ok && !cancelled) {
          const data: OrderStatus = await res.json();
          if (!cancelled) setActiveOrder(data);
        }
      } catch {
        // Suppress polling error
      }
    }, 4000);

    return () => {
      cancelled = true;
      ac.abort();
      clearInterval(interval);
    };
  }, [activeOrder, tenantSlug]);

  /** POS-017: add one unit of the item with the given choices; the same choices land on the same line, other choices make a new line. */
  const addLine = (
    item: MenuItem,
    picks: ModifierPick[] = [],
    modifiers: SelectedModifier[] = [],
    suggestionId?: number | null
  ) => {
    if (item.isSoldOut86) return;
    const key = buildLineKey(item.id, picks);
    setCart((prev) => {
      const existing = prev[key];
      return {
        ...prev,
        [key]: existing
          ? { ...existing, qty: existing.qty + 1, suggestionId: existing.suggestionId ?? suggestionId ?? null }
          : {
              key,
              item,
              qty: 1,
              notes: "",
              picks,
              modifiers,
              unitPrice: unitPriceWithModifiers(item.price, modifiers),
              suggestionId: suggestionId ?? null,
            },
      };
    });
  };

  const handleAddToCart = (item: MenuItem) => {
    if (item.isSoldOut86) return;
    setLastTriggeredItemId(item.id);
    const groups = parseModifierGroups(item.modifierGroups);
    if (groups.length === 0) {
      addLine(item);
      return;
    }
    // An item with choices opens its picker; a group nobody can satisfy cannot be ordered at all.
    if (!isOrderable(groups)) return;
    setPickerItemId((current) => (current === item.id ? null : item.id));
  };

  const [orderAgainNotice, setOrderAgainNotice] = useState<string | null>(null);

  // POS-196: sold-out items and kitchen hours are re-read before a repeat goes in the cart. If that read fails the
  // menu already on screen is used; the order itself is still checked by the server.
  const handleOrderAgain = async (itemId: number) => {
    setOrderAgainNotice(null);
    let latest = menu;
    try {
      const query = new URLSearchParams();
      if (roomKeyParam) query.set("rk", roomKeyParam);
      else if (urlListingId) query.set("room", urlListingId.toString());
      if (tableCode) query.set("table", tableCode);
      const res = await fetch(buildApiUrl(`/api/public/qr-menu/${encodeURIComponent(tenantSlug)}?${query.toString()}`), {
        headers: getApiHeaders(tenantSlug),
      });
      if (res.ok) {
        const data: MenuResponse = await res.json();
        if (Array.isArray(data?.categories)) {
          latest = data;
          setMenu(data);
        }
      }
    } catch {
      /* keep the menu on screen */
    }
    if (!latest || latest.isKitchenOpen === false) {
      setOrderAgainNotice(t("r5.qrMenu.kitchenClosedOrderAgain"));
      return;
    }
    const found = latest.categories.flatMap((c) => c.items).find((i) => i.id === itemId);
    if (!found || found.isSoldOut86 || found.isAvailableNow === false) {
      setOrderAgainNotice(t("r5.qrMenu.itemSoldOutOrOutsideHours"));
      return;
    }
    // Same path as the menu's own Add button: a priced cart line, or the picker when the item has choices.
    handleAddToCart(found);
  };

  const handlePickerAdd = (item: MenuItem, groups: ModifierGroup[], selection: ModifierSelection) => {
    const sugId = pendingSuggestionByItem[item.id] ?? null;
    if (sugId != null) {
      setPendingSuggestionByItem((prev) => {
        const copy = { ...prev };
        delete copy[item.id];
        return copy;
      });
    }
    if (pendingUpgradeFromItemId != null && pendingUpgradeFromItemId !== item.id) {
      const fromId = pendingUpgradeFromItemId;
      setPendingUpgradeFromItemId(null);
      setCart((prev) => {
        const copy = { ...prev };
        for (const k of Object.keys(copy)) {
          if (copy[k].item.id === fromId) delete copy[k];
        }
        return copy;
      });
    }
    addLine(item, selectionToPayload(groups, selection), selectedModifiers(groups, selection), sugId);
    setPickerItemId(null);
  };

  const handleAdjustQty = (lineKey: string, delta: number) => {
    setCart((prev) => {
      const existing = prev[lineKey];
      if (!existing) return prev;
      const newQty = existing.qty + delta;
      if (newQty <= 0) {
        const copy = { ...prev };
        delete copy[lineKey];
        return copy;
      }
      return {
        ...prev,
        [lineKey]: {
          ...existing,
          qty: newQty,
        },
      };
    });
  };

  const cartLines = useMemo(() => Object.values(cart), [cart]);
  // Display total only: menu price + chosen deltas per unit, summed in paise. The API prices and taxes the order itself.
  const cartSubtotal = useMemo(
    () => cartLines.reduce((acc, line) => acc + Math.round(line.unitPrice * 100) * line.qty, 0) / 100,
    [cartLines]
  );
  const cartCount = useMemo(
    () => cartLines.reduce((acc, line) => acc + line.qty, 0),
    [cartLines]
  );

  // POS-132: Lookup all active, non-sold-out items visible under current dietary filter
  const visibleMenuItemsById = useMemo(() => {
    const map = new Map<number, MenuItem>();
    for (const cat of menu?.categories ?? []) {
      for (const item of cat.items) {
        if (!item.isSoldOut86 && matchesDietaryFilter(item.dietary, dietaryFilter)) {
          map.set(item.id, item);
        }
      }
    }
    return map;
  }, [menu, dietaryFilter]);

  const inCartItemIds = useMemo(() => new Set(cartLines.map((l) => l.item.id)), [cartLines]);

  const activeSuggestions = useMemo(() => {
    const raw = menu?.suggestions ?? [];
    return raw.filter((s) => {
      if (dismissedSuggestionIds.includes(s.id)) return false;
      if (!visibleMenuItemsById.has(s.offeredAddOnServiceId)) return false;
      if (inCartItemIds.has(s.offeredAddOnServiceId)) return false;
      return true;
    });
  }, [menu?.suggestions, dismissedSuggestionIds, visibleMenuItemsById, inCartItemIds]);

  const orderStartSuggestion = useMemo(
    () => (cartCount === 0 ? activeSuggestions.find((s) => s.kind === "OrderStart") ?? null : null),
    [cartCount, activeSuggestions]
  );

  const findSuggestionForItem = (item: MenuItem): MenuSuggestionOffer | null => {
    const itemCat = (item.outletCategory ?? item.category ?? "").trim().toLowerCase();
    return (
      activeSuggestions.find(
        (s) =>
          s.kind !== "OrderStart" &&
          ((s.triggerAddOnServiceIds ?? []).includes(item.id) ||
            (s.triggerCategories ?? []).some((tc) => tc.trim().toLowerCase() === itemCat))
      ) ?? null
    );
  };

  const inlineSuggestionForLastItem = useMemo(() => {
    if (lastTriggeredItemId == null || !inCartItemIds.has(lastTriggeredItemId)) return null;
    const item = visibleMenuItemsById.get(lastTriggeredItemId);
    if (!item) return null;
    return findSuggestionForItem(item);
  }, [lastTriggeredItemId, inCartItemIds, visibleMenuItemsById, activeSuggestions]);

  const cartSuggestionRows = useMemo(() => {
    if (cartCount === 0) return [];
    const seenOffered = new Set<number>();
    const rows: MenuSuggestionOffer[] = [];
    for (const s of activeSuggestions) {
      if (seenOffered.has(s.offeredAddOnServiceId)) continue;
      if (s.kind === "OrderStart") {
        rows.push(s);
        seenOffered.add(s.offeredAddOnServiceId);
      } else {
        const matchesCart = cartLines.some((l) => {
          const cat = (l.item.outletCategory ?? l.item.category ?? "").trim().toLowerCase();
          return (
            (s.triggerAddOnServiceIds ?? []).includes(l.item.id) ||
            (s.triggerCategories ?? []).some((tc) => tc.trim().toLowerCase() === cat)
          );
        });
        if (matchesCart) {
          rows.push(s);
          seenOffered.add(s.offeredAddOnServiceId);
        }
      }
      if (rows.length >= 2) break;
    }
    return rows;
  }, [cartCount, cartLines, activeSuggestions]);

  useEffect(() => {
    const visibleIds: number[] = [];
    if (orderStartSuggestion) visibleIds.push(orderStartSuggestion.id);
    if (inlineSuggestionForLastItem) visibleIds.push(inlineSuggestionForLastItem.id);
    for (const r of cartSuggestionRows) visibleIds.push(r.id);
    if (visibleIds.length === 0) return;

    setShownSuggestionIds((prev) => {
      const next = [...prev];
      let changed = false;
      for (const id of visibleIds) {
        if (!next.includes(id) && next.length < 20) {
          next.push(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [orderStartSuggestion, inlineSuggestionForLastItem, cartSuggestionRows]);

  const handleAcceptSuggestion = (offer: MenuSuggestionOffer, triggerItem?: MenuItem | null) => {
    const offered = visibleMenuItemsById.get(offer.offeredAddOnServiceId);
    if (!offered || offered.isSoldOut86) return;

    const groups = parseModifierGroups(offered.modifierGroups);
    if (groups.length > 0) {
      if (!isOrderable(groups)) return;
      setPendingSuggestionByItem((prev) => ({ ...prev, [offered.id]: offer.id }));
      if (offer.kind === "Upgrade" && triggerItem) {
        setPendingUpgradeFromItemId(triggerItem.id);
      }
      setPickerItemId(offered.id);
      return;
    }

    if (offer.kind === "Upgrade" && triggerItem) {
      setCart((prev) => {
        const copy = { ...prev };
        for (const k of Object.keys(copy)) {
          if (copy[k].item.id === triggerItem.id) delete copy[k];
        }
        return copy;
      });
    }
    addLine(offered, [], [], offer.id);
  };

  const handleDismissSuggestion = (offerId: number) => {
    setDismissedSuggestionIds((prev) => (prev.includes(offerId) ? prev : [...prev, offerId]));
  };

  // The order sheet is fixed to the bottom of the screen and can take most of it. The page reserves exactly its height below the menu, so a
  // guest can always scroll the next dish (or the last one) up into the strip above the sheet and add another line.
  const orderSheetRef = useRef<HTMLFormElement | null>(null);
  const [orderSheetHeight, setOrderSheetHeight] = useState(0);
  const orderSheetOpen = cartCount > 0;
  useEffect(() => {
    const sheet = orderSheetRef.current;
    if (!orderSheetOpen || !sheet) {
      setOrderSheetHeight(0);
      return undefined;
    }
    const measure = () => {
      const next = sheet.offsetHeight;
      setOrderSheetHeight((prev) => (prev === next ? prev : next));
    };
    measure();
    return observeElementResize(sheet, measure);
  }, [orderSheetOpen]);

  // Submit Order
  const handlePlaceOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cartLines.length === 0 || submitting || submittingRef.current) return;

    setVerificationError(null);
    if (settlementMethod === "POST_TO_ROOM" && verifiedRoom && !selectedBed) {
      setVerificationError(t("r5.qrMenu.chooseBedBeforeOrder"));
      return;
    }
    const scheduledForIso = resolveFulfillAtIso(fulfillAt, customFulfillTime);
    if (scheduledForIso === undefined) {
      setVerificationError(t("r5.qrMenu.pickServeTime"));
      return;
    }
    // POS-062: a pickup order needs a name and a mobile number so the kitchen can call the guest (the API checks again).
    if (takeawayActive && (!guestName.trim() || guestPhone.replace(/\D/g, "").length < 10)) {
      setVerificationError(t("r5.qrMenu.takeawayNamePhone"));
      return;
    }
    submittingRef.current = true;
    setSubmitting(true);
    setAttemptsRemaining(null);

    try {
      const payload = {
        listingId,
        tableCode,
        // POS-062: only the choice goes up - the server prices the order and the page never names a fee, a packaging charge or an address.
        orderType: takeawayActive ? "TAKEAWAY" : undefined,
        settlementMethod: takeawayActive ? "PAY_ON_DELIVERY" : settlementMethod,
        // POS-011: the room key from the printed QR; only a room charge needs it, and a legacy numeric link has none.
        roomKey: settlementMethod === "POST_TO_ROOM" ? roomKeyParam : undefined,
        verificationCode: settlementMethod === "POST_TO_ROOM" ? verificationCode.trim() : undefined,
        bedLabel: settlementMethod === "POST_TO_ROOM" && selectedBed ? selectedBed : undefined,
        // POS-047 L3: only the code goes up; a room charge refuses a promo code on the server, so none is sent with one.
        promoCode: settlementMethod !== "POST_TO_ROOM" && promoCode.trim() ? promoCode.trim().toUpperCase() : undefined,
        guestName: guestName.trim() || undefined,
        guestPhone: guestPhone.trim() || undefined,
        whatsAppUpdates,
        notes: orderNotes.trim() || undefined,
        scheduledFor: scheduledForIso ?? undefined,
        suggestionsShown: shownSuggestionIds.length > 0 ? shownSuggestionIds.slice(0, 20) : undefined,
        lines: cartLines.map((l) => ({
          addOnServiceId: l.item.id,
          itemName: l.item.name,
          quantity: l.qty,
          // The menu price, as before: the server prices the line itself (menu price + the chosen deltas) and ignores this.
          unitPrice: l.item.price,
          gstRatePercent: l.item.gstRatePercent ?? 5,
          notes: l.notes.trim() || undefined,
          // POS-017: ids only; the API checks them against the item's groups and prices them from the catalogue.
          modifiers: l.picks.length > 0 ? l.picks : undefined,
          // POS-132: attribution link if added via suggestion card.
          suggestionId: l.suggestionId ?? undefined,
        })),
      };

      const url = buildApiUrl(`/api/public/qr-menu/${encodeURIComponent(tenantSlug)}/order`);
      const res = await fetch(url, {
        method: "POST",
        headers: {
          ...getApiHeaders(tenantSlug),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const errorData = await res.json().catch(() => null);
        if (errorData?.code === "BED_SELECTION_REQUIRED" && Array.isArray(errorData.bedOptions)) {
          // Returned only after successful PIN/phone verification. No order or charge was created.
          const bedOptions = errorData.bedOptions.filter((bed: unknown): bed is string => typeof bed === "string" && bed.trim().length > 0);
          setVerifiedRoom({ chargedStayLabel: errorData.chargedStayLabel || targetHeading, bedOptions });
          setSelectedBed("");
          setVerificationError(serverReason(errorData) ?? t("r5.qrMenu.chooseBedThenOrder"));
          return;
        }
        if (errorData?.code === "ROOM_CHARGE_LOCKED") {
          // POS-011: too many wrong codes for this room. Show when it ends and offer the other ways to pay. The order is NOT
          // re-sent: the guest chooses Pay Now / Pay on Delivery, or taps "Check again" later.
          let until: string | null = typeof errorData.lockedUntilUtc === "string" ? errorData.lockedUntilUtc : null;
          if (!until) {
            const headerSeconds = Number(res.headers?.get?.("Retry-After"));
            const seconds = typeof errorData.retryAfterSeconds === "number" ? errorData.retryAfterSeconds : headerSeconds;
            if (Number.isFinite(seconds) && seconds > 0) until = new Date(Date.now() + seconds * 1000).toISOString();
          }
          setRoomLock({ until, message: serverReason(errorData) ?? t("r5.qrMenu.roomLockMessage") });
          setVerificationCode("");
          return;
        }
        if (errorData?.code === "ROOM_NO_POST_ACTIVE" || errorData?.code === "ROOM_CREDIT_LIMIT_EXCEEDED") {
          // POS-199: Folio freeze or credit limit exceeded — keep cart intact and prompt guest to settle via Pay Now.
          const fallbackMsg =
            errorData.code === "ROOM_NO_POST_ACTIVE"
              ? "Room charging is currently frozen for this stay. Please complete your order using Pay Now (UPI)."
              : "This order exceeds your room credit limit. Please settle this order via Pay Now (UPI) or contact the front desk.";
          setRoomFolioBlocked({
            code: errorData.code,
            message: serverReason(errorData) ?? fallbackMsg,
          });
          setSettlementMethod(offerPayNow ? "PAY_NOW_UPI" : "PAY_ON_DELIVERY");
          setVerificationError(null);
          return;
        }
        if (errorData?.code === "ROOM_LINK_EXPIRED" || errorData?.code === "ROOM_LINK_INVALID") {
          setRoomLinkProblem(serverReason(errorData) ?? t("r5.qrMenu.askFrontDeskMessage"));
          return;
        }
        if (res.status === 403 || errorData?.code === "ROOM_VERIFICATION_FAILED") {
          setVerifiedRoom(null);
          setSelectedBed("");
          if (typeof errorData?.attemptsRemaining === "number") setAttemptsRemaining(errorData.attemptsRemaining);
          setVerificationError(serverReason(errorData) ?? t("r5.qrMenu.roomVerificationFailed"));
          return;
        }
        throw new Error(serverReason(errorData) ?? t("r5.qrMenu.submitOrderFailed"));
      }

      const orderData: OrderStatus = await res.json();
      setActiveOrder(orderData);
      rememberOrderInUrl(orderData.orderNumber);
      setPromoCode("");
      setCart({});
      setDismissedSuggestionIds([]);
      setShownSuggestionIds([]);
      setLastTriggeredItemId(null);
      setFulfillAt("NOW");
      setCustomFulfillTime("");
    } catch (err: any) {
      setVerificationError(guestErrorText(err, t("r5.qrMenu.submitOrderFailed")));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // Filter items
  const allCategories = useMemo(() => menu?.categories ?? [], [menu?.categories]);
  // The server decides whether a code is right (phone last-4 or stay PIN, 5 tries then a lockout). The page never rules a code out
  // itself: a phone or PIN that really ends in 0000 is a genuine code. Only a refusal the server has just sent holds the button
  // until the guest edits the code.
  const showVerificationWarning = Boolean(verificationError);
  const visibleCategories = useMemo(() => {
    if (selectedCategory === "ALL") return allCategories;
    return allCategories.filter((c) => c.categoryKey === selectedCategory);
  }, [allCategories, selectedCategory]);

  const showDietaryChips = useMemo(
    () => hasClassifiedDishes(allCategories.flatMap((c) => c.items.filter((i) => !i.isSoldOut86))),
    [allCategories],
  );

  const targetHeading =
    menu?.roomLabel || (listingId ? `Room ${listingId}` : tableCode ? `Table ${tableCode}` : "Digital Self-Order Menu");

  // POS-011: a lock is only ever lifted by the guest asking again - we re-read the menu (which carries the lock) and never re-send an order.
  const recheckRoomLock = () => {
    setRoomLock(null);
    setMenuReloadNonce((n) => n + 1);
  };

  const lockRetryTime = formatRetryTime(activeLock?.until);
  const roomNotice = roomLinkNoticeText ? (
    <div
      role="status"
      style={{
        backgroundColor: "#fffbeb",
        border: "1px solid #fde68a",
        color: "#92400e",
        padding: "10px 12px",
        borderRadius: "10px",
        fontSize: "12px",
        display: "flex",
        alignItems: "flex-start",
        gap: "8px",
        marginBottom: "14px",
      }}
      data-testid="pos-qr-room-link-notice"
    >
      <AlertCircle size={16} style={{ flexShrink: 0, marginTop: "1px" }} />
      <span>{roomLinkNoticeText} {t("qrMenu.stillOrderPayNowOrDelivery")}</span>
    </div>
  ) : activeLock ? (
    <div
      role="alert"
      style={{
        backgroundColor: "#fffbeb",
        border: "1px solid #fde68a",
        color: "#92400e",
        padding: "10px 12px",
        borderRadius: "10px",
        fontSize: "12px",
        marginBottom: "14px",
      }}
      data-testid="pos-qr-room-locked-notice"
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
        <AlertCircle size={16} style={{ flexShrink: 0, marginTop: "1px" }} />
        <span>
          {activeLock.message}
          {lockRetryTime ? ` You can try charging to the room again after ${lockRetryTime}.` : ""}
        </span>
      </div>
      <button
        type="button"
        onClick={recheckRoomLock}
        style={{
          marginTop: "8px",
          backgroundColor: "var(--bg-surface, #fff)",
          border: "1px solid #d97706",
          color: "#92400e",
          borderRadius: "8px",
          minHeight: "44px",
          padding: "10px 14px",
          fontWeight: 700,
          fontSize: "13px",
          cursor: "pointer",
        }}
        data-testid="pos-qr-room-lock-recheck"
      >
        {t("checkout.checkAgain")}
      </button>
    </div>
  ) : activeRoomFolioBlocked ? (
    <div
      role="alert"
      style={{
        backgroundColor: "#fffbeb",
        border: "1px solid #f59e0b",
        color: "#92400e",
        padding: "10px 12px",
        borderRadius: "10px",
        fontSize: "12px",
        marginBottom: "14px",
      }}
      data-testid="pos-qr-room-folio-blocked-notice"
    >
      <div style={{ display: "flex", alignItems: "flex-start", gap: "8px" }}>
        <AlertCircle size={16} style={{ flexShrink: 0, marginTop: "1px" }} />
        <span>
          {activeRoomFolioBlocked.message}{" "}
          {offerPayNow ? "Use Pay Now (UPI) below to place your order right away." : ""}
        </span>
      </div>
    </div>
  ) : null;

  const payMethodCount = (roomChargeAvailable ? 1 : 0) + (offerPayNow ? 1 : 0) + (offerPayOnDelivery ? 1 : 0);

  return (
    <div
      style={{
        minHeight: "100vh",
        backgroundColor: "#fdfbf7",
        fontFamily: "inherit",
        color: "#2d2a26",
        paddingBottom: `${Math.max(120, orderSheetHeight + 24)}px`,
      }}
      data-testid="pos-qr-menu-page"
    >
      <SEO
        title={`${menu?.tenantName || "Atlas"} ${t("r5.qrMenu.seoTitleSuffix")}`}
        description="Browse the digital menu, place orders to kitchen, and track live preparation status."
      />

      {/* Top Banner / Hero */}
      <header
        style={{
          background: "linear-gradient(135deg, #2b1f1d 0%, #171211 100%)",
          color: "#fff",
          padding: "24px 20px 20px 20px",
          borderBottom: "1px solid rgba(255,255,255,0.1)",
        }}
      >
        <div style={{ maxWidth: "680px", margin: "0 auto" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
            <span
              style={{
                fontSize: "12px",
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                fontWeight: 700,
                color: "#d97736",
              }}
            >
              {menu?.tenantName || "Atlas Hospitality"}
            </span>
            <span
              style={{
                fontSize: "11px",
                padding: "3px 8px",
                borderRadius: "12px",
                backgroundColor: "rgba(255,255,255,0.15)",
                fontWeight: 600,
              }}
            >
              {chrome.liveMenu}
            </span>
          </div>

          <h1
            style={{
              fontSize: "24px",
              fontWeight: 800,
              margin: "0 0 6px 0",
              letterSpacing: "-0.02em",
            }}
          >
            {targetHeading}
          </h1>

          <p style={{ margin: 0, fontSize: "14px", color: "#e5ded7" }}>
            {t("qrMenu.heroSubtitle")}
          </p>
        </div>
      </header>

      {/* Main Container */}
      <div style={{ maxWidth: "680px", margin: "0 auto", padding: "16px" }}>
        {/* POS-201: One-tap guest menu language switcher (393px horizontal pills) */}
        <div style={{ marginBottom: "12px" }}>
          <QrMenuLanguageSwitcher value={locale} onChange={handleLocaleChange} />
        </div>
        {menu && (
          <>
            <QrTableBillAndRepeatPanel
              tenantSlug={menu.tenantSlug}
              tenantName={menu.tenantName}
              tableCode={menu.tableCode}
              listingId={menu.listingId ?? urlListingId}
              roomKey={roomKeyParam ?? undefined}
              verificationCode={verificationCode}
              isKitchenOpen={menu.isKitchenOpen !== false}
              onOrderAgain={(rep) => void handleOrderAgain(rep.addOnServiceId)}
            />
            <div style={{ margin: "12px 0" }}>
              <QrQuickServiceBar
                tenantSlug={menu.tenantSlug || tenantSlug}
                tableOrRoomLabel={targetHeading}
              />
            </div>
            {orderAgainNotice && (
              <div
                role="alert"
                data-testid="qr-order-again-blocked-notice"
                style={{
                  margin: "8px 0 12px 0",
                  padding: "10px 12px",
                  borderRadius: "8px",
                  backgroundColor: "#fef2f2",
                  border: "1px solid #fecaca",
                  color: "#991b1b",
                  fontSize: "13px",
                  fontWeight: 600,
                }}
              >
                {orderAgainNotice}
              </div>
            )}
          </>
        )}
        {/* POS-011: room link expired / unknown, or room charge paused: say so before the guest fills a cart */}
        {cartCount === 0 && roomNotice}
        {/* Pre-order room verification strip when room is provided and cart is not yet filled */}
        {roomChargeAvailable && cartCount === 0 && (
          <div
            style={{
              backgroundColor: "#fdf8f6",
              border: "1px solid #ebd9c8",
              padding: "14px 16px",
              borderRadius: "12px",
              marginBottom: "20px",
            }}
            data-testid="pos-qr-room-preverify-strip"
          >
            <label
              style={{ display: "block", fontSize: "13px", fontWeight: 700, color: "#1e1b18", marginBottom: "4px" }}
            >
              {t("qrMenu.securityVerificationFor", { target: targetHeading })}
            </label>
            <p style={{ margin: "0 0 8px 0", fontSize: "12px", color: "#786a63" }}>
              {t("qrMenu.securityVerificationDiningHint")}
            </p>
            <input
              type="text"
              maxLength={8}
              placeholder={t("qrMenu.verificationCodePlaceholder")}
              value={verificationCode}
              onChange={(e) => { setVerificationCode(e.target.value); setVerificationError(null); }}
              style={{
                width: "100%",
                minHeight: "44px",
                padding: "10px 12px",
                borderRadius: "8px",
                border: "1px solid var(--border-input, #cbd5e1)",
                fontSize: "16px",
                fontWeight: 600,
                boxSizing: "border-box",
              }}
              data-testid="pos-qr-verification-input"
            />
            <button
              type="button"
              disabled
              style={{ display: "none" }}
              data-testid="pos-qr-charge-to-room-disabled"
            >
              {t("qrMenu.postToRoom")}
            </button>
          </div>
        )}
        {/* If an active order exists, render the Live Tracker */}
        {activeOrder ? (
          <section
            style={{
              backgroundColor: "#fff",
              borderRadius: "16px",
              padding: "24px 20px",
              border: "1px solid #ebd9c8",
              boxShadow: "0 4px 20px rgba(0,0,0,0.05)",
              marginBottom: "24px",
            }}
            data-testid="pos-qr-live-tracker"
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
              <div>
                <span style={{ fontSize: "12px", color: "#8a7b73", textTransform: "uppercase", fontWeight: 700 }}>
                  {t("qrMenu.orderPlacedSuccessfully")}
                </span>
                <h2 style={{ margin: "2px 0 0 0", fontSize: "20px", fontWeight: 800 }}>
                  {activeOrder.orderNumber}
                </h2>
              </div>
              <span
                style={{
                  backgroundColor: "#ecfdf5",
                  color: "#065f46",
                  padding: "4px 10px",
                  borderRadius: "20px",
                  fontSize: "12px",
                  fontWeight: 700,
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "4px",
                }}
              >
                <Clock size={14} /> {t("qrMenu.estMinutes", { minutes: activeOrder.estimatedMinutes })}
              </span>
            </div>

            {activeOrder.liveStep === "Scheduled" && (
              <div
                style={{ margin: "12px 0", padding: "10px 12px", borderRadius: "8px", backgroundColor: "#eff6ff", color: "#1e40af", fontSize: "13px" }}
                data-testid="pos-qr-scheduled-note"
              >
                {t("qrMenu.scheduledFor")}{" "}
                <strong>
                  {activeOrder.scheduledFor
                    ? new Date(activeOrder.scheduledFor).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit" })
                    : t("qrMenu.later")}
                </strong>
                {t("qrMenu.kitchenPreparesShortlyBefore")}
              </div>
            )}

            {/* Live Status Tracker Step progression */}
            <div style={{ margin: "24px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", position: "relative" }}>
                {(["Order Received", "Preparing in Kitchen", "Out for Delivery", "Served"] as const).map(
                  (step, idx) => {
                    const stepOrder = ["Order Received", "Preparing in Kitchen", "Out for Delivery", "Served"];
                    const currentIdx = stepOrder.indexOf(activeOrder.liveStep);
                    const isDone = currentIdx >= idx;
                    const isActive = activeOrder.liveStep === step;

                    return (
                      <div
                        key={step}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          textAlign: "center",
                          flex: 1,
                          zIndex: 2,
                        }}
                        data-testid={`tracker-step-${idx}`}
                      >
                        <div
                          style={{
                            width: "36px",
                            height: "36px",
                            borderRadius: "50%",
                            backgroundColor: isDone ? "#10b981" : "#e5e7eb",
                            color: isDone ? "#fff" : "#6b7280",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            fontWeight: 700,
                            marginBottom: "6px",
                            boxShadow: isActive ? "0 0 0 4px rgba(16, 185, 129, 0.2)" : "none",
                          }}
                        >
                          {isDone ? <CheckCircle2 size={20} /> : idx + 1}
                        </div>
                        <span
                          style={{
                            fontSize: "11px",
                            fontWeight: isActive ? 800 : isDone ? 600 : 400,
                            color: isActive ? "#0f172a" : "#64748b",
                          }}
                        >
                          {step}
                        </span>
                      </div>
                    );
                  }
                )}
              </div>
            </div>

            <div
              style={{
                backgroundColor: "#f8fafc",
                padding: "14px 16px",
                borderRadius: "12px",
                marginBottom: "16px",
                fontSize: "13px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                <span style={{ color: "#64748b" }}>{t("qrMenu.locationFolioLabel")}</span>
                <span style={{ fontWeight: 700 }}>{activeOrder.targetLabel}</span>
              </div>
              {activeOrder.chargedStayLabel && (
                <div data-testid="pos-qr-charge-attribution" style={{ borderTop: "1px solid #e2e8f0", paddingTop: "8px", marginBottom: "10px", overflowWrap: "anywhere" }}>
                  <div><strong>{t("qrMenu.chargedTo", { stay: activeOrder.chargedStayLabel })}</strong></div>
                  {activeOrder.orderedFromLabel ? (
                    <div style={{ marginTop: "4px", color: "#475569" }}>{t("qrMenu.orderedFrom", { source: activeOrder.orderedFromLabel })}</div>
                  ) : activeOrder.bedLabel ? (
                    <div style={{ marginTop: "4px", color: "#475569" }}>{activeOrder.bedLabel}</div>
                  ) : null}
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                <span style={{ color: "#64748b" }}>{t("qrMenu.kitchenTicketKotLabel")}</span>
                <span style={{ fontWeight: 700 }}>{activeOrder.kotNumber || "KOT-Pending"}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span style={{ color: "#64748b" }}>{t("qrMenu.paymentModeLabel")}</span>
                <span style={{ fontWeight: 700 }}>
                  {activeOrder.settlementMethod === "POST_TO_ROOM"
                    ? "Posted to Room Stay Folio"
                    : activeOrder.orderType === "TAKEAWAY"
                      ? "Pay at the counter when you collect"
                      : activeOrder.settlementMethod}
                </span>
              </div>
            </div>

            {/* POS-017: what was ordered, with the API's own text for the choices and the API's prices (no maths here) */}
            {Array.isArray(activeOrder.lines) && activeOrder.lines.length > 0 && (
              <ul
                style={{ listStyle: "none", margin: "0 0 16px 0", padding: "0 4px", fontSize: "13px" }}
                data-testid="pos-qr-order-lines"
              >
                {activeOrder.lines.map((line, idx) => (
                  <li key={line.id ?? idx} style={{ padding: "6px 0", borderBottom: "1px solid #f1ebe4" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", gap: "12px" }}>
                      <span style={{ fontWeight: 700 }}>
                        {line.quantity} × {line.itemName}
                      </span>
                      {typeof line.totalPrice === "number" && Number.isFinite(line.totalPrice) && (
                        <span style={{ fontWeight: 700 }}>₹{formatRupees(line.totalPrice)}</span>
                      )}
                    </div>
                    {line.modifiersText && (
                      <div style={{ fontSize: "12px", color: "#786a63", marginTop: "2px" }}>{line.modifiersText}</div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {typeof activeOrder.totalAmount === "number" && Number.isFinite(activeOrder.totalAmount) && activeOrder.totalAmount > 0 && (
              <div
                style={{ display: "flex", justifyContent: "space-between", margin: "0 4px 16px 4px", fontSize: "14px", fontWeight: 800 }}
                data-testid="pos-qr-order-total"
              >
                <span>{t("qrMenu.orderTotal")}</span>
                <span>₹{formatRupees(activeOrder.totalAmount)}</span>
              </div>
            )}

            {/* POS-067: Pay now for an unsettled order - Razorpay Checkout with the order the API created, settled only by verify-payment */}
            {(canPayNow(activeOrder) || paidNow) && (
              <QrPayNow
                tenantSlug={tenantSlug}
                tenantName={menu?.tenantName ?? "Atlas"}
                orderNumber={activeOrder.orderNumber}
                amountDue={activeOrder.amountDue ?? 0}
                onPaid={() => { setPaidNow(true); void reloadActiveOrder(); }}
              />
            )}

            {activeOrder.whatsAppUpdates && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "8px",
                  backgroundColor: "#f0fdf4",
                  border: "1px solid #bbf7d0",
                  padding: "10px 14px",
                  borderRadius: "10px",
                  fontSize: "13px",
                  color: "#166534",
                  marginBottom: "16px",
                }}
              >
                <MessageSquare size={16} />
                <span>{t("qrMenu.whatsappUpdatesActive")}</span>
              </div>
            )}

            <button
              onClick={() => { setActiveOrder(null); rememberOrderInUrl(null); }}
              style={{
                width: "100%",
                minHeight: "44px",
                padding: "10px 14px",
                borderRadius: "10px",
                border: "1px solid var(--border-subtle, #cbd5e1)",
                backgroundColor: "var(--bg-surface, #fff)",
                fontWeight: 600,
                fontSize: "14px",
                cursor: "pointer",
              }}
            >
              {t("qrMenu.orderMoreItems")}
            </button>
          </section>
        ) : null}

        {/* POS-137: Kitchen closed banner */}
        {menu?.isKitchenOpen === false && (
          <div
            role="status"
            data-testid="qr-kitchen-closed-banner"
            style={{
              backgroundColor: "#f3f4f6",
              border: "1px solid #d1d5db",
              color: "#374151",
              borderRadius: "12px",
              padding: "12px 14px",
              marginBottom: "14px",
              display: "flex",
              alignItems: "flex-start",
              gap: "10px",
              fontSize: "13px",
              fontWeight: 600,
              lineHeight: "1.4",
            }}
          >
            <Clock size={18} style={{ flexShrink: 0, marginTop: "1px" }} />
            <div>
              <div>
                {menu.nextOpenLabel
                  ? t("qrMenu.kitchenClosedNextOpen", { nextOpen: menu.nextOpenLabel })
                  : t("qrMenu.kitchenClosed")}
              </div>
              {menu.kitchenHoursSummary && (
                <div style={{ fontSize: "12px", fontWeight: 500, color: "#6b7280", marginTop: "2px" }}>
                  {t("qrMenu.kitchenHours", { hours: menu.kitchenHoursSummary })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* POS-185: Live kitchen closing countdown within 30 minutes of cut-off */}
        {menu?.isKitchenOpen !== false &&
          typeof menu?.kitchenClosesInMinutes === "number" &&
          menu.kitchenClosesInMinutes > 0 &&
          menu.kitchenClosesInMinutes <= 30 && (
          <div
            role="status"
            data-testid="qr-kitchen-closing-countdown"
            style={{
              backgroundColor: "#fffbeb",
              border: "1px solid #f59e0b",
              color: "#92400e",
              borderRadius: "12px",
              padding: "10px 14px",
              marginBottom: "14px",
              display: "flex",
              alignItems: "center",
              gap: "10px",
              fontSize: "13px",
              fontWeight: 600,
              lineHeight: "1.4",
            }}
          >
            <Clock size={16} style={{ flexShrink: 0 }} />
            <span>
              {menu.kitchenClosesInMinutes === 1
                ? t("qrMenu.kitchenClosesInMin", { minutes: menu.kitchenClosesInMinutes })
                : t("qrMenu.kitchenClosesInMins", { minutes: menu.kitchenClosesInMinutes })}
              {menu.lastOrderCutoffMinutes
                ? ` ${t("qrMenu.lastOrderCutoff", { minutes: menu.lastOrderCutoffMinutes })}`
                : ""}
            </span>
          </div>
        )}

        {/* POS-136: Kitchen ordering paused or busy-kitchen extra-wait banner */}
        {orderingPausedBannerText && (
          <div
            role="status"
            data-testid="qr-ordering-paused-banner"
            style={{
              backgroundColor: "#fef3c7",
              border: "1px solid #f59e0b",
              color: "#92400e",
              borderRadius: "12px",
              padding: "12px 14px",
              marginBottom: "14px",
              display: "flex",
              alignItems: "flex-start",
              gap: "10px",
              fontSize: "13px",
              fontWeight: 600,
              lineHeight: "1.4",
            }}
          >
            <Clock size={18} style={{ flexShrink: 0, marginTop: "1px" }} />
            <span>{orderingPausedBannerText}</span>
          </div>
        )}
        {prepBufferBannerText && (
          <div
            role="status"
            data-testid="qr-prep-buffer-banner"
            style={{
              backgroundColor: "#fffbeb",
              border: "1px solid #fde68a",
              color: "#92400e",
              borderRadius: "12px",
              padding: "10px 14px",
              marginBottom: "14px",
              display: "flex",
              alignItems: "center",
              gap: "8px",
              fontSize: "13px",
              fontWeight: 600,
            }}
          >
            <Clock size={16} style={{ flexShrink: 0 }} />
            <span>{prepBufferBannerText}</span>
          </div>
        )}

        {/* Category Tabs */}
        <nav
          style={{
            display: "flex",
            gap: "8px",
            overflowX: "auto",
            paddingBottom: "8px",
            marginBottom: "16px",
            scrollbarWidth: "none",
          }}
          aria-label={t("r5.qrMenu.menuCategories")}
        >
          <button
            onClick={() => setSelectedCategory("ALL")}
            style={{
              minHeight: "44px",
              padding: "10px 14px",
              borderRadius: "22px",
              border: "1px solid",
              borderColor: selectedCategory === "ALL" ? "#9e402a" : "#d8c7b8",
              backgroundColor: selectedCategory === "ALL" ? "#9e402a" : "#fff",
              color: selectedCategory === "ALL" ? "#fff" : "#4a3e39",
              fontSize: "13px",
              fontWeight: 700,
              whiteSpace: "nowrap",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
              cursor: "pointer",
            }}
          >
            {t("qrMenu.allItems")}
          </button>
          {allCategories.map((c) => (
            <button
              key={c.categoryKey}
              onClick={() => setSelectedCategory(c.categoryKey)}
              style={{
                minHeight: "44px",
                padding: "10px 14px",
                borderRadius: "22px",
                border: "1px solid",
                borderColor: selectedCategory === c.categoryKey ? "#9e402a" : "#d8c7b8",
                backgroundColor: selectedCategory === c.categoryKey ? "#9e402a" : "#fff",
                color: selectedCategory === c.categoryKey ? "#fff" : "#4a3e39",
                fontSize: "13px",
                fontWeight: 700,
                whiteSpace: "nowrap",
                display: "inline-flex",
                alignItems: "center",
                gap: "6px",
                flexShrink: 0,
                cursor: "pointer",
              }}
            >
              {c.categoryKey === "FNB" && <Utensils size={14} aria-hidden="true" />}
              {c.categoryKey === "EXPERIENCE" && <Sparkles size={14} aria-hidden="true" />}
              {c.categoryKey === "TRANSPORT" && <Car size={14} aria-hidden="true" />}
              {c.categoryKey === "RETAIL" && <ShoppingBag size={14} aria-hidden="true" />}
              {c.title.split("(")[0].trim()}
            </button>
          ))}
        </nav>

        {/* POS-013: dietary filter chips, shown only when the host has classified at least one dish */}
        {showDietaryChips && (
          <div
            role="group"
            aria-label={t("r5.qrMenu.dietaryFilter")}
            data-testid="qr-dietary-chips"
            style={{ display: "flex", gap: "8px", flexWrap: "wrap", margin: "0 0 14px 0" }}
          >
            {DIETARY_FILTER_CHIPS.map((chip) => {
              const active = dietaryFilter === chip.key;
              return (
                <button
                  key={chip.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDietaryFilter(chip.key)}
                  data-testid={`qr-dietary-chip-${chip.key}`}
                  style={{
                    minHeight: "44px",
                    minWidth: "44px",
                    padding: "8px 14px",
                    borderRadius: "22px",
                    border: "1px solid",
                    borderColor: active ? "#16a34a" : "#d8c7b8",
                    backgroundColor: active ? "#16a34a" : "#fff",
                    color: active ? "#fff" : "#4a3e39",
                    fontSize: "13px",
                    fontWeight: 700,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  {chip.label}
                </button>
              );
            })}
          </div>
        )}

        {/* POS-132: Start of the order banner while cart is empty */}
        {orderStartSuggestion && (
          <div
            data-testid="qr-suggestion-order-start"
            style={{
              backgroundColor: "#fdf7f2",
              border: "1px solid #e7c5ad",
              borderRadius: "12px",
              padding: "12px 14px",
              marginBottom: "14px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "12px",
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: "13px", fontWeight: 700, color: "#1e1b18" }}>
                {orderStartSuggestion.guestText || orderStartSuggestion.offeredItemName}
              </div>
              <div style={{ fontSize: "12px", color: "#786a63" }}>
                {orderStartSuggestion.offeredItemName} · ₹{orderStartSuggestion.offeredItemPrice.toLocaleString("en-IN")}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
              <button
                type="button"
                data-testid={`qr-suggestion-add-${orderStartSuggestion.id}`}
                onClick={() => handleAcceptSuggestion(orderStartSuggestion)}
                style={{ minHeight: "44px", padding: "0 14px", borderRadius: "8px", border: "none", backgroundColor: "#9e402a", color: "#fff", fontWeight: 700, fontSize: "13px", cursor: "pointer" }}
              >
                {t('sweep.plusAdd')}
              </button>
              <button
                type="button"
                data-testid={`qr-suggestion-dismiss-${orderStartSuggestion.id}`}
                onClick={() => handleDismissSuggestion(orderStartSuggestion.id)}
                style={{ minHeight: "44px", padding: "0 10px", borderRadius: "8px", border: "1px solid #d8c7b8", backgroundColor: "#fff", color: "#4a3e39", fontWeight: 600, fontSize: "12px", cursor: "pointer" }}
              >
                {t("qrMenu.noThanks")}
              </button>
            </div>
          </div>
        )}

        {/* Items List */}
        <div style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          {dietaryFilter !== "ALL" &&
            visibleCategories.every((c) => c.items.every((i) => i.isSoldOut86 || !matchesDietaryFilter(i.dietary, dietaryFilter))) && (
              <p data-testid="qr-dietary-empty" style={{ margin: 0, fontSize: "13px", color: "#786a63" }}>
                {t("qrMenu.dietaryFilterEmpty")}
              </p>
            )}
          {visibleCategories.map((cat) => {
            // Filter out items marked IsSoldOut86 (Done When #1)
            const availableItems = cat.items.filter((item) => !item.isSoldOut86 && matchesDietaryFilter(item.dietary, dietaryFilter));
            if (availableItems.length === 0) return null;

            return (
              <section key={cat.categoryKey}>
                <h2
                  style={{
                    fontSize: "16px",
                    fontWeight: 800,
                    margin: "0 0 12px 0",
                    display: "flex",
                    alignItems: "center",
                    gap: "6px",
                    color: "#1e1b18",
                  }}
                >
                  {cat.title}
                </h2>

                <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                  {availableItems.map((item) => {
                    const modifierGroups = parseModifierGroups(item.modifierGroups);
                    const hasModifiers = modifierGroups.length > 0;
                    const orderable = isOrderable(modifierGroups);
                    const isOutsideServingWindow = item.isAvailableNow === false;
                    const blockedBySchedule = isOutsideServingWindow && fulfillAt === "NOW";
                    const hasPortionCap = typeof item.portionsRemaining === "number";
                    const portionsRemaining = hasPortionCap ? Math.max(0, item.portionsRemaining as number) : null;
                    const isPortionExhausted = portionsRemaining === 0;
                    // An item with choices is added through its picker, so its row shows how many are already in the order.
                    const inCartQty = hasModifiers
                      ? cartLines.reduce((sum, l) => (l.item.id === item.id ? sum + l.qty : sum), 0)
                      : cart[String(item.id)]?.qty || 0;
                    const atPortionCap = portionsRemaining !== null && inCartQty >= portionsRemaining;
                    const localized = resolveLocalizedDish(item, locale);

                    return (
                      <div key={item.id}>
                      <div
                        style={{
                          backgroundColor: "#fff",
                          borderRadius: "14px",
                          padding: "14px 16px",
                          border: "1px solid #ebd9c8",
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          boxShadow: "0 2px 6px rgba(0,0,0,0.02)",
                        }}
                        data-testid={`menu-item-${item.id}`}
                      >
                        <div style={{ flex: 1, minWidth: 0, paddingRight: "12px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "6px", marginBottom: "4px" }}>
                            {dietaryMarkColor(item.dietary) && (
                              <span
                                role="img"
                                aria-label={dietaryMarkLabel(item.dietary)}
                                title={dietaryMarkLabel(item.dietary)}
                                data-testid={`menu-item-dietary-${item.id}`}
                                data-dietary={item.dietary}
                                style={{
                                  display: "inline-block",
                                  width: "12px",
                                  height: "12px",
                                  border: `2px solid ${dietaryMarkColor(item.dietary)}`,
                                  padding: "1px",
                                  borderRadius: "2px",
                                  flex: "0 0 auto",
                                }}
                              >
                                <span
                                  style={{
                                    display: "block",
                                    width: "6px",
                                    height: "6px",
                                    borderRadius: "50%",
                                    backgroundColor: dietaryMarkColor(item.dietary) ?? undefined,
                                  }}
                                />
                              </span>
                            )}
                            <h3 style={{ margin: 0, fontSize: "15px", fontWeight: 700, color: "#1e1b18" }}>
                              {localized.name}
                            </h3>
                          </div>

                          {localized.description && (
                            <p
                              style={{
                                margin: "0 0 6px 0",
                                fontSize: "12px",
                                color: "#786a63",
                                lineHeight: "1.4",
                              }}
                            >
                              {localized.description}
                            </p>
                          )}

                          {item.allergens && (
                            <p
                              data-testid={`menu-item-allergens-${item.id}`}
                              style={{ margin: "0 0 6px 0", fontSize: "11px", fontWeight: 700, color: "#92400e" }}
                            >
                              Contains: {item.allergens}
                            </p>
                          )}

                          <span style={{ fontSize: "14px", fontWeight: 800, color: "#9e402a" }}>
                            ₹{item.price.toLocaleString("en-IN")}
                          </span>

                          {isOutsideServingWindow && (
                            <div
                              data-testid={`menu-item-serving-window-${item.id}`}
                              style={{
                                marginTop: "6px",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                                padding: "2px 8px",
                                borderRadius: "999px",
                                backgroundColor: "#f3f4f6",
                                border: "1px solid #d1d5db",
                                color: "#4b5563",
                                fontSize: "11px",
                                fontWeight: 600,
                              }}
                            >
                              <Clock size={11} />
                              <span>{item.servingWindowLabel?.trim() || "Outside serving hours"}</span>
                            </div>
                          )}

                          {portionsRemaining !== null && (
                            <div
                              data-testid={`menu-item-portions-${item.id}`}
                              style={{
                                marginTop: "6px",
                                marginLeft: isOutsideServingWindow ? "6px" : "0",
                                display: "inline-flex",
                                alignItems: "center",
                                padding: "2px 8px",
                                borderRadius: "999px",
                                backgroundColor: isPortionExhausted
                                  ? "#fef2f2"
                                  : portionsRemaining <= 5
                                    ? "#fef3c7"
                                    : "#f3f4f6",
                                border: `1px solid ${
                                  isPortionExhausted ? "#fecaca" : portionsRemaining <= 5 ? "#f59e0b" : "#d1d5db"
                                }`,
                                color: isPortionExhausted ? "#991b1b" : portionsRemaining <= 5 ? "#92400e" : "#4b5563",
                                fontSize: "11px",
                                fontWeight: 700,
                              }}
                            >
                              {isPortionExhausted
                                ? "Sold out for today"
                                : portionsRemaining <= 5
                                  ? `Only ${portionsRemaining} left today`
                                  : `${portionsRemaining} left today`}
                            </div>
                          )}
                        </div>

                        {/* POS-014: dish photo, lazy-loaded at a fixed size so the list does not jump */}
                        {sanitizeGuestImageUrl(item.imageUrl) && (
                          <div style={{ width: "72px", height: "72px", marginRight: "12px", flex: "0 0 auto" }} data-testid={`menu-item-photo-${item.id}`}>
                            <OptimizedImage
                              src={item.imageUrl as string}
                              alt={localized.name}
                              width={72}
                              height={72}
                              sizes="72px"
                              loading="lazy"
                              wrapperClassName="rounded-[10px]"
                              className="h-[72px] w-[72px] rounded-[10px] object-cover"
                            />
                          </div>
                        )}

                        {/* Add / Quantity selector */}
                        <div style={{ flexShrink: 0 }}>
                          {inCartQty > 0 && !hasModifiers ? (
                            <div
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "2px",
                                backgroundColor: "#9e402a",
                                color: "#fff",
                                borderRadius: "10px",
                                padding: 0,
                                overflow: "hidden",
                              }}
                            >
                              <button
                                type="button"
                                onClick={() => handleAdjustQty(String(item.id), -1)}
                                style={{
                                  background: "none",
                                  border: "none",
                                  color: "#fff",
                                  cursor: "pointer",
                                  minWidth: "44px",
                                  minHeight: "44px",
                                  padding: 0,
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                                data-testid={`cart-dec-${item.id}`}
                              >
                                <Minus size={16} />
                              </button>
                              <span style={{ fontWeight: 700, minWidth: "20px", textAlign: "center", fontSize: "14px" }}>
                                {inCartQty}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleAdjustQty(String(item.id), 1)}
                                disabled={atPortionCap}
                                style={{
                                  background: "none",
                                  border: "none",
                                  color: "#fff",
                                  cursor: atPortionCap ? "not-allowed" : "pointer",
                                  opacity: atPortionCap ? 0.45 : 1,
                                  minWidth: "44px",
                                  minHeight: "44px",
                                  padding: 0,
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                }}
                                data-testid={`cart-inc-${item.id}`}
                              >
                                <Plus size={16} />
                              </button>
                            </div>
                          ) : (
                            <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "4px" }}>
                              <button
                                type="button"
                                onClick={() => handleAddToCart(item)}
                                disabled={(hasModifiers && !orderable) || blockedBySchedule || isPortionExhausted}
                                style={{
                                  backgroundColor: "#fff",
                                  border: `1.5px solid ${blockedBySchedule || isPortionExhausted ? "#9ca3af" : "#9e402a"}`,
                                  color: blockedBySchedule || isPortionExhausted ? "#6b7280" : "#9e402a",
                                  minHeight: "44px",
                                  minWidth: "76px",
                                  padding: "10px 14px",
                                  borderRadius: "10px",
                                  fontWeight: 700,
                                  fontSize: "13px",
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  cursor:
                                    (hasModifiers && !orderable) || blockedBySchedule || isPortionExhausted
                                      ? "not-allowed"
                                      : "pointer",
                                  opacity:
                                    (hasModifiers && !orderable) || blockedBySchedule || isPortionExhausted ? 0.55 : 1,
                                }}
                                data-testid={`add-to-cart-${item.id}`}
                              >
                                {isPortionExhausted
                                  ? "Sold out"
                                  : blockedBySchedule
                                    ? "Not served now"
                                    : hasModifiers && !orderable
                                      ? "Unavailable"
                                      : hasModifiers
                                        ? chrome.choose
                                        : chrome.add}
                              </button>
                              {hasModifiers && inCartQty > 0 && (
                                <span style={{ fontSize: "11px", fontWeight: 700, color: "#9e402a" }}>{t("qrMenu.inYourOrder", { count: inCartQty })}</span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                      {hasModifiers && orderable && pickerItemId === item.id && (
                        <ModifierPicker
                          itemId={item.id}
                          itemName={localized.name}
                          groups={modifierGroups}
                          onAdd={(selection) => handlePickerAdd(item, modifierGroups, selection)}
                          onCancel={() => setPickerItemId(null)}
                        />
                      )}
                      {inlineSuggestionForLastItem && lastTriggeredItemId === item.id && (
                        <div
                          data-testid="qr-suggestion-inline"
                          style={{
                            marginTop: "6px",
                            backgroundColor: "#fdf7f2",
                            border: "1px solid #e7c5ad",
                            borderRadius: "10px",
                            padding: "10px 12px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: "10px",
                          }}
                        >
                          <div style={{ fontSize: "13px", fontWeight: 600, color: "#1e1b18" }}>
                            {inlineSuggestionForLastItem.kind === "Upgrade" &&
                            inlineSuggestionForLastItem.offeredItemPrice > item.price
                              ? `Make it ${inlineSuggestionForLastItem.offeredItemName} for ₹${(inlineSuggestionForLastItem.offeredItemPrice - item.price).toLocaleString("en-IN")} more`
                              : `${inlineSuggestionForLastItem.guestText || `Goes well with your ${item.name}`}: ${inlineSuggestionForLastItem.offeredItemName}, ₹${inlineSuggestionForLastItem.offeredItemPrice.toLocaleString("en-IN")}`}
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexShrink: 0 }}>
                            <button
                              type="button"
                              data-testid={`qr-suggestion-add-${inlineSuggestionForLastItem.id}`}
                              onClick={() => handleAcceptSuggestion(inlineSuggestionForLastItem, item)}
                              style={{ minHeight: "44px", padding: "0 14px", borderRadius: "8px", border: "none", backgroundColor: "#9e402a", color: "#fff", fontWeight: 700, fontSize: "12px", cursor: "pointer" }}
                            >
                              {inlineSuggestionForLastItem.kind === "Upgrade" ? "Switch" : "+ Add"}
                            </button>
                            <button
                              type="button"
                              data-testid={`qr-suggestion-dismiss-${inlineSuggestionForLastItem.id}`}
                              onClick={() => handleDismissSuggestion(inlineSuggestionForLastItem.id)}
                              style={{ minHeight: "44px", padding: "0 10px", borderRadius: "8px", border: "1px solid #d8c7b8", backgroundColor: "#fff", color: "#4a3e39", fontWeight: 600, fontSize: "12px", cursor: "pointer" }}
                            >
                              {t("qrMenu.noThanks")}
                            </button>
                          </div>
                        </div>
                      )}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        {/* Floating Cart / Checkout Drawer */}
        {cartCount > 0 && (
          <form
            ref={orderSheetRef}
            onSubmit={handlePlaceOrder}
            style={{
              position: "fixed",
              bottom: 0,
              left: 0,
              right: 0,
              backgroundColor: "#fff",
              borderTop: "2px solid #ebd9c8",
              padding: "16px 16px max(16px, env(safe-area-inset-bottom)) 16px",
              boxShadow: "0 -6px 25px rgba(0,0,0,0.12)",
              zIndex: 99,
              maxHeight: "82vh",
              overflowY: "auto",
              overflowX: "hidden",
              boxSizing: "border-box",
            }}
            data-testid="pos-qr-cart-drawer"
          >
            <div style={{ maxWidth: "680px", margin: "0 auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "12px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <Receipt size={18} color="#9e402a" />
                  <span style={{ fontWeight: 800, fontSize: "16px" }}>{t("qrMenu.yourOrderWithCount", { title: chrome.yourOrder, count: cartCount })}</span>
                </div>
                <span style={{ fontWeight: 800, fontSize: "18px", color: "#9e402a" }} data-testid="pos-qr-total">
                  ₹{cartSubtotal.toLocaleString("en-IN")}
                </span>
              </div>

              {/* POS-017: each line with its chosen options and its price (menu price + deltas); the API prices the order itself */}
              <ul style={{ listStyle: "none", margin: "0 0 12px 0", padding: 0 }} data-testid="pos-qr-cart-lines">
                {cartLines.map((line) => {
                  const localizedCartItem = resolveLocalizedDish(line.item, locale);
                  return (
                  <li
                    key={line.key}
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "10px", padding: "6px 0", borderBottom: "1px solid #f1ebe4" }}
                    data-testid="pos-qr-cart-line"
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: "13px", fontWeight: 700, color: "#1e1b18" }}>{localizedCartItem.name}</div>
                      {line.modifiers.length > 0 && (
                        <div style={{ fontSize: "11px", color: "#786a63", marginTop: "1px" }}>{describeModifiers(line.modifiers)}</div>
                      )}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "6px", flexShrink: 0 }}>
                      <button
                        type="button"
                        aria-label={t("r5.qrMenu.removeOne", { name: localizedCartItem.name })}
                        onClick={() => handleAdjustQty(line.key, -1)}
                        style={{
                          background: "none",
                          border: "1px solid #d8c7b8",
                          borderRadius: "8px",
                          cursor: "pointer",
                          minWidth: "44px",
                          minHeight: "44px",
                          padding: 0,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "#4a3e39",
                        }}
                        data-testid={`line-dec-${line.key}`}
                      >
                        <Minus size={16} />
                      </button>
                      <span style={{ fontWeight: 700, minWidth: "18px", textAlign: "center", fontSize: "14px" }}>{line.qty}</span>
                      <button
                        type="button"
                        aria-label={t("r5.qrMenu.addOneMore", { name: localizedCartItem.name })}
                        onClick={() => handleAdjustQty(line.key, 1)}
                        style={{
                          background: "none",
                          border: "1px solid #d8c7b8",
                          borderRadius: "8px",
                          cursor: "pointer",
                          minWidth: "44px",
                          minHeight: "44px",
                          padding: 0,
                          display: "inline-flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "#4a3e39",
                        }}
                        data-testid={`line-inc-${line.key}`}
                      >
                        <Plus size={16} />
                      </button>
                      <span style={{ fontSize: "13px", fontWeight: 700, minWidth: "52px", textAlign: "right" }}>
                        ₹{formatRupees(Math.round(line.unitPrice * 100) * line.qty / 100)}
                      </span>
                    </div>
                  </li>
                  );
                })}
              </ul>

              {/* POS-011: room link / lock notice (the cart is open, so the page-top notice is hidden) */}
              {roomNotice}

              {/* POS-062: takeaway pickup (plain menu link only). No delivery, no address, no fee: the order is paid at the counter when collected. */}
              {takeawayOffered && (
                <div style={{ marginBottom: "14px" }} data-testid="pos-qr-fulfilment">
                  <span style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#64748b", marginBottom: "6px" }}>
                    {t("qrMenu.howWouldYouLikeIt")}
                  </span>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "8px" }}>
                    {[
                      { value: false, label: t("r5.qrMenu.atRestaurant"), testId: "fulfil-here" },
                      { value: true, label: t("r5.qrMenu.takeawayPickup"), testId: "fulfil-takeaway" },
                    ].map((option) => (
                      <button
                        key={option.testId}
                        type="button"
                        aria-pressed={takeaway === option.value}
                        onClick={() => setTakeaway(option.value)}
                        style={{
                          minHeight: "44px",
                          padding: "10px 8px",
                          borderRadius: "10px",
                          border: "1.5px solid",
                          borderColor: takeaway === option.value ? "#9e402a" : "#e2e8f0",
                          backgroundColor: takeaway === option.value ? "#fff5f2" : "#fff",
                          color: takeaway === option.value ? "#9e402a" : "#475569",
                          fontWeight: 700,
                          fontSize: "13px",
                          cursor: "pointer",
                        }}
                        data-testid={option.testId}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {takeawayActive && (
                <div
                  style={{ marginBottom: "14px", padding: "10px 12px", borderRadius: "10px", backgroundColor: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: "12px" }}
                  role="note"
                  data-testid="pos-qr-takeaway-note"
                >
                  {t("qrMenu.takeawayCounterNote")}
                </div>
              )}

              {/* Settlement Options (Done When #2 & #3) */}
              {!takeawayActive && (
              <div style={{ marginBottom: "14px" }}>
                <span style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#64748b", marginBottom: "6px" }}>
                  {t("qrMenu.howWouldYouLikeToPay")}
                </span>

                <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, payMethodCount)}, 1fr)`, gap: "8px" }}>
                  {roomChargeAvailable && (
                    <button
                      type="button"
                      onClick={() => setSettlementMethod("POST_TO_ROOM")}
                      disabled={showVerificationWarning}
                      style={{
                        padding: "10px 8px",
                        borderRadius: "10px",
                        border: "1.5px solid",
                        borderColor: settlementMethod === "POST_TO_ROOM" ? "#9e402a" : "#e2e8f0",
                        backgroundColor: settlementMethod === "POST_TO_ROOM" ? "#fff5f2" : "#fff",
                        color: settlementMethod === "POST_TO_ROOM" ? "#9e402a" : "#475569",
                        fontWeight: 700,
                        fontSize: "12px",
                        cursor: showVerificationWarning ? "not-allowed" : "pointer",
                        opacity: showVerificationWarning ? 0.5 : 1,
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: "4px",
                      }}
                      data-testid="settle-post-to-room"
                    >
                      <ShieldCheck size={18} />
                      {chrome.postToRoom}
                    </button>
                  )}

                  {offerPayNow && (
                  <button
                    type="button"
                    onClick={() => setSettlementMethod("PAY_NOW_UPI")}
                    style={{
                      padding: "10px 8px",
                      borderRadius: "10px",
                      border: "1.5px solid",
                      borderColor: settlementMethod === "PAY_NOW_UPI" ? "#9e402a" : "#e2e8f0",
                      backgroundColor: settlementMethod === "PAY_NOW_UPI" ? "#fff5f2" : "#fff",
                      color: settlementMethod === "PAY_NOW_UPI" ? "#9e402a" : "#475569",
                      fontWeight: 700,
                      fontSize: "12px",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "4px",
                    }}
                    data-testid="settle-pay-now-upi"
                  >
                    <Smartphone size={18} />
                    {chrome.payNow}
                  </button>
                  )}

                  {offerPayOnDelivery && (
                  <button
                    type="button"
                    onClick={() => setSettlementMethod("PAY_ON_DELIVERY")}
                    style={{
                      padding: "10px 8px",
                      borderRadius: "10px",
                      border: "1.5px solid",
                      borderColor: settlementMethod === "PAY_ON_DELIVERY" ? "#9e402a" : "#e2e8f0",
                      backgroundColor: settlementMethod === "PAY_ON_DELIVERY" ? "#fff5f2" : "#fff",
                      color: settlementMethod === "PAY_ON_DELIVERY" ? "#9e402a" : "#475569",
                      fontWeight: 700,
                      fontSize: "12px",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "4px",
                    }}
                    data-testid="settle-pay-on-delivery"
                  >
                    <Utensils size={18} />
                    {t("qrMenu.payOnDelivery")}
                  </button>
                  )}
                </div>
              </div>
              )}

              {/* Room Charge Anti-Abuse Guardrail Field (Done When #2) */}
              {settlementMethod === "POST_TO_ROOM" && roomChargeAvailable && (
                <div
                  style={{
                    backgroundColor: "#fdf8f6",
                    border: "1px solid #ebd9c8",
                    padding: "12px 14px",
                    borderRadius: "10px",
                    marginBottom: "12px",
                  }}
                  data-testid="pos-qr-room-guardrail-section"
                >
                  <label
                    htmlFor="pos-qr-verification-code"
                    style={{ display: "block", fontSize: "12px", fontWeight: 700, color: "#1e1b18", marginBottom: "4px" }}
                  >
                    {t("qrMenu.securityVerificationFor", { target: targetHeading })}
                  </label>
                  <p style={{ margin: "0 0 8px 0", fontSize: "11px", color: "#786a63" }}>
                    {t("qrMenu.securityVerificationFolioHint")}
                  </p>
                  <input
                    id="pos-qr-verification-code"
                    type="text"
                    required
                    maxLength={8}
                    placeholder={t("qrMenu.verificationCodePlaceholder")}
                    value={verificationCode}
                    onChange={(e) => { setVerificationCode(e.target.value); setVerificationError(null); }}
                    style={{
                      width: "100%",
                      minHeight: "44px",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1px solid var(--border-input, #cbd5e1)",
                      fontSize: "16px",
                      fontWeight: 600,
                      boxSizing: "border-box",
                    }}
                    data-testid="pos-qr-verification-input"
                  />
                  {verifiedRoom && (
                    <div style={{ marginTop: "12px" }} data-testid="pos-qr-verified-stay">
                      <p style={{ margin: "0 0 8px", fontSize: "12px", overflowWrap: "anywhere" }}>
                        {t("qrMenu.verifiedStayLabel")} <strong>{verifiedRoom.chargedStayLabel}</strong>{t("qrMenu.chooseBedForOrder")}
                      </p>
                      <label htmlFor="pos-qr-bed" style={{ display: "block", fontSize: "12px", fontWeight: 700, marginBottom: "4px" }}>{t("qrMenu.bedToCharge")}</label>
                      <select id="pos-qr-bed" data-testid="pos-qr-bed-select" required value={selectedBed}
                        onChange={(e) => { setSelectedBed(e.target.value); setVerificationError(null); }}
                        style={{ width: "100%", minHeight: "44px", padding: "10px 12px", borderRadius: "8px", border: "1px solid var(--border-input, #cbd5e1)", backgroundColor: "var(--bg-surface, #fff)", fontSize: "16px" }}>
                        <option value="">{t("qrMenu.chooseBedOption")}</option>
                        {verifiedRoom.bedOptions.map((bed) => <option key={bed} value={bed}>{bed}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              )}

              {/* Walk-in / Contact Details */}
              {settlementMethod !== "POST_TO_ROOM" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mb-3">
                  <input
                    type="text"
                    placeholder={takeawayActive ? t('contactUs.namePlaceholder') : t('sweep.yourNameOptional')}
                    aria-required={takeawayActive}
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    style={{
                      width: "100%",
                      minWidth: 0,
                      minHeight: "44px",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1px solid var(--border-input, #cbd5e1)",
                      fontSize: "16px",
                      boxSizing: "border-box",
                    }}
                    data-testid="pos-qr-guest-name"
                  />
                  <input
                    type="tel"
                    inputMode="tel"
                    placeholder={takeawayActive ? t('sweep.mobileNumber2') : t('sweep.mobileNumberOptional')}
                    aria-required={takeawayActive}
                    value={guestPhone}
                    onChange={(e) => setGuestPhone(e.target.value)}
                    style={{
                      width: "100%",
                      minWidth: 0,
                      minHeight: "44px",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1px solid var(--border-input, #cbd5e1)",
                      fontSize: "16px",
                      boxSizing: "border-box",
                    }}
                    data-testid="pos-qr-guest-phone"
                  />
                </div>
              )}

              {/* POS-047 L3: optional promo code (not offered on a room charge, which the server refuses a code on) */}
              {settlementMethod !== "POST_TO_ROOM" && (
                <div style={{ marginBottom: "12px" }}>
                  <label style={{ display: "block", fontSize: "12px", color: "#475569", marginBottom: "4px" }} htmlFor="pos-qr-promo-code">
                    {t("qrMenu.promoCodeOptional")}
                  </label>
                  <input
                    id="pos-qr-promo-code"
                    type="text"
                    autoCapitalize="characters"
                    autoComplete="off"
                    maxLength={32}
                    placeholder={t("qrMenu.promoCodePlaceholder")}
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    style={{
                      width: "100%",
                      minHeight: "44px",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1px solid var(--border-input, #cbd5e1)",
                      fontSize: "16px",
                      boxSizing: "border-box",
                      textTransform: "uppercase",
                    }}
                    data-testid="pos-qr-promo-code"
                  />
                  <div style={{ fontSize: "11px", color: "#64748b", marginTop: "4px" }}>
                    {t("qrMenu.promoDiscountHint")}
                  </div>
                </div>
              )}

              {/* Special Instructions & WhatsApp Option */}
              <div style={{ marginBottom: "12px" }}>
                <label style={{ display: "block", fontSize: "12px", color: "#475569", marginBottom: "4px" }} htmlFor="pos-qr-fulfill-at">
                  {t("qrMenu.fulfillAt")}
                </label>
                <select
                  id="pos-qr-fulfill-at"
                  value={fulfillAt}
                  onChange={(e) => setFulfillAt(e.target.value as FulfillAtMode)}
                  style={{
                    width: "100%",
                    minHeight: "44px",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: "1px solid var(--border-input, #cbd5e1)",
                    fontSize: "16px",
                    marginBottom: "8px",
                    boxSizing: "border-box",
                    backgroundColor: "var(--bg-surface, #fff)",
                  }}
                  data-testid="pos-qr-fulfill-at"
                >
                  <option value="NOW">{t("qrMenu.fulfillAsap")}</option>
                  {FULFILL_SLOTS.map((s) => (
                    <option key={s.mode} value={s.mode}>
                      {t("qrMenu.scheduleForLaterSlot", { label: t(s.labelKey) })}
                    </option>
                  ))}
                  <option value="CUSTOM">{t("qrMenu.scheduleForLaterCustom")}</option>
                </select>
                {fulfillAt === "CUSTOM" && (
                  <input
                    type="time"
                    value={customFulfillTime}
                    onChange={(e) => setCustomFulfillTime(e.target.value)}
                    style={{
                      width: "100%",
                      minHeight: "44px",
                      padding: "10px 12px",
                      borderRadius: "8px",
                      border: "1px solid var(--border-input, #cbd5e1)",
                      fontSize: "16px",
                      marginBottom: "8px",
                      boxSizing: "border-box",
                    }}
                    data-testid="pos-qr-fulfill-custom-time"
                    aria-label={t("r5.qrMenu.serveAt")}
                  />
                )}
                <input
                  type="text"
                  placeholder={t("qrMenu.kitchenInstructionsPlaceholder")}
                  value={orderNotes}
                  onChange={(e) => setOrderNotes(e.target.value)}
                  style={{
                    width: "100%",
                    minHeight: "44px",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    border: "1px solid var(--border-input, #cbd5e1)",
                    fontSize: "16px",
                    marginBottom: "8px",
                    boxSizing: "border-box",
                  }}
                  data-testid="pos-qr-notes-input"
                />

                <label style={{ display: "flex", alignItems: "center", gap: "10px", minHeight: "44px", fontSize: "13px", color: "#475569", cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={whatsAppUpdates}
                    onChange={(e) => setWhatsAppUpdates(e.target.checked)}
                    style={{ width: "18px", height: "18px", flexShrink: 0 }}
                  />
                  <span>{t("qrMenu.receiveWhatsappUpdates")}</span>
                </label>
              </div>

              {/* Verification / Server Error Banner */}
              {cartSuggestionRows.length > 0 && (
                <div
                  data-testid="qr-cart-suggestions"
                  style={{
                    marginBottom: "12px",
                    padding: "10px 12px",
                    borderRadius: "10px",
                    backgroundColor: "#fdf7f2",
                    border: "1px solid #e7c5ad",
                  }}
                >
                  <div style={{ fontSize: "12px", fontWeight: 700, color: "#786a63", marginBottom: "6px" }}>
                    {t("qrMenu.addToYourOrder")}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {cartSuggestionRows.map((s) => (
                      <div key={s.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                        <span style={{ fontSize: "13px", fontWeight: 600, color: "#1e1b18" }}>
                          {s.offeredItemName} · ₹{s.offeredItemPrice.toLocaleString("en-IN")}
                        </span>
                        <div style={{ display: "flex", gap: "6px", flexShrink: 0 }}>
                          <button
                            type="button"
                            data-testid={`qr-cart-suggestion-add-${s.id}`}
                            onClick={() => handleAcceptSuggestion(s)}
                            style={{ minHeight: "44px", padding: "0 12px", borderRadius: "8px", border: "none", backgroundColor: "#9e402a", color: "#fff", fontWeight: 700, fontSize: "12px", cursor: "pointer" }}
                          >
                            {t('sweep.plusAdd')}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDismissSuggestion(s.id)}
                            style={{ minHeight: "44px", padding: "0 10px", borderRadius: "8px", border: "1px solid #d8c7b8", backgroundColor: "#fff", color: "#4a3e39", fontWeight: 600, fontSize: "12px", cursor: "pointer" }}
                          >
                            {t("qrMenu.noThanks")}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {verificationError && (
                <div
                  style={{
                    backgroundColor: "#fef2f2",
                    border: "1px solid #fecaca",
                    color: "#991b1b",
                    padding: "10px 12px",
                    borderRadius: "8px",
                    fontSize: "12px",
                    display: "flex",
                    alignItems: "center",
                    gap: "8px",
                    marginBottom: "12px",
                  }}
                  data-testid="pos-qr-room-verification-error"
                >
                  <AlertCircle size={16} />
                  <span>{verificationError}</span>
                  {attemptsRemaining !== null && attemptsRemaining > 0 && (
                    <span style={{ fontWeight: 700 }} data-testid="pos-qr-attempts-remaining">
                      {attemptsRemaining === 1
                        ? t("qrMenu.attemptsRemainingOne", { count: attemptsRemaining })
                        : t("qrMenu.attemptsRemainingMany", { count: attemptsRemaining })}
                    </span>
                  )}
                </div>
              )}

              {/* Place Order CTA */}
              <button
                type="submit"
                disabled={
                  submitting ||
                  isOrderingPaused ||
                  (settlementMethod === "POST_TO_ROOM" && (showVerificationWarning || !verificationCode.trim()))
                }
                style={{
                  width: "100%",
                  minHeight: "48px",
                  backgroundColor: isOrderingPaused ? "#9ca3af" : "#9e402a",
                  color: "#fff",
                  padding: "12px 16px",
                  borderRadius: "10px",
                  border: "none",
                  fontWeight: 800,
                  fontSize: "15px",
                  cursor: submitting || isOrderingPaused ? "not-allowed" : "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "8px",
                }}
                data-testid="pos-qr-submit-btn"
              >
                {isOrderingPaused
                  ? pauseResumeLabel
                    ? `Ordering resumes at ${pauseResumeLabel}`
                    : "Ordering temporarily paused"
                  : submitting
                    ? "Placing Order..."
                    : takeawayActive
                      ? `Place Takeaway Order • ₹${cartSubtotal.toLocaleString("en-IN")}`
                      : settlementMethod === "POST_TO_ROOM"
                        ? `${chrome.chargeToRoom} • ₹${cartSubtotal.toLocaleString("en-IN")}`
                        : `${chrome.placeOrder} • ₹${cartSubtotal.toLocaleString("en-IN")}`}
                <ArrowRight size={18} />
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
