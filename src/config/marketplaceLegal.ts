/**
 * GUEST-200: who runs atlastays.com. These are facts only the founder can give, so they ship EMPTY and the block
 * stays hidden until the legal name, head office address and complaints officer are all filled in here.
 * Never put a placeholder or a guess in this file.
 */
export const MARKETPLACE_LEGAL = {
  legalName: "",
  headOfficeAddress: "",
  complaintsOfficerName: "",
  complaintsOfficerEmail: "",
  complaintsOfficerPhone: "",
  customerCarePhone: "",
};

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

