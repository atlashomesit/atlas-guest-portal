/**
 * TASK-102109 — numbered step progress indicator for the direct booking funnel.
 *
 * Steps: 1. Dates & Guests -> 2. Guest Info -> 3. Review -> 4. Payment.
 * The active step carries `aria-current="step"`; completed steps render as
 * buttons (when `onStepClick` is supplied) so guests can jump back to edit;
 * upcoming steps are plain text and never interactive.
 */
import React from "react";
import { useTranslation } from "@/i18n";

const BOOKING_STEP_KEYS = [
  "bookingSteps.datesAndGuests",
  "bookingSteps.guestInfo",
  "bookingSteps.review",
  "bookingSteps.payment",
] as const;

interface BookingProgressStepsProps {
  /** 1-based index of the current step. Clamped to 1..4. */
  currentStep: number;
  /** Fired when a completed (past) step is clicked. Omitted = steps not clickable. */
  onStepClick?: (step: number) => void;
}

export const BookingProgressSteps: React.FC<BookingProgressStepsProps> = ({
  currentStep,
  onStepClick,
}) => {
  const { t, formatNumber } = useTranslation();
  const active = Math.min(Math.max(Math.floor(currentStep) || 1, 1), BOOKING_STEP_KEYS.length);

  return (
    <nav aria-label={t("bookingSteps.progressLabel")} data-testid="booking-progress-steps">
      <ol className="flex flex-wrap items-center gap-2 max-sm:flex-nowrap max-sm:items-stretch max-sm:gap-1">
        {BOOKING_STEP_KEYS.map((labelKey, index) => {
          const label = t(labelKey);
          const step = index + 1;
          const isCompleted = step < active;
          const isActive = step === active;
          const clickable = isCompleted && typeof onStepClick === "function";
          return (
            <li
              key={labelKey}
              data-testid={`booking-progress-step-${step}`}
              data-state={isActive ? "active" : isCompleted ? "completed" : "upcoming"}
              className="flex items-center gap-2 max-sm:min-w-0 max-sm:flex-1 max-sm:items-stretch"
            >
              {clickable ? (
                <button
                  type="button"
                  onClick={() => onStepClick?.(step)}
                  aria-label={t("bookingSteps.backToStep", { step, label })}
                  className="max-sm:w-full max-sm:flex-col max-sm:justify-start max-sm:gap-0.5 max-sm:rounded-xl max-sm:px-1 max-sm:text-center max-sm:text-xs max-sm:leading-tight max-sm:min-h-[44px] flex items-center gap-2 rounded-full border border-border-subtle bg-bg-surface px-3 py-1.5 text-sm font-semibold text-cta-primary hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta-primary"
                >
                  <span
                    aria-hidden
                    className="flex h-6 w-6 items-center justify-center rounded-full bg-cta-primary text-xs font-bold text-[var(--text-on-cta)]"
                  >
                    {formatNumber(step)}
                  </span>
                  <span>{label}</span>
                </button>
              ) : (
                <span
                  aria-current={isActive ? "step" : undefined}
                  className={`max-sm:w-full max-sm:flex-col max-sm:justify-start max-sm:gap-0.5 max-sm:rounded-xl max-sm:px-1 max-sm:text-center max-sm:text-xs max-sm:leading-tight max-sm:min-h-[44px] flex items-center gap-2 rounded-full px-3 py-1.5 text-sm font-semibold ${
                    isActive
                      ? "bg-cta-primary text-[var(--text-on-cta)]"
                      : "bg-bg-muted text-text-muted"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${
                      isActive ? "bg-[var(--text-on-cta)] text-cta-primary" : "bg-bg-surface text-text-muted"
                    }`}
                  >
                    {formatNumber(step)}
                  </span>
                  <span>{label}</span>
                </span>
              )}
              {step < BOOKING_STEP_KEYS.length && (
                <span aria-hidden className="text-text-muted max-sm:hidden">
                  →
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

export default BookingProgressSteps;
