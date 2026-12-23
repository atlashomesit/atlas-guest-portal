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
 * Where a seller's public legal details are looked up when `<slug>.atlastays.com` does not carry them
 * (the reserved `atlas` slug lives on its own domain).
 */
export const SELLER_DOMAIN_BY_SLUG: Record<string, string> = {
  // eslint-disable-next-line atlas-brand/no-atlas-string-leak -- lookup domain for the atlas seller record, never shown to guests
  atlas: "atlashomestays.com",
};
