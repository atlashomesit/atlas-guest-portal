import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BookingProvider } from "@/contexts/BookingContext";
import GuestDetailsPage from "./GuestDetailsPage";
import { _setTenantContextForTests } from "@/tenant/tenantContext";
import { settle } from "../../test/settle";

vi.mock("@/lib/events", () => ({ track: vi.fn() }));

window.HTMLElement.prototype.scrollIntoView = vi.fn();

const CHECKOUT_HOLD_KEY = "atlas_guest_checkout_hold";

describe("TASK-102021: Guest checkout GST statement", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    window.sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("renders GST (5%) row, Payment processing (3%) row, and 'Includes GST · INR' for GST-enabled checkout (Atlas Homes quote)", async () => {
    _setTenantContextForTests({ slug: "atlas", name: "Atlas Homes", paymentProvider: "RAZORPAY", bookingMode: "ONLINE" });
    window.sessionStorage.setItem(
      CHECKOUT_HOLD_KEY,
      JSON.stringify({
        holdId: 42,
        holdExpiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        holdPropertySlug: "atlas-prop",
        holdUnitSlug: "atlas-unit",
        holdListingName: "Atlas Unit",
        checkIn: "2026-08-01",
        checkOut: "2026-08-02",
        guests: 2,
        holdPriceBreakdown: {
          baseAmount: 2550,
          discountAmount: 204,
          gstPercent: 5,
          gstAmount: 117.3,
          convenienceFeePercent: 3,
          convenienceFeeAmount: 70.38,
          touristTaxAmount: 0,
          finalAmount: 2533.68,
          nights: 1,
          currency: "INR",
        },
      }),
    );

    const { container } = render(
      <MemoryRouter initialEntries={["/homes/atlas-prop/atlas-unit/checkout"]}>
        <BookingProvider>
          <GuestDetailsPage />
        </BookingProvider>
      </MemoryRouter>,
    );

    await settle();
    const gstRow = screen.getByTestId("checkout-gst-row");
    expect(gstRow).toBeInTheDocument();
    expect(gstRow.textContent).toContain("GST (5%)");
    expect(gstRow.querySelector(".num")?.textContent?.replace(/[^0-9]/g, "")).toBe("117");

    const feeRow = screen.getByTestId("checkout-payment-processing-row");
    expect(feeRow.textContent).toContain("Payment processing (3%)");
    expect(feeRow.querySelector(".num")?.textContent?.replace(/[^0-9]/g, "")).toBe("70");

    const gstNote = screen.getByTestId("checkout-total-gst-note");
    expect(gstNote).toBeInTheDocument();
    expect(gstNote.textContent).toBe("Includes GST · INR");

    const totalText = screen.getByTestId("checkout-total-amount").textContent ?? "";
    expect(totalText.replace(/[^0-9]/g, "")).toBe("2534");

    // Verify rendered rows sum cleanly to displayed Total (zero phantom rows / double-counting).
    expect(screen.queryByTestId("weekend-adjustment-row")).toBeNull();
    const rows = Array.from(container.querySelectorAll<HTMLElement>(".gd-price-row"));
    const lineSum = rows.reduce((sum, r) => {
      const txt = r.querySelector(".num")?.textContent ?? "";
      const sign = /^\s*[−-]/.test(txt) ? -1 : 1;
      return sum + sign * Number(txt.replace(/[^0-9]/g, ""));
    }, 0);
    expect(lineSum).toBe(2534);
  });

  it("renders NO GST row and states total as 'INR' for non-GST host with gstAmount: 0", async () => {
    window.sessionStorage.setItem(
      CHECKOUT_HOLD_KEY,
      JSON.stringify({
        holdId: 43,
        holdExpiresAt: new Date(Date.now() + 5 * 60 * 1000).toISOString(),
        holdPropertySlug: "atlas-prop",
        holdUnitSlug: "atlas-unit",
        holdListingName: "Atlas Unit",
        checkIn: "2026-08-01",
        checkOut: "2026-08-03",
        guests: 2,
        holdPriceBreakdown: {
          baseAmount: 7000,
          discountAmount: 0,
          gstPercent: 0,
          gstAmount: 0,
          convenienceFeeAmount: 210,
          touristTaxAmount: 0,
          finalAmount: 7210,
          nights: 2,
        },
      }),
    );

    render(
      <MemoryRouter initialEntries={["/homes/atlas-prop/atlas-unit/checkout"]}>
        <BookingProvider>
          <GuestDetailsPage />
        </BookingProvider>
      </MemoryRouter>,
    );

    await settle();
    expect(screen.queryByTestId("checkout-gst-row")).toBeNull();
    const gstNote = screen.getByTestId("checkout-total-gst-note");
    expect(gstNote).toBeInTheDocument();
    expect(gstNote.textContent).toBe("INR");
    expect(gstNote.textContent).not.toContain("Includes GST");
  });
});


describe("TASK-102661 checkout fee copy", () => {
  afterEach(() => { cleanup(); sessionStorage.clear(); });
  it('shows no fee or fictional discount for an absorbed hold while preserving its final total', async () => {
    _setTenantContextForTests({ slug: "checkout-absorbed", name: "Fee fixture", bookingMode: "ONLINE" });
    sessionStorage.setItem(CHECKOUT_HOLD_KEY, JSON.stringify({
      holdId: 43, holdExpiresAt: new Date(Date.now() + 300_000).toISOString(),
      holdPropertySlug: "fee-home", holdUnitSlug: "fee-unit", holdListingName: "Fee unit",
      checkIn: "2026-10-01", checkOut: "2026-10-03", guests: 2,
      // Legacy widget fallback can retain a derived positive amount even when the API
      // explicitly says the host absorbs the fee. Display must honor raw zero.
      holdPriceBreakdown: { baseAmount: 7000, discountAmount: 0, convenienceFeeAmount: 210,
        finalAmount: 7000, nights: 2, paymentFeeDisplay: { percent: 3, amount: 0 } },
    }));
    const view = render(<MemoryRouter><BookingProvider><GuestDetailsPage /></BookingProvider></MemoryRouter>);
    await settle();
    expect(view.container.textContent).toContain('No payment-processing fee.');
    expect(screen.queryByTestId('fee-info-payment-processing')).not.toBeInTheDocument();
    expect(screen.queryByTestId('price-line-discount-plug')).not.toBeInTheDocument();
    expect(view.container.querySelector('.gd-price-total .num')?.textContent).toContain('7,000');
    cleanup();
    sessionStorage.clear();
  });

  it.each([
    [{ percent: 1.25, amount: 87.5 }, "1.25% payment-processing fee"],
    [{ percent: 1.25, amount: 0 }, "No payment-processing fee."],
    [{ percent: null, amount: 87.5 }, "₹87.50 payment-processing fee"],
    [{ percent: null, amount: null }, "Any payment-processing fee is shown before payment."],
  ])("renders only the hold's fee metadata: %j", async (paymentFeeDisplay, expected) => {
    _setTenantContextForTests({ slug: "checkout-fee", name: "Fee fixture", bookingMode: "ONLINE" });
    sessionStorage.setItem(CHECKOUT_HOLD_KEY, JSON.stringify({
      holdId: 42, holdExpiresAt: new Date(Date.now() + 300_000).toISOString(),
      holdPropertySlug: "fee-home", holdUnitSlug: "fee-unit", holdListingName: "Fee unit",
      checkIn: "2026-10-01", checkOut: "2026-10-03", guests: 2,
      holdPriceBreakdown: { baseAmount: 7000, discountAmount: 0, convenienceFeeAmount: 87.5,
        finalAmount: paymentFeeDisplay.amount === 0 ? 7000 : 7087.5, nights: 2, paymentFeeDisplay },
    }));
    const view = render(<MemoryRouter><BookingProvider><GuestDetailsPage /></BookingProvider></MemoryRouter>);
    await settle();
    expect(view.container.querySelector('.gd-trust-row:last-of-type')?.parentElement?.textContent ?? view.container.textContent).toContain(expected);
    expect(view.container.textContent).not.toContain('3% payment processing');
    if (paymentFeeDisplay.amount === null) expect(screen.getByTestId('fee-info-payment-processing')).toBeInTheDocument();
    cleanup();
    sessionStorage.clear();
  });
});
