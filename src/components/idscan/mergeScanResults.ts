import {
  emptyIdScanFields,
  type IdScanDocumentChoice,
  type IdScanDocumentType,
  type IdScanFields,
  type IdScanResult,
} from "./idScanTypes";

export interface MergedScan {
  fields: IdScanFields;
  documentType: IdScanDocumentType;
  yearOfBirth: number | null;
  scanned: boolean;
  confidence: number;
  warnings: string[];
  swapped: boolean;
}

const DEFAULT_TYPE_FOR_CHOICE: Record<IdScanDocumentChoice, IdScanDocumentType> = {
  aadhaar: "aadhaar_front",
  passport: "passport",
  other_id: "driving_licence",
};

const usable = (r: IdScanResult | null | undefined): r is IdScanResult =>
  !!r && r.documentType !== "unknown";

const s = (v: string | null | undefined): string => (v ?? "").trim();

export function mergeScanResults(
  choice: IdScanDocumentChoice,
  frontResult: IdScanResult | null,
  backResult: IdScanResult | null,
): MergedScan {
  let front = frontResult;
  let back = backResult;
  let swapped = false;
  if (choice === "aadhaar" && front?.documentType === "aadhaar_back" && back?.documentType === "aadhaar_front") {
    [front, back] = [back, front];
    swapped = true;
  }

  const primary = usable(front) ? front : usable(back) ? back : null;
  const secondary = primary === front ? (usable(back) ? back : null) : null;
  const sides = [primary, secondary].filter((r): r is IdScanResult => !!r);

  const fields = emptyIdScanFields();
  const warnings = new Set<string>();
  for (const r of sides) for (const w of r.warnings) warnings.add(w);

  const pick = (get: (r: IdScanResult) => string | null | undefined): string => {
    for (const r of sides) {
      const v = s(get(r));
      if (v) return v;
    }
    return "";
  };

  fields.fullName = pick((r) => r.fullName);
  fields.dateOfBirth = pick((r) => r.dateOfBirth);
  fields.gender = (pick((r) => r.gender) as IdScanFields["gender"]) || "";
  fields.maskedIdNumber = pick((r) => r.maskedIdNumber);
  fields.nationalityName = pick((r) => r.nationalityName);
  fields.expiryDate = pick((r) => r.expiryDate);

  const addressSides = [back, front].filter(usable);
  const firstFrom = (get: (r: IdScanResult) => string | null | undefined): string => {
    for (const r of addressSides) {
      const v = s(get(r));
      if (v) return v;
    }
    return "";
  };
  fields.address = firstFrom((r) => r.address);
  fields.pincode = firstFrom((r) => r.pincode);

  const yearOfBirth = fields.dateOfBirth ? null : (sides.map((r) => r.yearOfBirth).find((y) => typeof y === "number") ?? null);
  const documentType: IdScanDocumentType = primary ? primary.documentType : DEFAULT_TYPE_FOR_CHOICE[choice];
  const scanned = sides.some((r) => !!s(r.fullName) || !!s(r.maskedIdNumber));
  const confidence = sides.length ? sides.reduce((sum, r) => sum + r.confidenceScore, 0) / sides.length : 0;

  return { fields, documentType, yearOfBirth, scanned, confidence, warnings: [...warnings], swapped };
}
