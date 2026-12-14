import { Link } from "react-router-dom";
import { useTranslation } from '@/hooks/useTranslation';
import { translate } from '@/i18n/i18n';

/**
 * GUEST-139: compact "before you arrive" progress bar at the top of the stay page.
 * Shows only steps that are still open; OTA-prepaid stays never show a balance step.
 * Flags come from the server (never guessed here); the balance step reflects the real server balance.
 */
export interface PreArrivalChecklistInput {
  status?: string | null;
  isOtaBooking?: boolean;
  hasIdDocument?: boolean;
  hasArrivalTime?: boolean;
  houseRulesPending?: boolean;
  balanceDue?: number;
  currency?: string | null;
  /** The web check-in page (ID, arrival time and house rules are all completed there). */
  checkinPath?: string;
  /** The pay link, when the host has one for the balance. */
  payPath?: string | null;
}

export interface PreArrivalStep {
  key: "id" | "arrival" | "balance" | "rules";
  label: string;
  done: boolean;
  /** Where the one-tap jump goes; null = no jump available for this step. */
  href: string | null;
}

export function computePreArrivalSteps(input: PreArrivalChecklistInput): PreArrivalStep[] {
  if ((input.status ?? "").toLowerCase() !== "confirmed") return [];
  // Older API builds send no flags: show nothing rather than claim steps are open.
  if (input.hasIdDocument === undefined && input.hasArrivalTime === undefined) return [];
  const steps: PreArrivalStep[] = [
    { key: "id", label: "ID upload", done: input.hasIdDocument === true, href: input.checkinPath || null },
    { key: "arrival", label: translate('sweep.arrivalTime'), done: input.hasArrivalTime === true, href: input.checkinPath || null },
  ];
  if (input.houseRulesPending === true) {
    steps.push({ key: "rules", label: translate('listingDetail.houseRules'), done: false, href: input.checkinPath || null });
  }
  const balance = Number(input.balanceDue ?? 0);
  if (!input.isOtaBooking && balance > 0) {
    steps.push({ key: "balance", label: translate('sweep.remainingBalance'), done: false, href: input.payPath || null });
  }
  return steps;
}

export function PreArrivalChecklistBar(props: PreArrivalChecklistInput) {
  const { t } = useTranslation();
  const steps = computePreArrivalSteps(props);
  const pending = steps.filter((s) => !s.done);
  if (steps.length === 0 || pending.length === 0) return null;
  const doneCount = steps.length - pending.length;
  return (
    <section
      className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-2"
      data-testid="pre-arrival-checklist-bar"
      aria-label={t('r5.bookingConfirm.beforeYouArrive')}
    >
      <p className="text-sm font-semibold text-text-primary" data-testid="pre-arrival-checklist-progress">{t('sweep.beforeYouArriveOfDone', { doneCount, length: steps.length })}</p>
      <ul className="flex flex-wrap gap-2">
        {pending.map((s) => (
          <li key={s.key}>
            {s.href ? (
              <Link
                to={s.href}
                data-testid={`pre-arrival-step-${s.key}`}
                className="inline-flex min-h-[44px] items-center rounded-full border border-amber-300 bg-white px-3 text-sm font-medium text-text-primary"
              >
                {s.label} <span aria-hidden className="ml-1">→</span>
              </Link>
            ) : (
              <span data-testid={`pre-arrival-step-${s.key}`} className="inline-flex min-h-[44px] items-center rounded-full border border-amber-300 bg-white px-3 text-sm text-text-secondary">
                {s.label}
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export default PreArrivalChecklistBar;
