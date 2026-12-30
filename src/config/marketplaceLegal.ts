/* eslint-disable atlas-brand/no-atlas-string-leak -- GUEST-200 / Razorpay website approval (founder-confirmed 2026-12-30): atlastays.com marketplace operator disclosure; strictly gated on marketplace mode and never rendered on white-label host sites */
/**
 * GUEST-200: who runs atlastays.com. Founder-confirmed legal entity, head office,
 * customer care, and complaints officer details (2026-12-30).
 * Rendered only on atlastays.com / marketplace mode — never on a host's own website.
 */
export const MARKETPLACE_LEGAL = {
  legalName: "Atlas Homes",
  headOfficeAddress: "LIG 165, KPHB 7th Phase, KPHB Colony, Kukatpally, Hyderabad, Telangana 500072",
  complaintsOfficerName: "Sreekar Atla",
  complaintsOfficerEmail: "privacy@atlastays.com",
  customerCarePhone: "+91-70324-31991",
  secondaryPhone: "+91-70324-93290",
  complaintsOfficerPhone: "+91-70324-93290",
};
/* eslint-enable atlas-brand/no-atlas-string-leak */

/**
 * GUEST-204: Single publish flag for the draft atlastays.com marketplace Terms,
 * Refund/Policies, and Privacy text (`src/content/legal/marketplaceLegalDraft.ts`).
 *
 * MUST remain `false` (default off) until the founder has read the draft text and
 * confirmed the money route (holding and refund wording). Never toggled by URL
 * query parameters in production.
 */
export const MARKETPLACE_LEGAL_DRAFT_FLAGS = {
  enabled: false,
};

export function isMarketplaceLegalDraftEnabled(): boolean {
  return MARKETPLACE_LEGAL_DRAFT_FLAGS.enabled === true;
}

