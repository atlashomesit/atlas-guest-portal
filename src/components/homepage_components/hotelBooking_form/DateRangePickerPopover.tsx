import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  anchorRef,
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
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const isMobile = useMediaQuery('(max-width: 768px)');
  const [desktopPosition, setDesktopPosition] = useState<{
    style: React.CSSProperties;
    anchoredBelow: boolean;
  } | null>(null);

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

  // Viewport-aware fixed desktop placement so search date pickers never clip below 1280x800 / 1366x768 viewports
  // or get sliced by ancestor overflow-hidden containers.
  useLayoutEffect(() => {
    if (!open || isMobile || typeof window === 'undefined') {
      setDesktopPosition(null);
      return;
    }

    const MARGIN = 12;
    const GAP = 8;

    const reposition = () => {
      const anchor = anchorRef.current;
      const pop = localPopoverRef.current;
      if (!anchor || !pop) return;

      const anchorRect = anchor.getBoundingClientRect();
      if (anchorRect.width === 0 && anchorRect.height === 0) return;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const popWidth = Math.min(pop.offsetWidth || 704, vw - MARGIN * 2);

      // Compute natural height from children so a prior maxHeight cap never skews repositioning.
      const bodyEl = bodyScrollRef.current;
      const scrollDelta = bodyEl ? Math.max(0, bodyEl.scrollHeight - bodyEl.clientHeight) : 0;
      const naturalHeight = pop.offsetHeight + scrollDelta;

      // Center under narrow triggers (e.g. AirbnbSearchBar When column) or align right-to-right for wide anchors.
      let left =
        anchorRect.width < popWidth * 0.7
          ? anchorRect.left + anchorRect.width / 2 - popWidth / 2
          : anchorRect.right - popWidth;
      left = Math.max(MARGIN, Math.min(left, vw - popWidth - MARGIN));

      const navEl = document.getElementById('navbar_container');
      const navBottom = navEl ? Math.max(0, navEl.getBoundingClientRect().bottom) : 0;
      const belowTop = anchorRect.bottom + GAP;
      const availBelowNav = vh - (navBottom + GAP) - MARGIN;
      const availFull = vh - MARGIN * 2;
      const minTop = naturalHeight <= availBelowNav ? navBottom + GAP : MARGIN;

      let top = Math.max(minTop, belowTop);
      let anchoredBelow = top === belowTop;

      if (top + naturalHeight > vh - MARGIN) {
        anchoredBelow = false;
        if (naturalHeight <= availBelowNav) {
          top = Math.max(navBottom + GAP, vh - MARGIN - naturalHeight);
        } else if (naturalHeight <= availFull) {
          top = Math.max(MARGIN, vh - MARGIN - naturalHeight);
        } else {
          top = MARGIN;
        }
      }

      const maxHeight = Math.max(260, Math.floor(vh - top - MARGIN));
      const nextStyle: React.CSSProperties = {
        position: 'fixed',
        top: `${Math.round(top)}px`,
        left: `${Math.round(left)}px`,
        right: 'auto',
        marginTop: 0,
        maxHeight: `${maxHeight}px`,
      };

      setDesktopPosition((prev) => {
        if (
          prev &&
          prev.anchoredBelow === anchoredBelow &&
          prev.style.top === nextStyle.top &&
          prev.style.left === nextStyle.left &&
          prev.style.maxHeight === nextStyle.maxHeight
        ) {
          return prev;
        }
        return { style: nextStyle, anchoredBelow };
      });
    };

    reposition();
    const raf = window.requestAnimationFrame(reposition);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, { passive: true });
    const ro = typeof ResizeObserver !== 'undefined' && localPopoverRef.current ? new ResizeObserver(reposition) : null;
    if (ro && localPopoverRef.current) ro.observe(localPopoverRef.current);

    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition);
      ro?.disconnect();
    };
  }, [open, isMobile, anchorRef]);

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

          <div className="flex flex-none items-center justify-between gap-3 px-4 py-2.5 border-b border-[var(--bg-muted)] bg-[var(--bg-surface)]">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <p id={labelId} className="text-[15px] font-semibold leading-snug text-[var(--text-primary)]">
                  {heading}
                </p>
                <span
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[10px] font-semibold text-[var(--text-muted)]"
                  title={t('sweep.clickADateForCheckIn')}
                  aria-label={instructionAriaLabel ?? t('sweep.clickADateForCheckIn')}
                >
                  ?
                </span>
              </div>
              {showInstruction && instructionText ? (
                <p className="mt-0.5 text-xs leading-snug text-[var(--text-muted)]" aria-live="polite">
                  {instructionText}
                </p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label={t('sweep.closeDatePicker')}
              style={{ minWidth: 44, minHeight: 44 }}
              className="inline-flex h-11 w-11 min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-base font-semibold text-[var(--text-primary)] shadow-sm"
            >
              ×
            </button>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 py-2" style={{ pointerEvents: 'auto' }}>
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

  // Desktop: Viewport-aware fixed portal (when body exists) so open search calendars never clip below
  // 1280x800 / 1366x768 viewports or inside overflow-hidden pill containers; sits at z-[110] above
  // sticky navbar (20) and DPDP cookie banner (60).
  const desktopDialog = (
    <div
      ref={setPopoverRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={labelId}
      id={contentId}
      tabIndex={-1}
      data-fixed-positioned={desktopPosition ? 'true' : undefined}
      style={desktopPosition?.style ?? { top: '12px', left: '12px', right: 'auto' }}
      className={`booking-calendar-popover${popoverClassName ? ` ${popoverClassName}` : ''} flex flex-col fixed z-[110] w-[500px] max-w-[calc(100vw-24px)] max-h-[calc(100dvh-24px)] rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-level-3)] pointer-events-auto`}
      onClick={(event) => event.stopPropagation()}
    >
      {(!desktopPosition || desktopPosition.anchoredBelow) && (
        <div
          className="pointer-events-none absolute -top-2 h-3.5 w-3.5 rotate-45 border border-[var(--border-subtle)] border-b-transparent border-r-transparent bg-[var(--bg-surface)]"
          style={{ left: activeField === 'checkout' ? '60%' : '32px' }}
          aria-hidden
        />
      )}

      <div className="flex flex-none items-center justify-between px-4 py-2 border-b border-[var(--bg-muted)] bg-[var(--bg-surface)] rounded-t-[16px]">
        <div className="flex min-w-0 items-center gap-2">
          <p id={labelId} className="text-[15px] font-semibold text-[var(--text-primary)]">
            {heading}
          </p>
          <span
            className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[var(--border-subtle)] text-[10px] font-semibold text-[var(--text-muted)]"
            title={t('sweep.clickADateForCheckIn')}
            aria-label={instructionAriaLabel ?? t('sweep.clickADateForCheckIn')}
          >
            ?
          </span>
          {showInstruction && instructionText ? (
            <p className="ml-2 truncate text-xs text-[var(--text-muted)]" aria-live="polite">
              {instructionText}
            </p>
          ) : null}
        </div>
        <button type="button" onClick={onClose} aria-label={t('sweep.closeDatePicker')} className="adr-close">×</button>
      </div>

      <div
        ref={bodyScrollRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden px-3 py-2"
        style={{ pointerEvents: 'auto' }}
      >
        {children}
        <p className="sr-only" aria-live="polite">
          {loadingLabel}
        </p>
      </div>
      {footer}
    </div>
  );

  return portalTarget ? createPortal(desktopDialog, portalTarget) : desktopDialog;
};
