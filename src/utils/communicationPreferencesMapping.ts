export interface CommunicationPreferenceForm {
  transactional: boolean;
  checkInCheckoutReminders: boolean;
  postStayReviewRequest: boolean;
  promotionalOffers: boolean;
  marketingWhatsApp: boolean;
  marketingEmail: boolean;
  marketingSms: boolean;
  isErased?: boolean;
}

export function normalizeCommunicationPreferences(
  raw: Record<string, unknown> | null | undefined,
): CommunicationPreferenceForm {
  const src = raw ?? {};
  const fallbackPromo = Boolean(
    src.promotionalOffers ?? src.marketingOffers ?? src.marketing ?? false,
  );
  const marketingWhatsApp =
    src.marketingWhatsApp !== undefined && src.marketingWhatsApp !== null
      ? Boolean(src.marketingWhatsApp)
      : fallbackPromo;
  const marketingEmail =
    src.marketingEmail !== undefined && src.marketingEmail !== null
      ? Boolean(src.marketingEmail)
      : fallbackPromo;
  const marketingSms =
    src.marketingSms !== undefined && src.marketingSms !== null
      ? Boolean(src.marketingSms)
      : fallbackPromo;

  return {
    transactional: src.transactional !== undefined ? Boolean(src.transactional) : true,
    checkInCheckoutReminders: Boolean(
      src.checkInCheckoutReminders ?? src.stayReminders ?? src.preArrivalReminders ?? true,
    ),
    postStayReviewRequest: Boolean(
      src.postStayReviewRequest ?? src.reviewRequests ?? src.postStayFeedback ?? true,
    ),
    promotionalOffers: marketingWhatsApp || marketingEmail || marketingSms,
    marketingWhatsApp,
    marketingEmail,
    marketingSms,
    isErased: Boolean(src.isErased ?? false),
  };
}
