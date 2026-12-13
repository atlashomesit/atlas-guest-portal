import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { settle } from '@/test/settle';
import { QrTableBillAndRepeatPanel } from "./QrTableBillAndRepeatPanel";

describe("QrTableBillAndRepeatPanel (POS-192 + POS-196)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders repeat-round items and live table bill and triggers Order again", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/table-bill/")) {
        return {
          ok: true,
          json: async () => ({
            tenantSlug: "demo",
            tableCode: "T4",
            subtotalInr: 450,
            taxInr: 0,
            paidInr: 0,
            balanceDueInr: 450,
            lines: [{ lineId: 1, itemName: "Filter Coffee", qty: 2, unitPriceInr: 225, lineTotalInr: 450 }],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          items: [{ addOnServiceId: 7, itemName: "Cold Brew", unitPriceInr: 180, lastQty: 1, isAvailable: true }],
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const onOrderAgain = vi.fn();
    render(
      <QrTableBillAndRepeatPanel
        tenantSlug="demo"
        tableCode="T4"
        isKitchenOpen={true}
        onOrderAgain={onOrderAgain}
      />
    );

    await settle();
    expect(screen.getByText("Cold Brew")).toBeTruthy();
    expect(screen.getByText(/Live Table Bill \(T4\)/)).toBeTruthy();

    fireEvent.click(screen.getByText("Cold Brew"));
    expect(onOrderAgain).toHaveBeenCalledTimes(1);

    // No online payment is wired, so the guest is told to pay at the counter instead of being offered a button.
    expect(screen.getByText("2 × Filter Coffee")).toBeTruthy();
    expect(screen.queryByText(/^Pay ₹/)).toBeNull();
  });

  it("renders verified QrPayNow button when payableOrders are present on live table bill", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/table-bill/")) {
        return {
          ok: true,
          json: async () => ({
            tenantSlug: "demo",
            tableCode: "T4",
            subtotalInr: 450,
            taxInr: 0,
            paidInr: 0,
            balanceDueInr: 450,
            lines: [{ lineId: 1, itemName: "Filter Coffee", qty: 2, unitPriceInr: 225, lineTotalInr: 450 }],
            payableOrders: [{ orderNumber: "POS-20261212-001", amountDueInr: 450 }],
          }),
        };
      }
      return { ok: true, json: async () => ({ items: [] }) };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <QrTableBillAndRepeatPanel
        tenantSlug="demo"
        tenantName="Cafe Demo"
        tableCode="T4"
        isKitchenOpen={true}
        onOrderAgain={vi.fn()}
      />
    );

    await settle();
    expect(screen.getByTestId("qr-table-bill-pay-now-list")).toBeTruthy();
    expect(screen.getByTestId("pos-qr-pay-now-btn").textContent).toContain("Pay now ₹450");
  });
});
