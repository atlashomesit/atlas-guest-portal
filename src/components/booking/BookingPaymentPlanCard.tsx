import React from "react";
import { Link } from "react-router-dom";

export interface GuestBookingInstalment {
  id: number;
  monthNumber: number;
  periodStart: string;
  periodEnd: string;
  amount: number;
  payableFromDate: string;
  dueDate: string;
  status: string;
  paidAtUtc?: string | null;
  payLinkToken?: string | null;
}

interface BookingPaymentPlanCardProps {
  currency?: string;
  paymentPlan?: string | null;
  balanceDueAtUtc?: string | null;
  depositPercent?: number | null;
  amountReceived?: number;
  balanceDue?: number;
  payLinkToken?: string | null;
  instalments?: GuestBookingInstalment[] | null;
  isCancelled: boolean;
  /** PAY-1125: Feature-flagged RBI off-session mandate opt-in consent. */
  offSessionMandateEnabled?: boolean;
  mandateOptInAccepted?: boolean;
  onMandateOptInChange?: (accepted: boolean) => void;
}

function formatInr(amount: number, currency = "INR"): string {
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `₹${amount}`;
  }
}

function formatBalanceDueAtIst(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export const BookingPaymentPlanCard: React.FC<BookingPaymentPlanCardProps> = ({
  currency = "INR",
  paymentPlan,
  balanceDueAtUtc,
  depositPercent,
  amountReceived = 0,
  balanceDue = 0,
  payLinkToken,
  instalments,
  isCancelled,
  offSessionMandateEnabled = false,
  mandateOptInAccepted = false,
  onMandateOptInChange,
}) => {
  const isRnpl = paymentPlan === "DepositNow" || paymentPlan === "ZeroDeposit";
  const isMonthly = paymentPlan === "Monthly" && Array.isArray(instalments) && instalments.length > 0;
  if (!isRnpl && !isMonthly) return null;

  const formattedBalanceDue = formatBalanceDueAtIst(balanceDueAtUtc);
  const totalRnpl = amountReceived + balanceDue;
  const rnplProgressPct = totalRnpl > 0 ? Math.min(100, Math.max(0, Math.round((amountReceived / totalRnpl) * 100))) : 0;
  const activeInstalments = isMonthly && instalments ? instalments.filter((i) => i.status !== "Cancelled") : [];
  const paidInstalmentsCount = activeInstalments.filter((i) => i.status === "Paid").length;

  return (
    <section
      className="rounded-2xl border border-border-subtle bg-bg-surface shadow-level1 p-5 space-y-3"
      data-testid="guest-payment-plan-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-text-primary">Your payments</h2>
          {isMonthly && activeInstalments.length > 0 && (
            <span className="text-xs text-text-muted tabular-nums">
              {paidInstalmentsCount} of {activeInstalments.length} paid
            </span>
          )}
        </div>
        <span className="inline-flex items-center rounded-full bg-brand-primary/10 text-brand-primary px-2.5 py-0.5 text-xs font-medium">
          {paymentPlan === "ZeroDeposit"
            ? "₹0 Reserve now, pay later"
            : paymentPlan === "DepositNow"
              ? `${depositPercent ?? 25}% Deposit plan`
              : "Monthly instalments"}
        </span>
      </div>

      {isRnpl && (
        <div className="space-y-2.5 text-sm text-text-secondary">
          <div className="flex items-center justify-between">
            <span>Paid so far</span>
            <span className="font-medium tabular-nums text-text-primary">{formatInr(amountReceived, currency)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span>Remaining balance</span>
            <span className="font-semibold tabular-nums text-text-primary">{formatInr(balanceDue, currency)}</span>
          </div>
          {totalRnpl > 0 && (
            <div
              className="h-2 w-full overflow-hidden rounded-full bg-bg-muted"
              role="progressbar"
              aria-valuenow={rnplProgressPct}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={`Payment progress: ${rnplProgressPct}% paid`}
            >
              <div
                className="h-full rounded-full bg-emerald-600 transition-all duration-300"
                style={{ width: `${rnplProgressPct}%` }}
              />
            </div>
          )}
          {balanceDue > 0 && formattedBalanceDue && (
            <p className="rounded-lg border border-amber-200/70 bg-amber-50/70 px-3 py-2 text-xs leading-relaxed text-amber-950">
              Due by{" "}
              <strong className="text-amber-950">
                {formattedBalanceDue} IST
              </strong>
              . Please pay it yourself by then; nothing is charged automatically. Your host may contact you about an unpaid balance.
            </p>
          )}
          {!isCancelled && balanceDue > 0 && payLinkToken && (
            <div className="pt-1">
              <Link
                to={`/pay/${encodeURIComponent(payLinkToken)}`}
                className="inline-flex items-center justify-center rounded-lg bg-brand-primary text-white text-sm font-medium px-4 py-2.5 min-h-[44px] hover:bg-brand-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 transition-colors"
                data-testid="rnpl-pay-balance-btn"
              >
                Pay remaining balance ({formatInr(balanceDue, currency)})
              </Link>
            </div>
          )}
          {offSessionMandateEnabled && !isCancelled && balanceDue > 0 && (
            <label
              className="mt-2 flex items-start gap-2.5 rounded-lg border border-border-subtle bg-bg-subtle/40 p-3 text-xs text-text-secondary cursor-pointer"
              data-testid="payment-plan-mandate-optin"
            >
              <input
                type="checkbox"
                checked={mandateOptInAccepted}
                onChange={(e) => onMandateOptInChange?.(e.target.checked)}
                data-testid="payment-plan-mandate-optin-checkbox"
                className="mt-0.5 h-4 w-4 shrink-0"
              />
              <span>
                Optional: Authorize an RBI-compliant Razorpay recurring mandate for remaining balance or approved incidentals. You will always receive a mandatory 24-hour advance pre-debit notice before any charge.
              </span>
            </label>
          )}
        </div>
      )}

      {isMonthly && instalments && (
        <ul className="divide-y divide-border-subtle" data-testid="guest-monthly-instalments-list">
          {instalments.map((inst) => {
            const instToken = inst.payLinkToken || payLinkToken;
            const isPaidOrCancelled = inst.status === "Paid" || inst.status === "Cancelled";
            const canPay = !isCancelled && !isPaidOrCancelled && instToken;
            return (
              <li
                key={inst.id}
                className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
                data-testid={`guest-instalment-row-${inst.monthNumber}`}
              >
                <div>
                  <p className="font-medium text-text-primary">
                    Month {inst.monthNumber}: {inst.periodStart} to {inst.periodEnd}
                  </p>
                  <p className="text-xs text-text-muted tabular-nums">
                    {formatInr(inst.amount, currency)} · Due {inst.dueDate}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ${
                      inst.status === "Paid"
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : inst.status === "Late"
                          ? "bg-red-50 text-red-700 border border-red-200"
                          : inst.status === "Payable" || inst.status === "Due"
                            ? "bg-amber-50 text-amber-800 border border-amber-200"
                            : inst.status === "Cancelled"
                              ? "bg-slate-100 text-slate-500 border border-slate-200 line-through"
                              : "bg-gray-50 text-gray-700 border border-gray-200"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        inst.status === "Paid"
                          ? "bg-emerald-500"
                          : inst.status === "Late"
                            ? "bg-red-500"
                            : inst.status === "Payable" || inst.status === "Due"
                              ? "bg-amber-500"
                              : inst.status === "Cancelled"
                                ? "bg-slate-400"
                                : "bg-gray-400"
                      }`}
                      aria-hidden="true"
                    />
                    {inst.status}
                  </span>
                  {canPay && (
                    <Link
                      to={`/pay/${encodeURIComponent(instToken)}?instalmentId=${inst.id}`}
                      className="inline-flex items-center justify-center rounded-lg border border-brand-primary text-brand-primary text-xs font-medium px-3 py-2 min-h-[44px] hover:bg-brand-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 transition-colors"
                      data-testid={`guest-instalment-pay-${inst.monthNumber}`}
                    >
                      Pay by UPI
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};

export default BookingPaymentPlanCard;
