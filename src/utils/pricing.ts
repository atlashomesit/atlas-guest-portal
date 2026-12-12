import pricingConfig, { type PricingConfig, type UnitType } from "../config/pricing.config";
import { getGlobalDiscountPercent } from "@/runtime-config";

type CalculateNightlyPriceInput = {
  unitType: UnitType;
  checkInDate: Date | string;
  guests?: number;
  /**
   * TASK-102396: infants under 2 stay free and never trigger extra-bed fees.
   * Callers passing a real party composition put the infant headcount here; it is
   * excluded from the bedding count before the over-capacity fee is computed.
   * (Mirrors `extraBedPolicy.extraBedsRequired`; capacity validation elsewhere
   * still sees the full party — this only affects the fee.)
   */
  infants?: number;
};

export type NightlyPriceBreakdown = {
  baseNightlyPrice: number;
  discountAmount: number;
  discountedNightlyPrice: number;
  dateMultiplier: number;
  extraGuestFee: number;
  finalNightlyPrice: number;
  currency: string;
  appliedDiscountPercent: number;
  includedGuests: number;
  dateKey: string;
  hasSpecialDateMultiplier: boolean;
  isNewYearsEve: boolean;
};

interface ImportMetaEnv {
  [key: string]: unknown;
}

interface ProcessEnv {
  [key: string]: string | undefined;
}

const getEnvValue = (key: string): string | undefined => {
  if (typeof process !== "undefined") {
    const env = (process as { env?: ProcessEnv }).env;
    const value = env?.[key];
    if (typeof value === "string") return value;
  }

  if (typeof import.meta !== "undefined") {
    const env = (import.meta as { env?: ImportMetaEnv }).env;
    const value = env?.[key];
    if (typeof value === "string") return value;
  }

  return undefined;
};

const parseEnvDateMultipliers = (config: PricingConfig): Record<string, number> => {
  const envValue = getEnvValue("VITE_DATE_MULTIPLIERS_JSON");
  if (!envValue) return config.dateMultipliers;

  try {
    const parsed = JSON.parse(envValue);
    if (parsed && typeof parsed === "object") {
      const sanitized = Object.entries(parsed).reduce<Record<string, number>>((acc, [key, value]) => {
        const numericValue = Number(value);
        if (Number.isFinite(numericValue)) {
          acc[key] = numericValue;
        }
        return acc;
      }, {});

      return Object.keys(sanitized).length > 0 ? sanitized : config.dateMultipliers;
    }
    return config.dateMultipliers;
  } catch (error) {
    console.warn("Invalid VITE_DATE_MULTIPLIERS_JSON:", error);
    return config.dateMultipliers;
  }
};

const dateKeyFormatterCache = new Map<string, Intl.DateTimeFormat>();

const formatDateKey = (date: Date, timezone: string): string => {
  let formatter = dateKeyFormatterCache.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      month: "2-digit",
      day: "2-digit",
    });
    if (dateKeyFormatterCache.size >= 32) dateKeyFormatterCache.clear();
    dateKeyFormatterCache.set(timezone, formatter);
  }

  const parts = formatter.formatToParts(date);
  const month = parts.find((part) => part.type === "month")?.value ?? "";
  const day = parts.find((part) => part.type === "day")?.value ?? "";

  return `${month}-${day}`;
};

const applyRounding = (value: number, { mode, decimalPlaces }: PricingConfig["rounding"]): number => {
  const factor = 10 ** decimalPlaces;
  if (mode === "up") return Math.ceil(value * factor) / factor;
  if (mode === "down") return Math.floor(value * factor) / factor;
  return Math.round(value * factor) / factor;
};

const getIncludedGuests = (unitType: UnitType): number => {
  return (
    pricingConfig.includedGuestsByUnitType[unitType] ??
    pricingConfig.includedGuestsByUnitType.default ??
    pricingConfig.includedGuestsByUnitType["1bhk"] ??
    2
  );
};

const getExtraGuestFee = (unitType: UnitType): number => {
  return pricingConfig.extraGuestFeeByUnitType?.[unitType] ?? 0;
};

export const inferUnitType = (property: {
  id?: string | number;
  property_name?: string;
  name?: string;
  unitType?: UnitType;
  unit_type?: UnitType;
  metadata?: { unitType?: UnitType; unit_type?: UnitType };
  property_metadata?: { unitType?: UnitType; unit_type?: UnitType };
}): UnitType => {
  const unitTypeFromMetadata =
    property.metadata?.unitType ??
    property.metadata?.unit_type ??
    property.property_metadata?.unitType ??
    property.property_metadata?.unit_type ??
    property.unitType ??
    property.unit_type;

  if (typeof unitTypeFromMetadata === "string" && unitTypeFromMetadata.trim()) {
    return unitTypeFromMetadata.toLowerCase() as UnitType;
  }

  const derivedName = property.property_name || property.name || "";
  const normalized = derivedName.toLowerCase();

  if (normalized.includes("penthouse")) {
    return "penthouse";
  }

  return "1bhk";
};

export const calculateNightlyPrice = ({
  unitType,
  checkInDate,
  guests,
  infants,
}: CalculateNightlyPriceInput): NightlyPriceBreakdown => {
  const validDate = new Date(checkInDate);
  if (Number.isNaN(validDate.getTime())) {
    throw new Error("Invalid check-in date supplied to calculateNightlyPrice");
  }

  const discountPercent = getGlobalDiscountPercent();
  const dateMultipliers = parseEnvDateMultipliers(pricingConfig);
  const baseNightlyPrice = pricingConfig.baseNightlyPriceByUnitType[unitType];

  if (!baseNightlyPrice) {
    throw new Error(`No base price configured for unit type: ${unitType}`);
  }

  const includedGuests = getIncludedGuests(unitType);
  const extraGuestFee = getExtraGuestFee(unitType);
  const guestCount = Math.max(guests ?? includedGuests, 1);
  // TASK-102396: infants (under 2) need no bedding — exclude them before the
  // over-capacity fee so 2 adults + 1 infant in a 2-capacity unit is charged 0.
  const infantHeadcount = Math.max(Math.floor(infants ?? 0), 0);
  const billableGuests = Math.max(guestCount - infantHeadcount, 1);
  const extraGuests = Math.max(0, billableGuests - includedGuests);
  const extraGuestCharge = extraGuests > 0 ? extraGuests * extraGuestFee : 0;

  const discountAmount = (baseNightlyPrice * discountPercent) / 100;
  const discountedNightlyPrice = baseNightlyPrice - discountAmount;

  const dateKey = formatDateKey(validDate, pricingConfig.timezone);
  const dateMultiplier = dateMultipliers[dateKey] ?? 1;
  const subtotalBeforeMultiplier = discountedNightlyPrice + extraGuestCharge;
  const finalNightlyPrice = applyRounding(
    subtotalBeforeMultiplier * dateMultiplier,
    pricingConfig.rounding,
  );
  const hasSpecialDateMultiplier = dateMultiplier > 1;

  return {
    baseNightlyPrice,
    discountAmount,
    discountedNightlyPrice,
    dateMultiplier,
    extraGuestFee: extraGuestCharge,
    finalNightlyPrice,
    currency: pricingConfig.currency,
    appliedDiscountPercent: discountPercent,
    includedGuests,
    dateKey,
    hasSpecialDateMultiplier,
    isNewYearsEve: dateKey === "12-31" && hasSpecialDateMultiplier,
  };
};

export const getEffectiveDiscountPercent = (): number => getGlobalDiscountPercent();
