import React, { useEffect, useState } from "react";
import { Receipt, RotateCcw, CheckCircle2, AlertCircle } from "lucide-react";
import { buildApiUrl, getApiHeaders } from "../../api/client";

export interface TableBillLine {
  lineId: number;
  itemName: string;
  qty: number;
  unitPriceInr: number;
  lineTotalInr: number;
}

export interface TableBillSummary {
  tenantSlug: string;
  tableCode: string;
  subtotalInr: number;
  taxInr: number;
  paidInr: number;
  balanceDueInr: number;
  lines: TableBillLine[];
}

export interface RepeatRoundItem {
  addOnServiceId: number;
  itemName: string;
  unitPriceInr: number;
  lastQty: number;
  isAvailable: boolean;
}

interface Props {
  tenantSlug: string;
  tableCode?: string;
  isKitchenOpen?: boolean;
  onOrderAgain: (item: RepeatRoundItem) => void;
}

/**
 * POS-192 (POS-174) + POS-196:
 * Live running table bill with idempotent online settlement + 1-tap "Order again" repeat-round panel.
 */
export const QrTableBillAndRepeatPanel: React.FC<Props> = ({
  tenantSlug,
  tableCode,
  isKitchenOpen = true,
  onOrderAgain,
}) => {
  const [bill, setBill] = useState<TableBillSummary | null>(null);
  const [repeatItems, setRepeatItems] = useState<RepeatRoundItem[]>([]);
  const [tipInr, setTipInr] = useState<number>(0);
  const [paying, setPaying] = useState(false);
  const [paidMessage, setPaidMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!tenantSlug) return;
    let cancelled = false;

    const load = async () => {
      try {
        if (tableCode) {
          const res = await fetch(
            buildApiUrl(`/api/pos/public/table-bill/${encodeURIComponent(tenantSlug)}/${encodeURIComponent(tableCode)}`),
            { headers: getApiHeaders() }
          );
          if (!cancelled && res.ok) {
            const data = (await res.json()) as TableBillSummary;
            // A body that is not a bill must not take the whole menu down.
            if (Array.isArray(data?.lines)) setBill(data);
          }
        }
        const repeatUrl = buildApiUrl(
          `/api/pos/public/qr-menu/${encodeURIComponent(tenantSlug)}/repeat-round${tableCode ? `?tableCode=${encodeURIComponent(tableCode)}` : ""}`
        );
        const rRes = await fetch(repeatUrl, { headers: getApiHeaders() });
        if (!cancelled && rRes.ok) {
          const data = (await rRes.json()) as { items?: RepeatRoundItem[] };
          setRepeatItems(Array.isArray(data.items) ? data.items : []);
        }
      } catch {
        // Non-blocking enrichment on guest QR menu
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [tenantSlug, tableCode]);

  const handlePayTableBill = async () => {
    if (!bill || !tableCode || bill.balanceDueInr <= 0 || paying) return;
    setPaying(true);
    setError(null);
    try {
      const idempotencyKey = `qr-bill-${tenantSlug}-${tableCode}-${Date.now()}`;
      const res = await fetch(
        buildApiUrl(`/api/pos/public/table-bill/${encodeURIComponent(tenantSlug)}/${encodeURIComponent(tableCode)}/pay`),
        {
          method: "POST",
          headers: { ...getApiHeaders(), "Content-Type": "application/json" },
          body: JSON.stringify({
            idempotencyKey,
            currentBalanceDueInr: bill.balanceDueInr,
            payAmountInr: bill.balanceDueInr,
            tipInr,
          }),
        }
      );
      if (!res.ok) {
        setError("Could not settle table bill. Please ask your server.");
        return;
      }
      const data = (await res.json()) as { amountPaidInr: number; remainingBalanceInr: number };
      setBill({ ...bill, paidInr: bill.paidInr + data.amountPaidInr, balanceDueInr: data.remainingBalanceInr });
      setPaidMessage(`Paid ₹${data.amountPaidInr.toFixed(2)}${tipInr > 0 ? ` (+₹${tipInr} tip)` : ""}`);
    } catch {
      setError("Network error while paying table bill.");
    } finally {
      setPaying(false);
    }
  };

  const hasBill = Boolean(bill && (bill.balanceDueInr > 0 || bill.lines.length > 0));
  const hasRepeat = repeatItems.length > 0;
  if (!hasBill && !hasRepeat) return null;

  return (
    <section
      data-testid="qr-table-bill-repeat-panel"
      className="mx-auto max-w-2xl px-4 pt-3 pb-1 space-y-3"
    >
      {hasRepeat && (
        <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-amber-900">
              <RotateCcw className="w-4 h-4" />
              Order again
            </span>
            {!isKitchenOpen && (
              <span className="text-xs text-rose-700 font-medium">Kitchen closed</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {repeatItems.map((item) => (
              <button
                key={`${item.addOnServiceId}-${item.itemName}`}
                type="button"
                disabled={!item.isAvailable || !isKitchenOpen}
                onClick={() => onOrderAgain(item)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-amber-100 disabled:opacity-50"
              >
                <span>{item.itemName}</span>
                <span className="text-slate-500">₹{item.unitPriceInr}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {hasBill && bill && (
        <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <Receipt className="w-4 h-4 text-emerald-600" />
              Live Table Bill ({bill.tableCode})
            </span>
            <span className="text-sm font-bold text-slate-900">
              Due ₹{bill.balanceDueInr.toFixed(2)}
            </span>
          </div>

          {paidMessage && (
            <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {paidMessage}
            </p>
          )}
          {error && (
            <p className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-rose-700">
              <AlertCircle className="w-3.5 h-3.5" />
              {error}
            </p>
          )}

          {bill.balanceDueInr > 0 && (
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-600">Tip:</span>
                {[0, 20, 50, 100].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setTipInr(amt)}
                    className={`rounded-md px-2 py-1 border ${tipInr === amt ? "bg-slate-900 text-white border-slate-900" : "bg-slate-50 text-slate-700 border-slate-200"}`}
                  >
                    {amt === 0 ? "No tip" : `₹${amt}`}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={paying}
                onClick={handlePayTableBill}
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {paying ? "Paying..." : `Pay ₹${(bill.balanceDueInr + tipInr).toFixed(2)}`}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
};

export default QrTableBillAndRepeatPanel;
