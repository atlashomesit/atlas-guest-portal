/**
 * Types and small pure helpers for the guest ID scanner (camera/photo -> `POST /api/public/checkin/{bookingRef}/scan-id` -> guest review -> save).
 *
 * DATA MINIMISATION: the server only ever returns a MASKED ID number, and the UI never asks for or sends a full one.
 */

export type IdScanDocumentType =
  | "aadhaar_front"
  | "aadhaar_back"
  | "passport"
  | "driving_licence"
  | "voter_id"
  | "unknown";

export type IdScanDocumentChoice = "aadhaar" | "passport" | "other_id";

export type IdScanGender = "Male" | "Female" | "Other";

export interface IdScanResult {
  documentType: IdScanDocumentType;
  fullName: string | null;
  dateOfBirth: string | null;
  yearOfBirth: number | null;
  gender: IdScanGender | null;
  maskedIdNumber: string | null;
  nationality: string | null;
  nationalityName: string | null;
  address: string | null;
  pincode: string | null;
  expiryDate: string | null;
  confidenceScore: number;
  warnings: string[];
  provider?: string;
}

export interface IdScanFields {
  fullName: string;
  dateOfBirth: string;
  gender: "" | IdScanGender;
  maskedIdNumber: string;
  nationalityName: string;
  address: string;
  pincode: string;
  expiryDate: string;
}

export interface IdScanConfirmed {
  documentType: IdScanDocumentType;
  front: File;
  back?: File;
  fields: IdScanFields;
  scanned: boolean;
  confidenceScore: number;
  warnings: string[];
}

export const ID_SCAN_DOCUMENT_LABEL: Record<IdScanDocumentType, string> = {
  aadhaar_front: "Aadhaar — front",
  aadhaar_back: "Aadhaar — back",
  passport: "Passport",
  driving_licence: "Driving licence",
  voter_id: "Voter ID",
  unknown: "ID document",
};

export function idScanShortLabel(type: IdScanDocumentType): string {
  switch (type) {
    case "aadhaar_front":
    case "aadhaar_back":
      return "Aadhaar";
    case "passport":
      return "Passport";
    case "driving_licence":
      return "Driving licence";
    case "voter_id":
      return "Voter ID";
    default:
      return "ID";
  }
}

export function isAadhaarType(type: IdScanDocumentType): boolean {
  return type === "aadhaar_front" || type === "aadhaar_back";
}

export function idMaskPrefix(type: IdScanDocumentType): string {
  return isAadhaarType(type) ? "XXXX-XXXX-" : "XXXX-";
}

export function sanitizeLast4(input: string): string {
  return (input ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(-4);
}

export function last4OfMasked(masked: string | null | undefined): string {
  const tail = (masked ?? "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();
  if (!tail) return "";
  const real = tail.replace(/^X+/, "");
  return real ? real.slice(-4) : "";
}

export function buildMaskedNumber(last4: string, type: IdScanDocumentType): string {
  const tail = sanitizeLast4(last4);
  return tail ? `${idMaskPrefix(type)}${tail}` : "";
}

export const ID_SCAN_WARNING_TEXT: Record<string, { text: string; severity: "warning" | "info" }> = {
  low_ocr_confidence: { text: "The photo was hard to read. Please check every field.", severity: "info" },
  aadhaar_checksum_failed: {
    text: "The Aadhaar number did not pass its built-in check, so a digit may have been misread. Check the last four digits against the card.",
    severity: "warning",
  },
  mrz_checksum_failed: {
    text: "The passport's machine-readable lines did not pass their check digits, so some details may be misread. Check them against the passport.",
    severity: "warning",
  },
  document_type_mismatch: {
    text: "This looks like a different kind of ID than the one you chose. Check the document type below.",
    severity: "info",
  },
  no_id_detected: { text: "No ID could be recognised in the photo.", severity: "info" },
  name_not_found: { text: "The name could not be read.", severity: "info" },
  dob_not_found: { text: "The date of birth could not be read.", severity: "info" },
  id_number_not_found: { text: "The ID number could not be read.", severity: "info" },
  document_expired: { text: "This document appears to have expired.", severity: "warning" },
};

export type IdScanConfidenceBand = "high" | "medium" | "low";

export function idScanConfidenceBand(score: number): IdScanConfidenceBand {
  if (score >= 0.85) return "high";
  if (score >= 0.6) return "medium";
  return "low";
}

export const ID_SCAN_CONFIDENCE_LABEL: Record<IdScanConfidenceBand, string> = {
  high: "Read with high confidence",
  medium: "Please check each field",
  low: "Low confidence — verify everything",
};

export function emptyIdScanFields(): IdScanFields {
  return {
    fullName: "",
    dateOfBirth: "",
    gender: "",
    maskedIdNumber: "",
    nationalityName: "",
    address: "",
    pincode: "",
    expiryDate: "",
  };
}
