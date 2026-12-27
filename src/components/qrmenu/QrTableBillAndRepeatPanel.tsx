import React, { useCallback, useEffect, useState } from "react";
import { Receipt, RotateCcw } from "lucide-react";
import { buildApiUrl, getApiHeaders } from "../../api/client";
import QrPayNow from "./QrPayNow";
import { useTranslation } from '@/hooks/useTranslation';

export interface TableBillLine {
  lineId: number;
  itemName: string;
  qty: number;
  unitPriceInr: number;
  lineTotalInr: number;
}

export interface TableBillPayableOrder {
  orderNumber: string;
  amountDueInr: number;
}

export interface TableBillSummary {
  tenantSlug: string;
  tableCode: string;
  subtotalInr: number;
  taxInr: number;
  paidInr: number;
  balanceDueInr: number;
  lines: TableBillLine[];
  payableOrders?: TableBillPayableOrder[] | null;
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
  tenantName?: string;
  tableCode?: string;
  listingId?: number;
  roomKey?: string;
  verificationCode?: string;
  isKitchenOpen?: boolean;
  onOrderAgain: (item: RepeatRoundItem) => void;
}

/**
 * POS-192 (POS-174) + POS-196:
 * Live running table bill (online payment wired via verified Razorpay QrPayNow when payable orders exist)
 * + 1-tap "Order again" repeat-round panel for both dining tables and verified room QR stays.
 */
export const QrTableBillAndRepeatPanel: React.FC<Props> = ({
  tenantSlug,
  tenantName,
  tableCode,
  listingId,
  roomKey,
  verificationCode,
  isKitchenOpen = true,
  onOrderAgain,
}) => {
  const { t } = useTranslation();
  const [bill, setBill] = useState<TableBillSummary | null>(null);
  const [repeatItems, setRepeatItems] = useState<RepeatRoundItem[]>([]);

  const load = useCallback(async () => {
    if (!tenantSlug) return;
    try {
      if (tableCode) {
        const res = await fetch(
          buildApiUrl(`/api/pos/public/table-bill/${encodeURIComponent(tenantSlug)}/${encodeURIComponent(tableCode)}`),
          { headers: getApiHeaders(tenantSlug) }
        );
        if (res.ok) {
          const data = (await res.json()) as TableBillSummary;
          // A body that is not a bill must not take the whole menu down.
          if (Array.isArray(data?.lines)) setBill(data);
        }
      }
      const repeatQuery = new URLSearchParams();
      if (tableCode) repeatQuery.set("tableCode", tableCode);
      else {
        if (roomKey) repeatQuery.set("rk", roomKey);
        if (listingId) repeatQuery.set("listingId", String(listingId));
        const trimmedCode = (verificationCode ?? "").trim();
        if (trimmedCode.length >= 4) repeatQuery.set("verificationCode", trimmedCode);
      }
      const qs = repeatQuery.toString();
      const repeatUrl = buildApiUrl(
        `/api/pos/public/qr-menu/${encodeURIComponent(tenantSlug)}/repeat-round${qs ? `?${qs}` : ""}`
      );
      const rRes = await fetch(repeatUrl, { headers: getApiHeaders(tenantSlug) });
      if (rRes.ok) {
        const data = (await rRes.json()) as { items?: RepeatRoundItem[] };
        setRepeatItems(Array.isArray(data.items) ? data.items : []);
      }
    } catch {
      // Non-blocking enrichment on guest QR menu
    }
  }, [tenantSlug, tableCode, listingId, roomKey, verificationCode]);

  useEffect(() => {
    void load();
    // The tab changes as the kitchen and the counter add to it.
    const timer = window.setInterval(() => void load(), 30_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [load]);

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
              {t('sweep.orderAgain')}
            </span>
            {!isKitchenOpen && (
              <span className="text-xs text-rose-700 font-medium">{t('sweep.kitchenClosed')}</span>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {repeatItems.map((item) => (
              <button
                key={`${item.addOnServiceId}-${item.itemName}`}
                type="button"
                disabled={!item.isAvailable || !isKitchenOpen}
                onClick={() => onOrderAgain(item)}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-amber-100 disabled:opacity-50"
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
              {t('sweep.liveTableBillTable', { table: bill.tableCode })}
            </span>
            <span className="text-sm font-bold text-slate-900">
              {t('sweep.dueAmount', { amount: `₹${bill.balanceDueInr.toFixed(2)}` })}
            </span>
          </div>

          <ul className="mt-2 space-y-1 text-xs text-slate-700">
            {bill.lines.map((line) => (
              <li key={line.lineId} className="flex justify-between gap-2">
                <span>
                  {line.qty} × {line.itemName}
                </span>
                <span>₹{line.lineTotalInr.toFixed(2)}</span>
              </li>
            ))}
          </ul>
          {Array.isArray(bill.payableOrders) && bill.payableOrders.some((p) => p.amountDueInr > 0) ? (
            <div className="mt-3 space-y-2" data-testid="qr-table-bill-pay-now-list">
              {bill.payableOrders
                .filter((p) => p.amountDueInr > 0)
                .map((po) => (
                  <QrPayNow
                    key={po.orderNumber}
                    tenantSlug={tenantSlug}
                    tenantName={tenantName || tenantSlug}
                    orderNumber={po.orderNumber}
                    amountDue={po.amountDueInr}
                    onPaid={() => void load()}
                  />
                ))}
            </div>
          ) : (
            <p className="mt-2 text-xs text-slate-600">{t('sweep.toPayAskYourServerOr')}</p>
          )}
        </div>
      )}
    </section>
  );
};

export default QrTableBillAndRepeatPanel;
