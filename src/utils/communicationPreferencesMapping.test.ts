import { describe, expect, it } from "vitest";
import { normalizeCommunicationPreferences } from "./communicationPreferencesMapping";

describe("normalizeCommunicationPreferences (NOTIF-087 + NOTIF-143)", () => {
  it("maps canonical, alias, and per-channel preference categories accurately", () => {
    expect(
      normalizeCommunicationPreferences({
        transactional: true,
        stayReminders: false,
        reviewRequests: false,
        marketingOffers: true,
      }),
    ).toEqual({
      transactional: true,
      checkInCheckoutReminders: false,
      postStayReviewRequest: false,
      promotionalOffers: true,
      marketingWhatsApp: true,
      marketingEmail: true,
      marketingSms: true,
      isErased: false,
    });
  });

  it("preserves explicit false per-channel values even when promotionalOffers is true", () => {
    expect(
      normalizeCommunicationPreferences({
        transactional: true,
        checkInCheckoutReminders: true,
        postStayReviewRequest: true,
        promotionalOffers: true,
        marketingWhatsApp: false,
        marketingEmail: true,
        marketingSms: true,
      }),
    ).toEqual({
      transactional: true,
      checkInCheckoutReminders: true,
      postStayReviewRequest: true,
      promotionalOffers: true,
      marketingWhatsApp: false,
      marketingEmail: true,
      marketingSms: true,
      isErased: false,
    });
  });

  it("preserves explicit false values on canonical keys", () => {
    expect(
      normalizeCommunicationPreferences({
        transactional: true,
        checkInCheckoutReminders: false,
        postStayReviewRequest: false,
        promotionalOffers: false,
      }),
    ).toEqual({
      transactional: true,
      checkInCheckoutReminders: false,
      postStayReviewRequest: false,
      promotionalOffers: false,
      marketingWhatsApp: false,
      marketingEmail: false,
      marketingSms: false,
      isErased: false,
    });
  });
});
