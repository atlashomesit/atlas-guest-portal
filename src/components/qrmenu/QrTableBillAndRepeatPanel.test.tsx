import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QrTableBillAndRepeatPanel } from "./QrTableBillAndRepeatPanel";

describe("QrTableBillAndRepeatPanel (POS-192 + POS-196)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("renders repeat-round items and live table bill and triggers Order again + Pay", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes("/table-bill/") && url.endsWith("/pay")) {
        return {
          ok: true,
          json: async () => ({ settled: true, idempotentReplay: false, amountPaidInr: 450, tipInr: 50, remainingBalanceInr: 0 }),
        };
      }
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

    await waitFor(() => {
      expect(screen.getByText("Cold Brew")).toBeTruthy();
      expect(screen.getByText(/Live Table Bill \(T4\)/)).toBeTruthy();
    });

    fireEvent.click(screen.getByText("Cold Brew"));
    expect(onOrderAgain).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByText("₹50"));
    fireEvent.click(screen.getByText("Pay ₹500.00"));

    await waitFor(() => {
      expect(screen.getByText(/Paid ₹450.00/)).toBeTruthy();
    });
  });
});
