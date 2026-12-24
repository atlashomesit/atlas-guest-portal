import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { PublicListing } from "@/api/listingClient";
import {
  _resetTenantContextForTests,
  _setTenantContextForTests,
  type TenantInfo,
} from "@/tenant/tenantContext";
import { settle } from "@/test/settle";

const mockFetchPublicListings = vi.hoisted(() => vi.fn<() => Promise<PublicListing[]>>());

vi.mock("@/api/listingClient", () => ({
  fetchPublicListings: (...args: unknown[]) => mockFetchPublicListings(...(args as [])),
}));

import CorporateStaysPage from "./CorporateStaysPage";
import Footer from "@/components/commonComponents/footer/Footer";
import {
  buildCorporateStaysJsonLd,
  deriveCorporateLocality,
  deriveCorporateRateSummary,
  formatCorporateAmenityLabel,
} from "@/utils/corporateStays";

function makeWhiteLabelTenant(overrides: Partial<TenantInfo> = {}): TenantInfo {
  return {
    id: 42,
    name: "Deccan Crest Suites",
    brandName: "Deccan Crest Suites",
    slug: "deccan-crest",
    city: "Bengaluru",
    isGstVerified: true,
    whatsappBookingPhone: "9845012345",
    legalContactPack: {
      legalName: "Deccan Crest Hospitality Pvt Ltd",
      displayName: "Deccan Crest Suites",
      contactEmail: "corporate@deccancrest.example",
      contactPhone: "+91 9845012345",
      registeredAddress: "14 Residency Road, Ashok Nagar",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560025",
      gstin: "29ABCDE1234F1Z5",
      showAtlasFooterCredit: false,
      isCustomDomain: true,
    },
    ...overrides,
  };
}

function makeSampleListings(): PublicListing[] {
  return [
    {
      id: 101,
      name: "Executive 1BHK Suite",
      propertyName: "Deccan Crest Residences",
      maxGuests: 2,
      baseNightlyRate: 3000,
      city: "Bengaluru",
      wifiSpeedMbps: 200,
      hasCoworkingDesk: true,
      isGstRegistered: true,
      amenityCodes: [
        "wifi",
        "ac",
        "tv",
        "kitchen_full",
        "ro_water",
        "ott",
        "kitchenette",
        "parking",
        "laundry",
        "private_balcony",
      ],
    },
    {
      id: 102,
      name: "Director 2BHK Suite",
      propertyName: "Deccan Crest Residences",
      maxGuests: 4,
      baseNightlyRate: 4800,
      city: "Bengaluru",
      amenityCodes: ["wifi", "parking", "gym"],
    },
    {
      id: 103,
      name: "Shared Dorm Bed",
      propertyName: "Deccan Crest Hostel Wing",
      maxGuests: 1,
      baseNightlyRate: 800,
      accommodationType: "HostelDorm",
      city: "Bengaluru",
    },
  ];
}

function renderCorporatePage() {
  return render(
    <MemoryRouter initialEntries={["/corporate-stays"]}>
      <CorporateStaysPage />
    </MemoryRouter>,
  );
}

describe("CorporateStaysPage (/corporate-stays)", () => {
  beforeEach(() => {
    _resetTenantContextForTests();
    document.head.innerHTML = "";
    document.title = "";
    mockFetchPublicListings.mockReset();
  });

  afterEach(() => {
    cleanup();
    _resetTenantContextForTests();
    vi.clearAllMocks();
  });

  it("renders multi-tenant branding, live 3-tier corporate rates, GSTIN ITC block, dynamic inclusions, and pre-filled WhatsApp/Call/Email CTAs without any hardcoded Atlas PII", async () => {
    _setTenantContextForTests(makeWhiteLabelTenant());
    mockFetchPublicListings.mockResolvedValueOnce(makeSampleListings());

    const { container } = renderCorporatePage();
    await settle();

    // Dynamic tenant brand + locality in hero
    expect(screen.getByRole("heading", { level: 1, name: /Corporate & Extended Stays/i })).toBeInTheDocument();
    expect(container.textContent).toContain("Deccan Crest Suites");
    expect(container.textContent).toContain("Bengaluru, Karnataka");

    // Zero hardcoded Tenant 1 PII / brand strings anywhere
    expect(container.textContent).not.toMatch(/atlas\s*homestays/i);
    expect(container.textContent).not.toContain("7032493290");
    expect(container.textContent).not.toContain("7416261981");
    expect(container.textContent).not.toContain("atlashomeskphb");

    // 3-tier rate card derived from lowest standard non-dorm 1BHK (₹3,000 -> ₹3,000 / ₹2,700 / ₹2,400)
    // and clean "/ night" copy without duplicate "/ per night"
    const weekdayPrice = screen.getByTestId("corporate-tier-price-weekday").textContent ?? "";
    const projectPrice = screen.getByTestId("corporate-tier-price-project14").textContent ?? "";
    const monthlyPrice = screen.getByTestId("corporate-tier-price-monthly30").textContent ?? "";
    expect(weekdayPrice).toContain("3,000");
    expect(weekdayPrice).toContain("/ night");
    expect(weekdayPrice).not.toMatch(/\/\s*per\s+night/i);
    expect(projectPrice).toContain("2,700");
    expect(projectPrice).toContain("/ night");
    expect(projectPrice).not.toMatch(/\/\s*per\s+night/i);
    expect(projectPrice).toContain("37,800");
    expect(monthlyPrice).toContain("2,400");
    expect(monthlyPrice).toContain("/ night");
    expect(monthlyPrice).not.toMatch(/\/\s*per\s+night/i);
    expect(monthlyPrice).toContain("72,000");

    // Generous bottom padding so floating cookie banner and "Chat with us" pill never cover content
    expect(screen.getByTestId("corporate-stays-page").className).toMatch(/\bpb-28\b/);

    // GSTIN ITC readiness block + verified badge
    expect(screen.getByTestId("corporate-gst-verified-pill")).toBeInTheDocument();
    const gstSection = screen.getByTestId("corporate-gst-section");
    expect(gstSection.textContent).toContain("GSTIN Input-Tax-Credit (ITC)");
    expect(gstSection.textContent).toContain("Consolidated Monthly Billing");
    expect(gstSection.textContent).toContain("Instant Digital Receipts");

    // Dynamic Wi-Fi speed + cleanly formatted live property amenities (acronyms + human labels)
    const inclusionsSection = screen.getByTestId("corporate-inclusions-section");
    expect(inclusionsSection.textContent).toContain("200 Mbps");
    const liveAmenitiesText = screen.getByTestId("corporate-live-amenities").textContent ?? "";
    expect(liveAmenitiesText).toContain("Wi-Fi");
    expect(liveAmenitiesText).toContain("AC");
    expect(liveAmenitiesText).toContain("TV");
    expect(liveAmenitiesText).toContain("Full Kitchen");
    expect(liveAmenitiesText).toContain("RO Water");
    expect(liveAmenitiesText).toContain("OTT");
    expect(liveAmenitiesText).toContain("Kitchenette");
    expect(liveAmenitiesText).toContain("Parking");
    expect(liveAmenitiesText).toContain("Private Balcony");
    expect(liveAmenitiesText).not.toMatch(/\bWifi\b|\bAc\b|\bTv\b|Kitchen Full/);

    // Dynamic WhatsApp / Call / Email / Browse CTAs using tenant's own contact info
    const waCta = screen.getByTestId("corporate-hero-whatsapp-cta");
    expect(waCta.getAttribute("href")).toContain("https://wa.me/919845012345?text=");
    expect(decodeURIComponent(waCta.getAttribute("href") ?? "")).toContain("Deccan Crest Suites");

    const callCta = screen.getByTestId("corporate-footer-call-cta");
    expect(callCta.getAttribute("href")).toBe("tel:+919845012345");

    const emailCta = screen.getByTestId("corporate-footer-email-cta");
    expect(emailCta.getAttribute("href")).toContain("mailto:corporate%40deccancrest.example");

    const browseCta = screen.getByTestId("corporate-hero-browse-cta");
    expect(browseCta.getAttribute("href")).toBe("/search");

    // SEO title + LodgingBusiness / OfferCatalog JSON-LD
    expect(document.title).toContain("Deccan Crest Suites");
    const jsonLdTag = document.head.querySelector("script[data-seo-json-ld]");
    expect(jsonLdTag).not.toBeNull();
    const schema = JSON.parse(jsonLdTag!.textContent ?? "{}") as Record<string, unknown>;
    expect(schema["@type"]).toBe("LodgingBusiness");
    expect(schema.name).toBe("Deccan Crest Suites");
    expect(schema.telephone).toBe("+91-9845012345");
    expect(schema.email).toBe("corporate@deccancrest.example");
    const catalog = schema.hasOfferCatalog as { "@type": string; itemListElement: Array<{ price?: number }> };
    expect(catalog["@type"]).toBe("OfferCatalog");
    expect(catalog.itemListElement).toHaveLength(3);
    expect(catalog.itemListElement.map((o) => o.price)).toEqual([3000, 2700, 2400]);
  });

  it("honors host-configured LOS discount tiers when present on published listings", async () => {
    _setTenantContextForTests(makeWhiteLabelTenant());
    mockFetchPublicListings.mockResolvedValueOnce([
      {
        id: 201,
        name: "Studio Suite",
        maxGuests: 2,
        baseNightlyRate: 4000,
        losDiscountMinNights: 7,
        losDiscountPercent: 15,
        losDiscount2MinNights: 28,
        losDiscount2Percent: 25,
      },
    ]);

    renderCorporatePage();
    await settle();

    // 15% off 4000 = 3400; 25% off 4000 = 3000
    expect(screen.getByTestId("corporate-tier-price-weekday").textContent).toContain("4,000");
    expect(screen.getByTestId("corporate-tier-price-project14").textContent).toContain("3,400");
    expect(screen.getByTestId("corporate-tier-price-monthly30").textContent).toContain("3,000");
  });

  it("renders clean fallback quote labels without ₹0 when listings have no rates or API fails, and hides phone/email CTAs for contact-less white-label tenants", async () => {
    _setTenantContextForTests(
      makeWhiteLabelTenant({
        whatsappBookingPhone: undefined,
        isGstVerified: false,
        legalContactPack: {
          legalName: "Quiet Retreat Stays",
          displayName: "Quiet Retreat",
          showAtlasFooterCredit: false,
          isCustomDomain: true,
        },
      }),
    );
    mockFetchPublicListings.mockRejectedValueOnce(new Error("Network offline"));

    renderCorporatePage();
    await settle();

    expect(screen.getByTestId("corporate-rates-error")).toBeInTheDocument();
    expect(screen.getByTestId("corporate-tier-price-weekday").textContent).toContain("Direct Net Quote");
    expect(screen.getByTestId("corporate-tier-price-weekday").textContent).not.toContain("₹0");

    // Must fall back to /contact and never leak platform phone/email
    expect(screen.queryByTestId("corporate-hero-whatsapp-cta")).not.toBeInTheDocument();
    expect(screen.queryByTestId("corporate-footer-call-cta")).not.toBeInTheDocument();
    expect(screen.queryByTestId("corporate-footer-email-cta")).not.toBeInTheDocument();
    expect(screen.getByTestId("corporate-hero-contact-cta")).toHaveAttribute("href", "/contact");
  });

  it("exposes a clean Corporate & Monthly Stays link in the site Footer", () => {
    _setTenantContextForTests(makeWhiteLabelTenant());
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Footer />
      </MemoryRouter>,
    );

    const corpLink = screen.getByRole("link", { name: /Corporate & Monthly Stays/i });
    expect(corpLink).toHaveAttribute("href", "/corporate-stays");
  });

  it("pure helper unit checks: locality fallback and JSON-LD omit empty fields cleanly", () => {
    expect(deriveCorporateLocality(null, [], null)).toBeNull();
    const summary = deriveCorporateRateSummary([]);
    expect(summary.isLive).toBe(false);
    expect(summary.baseNightlyRate).toBeNull();

    const schema = buildCorporateStaysJsonLd({
      brandName: "Neutral Stay",
      canonicalUrl: "https://neutral.example/corporate-stays",
      bookingUrl: "https://neutral.example/search",
      rateSummary: summary,
    });
    expect(schema.telephone).toBeUndefined();
    expect(schema.email).toBeUndefined();
    expect(schema.priceRange).toBeUndefined();
    expect(schema.address).toBeUndefined();

    // Amenity formatter preserves known acronyms/labels and title-cases unknown slugs cleanly
    expect(formatCorporateAmenityLabel("wifi")).toBe("Wi-Fi");
    expect(formatCorporateAmenityLabel("ac")).toBe("AC");
    expect(formatCorporateAmenityLabel("tv")).toBe("TV");
    expect(formatCorporateAmenityLabel("kitchen_full")).toBe("Full Kitchen");
    expect(formatCorporateAmenityLabel("ro_water")).toBe("RO Water");
    expect(formatCorporateAmenityLabel("ott")).toBe("OTT");
    expect(formatCorporateAmenityLabel("smart_tv")).toBe("Smart TV");
    expect(formatCorporateAmenityLabel("ro_filtered_water")).toBe("RO Filtered Water");
    expect(formatCorporateAmenityLabel("garden_seating")).toBe("Garden Seating");
  });
});
