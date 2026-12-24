import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '@/hooks/useFocusTrap';
import { useTranslation } from '@/hooks/useTranslation';

interface DateRangePickerPopoverProps {
  anchorRef: React.RefObject<HTMLElement | null>;
  calendarRef: React.RefObject<HTMLDivElement | null>;
  contentId: string;
  heading: string;
  instructionText?: string;
  showInstruction?: boolean;
  instructionAriaLabel?: string;
  labelId: string;
  loadingLabel: string;
  onClose: () => void;
  open: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
  popoverClassName?: string;
  activeField?: 'checkin' | 'checkout' | null;
}

const useMediaQuery = (query: string) => {
  const getMatches = () => (typeof window === 'undefined' ? false : window.matchMedia(query).matches);
  const [matches, setMatches] = useState(getMatches);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const mediaQueryList = window.matchMedia(query);
    const listener = (event: MediaQueryListEvent) => setMatches(event.matches);

    mediaQueryList.addEventListener('change', listener);
    setMatches(mediaQueryList.matches);

    return () => mediaQueryList.removeEventListener('change', listener);
  }, [query]);

  return matches;
};

export const DateRangePickerPopover: React.FC<DateRangePickerPopoverProps> = ({
  calendarRef,
  contentId,
  heading,
  instructionText,
  showInstruction,
  instructionAriaLabel,
  labelId,
  loadingLabel,
  onClose,
  open,
  children,
  footer,
  popoverClassName,
  activeField,
}) => {
  const { t } = useTranslation();
  const localPopoverRef = useRef<HTMLDivElement | null>(null);
  const isMobile = useMediaQuery('(max-width: 768px)');

  // TASK-4439: focus trap + focus return (WCAG 2.4.3 / 2.1.2) — Escape close is
  // handled by the parent widget (SearchAvailabilityWidget / AtlasDateRangePicker).
  useFocusTrap<HTMLDivElement>(open, localPopoverRef);

  const setPopoverRef = (node: HTMLDivElement | null) => {
    localPopoverRef.current = node;
    if (calendarRef) {
      (calendarRef as React.MutableRefObject<HTMLDivElement | null>).current = node;
    }
  };

  // Body scroll locking removed to allow natural page movement and avoid stuck behavior

  const portalTarget = useMemo(() => (typeof document !== 'undefined' ? document.body : null), []);

  if (!open) return null;

  // Mobile: Bottom sheet drawer via portal
  if (isMobile) {
    if (!portalTarget) return null;
    return createPortal(
      <>
        <div
          className="fixed inset-0 bg-black/50 backdrop-blur-[8px] z-[10040]"
          onClick={onClose}
          aria-hidden
        />
        <div
          ref={setPopoverRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={labelId}
          id={contentId}
          tabIndex={-1}
          className={`booking-calendar-popover${popoverClassName ? ` ${popoverClassName}` : ''} flex flex-col fixed inset-x-0 bottom-0 z-[10050] h-[90vh] rounded-t-[24px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[0_16px_48px_rgba(15,23,42,0.12)]`}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="flex justify-center pt-3 pb-2 flex-none">
            <div className="w-12 h-1 rounded-full bg-[var(--border-strong)]" aria-hidden />
          </div>

          <div className="flex flex-none items-center justify-between px-4 py-3 border-b border-[var(--bg-muted)] bg-[var(--bg-surface)]">
            <div className="flex items-center gap-2">
              <p id={labelId} className="text-[15px] font-semibold text-[var(--text-primary)]">
                {heading}
              </p>
              <span
                className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[10px] font-semibold text-[var(--text-muted)]"
                title={t('sweep.clickADateForCheckIn')}
                aria-label={instructionAriaLabel ?? t('sweep.clickADateForCheckIn')}
              >
                ?
              </span>
            </div>
            {showInstruction && instructionText ? (
              <p className="ml-3 text-xs text-[var(--text-muted)]" aria-live="polite">
                {instructionText}
              </p>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('sweep.closeDatePicker')}
              style={{ minWidth: 44, minHeight: 44 }}
              className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-base font-semibold text-[var(--text-primary)] shadow-sm"
            >
              ×
            </button>
          </div>

          <div className="flex-1 overflow-y-auto overflow-x-hidden p-3" style={{ pointerEvents: 'auto' }}>
            {children}
            <p className="sr-only" aria-live="polite">
              {loadingLabel}
            </p>
          </div>
          {footer}
        </div>
      </>,
      portalTarget,
    );
  }

  // Desktop: In-place absolute positioning relative to anchor container, same as GuestTypeSelector
  // Anchored with pure CSS absolute positioning: top-full left-0 mt-2 z-[110]
  // Never jumps or drifts on scroll or date selection; sits above sticky navbar (20) and DPDP cookie banner (60)
  return (
    <div
      ref={setPopoverRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelId}
      id={contentId}
      tabIndex={-1}
      className={`booking-calendar-popover${popoverClassName ? ` ${popoverClassName}` : ''} absolute top-full left-0 mt-2 z-[110] w-[500px] max-w-[calc(100vw-24px)] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-level-3)] pointer-events-auto`}
      onClick={(event) => event.stopPropagation()}
    >
      <div
        className="pointer-events-none absolute -top-2 h-3.5 w-3.5 rotate-45 border border-[var(--border-subtle)] border-b-transparent border-r-transparent bg-[var(--bg-surface)]"
        style={{ left: activeField === 'checkout' ? '60%' : '32px' }}
        aria-hidden
      />

      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--bg-muted)] bg-[var(--bg-surface)]">
        <div className="flex items-center gap-2">
          <p id={labelId} className="text-[15px] font-semibold text-[var(--text-primary)]">
            {heading}
          </p>
          <span
            className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[10px] font-semibold text-[var(--text-muted)]"
            title={t('sweep.clickADateForCheckIn')}
            aria-label={instructionAriaLabel ?? t('sweep.clickADateForCheckIn')}
          >
            ?
          </span>
        </div>
        <button type="button" onClick={onClose} aria-label={t('sweep.closeDatePicker')} className="adr-close">×</button>
        {showInstruction && instructionText ? (
          <p className="ml-3 text-xs text-[var(--text-muted)]" aria-live="polite">
            {instructionText}
          </p>
        ) : null}
      </div>

      <div className="p-3" style={{ pointerEvents: 'auto' }}>
        {children}
        <p className="sr-only" aria-live="polite">
          {loadingLabel}
        </p>
      </div>
      {footer}
    </div>
  );
};
