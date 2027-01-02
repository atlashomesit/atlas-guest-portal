import { describe, expect, it, beforeEach } from "vitest";
import { _setTenantContextForTests, type TenantInfo } from "./tenantContext";
import {
  applyMarketplaceBrand,
  withTenantBrandInCopy,
  getTenantBrandName,
  getTenantContactEmail,
  isNeutralBrandingMode,
  MARKETPLACE_BRAND_BASELINE,
  NEUTRAL_NO_BRAND_FALLBACK,
} from "./displayBrand";

describe("withTenantBrandInCopy (CPO-001)", () => {
  beforeEach(() => {
    _setTenantContextForTests({
      slug: "starguesthouse",
      name: "Star Guest House",
      brandName: "Star Guest House",
    } as TenantInfo);
  });

  it("uses the brand override for the placeholder when one is given", () => {
    expect(
      withTenantBrandInCopy("Book direct on {{TENANT_BRAND}} — Goa homestays", "Beach Homes"),
    ).toBe("Book direct on Beach Homes — Goa homestays");
  });

  it("replaces {{TENANT_BRAND}} placeholders in static templates", () => {
    expect(withTenantBrandInCopy("Book direct on {{TENANT_BRAND}} — Goa homestays")).toBe(
      "Book direct on Star Guest House — Goa homestays",
    );
  });

  it("leaves copy unchanged when no legacy brand string is present", () => {
    expect(withTenantBrandInCopy("Homestays near the beach")).toBe("Homestays near the beach");
  });
});

// ---------------------------------------------------------------------------
// TASK-4899: Neutral-mode guest-portal skin — no Atlas marks for a Neutral-mode
// tenant, including when zero branding is configured at all. Platform mode
// (Atlas's own tenant, or any tenant where Neutral status can't yet be confirmed
// because the API hasn't shipped `guestCommsBrandingMode`) keeps today's rendering.
// ---------------------------------------------------------------------------
describe("TASK-4899: isNeutralBrandingMode / brand-name+email fallbacks", () => {
  it("isNeutralBrandingMode is false when guestCommsBrandingMode is undefined (API gap, safe default)", () => {
    _setTenantContextForTests({
      slug: "some-tenant",
      name: "",
    } as TenantInfo);
    expect(isNeutralBrandingMode()).toBe(false);
  });

  it("isNeutralBrandingMode is false for Platform mode", () => {
    _setTenantContextForTests({
      slug: "atlas",
      name: "Atlastays",
      guestCommsBrandingMode: "Platform",
    } as TenantInfo);
    expect(isNeutralBrandingMode()).toBe(false);
  });

  it("isNeutralBrandingMode is true for Neutral mode", () => {
    _setTenantContextForTests({
      slug: "gaurav",
      name: "",
      guestCommsBrandingMode: "Neutral",
    } as TenantInfo);
    expect(isNeutralBrandingMode()).toBe(true);
  });

  describe("getTenantBrandName", () => {
    it("neutral-with-branding: uses the tenant's own configured display name unchanged", () => {
      _setTenantContextForTests({
        slug: "gaurav",
        name: "Gaurav Personal",
        brandName: "Gaurav Personal",
        legalContactPack: {
          displayName: "Elsiya Loft",
          showAtlasFooterCredit: false,
          isCustomDomain: false,
        },
        guestCommsBrandingMode: "Neutral",
      } as TenantInfo);
      expect(getTenantBrandName()).toBe("Elsiya Loft");
    });

    it("neutral-no-branding: falls back to the generic property-only name, never an Atlas mark", () => {
      _setTenantContextForTests({
        slug: "brand-new-tenant",
        name: "",
        guestCommsBrandingMode: "Neutral",
      } as TenantInfo);
      const name = getTenantBrandName();
      expect(name).toBe(NEUTRAL_NO_BRAND_FALLBACK);
      expect(name.toLowerCase()).not.toContain("atlas");
    });

    it("platform-mode regression: unset name still falls back to MARKETPLACE_BRAND_BASELINE", () => {
      _setTenantContextForTests({
        slug: "atlas",
        name: "",
        guestCommsBrandingMode: "Platform",
      } as TenantInfo);
      expect(getTenantBrandName()).toBe(MARKETPLACE_BRAND_BASELINE);
    });

    it("API-gap regression: unset name + undefined guestCommsBrandingMode still falls back to MARKETPLACE_BRAND_BASELINE", () => {
      _setTenantContextForTests({
        slug: "some-tenant",
        name: "",
      } as TenantInfo);
      expect(getTenantBrandName()).toBe(MARKETPLACE_BRAND_BASELINE);
    });

    // TASK-7431: business display name outranks short brandName/name
    it("TASK-7431: prefers legalContactPack.displayName over brandName/name", () => {
      _setTenantContextForTests({
        slug: "sunrise",
        name: "Sunrise Short",
        brandName: "Sunrise Short",
        legalContactPack: {
          displayName: "Sunrise Villas Business",
          showAtlasFooterCredit: false,
          isCustomDomain: true,
        },
        guestCommsBrandingMode: "Neutral",
      } as TenantInfo);
      expect(getTenantBrandName()).toBe("Sunrise Villas Business");
    });

    it("TASK-7431: prefers brandNameLong when displayName is absent", () => {
      _setTenantContextForTests({
        slug: "sunrise",
        name: "Sunrise Short",
        brandName: "Sunrise Short",
        brandNameLong: "Sunrise Villas Pvt Ltd",
        guestCommsBrandingMode: "Neutral",
      } as TenantInfo);
      expect(getTenantBrandName()).toBe("Sunrise Villas Pvt Ltd");
    });

    it("TASK-7468: Neutral never publishes Tenants.Name when no business brand is set", () => {
      _setTenantContextForTests({
        slug: "sunrise",
        name: "Sunrise Short",
        brandName: "Sunrise Short",
        guestCommsBrandingMode: "Neutral",
      } as TenantInfo);
      expect(getTenantBrandName()).toBe(NEUTRAL_NO_BRAND_FALLBACK);
    });

    it("TASK-7431: Neutral never falls back to a personal brandName", () => {
      _setTenantContextForTests({
        slug: "millionairesmansion",
        name: "",
        brandName: "mahesh wagh",
        legalContactPack: {
          displayName: "Millionaresmansion",
          legalName: "Millionaresmansion",
          showAtlasFooterCredit: false,
          isCustomDomain: false,
        },
        guestCommsBrandingMode: "Neutral",
      } as TenantInfo);
      expect(getTenantBrandName()).toBe("Millionaresmansion");
    });

    it("TASK-7431: Neutral with only personal brandName uses neutral fallback", () => {
      _setTenantContextForTests({
        slug: "solo-host",
        name: "",
        brandName: "mahesh wagh",
        guestCommsBrandingMode: "Neutral",
      } as TenantInfo);
      expect(getTenantBrandName()).toBe(NEUTRAL_NO_BRAND_FALLBACK);
    });
  });

  describe("getTenantContactEmail", () => {
    it("neutral-with-branding: uses the tenant's own configured email unchanged", () => {
      _setTenantContextForTests({
        slug: "gaurav",
        name: "Elsiya Loft",
        guestCommsBrandingMode: "Neutral",
        legalContactPack: { contactEmail: "stay@elsiyaloft.example", showAtlasFooterCredit: false, isCustomDomain: false },
      } as TenantInfo);
      expect(getTenantContactEmail("support")).toBe("stay@elsiyaloft.example");
    });

    it("neutral-no-branding: omits the email (never the Atlas support/privacy address), even off a custom domain", () => {
      _setTenantContextForTests({
        slug: "brand-new-tenant",
        name: "",
        guestCommsBrandingMode: "Neutral",
        legalContactPack: { showAtlasFooterCredit: false, isCustomDomain: false },
      } as TenantInfo);
      expect(getTenantContactEmail("support")).toBe("");
      expect(getTenantContactEmail("privacy")).toBe("");
    });

    it("platform-mode regression: unset email still falls back to the Atlas support/privacy address", () => {
      _setTenantContextForTests({
        slug: "atlas",
        name: "Atlastays",
        guestCommsBrandingMode: "Platform",
      } as TenantInfo);
      expect(getTenantContactEmail("support")).toContain("atlastays.com");
      expect(getTenantContactEmail("privacy")).toContain("atlastays.com");
    });
  });

  describe("TASK-1040675: applyMarketplaceBrand scrubs all host-specific Tenant 1 fields on marketplace root", () => {
    const leakyMarketplacePayload: TenantInfo = {
      slug: "marketplace",
      name: "Atlas",
      brandName: "Atlas",
      brandNameLong: "Atlas Homes",
      displayMerchantName: "Atlas Homes",
      isMarketplaceRoot: true,
      logoUrl: "https://blob.example.com/atlas-homes-logo.png",
      whatsappBookingPhone: "919999916048",
      mapLocation: { lat: 17.493, lng: 78.399, zoom: 15, markerLabel: "Atlas Homes KPHB" },
      locationContent: { subtitle: "KPHB Phase 1" },
      city: "Raipur",
      hostName: "Sreekar",
      gstin: "22AAAAA0000A1Z5",
      upiVpa: "atlashomes@upi",
      upiQrAssetUrl: "https://blob.example.com/qr.png",
      upiInstructions: "Pay to Atlas Homes",
      legalContactPack: {
        legalName: "Atlas homes",
        displayName: "Atlas E2E Homestay",
        contactEmail: "atlashomeskphb@gmail.com",
        contactPhone: "+91 99999 16048",
        ownerPhone: "+91 99999 16048",
        grievanceOfficerName: "Atlas Host Officer",
        registeredAddress: "E2E GST fixture address, Raipur",
        city: "Raipur",
        state: "Chhattisgarh",
        pincode: "492001",
        gstin: "22AAAAA0000A1Z5",
        showAtlasFooterCredit: true,
        isCustomDomain: false,
      },
    };

    it("scrubs merchant, map, logo, WhatsApp, UPI, and legalContactPack host fields when isMarketplaceRoot is true", () => {
      const scrubbed = applyMarketplaceBrand(leakyMarketplacePayload);
      expect(scrubbed.name).toBe(MARKETPLACE_BRAND_BASELINE);
      expect(scrubbed.brandName).toBe(MARKETPLACE_BRAND_BASELINE);
      expect(scrubbed.brandNameLong).toBe(MARKETPLACE_BRAND_BASELINE);
      expect(scrubbed.displayMerchantName).toBeUndefined();
      expect(scrubbed.logoUrl).toBeUndefined();
      expect(scrubbed.whatsappBookingPhone).toBeUndefined();
      expect(scrubbed.mapLocation).toBeUndefined();
      expect(scrubbed.locationContent).toBeUndefined();
      expect(scrubbed.city).toBeUndefined();
      expect(scrubbed.hostName).toBeUndefined();
      expect(scrubbed.gstin).toBeUndefined();
      expect(scrubbed.upiVpa).toBeUndefined();
      expect(scrubbed.upiQrAssetUrl).toBeUndefined();
      expect(scrubbed.upiInstructions).toBeUndefined();

      expect(scrubbed.legalContactPack?.legalName).toBe(MARKETPLACE_BRAND_BASELINE);
      expect(scrubbed.legalContactPack?.displayName).toBe(MARKETPLACE_BRAND_BASELINE);
      expect(scrubbed.legalContactPack?.contactEmail).toBeUndefined();
      expect(scrubbed.legalContactPack?.contactPhone).toBeUndefined();
      expect(scrubbed.legalContactPack?.ownerPhone).toBeUndefined();
      expect(scrubbed.legalContactPack?.grievanceOfficerName).toBeUndefined();
      expect(scrubbed.legalContactPack?.registeredAddress).toBeUndefined();
      expect(scrubbed.legalContactPack?.city).toBeUndefined();
      expect(scrubbed.legalContactPack?.state).toBeUndefined();
      expect(scrubbed.legalContactPack?.pincode).toBeUndefined();
      expect(scrubbed.legalContactPack?.gstin).toBeUndefined();
      expect(scrubbed.legalContactPack?.showAtlasFooterCredit).toBe(true);
      expect(scrubbed.legalContactPack?.isCustomDomain).toBe(false);
    });

    it("preserves every host field untouched when isMarketplaceRoot is false", () => {
      const hostTenant: TenantInfo = { ...leakyMarketplacePayload, slug: "atlas", isMarketplaceRoot: false };
      const out = applyMarketplaceBrand(hostTenant);
      expect(out).toBe(hostTenant);
      expect(out.displayMerchantName).toBe("Atlas Homes");
      expect(out.mapLocation?.lat).toBe(17.493);
      expect(out.legalContactPack?.city).toBe("Raipur");
      expect(out.legalContactPack?.state).toBe("Chhattisgarh");
    });
  });
});
