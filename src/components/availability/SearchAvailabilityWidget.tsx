import React from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { addDays, format, startOfMonth } from 'date-fns';
import { CalendarRange, ChevronDown } from 'lucide-react';
import { trackEvent } from '../../utils/analytics';
import { useBooking } from '../../contexts/BookingContext';
// CALENDAR basis throughout this widget — see the header comment in utils/date.ts. Every Date
// held in widget state (today, dateRange, shownDate) is a local-midnight civil date, matching
// the cells AtlasDateRangePicker hands to onChange/disabledDay. Instants (now, URL params) are
// converted at the boundary with getIstCalendarDate, and dates leaving for BookingContext are
// converted back with istInstantFromCalendarDate — its wire format is an IST-midnight instant.
import {
  getIstCalendarDate,
  istInstantFromCalendarDate,
  startOfCalendarDay,
  toCalendarISO,
} from '../../utils/date';
import { AtlasDateRangePicker, type AtlasDateRangePickerValue } from '../date/AtlasDateRangePicker';
import { calculateNights, formatNightCount } from '../../utils/dateHelpers';
import { GuestTypeSelector, type GuestCounts } from '../ui/GuestTypeSelector';
import { useTranslation } from '@/i18n';

type AvailabilityMode = 'search' | 'listing';

const MIN_GUESTS = 1;
// GCP-165: Match canonical platform guest ceiling (ListingsController.cs & listingClient.ts = 100).
const MAX_GUESTS = 100;

interface SearchAvailabilityWidgetProps {
  mode?: AvailabilityMode;
  listingId?: string | number | null;
  /** HSL-127: When true for hybrid hostels, default initial search to 1 guest (date-only browse mode). */
  skipGuestCountInInitialSearch?: boolean;
}

export const SearchAvailabilityWidget: React.FC<SearchAvailabilityWidgetProps> = ({
  mode = 'search',
  listingId,
  skipGuestCountInInitialSearch = false,
}) => {
  if (mode === 'search' && listingId) {
    throw new Error('SearchAvailabilityWidget does not accept listingId in search mode');
  }

  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { t, language, formatDate } = useTranslation();
  // The property's "today" is the IST civil date, carried on the calendar basis so this widget's
  // past-date guard agrees with UnitBookingWidget's in every guest timezone.
  const today = React.useMemo(() => getIstCalendarDate(), []);
  const defaultRange = React.useMemo(
    () => ({
      startDate: today,
      endDate: addDays(today, 1),
    }),
    [today],
  );

  const [dateRange, setDateRange] = React.useState<{ startDate: Date | null; endDate: Date | null }>(
    defaultRange,
  );
  const [guestCounts, setGuestCounts] = React.useState<GuestCounts>({
    adults: skipGuestCountInInitialSearch ? 1 : 2,
    children: 0,
    infants: 0,
    pets: 0,
  });
  React.useEffect(() => {
    if (skipGuestCountInInitialSearch && !hasInteractedRef.current) {
      setGuestCounts((prev) =>
        prev.adults === 2 && prev.children === 0 && prev.infants === 0 && prev.pets === 0
          ? { ...prev, adults: 1 }
          : prev,
      );
    }
  }, [skipGuestCountInInitialSearch]);
  const [dateError, setDateError] = React.useState<string | null>(null);
  const [guestError, setGuestError] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [isCalendarOpen, setIsCalendarOpen] = React.useState(false);
  const [isGuestsOpen, setIsGuestsOpen] = React.useState(false);
  const [activeField, setActiveField] = React.useState<'checkin' | 'checkout' | null>(null);
  const [hoverDate, setHoverDate] = React.useState<Date | null>(null);
  const [isSubmitting, _setIsSubmitting] = React.useState(false);
  const [statusMessage, setStatusMessage] = React.useState<string>('');
  const [hasInteracted, setHasInteracted] = React.useState(false);
  // P0 fix (5th-pass): modal state removed — Check availability navigates directly to /search
  // Initialize calendar as ready - no async data needed, calendar renders client-side
  const [calendarReady] = React.useState(true);
  const [shownDate, setShownDate] = React.useState<Date>(() => defaultRange.startDate ?? today);
  const hasTrackedDropoff = React.useRef(false);
  const hasInteractedRef = React.useRef(false);
  const latestWidgetStateRef = React.useRef({ hasSelection: false, guests: 2, guestCounts });
  const calendarWrapperRef = React.useRef<HTMLDivElement | null>(null);
  const toggleButtonRef = React.useRef<HTMLButtonElement | null>(null);
  // TASK-4911: separate ref for the check-out toggle so an incomplete-date submit can focus
  // whichever field is actually missing, instead of only ever focusing check-in.
  const checkoutToggleButtonRef = React.useRef<HTMLButtonElement | null>(null);
  const lastFocusedTriggerRef = React.useRef<HTMLElement | null>(null);
  const hasHydratedRef = React.useRef(false);
  // TASK-10299460: the box SHOWS today -> tomorrow when nothing was chosen, but those dates are
  // only a display default. They are written into BookingContext (and so persisted to
  // localStorage as atlasHeroSearch) only once the guest has chosen them: picked a date, pressed
  // Check availability, or arrived with dates (URL, prefill, or a previously saved search).
  // Otherwise a home that is booked tonight opened as "Dates unavailable" for a guest who never
  // chose tonight.
  const datesChosenRef = React.useRef(false);
  const calendarContentId = React.useId();
  const calendarLabelId = React.useId();
  const dateErrorId = React.useId();
  const { booking, updateBooking } = useBooking();
  const [monthsToShow, setMonthsToShow] = React.useState(() =>
    typeof window !== 'undefined' && window.innerWidth >= 768 ? 2 : 1
  );
  React.useEffect(() => {
    const updateMonths = () => {
      setMonthsToShow(typeof window !== 'undefined' && window.innerWidth >= 768 ? 2 : 1);
    };
    updateMonths();
    window.addEventListener('resize', updateMonths);
    return () => window.removeEventListener('resize', updateMonths);
  }, []);

  // BOUNDARY: both sources here are INSTANTS — BookingContext's wire value is an IST-midnight
  // ISO instant, and a `?checkIn=YYYY-MM-DD` param parses as UTC midnight. `startOfDay` read
  // either in the guest's local zone, which is the wrong basis on both sides of +05:30.
  const parseDate = (value?: string | null) => {
    if (!value) return null;
    const instant = new Date(value);
    if (Number.isNaN(instant.getTime())) return null;
    return getIstCalendarDate(instant);
  };

  const clampRange = (startDate: Date | null, endDate: Date | null) => {
    const normalizedStart = startDate && startDate < today ? today : startDate;
    let normalizedEnd = endDate ?? null;
    let errorMessage: string | null = startDate && startDate < today ? t('searchPage.pastDateError') : null;

    if (normalizedStart && normalizedEnd && normalizedEnd <= normalizedStart) {
      normalizedEnd = null;
      errorMessage = t('searchPage.minStayError');
    }

    return { startDate: normalizedStart ?? null, endDate: normalizedEnd, error: errorMessage };
  };

  const validateGuests = (value: number) => {
    if (value < MIN_GUESTS) {
      return 'Guests must be at least 1.';
    }

    if (value > MAX_GUESTS) {
      return `Guests cannot exceed ${MAX_GUESTS}.`;
    }

    return null;
  };

  const hydrateFromContext = React.useCallback(
    () => ({
      startDate: parseDate(booking.checkIn),
      endDate: parseDate(booking.checkOut),
      guests: booking.guests > 0 ? booking.guests : null,
      adults: booking.adults ?? null,
      children: booking.children ?? null,
      infants: booking.infants ?? null,
      pets: booking.pets ?? null,
      propertyId: booking.propertyId ?? null,
    }),
    [booking.checkIn, booking.checkOut, booking.guests, booking.adults, booking.children, booking.infants, booking.pets, booking.propertyId],
  );

  const bookingPrefill = React.useMemo(() => {
    const state = location.state as
      | {
          bookingPrefill?: {
            propertyId?: string | number | null;
            checkIn?: string | null;
            checkOut?: string | null;
            guests?: number | null;
            // TASK-3938: guest-count breakdown forwarded by callers (e.g. Navbar Book-Now CTA)
            // so the widget preserves it instead of re-deriving a split from the total.
            adults?: number | null;
            children?: number | null;
            infants?: number | null;
            pets?: number | null;
          };
        }
      | null;

    return state?.bookingPrefill ?? null;
  }, [location.state]);

  React.useEffect(() => {
    if (hasHydratedRef.current) return;
    const stored = hydrateFromContext();
    const paramRange = {
      startDate: parseDate(searchParams.get('checkIn')),
      endDate: parseDate(searchParams.get('checkOut')),
      guests: Number(searchParams.get('guests')) || null,
      adults: Number(searchParams.get('adults')) || null,
      children: Number(searchParams.get('children')) || null,
      infants: Number(searchParams.get('infants')) || null,
      pets: Number(searchParams.get('pets')) || null,
    };

    const stateRange = bookingPrefill
      ? {
          startDate: parseDate(bookingPrefill.checkIn),
          endDate: parseDate(bookingPrefill.checkOut),
          guests: bookingPrefill.guests && bookingPrefill.guests > 0 ? bookingPrefill.guests : null,
          adults: bookingPrefill.adults ?? null,
          children: bookingPrefill.children ?? null,
          infants: bookingPrefill.infants ?? null,
          pets: bookingPrefill.pets ?? null,
          propertyId: bookingPrefill.propertyId ?? null,
        }
      : null;

    const startDate = stateRange?.startDate ?? paramRange.startDate ?? stored?.startDate ?? defaultRange.startDate;
    const endDate = stateRange?.endDate ?? paramRange.endDate ?? stored?.endDate ?? defaultRange.endDate;

    const nextRange = clampRange(startDate, endDate);
    const arrivedWithDates = Boolean(
      stateRange?.startDate ||
        stateRange?.endDate ||
        paramRange.startDate ||
        paramRange.endDate ||
        stored?.startDate ||
        stored?.endDate,
    );
    datesChosenRef.current = arrivedWithDates;
    const nextGuests =
      (stateRange?.guests && stateRange.guests > 0
        ? stateRange.guests
        : null) || (paramRange.guests && paramRange.guests > 0 ? paramRange.guests : stored?.guests ?? 2);
    const nextPropertyId = stateRange?.propertyId ?? stored?.propertyId ?? null;
    
    // Initialize guest counts from params or stored values without dropping guests
    // or inventing phantom children when children is explicitly 0 (BKG-015).
    const explicitAdults = stateRange?.adults ?? paramRange.adults ?? stored?.adults;
    const explicitChildren = stateRange?.children ?? paramRange.children ?? stored?.children;
    const nextGuestCounts: GuestCounts = {
      adults:
        explicitAdults != null && explicitAdults > 0
          ? explicitAdults
          : Math.max(1, nextGuests - (explicitChildren != null && explicitChildren >= 0 ? explicitChildren : 0)),
      children: explicitChildren != null && explicitChildren >= 0 ? explicitChildren : 0,
      infants: stateRange?.infants ?? paramRange.infants ?? stored?.infants ?? 0,
      pets: stateRange?.pets ?? paramRange.pets ?? stored?.pets ?? 0,
    };
    
    const totalGuests = nextGuestCounts.adults + nextGuestCounts.children;

    setDateRange({ startDate: nextRange.startDate, endDate: nextRange.endDate });
    setDateError(null);
    setGuestError(validateGuests(totalGuests));
    setGuestCounts(nextGuestCounts);
    setShownDate(nextRange.startDate ?? today);
    updateBooking({
      // BookingContext's wire format is an IST-midnight ISO instant (UnitBookingWidget emits it
      // the same way and reads it back with getIstCalendarDate). A bare `.toISOString()` on a
      // local-midnight Date does not round-trip through that east of +05:30 — it loses a day.
      // TASK-10299460: only when the guest arrived with dates; the default is display-only.
      ...(arrivedWithDates
        ? {
            checkIn: nextRange.startDate ? istInstantFromCalendarDate(nextRange.startDate).toISOString() : null,
            checkOut: nextRange.endDate ? istInstantFromCalendarDate(nextRange.endDate).toISOString() : null,
          }
        : {}),
      guests: totalGuests,
      adults: nextGuestCounts.adults,
      children: nextGuestCounts.children,
      infants: nextGuestCounts.infants,
      pets: nextGuestCounts.pets,
      propertyId: nextPropertyId,
    });
    hasHydratedRef.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- clampRange/today stable for hydration; adding would re-run every render
  }, [
    bookingPrefill,
    defaultRange.endDate,
    defaultRange.startDate,
    hydrateFromContext,
    searchParams,
    updateBooking,
  ]);

  React.useEffect(() => {
    if (!isCalendarOpen || typeof window === 'undefined') return;

    const shouldLockBody = typeof window !== 'undefined' && window.innerWidth < 768;
    const previousOverflow = document.body.style.overflow;

    if (shouldLockBody) {
      document.body.style.overflow = 'hidden';
    }

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      // Check if click is inside the calendar popover
      const popoverElement = document.querySelector('.booking-calendar-popover');
      const isInsidePopover = popoverElement && (popoverElement.contains(target) || popoverElement === target);
      
      if (
        calendarWrapperRef.current &&
        !calendarWrapperRef.current.contains(target) &&
        !isInsidePopover
      ) {
        setIsCalendarOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsCalendarOpen(false);
      }
    };

    // Use 'click' event (bubble phase) - AtlasDateRangePicker uses capture phase
    // This ensures we check after AtlasDateRangePicker's handler
    document.addEventListener('click', handleClickOutside);
    document.addEventListener('keydown', handleEscape);

    return () => {
      if (shouldLockBody) {
        document.body.style.overflow = previousOverflow;
      }
      document.removeEventListener('click', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isCalendarOpen]);

  React.useEffect(() => {
    hasInteractedRef.current = hasInteracted;
  }, [hasInteracted]);

  const toggleCalendar = (field: 'checkin' | 'checkout' = 'checkin') => {
    lastFocusedTriggerRef.current = document.activeElement as HTMLElement | null;
    setIsGuestsOpen(false);
    if (isCalendarOpen && activeField === field) {
      setIsCalendarOpen(false);
      setActiveField(null);
    } else {
      setActiveField(field);
      setIsCalendarOpen(true);
    }
  };

  const wasOpenRef = React.useRef(isCalendarOpen);
  React.useEffect(() => {
    if (wasOpenRef.current && !isCalendarOpen && lastFocusedTriggerRef.current) {
      lastFocusedTriggerRef.current.focus();
    }

    wasOpenRef.current = isCalendarOpen;
  }, [isCalendarOpen]);

  React.useEffect(() => {
    const totalGuests = guestCounts.adults + guestCounts.children;
    latestWidgetStateRef.current = {
      hasSelection: Boolean(dateRange.startDate && dateRange.endDate),
      guests: totalGuests,
      guestCounts,
    };
  }, [dateRange.endDate, dateRange.startDate, guestCounts]);

  React.useEffect(() => {
    const totalGuests = guestCounts.adults + guestCounts.children;
    updateBooking({
      // IST-midnight instant — the BookingContext wire format. See the hydration effect above.
      // TASK-10299460: the dates travel only once the guest has chosen them (datesChosenRef is
      // set by the hydration effect, a date pick, or Check availability, before this runs).
      ...(datesChosenRef.current
        ? {
            checkIn: dateRange.startDate ? istInstantFromCalendarDate(dateRange.startDate).toISOString() : null,
            checkOut: dateRange.endDate ? istInstantFromCalendarDate(dateRange.endDate).toISOString() : null,
          }
        : {}),
      guests: totalGuests,
      adults: guestCounts.adults,
      children: guestCounts.children,
      infants: guestCounts.infants,
      pets: guestCounts.pets,
    });
  }, [dateRange.endDate, dateRange.startDate, guestCounts, updateBooking]);

  React.useEffect(() => {
    if (!dateRange.startDate) return;
    const targetMonth = startOfMonth(dateRange.startDate);
    setShownDate((prev) => {
      const prevMonth = startOfMonth(prev);
      const monthDiff =
        (targetMonth.getFullYear() - prevMonth.getFullYear()) * 12 +
        (targetMonth.getMonth() - prevMonth.getMonth());
      if (monthDiff >= 0 && monthDiff < monthsToShow) {
        return prev;
      }
      return targetMonth;
    });
  }, [dateRange.startDate, monthsToShow]);

  React.useEffect(
    () => () => {
      if (hasInteractedRef.current && !hasTrackedDropoff.current) {
        hasTrackedDropoff.current = true;
        trackEvent('hero_widget_dropoff', {
          surface: 'hero_form',
          hasDates: latestWidgetStateRef.current.hasSelection,
          guests: latestWidgetStateRef.current.guests,
        });
      }
    },
    [],
  );

  const handleValidation = () => {
    const { startDate, endDate, error: rangeError } = clampRange(dateRange.startDate, dateRange.endDate);
    setDateRange({ startDate, endDate });
    setDateError(rangeError);

    if (!startDate || !endDate) {
      // TASK-4911: distinguish which field is actually missing so the guest doesn't have to
      // guess, and move focus there — mirrors the UnitBookingWidget Reserve CTA pattern
      // (TASK-4277) instead of silently no-op'ing on a disabled button.
        const message = !startDate
          ? t('searchPage.addCheckInError')
          : t('searchPage.addCheckOutError');
        setError(message);
        setDateError(message);
        setStatusMessage(message);
        if (!startDate) {
          setActiveField('checkin');
          setIsCalendarOpen(true);
          toggleButtonRef.current?.focus();
        } else {
          setActiveField('checkout');
          setIsCalendarOpen(true);
          checkoutToggleButtonRef.current?.focus();
        }
        return { isValid: false };
    }

    if (rangeError) {
      setError(rangeError);
      setStatusMessage(rangeError);
    } else {
      setError(null);
    }

    const totalGuests = guestCounts.adults + guestCounts.children;
    const guestValidation = validateGuests(totalGuests);
    setGuestError(guestValidation);
    if (guestValidation) {
      setError(guestValidation);
      setStatusMessage(guestValidation);
      return { isValid: false };
    }

    // The ONE calendar-cell→key helper, shared with the booking calendar and widget.
    const formattedCheckIn = toCalendarISO(startDate);
    const formattedCheckOut = toCalendarISO(endDate);

    const params = new URLSearchParams({
      checkIn: formattedCheckIn,
      checkOut: formattedCheckOut,
      guests: totalGuests.toString(),
      adults: guestCounts.adults.toString(),
      children: guestCounts.children.toString(),
      infants: guestCounts.infants.toString(),
      pets: guestCounts.pets.toString(),
    });

    return { isValid: true, searchParams: params, startDate, endDate };
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isSubmitting) return;

    setError(null);
    setStatusMessage('');
    markHeroInteraction();

    const validation = handleValidation();
    if (!validation.isValid || !validation.searchParams || !validation.startDate || !validation.endDate) return;

    trackEvent(
      'availability_search',
      {
        surface: 'hero_form',
        checkIn: istInstantFromCalendarDate(validation.startDate).toISOString(),
        checkOut: istInstantFromCalendarDate(validation.endDate).toISOString(),
        guests: guestCounts.adults + guestCounts.children,
        adults: guestCounts.adults,
        children: guestCounts.children,
        infants: guestCounts.infants,
        pets: guestCounts.pets,
      },
      { route: `/search?${validation.searchParams.toString()}` },
    );

    trackEvent(
      'listings_browse',
      {
        surface: 'hero_form',
        checkIn: istInstantFromCalendarDate(validation.startDate).toISOString(),
        checkOut: istInstantFromCalendarDate(validation.endDate).toISOString(),
        guests: guestCounts.adults + guestCounts.children + guestCounts.infants,
      },
      { route: `/search?${validation.searchParams.toString()}` },
    );

    // TASK-10299460: Check availability is a deliberate choice of these nights (even when they are
    // the untouched default), so they now carry over to the pages that follow.
    datesChosenRef.current = true;
    updateBooking({
      checkIn: istInstantFromCalendarDate(validation.startDate).toISOString(),
      checkOut: istInstantFromCalendarDate(validation.endDate).toISOString(),
    });

    // P0 fix (5th-pass): navigate directly to /search — no split-stays modal
    navigate({ pathname: '/search', search: validation.searchParams.toString() });
  };

  const handleRangeChange = (selection: AtlasDateRangePickerValue) => {
    // Calendar-basis cells in, calendar-basis state out — no instant conversion on this path.
    const normalizedStart = selection.startDate ? startOfCalendarDay(selection.startDate) : null;
    const normalizedEnd = selection.endDate ? startOfCalendarDay(selection.endDate) : null;
    markHeroInteraction();

    const attemptedStart = normalizedStart ?? dateRange.startDate;
    const attemptedEnd = normalizedEnd ?? dateRange.endDate;
    const hasPastAttempt =
      (attemptedStart && attemptedStart < today) ||
      (attemptedEnd && attemptedEnd < today);

    if (hasPastAttempt) {
      const errorMessage = 'Check-in cannot be in the past.';
      setStatusMessage(errorMessage);
      setDateError(errorMessage);
      setError(errorMessage);
      return;
    }

    const nextRange = clampRange(normalizedStart, normalizedEnd);
    // TASK-10299460: the guest touched the dates, so from here they are written to BookingContext.
    datesChosenRef.current = true;
    setStatusMessage(nextRange.error ?? t('r5.search.updatedDates'));
    setDateError(nextRange.error);
    setDateRange({ startDate: nextRange.startDate, endDate: nextRange.endDate });
    setError(nextRange.error);

    trackEvent('hero_dates_changed', {
      surface: 'hero_form',
      checkIn: normalizedStart ? istInstantFromCalendarDate(normalizedStart).toISOString() : undefined,
      checkOut: normalizedEnd ? istInstantFromCalendarDate(normalizedEnd).toISOString() : undefined,
    });
    if (selection.startDate && selection.endDate && normalizedEnd && normalizedStart && normalizedEnd > normalizedStart) {
      setIsCalendarOpen(false);
      setHoverDate(null);
    }
  };


  const clearDates = () => {
    markHeroInteraction();
    // TASK-10299460: back to the display default means "no dates chosen" again — drop the saved ones.
    datesChosenRef.current = false;
    updateBooking({ checkIn: null, checkOut: null });
    setDateRange(defaultRange);
    setDateError(null);
    setError(null);
    setStatusMessage('');
    setIsCalendarOpen(false);
    setActiveField(null);
    setHoverDate(null);
    setShownDate(defaultRange.startDate ?? today);
  };

  const hasCustomDates =
    dateRange.startDate?.getTime() !== defaultRange.startDate?.getTime() ||
    dateRange.endDate?.getTime() !== defaultRange.endDate?.getTime();

  const checkInLabel = dateRange.startDate
    ? language === 'en'
      ? format(dateRange.startDate, 'dd MMM yyyy')
      : formatDate(dateRange.startDate, { day: '2-digit', month: 'short', year: 'numeric' })
    : t('searchPage.checkIn');
  const checkOutLabel = dateRange.endDate
    ? language === 'en'
      ? format(dateRange.endDate, 'dd MMM yyyy')
      : formatDate(dateRange.endDate, { day: '2-digit', month: 'short', year: 'numeric' })
    : t('searchPage.checkOut');
  // TASK-4911: do NOT disable on incomplete/missing dates — keep "Check availability" clickable
  // so handleSubmit -> handleValidation can surface the inline "Add a check-out date to
  // continue." message and focus the missing field, instead of the button silently swallowing
  // the click (mirrors the UnitBookingWidget Reserve CTA fix, TASK-4277). Only genuine hard
  // blockers (a real date-order conflict with both dates present, or an invalid guest count)
  // still disable it.
  const isSubmitDisabled =
    isSubmitting ||
    guestCounts.adults < 1 ||
    Boolean(guestError) ||
    Boolean(dateRange.startDate && dateRange.endDate && dateRange.endDate <= dateRange.startDate);


  const markHeroInteraction = () => {
    if (!hasInteractedRef.current) {
      hasInteractedRef.current = true;
    }
    setHasInteracted(true);
  };

  React.useEffect(() => {
    const handleOpenHeroDatePicker = () => {
      hasInteractedRef.current = true;
      setHasInteracted(true);
      setIsGuestsOpen(false);
      setActiveField('checkin');
      setIsCalendarOpen(true);
      toggleButtonRef.current?.focus({ preventScroll: true });
    };
    window.addEventListener('atlas:open-hero-date-picker', handleOpenHeroDatePicker);
    return () => window.removeEventListener('atlas:open-hero-date-picker', handleOpenHeroDatePicker);
  }, []);

  const formContainerClass =
    'hero-form w-full rounded-2xl bg-[var(--bg-surface)] shadow-[var(--shadow-level-2)] border border-[var(--border-subtle)] p-4 flex flex-col gap-3';

  // Equal columns so Check-in / Check-out / Guests / CTA values align on one baseline
  const formGridClass =
    'hero-form-grid grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:auto-rows-fr';

  const fieldShellClass =
    'field-card flex h-full min-h-[112px] flex-col justify-start gap-2.5 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 shadow-[var(--shadow-level-1)] hover:shadow-[var(--shadow-level-2)]';
  const dateFieldShellClass = `${fieldShellClass}${
    dateError ? ' border-[var(--support-error)] shadow-[0_0_0_1px_var(--support-error)] error-shake' : ''
  }`;
  const labelClass = 'hf-field-label';
  const valueClass =
    'date-value flex items-center justify-between gap-2 font-medium text-[var(--text-primary)]';
  return (
    <form onSubmit={handleSubmit} className={formContainerClass} data-testid="search-input" id="search-form">
      <div className="sr-only" role="status" aria-live="polite">
        {statusMessage || error || 'Hero form ready.'}
      </div>
      <div className={formGridClass}>
        <div
          ref={calendarWrapperRef}
          className={`relative col-span-1 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-2 min-w-0 ${
            isCalendarOpen ? 'z-[110]' : 'z-[1]'
          }`}
        >
        <div className="relative min-w-0">
          <button
            type="button"
            className={`${dateFieldShellClass} w-full text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta-secondary${activeField === 'checkin' && isCalendarOpen ? ' ring-2 ring-[var(--cta-primary)] ring-offset-2' : ''}`}
            title={t('r5.search.clickSelectCheckIn')}
            aria-expanded={isCalendarOpen}
            aria-describedby={dateError ? dateErrorId : undefined}
            aria-invalid={dateError ? true : undefined}
            onClick={() => toggleCalendar('checkin')}
            data-testid="hero-date-toggle"
            ref={toggleButtonRef}
            aria-controls={calendarContentId}
          >
            <span className={labelClass}>
              <CalendarRange className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
              <span>{t('searchPage.checkIn')}</span>
            </span>
            <span className={valueClass}>
              <span className="hf-value-text">{checkInLabel}</span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200 ${isCalendarOpen ? 'rotate-180' : ''}`} aria-hidden />
            </span>
            {dateError && (!dateRange.startDate || activeField !== 'checkout') && (
              <span className="text-sm font-semibold text-support-error" id={dateErrorId} role="alert">
                {dateError}
              </span>
            )}
          </button>
        </div>

        <div className="relative min-w-0">
        <button
          type="button"
          className={`${dateFieldShellClass} w-full text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta-secondary${activeField === 'checkout' && isCalendarOpen ? ' ring-2 ring-[var(--cta-primary)] ring-offset-2' : ''}`}
          title={t('r5.search.clickSelectCheckOut')}
          aria-expanded={isCalendarOpen}
          aria-describedby={dateError ? dateErrorId : undefined}
          aria-invalid={dateError ? true : undefined}
          onClick={() => toggleCalendar('checkout')}
          data-testid="hero-date-toggle-checkout"
          ref={checkoutToggleButtonRef}
          aria-controls={calendarContentId}
        >
          <span className={labelClass}>
            <CalendarRange className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
            <span>{t('searchPage.checkOut')}</span>
          </span>
          <span className={valueClass}>
            <span className="hf-value-text">{checkOutLabel}</span>
            <ChevronDown className={`h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200 ${isCalendarOpen ? 'rotate-180' : ''}`} aria-hidden />
          </span>
          {dateError && dateRange.startDate && activeField === 'checkout' && (
            <span className="text-sm font-semibold text-support-error" id={dateErrorId} role="alert">
              {dateError}
            </span>
          )}
          {dateRange.startDate && dateRange.endDate && calculateNights(dateRange.startDate, dateRange.endDate) > 0 && (
            <span className="hf-night-chip inline-flex items-center text-xs font-semibold text-[var(--accent-text)] bg-[var(--bg-muted)] px-2.5 py-1 rounded-full">
              {formatNightCount(calculateNights(dateRange.startDate, dateRange.endDate))}
            </span>
          )}
        </button>
        </div>

        <AtlasDateRangePicker
          anchorRef={calendarWrapperRef}
          contentId={calendarContentId}
          labelId={calendarLabelId}
          heading={t('searchPage.chooseStayDates')}
          loadingLabel={t('searchPage.loadingCalendar')}
          open={isCalendarOpen}
          onClose={() => {
            setIsCalendarOpen(false);
            setActiveField(null);
            setHoverDate(null);
          }}
          value={dateRange}
          onChange={handleRangeChange}
          minDate={today}
          disabledDay={(date) => startOfCalendarDay(date) < today}
          months={monthsToShow}
          shownDate={shownDate}
          onShownDateChange={(date) => {
            setShownDate(startOfMonth(date));
          }}
          rangeColors={[dateError ? 'var(--support-error)' : 'var(--cta-primary)']}
          loading={!calendarReady}
          activeField={activeField}
          // TASK-102076: the picker auto-advances an invalidated check-out to
          // check-in + 1 night and holds step 2. handleRangeChange above closes
          // the calendar on every complete range, so without this the guest
          // would be dropped out of the flow just when they must pick their
          // real check-out. Re-opening here batches with that close in the same
          // tick, so the calendar stays open with focus on check-out; genuine
          // guest completions never emit this and still close as before.
          onActiveFieldChange={(field) => {
            setActiveField(field);
            if (field === 'checkout') {
              setIsCalendarOpen(true);
            }
          }}
          dayContentRenderer={(day) => {
            const checkIn = dateRange.startDate ? startOfCalendarDay(dateRange.startDate) : null;
            const checkOut = dateRange.endDate ? startOfCalendarDay(dateRange.endDate) : null;
            const endProbe = checkOut ?? (hoverDate && checkIn && hoverDate > checkIn ? hoverDate : null);

            const dayDate = startOfCalendarDay(day);
            const dayTime = dayDate.getTime();
            const dowIndex = dayDate.getDay(); // 0 = Sunday ... 6 = Saturday

            const isStart = checkIn != null && dayTime === checkIn.getTime();
            const isEnd = checkOut != null && dayTime === checkOut.getTime();
            const hoverEnd = !isStart && hoverDate != null && checkIn != null && hoverDate > checkIn && dayTime === startOfCalendarDay(hoverDate).getTime();
            const inRange = checkIn != null && endProbe != null && dayDate > checkIn && dayDate < endProbe;
            const isEndpoint = isStart || isEnd || hoverEnd;
            const isDisabled = dayDate < today;

            const nextDate = addDays(dayDate, 1);
            const prevDate = addDays(dayDate, -1);

            const nextInRange =
              checkIn != null && endProbe != null
                ? nextDate > checkIn && nextDate <= endProbe
                : false;
            const prevInRange =
              checkIn != null && endProbe != null
                ? prevDate >= checkIn && prevDate < endProbe
                : false;

            const showBandLeft = (inRange || isEnd || hoverEnd) && prevInRange;
            const showBandRight = (inRange || isStart) && nextInRange;
            const isFirstOfWeek = dowIndex === 0;
            const isLastOfWeek = dowIndex === 6;

            let textClass = 'hero-date-idle';
            if (isEndpoint) {
              textClass = 'hero-date-endpoint hero-date-selected';
            } else if (inRange) {
              textClass = 'hero-date-inrange';
            } else if (isDisabled) {
              textClass = 'hero-date-disabled';
            }

            return (
              <div
                className="hero-cell-wrap"
                onMouseEnter={() => {
                  if (checkIn && !checkOut && !isDisabled) {
                    setHoverDate(dayDate);
                  }
                }}
              >
                {/* Range band underlay */}
                {showBandLeft && (
                  <div
                    className={`hero-band hero-band-l${isFirstOfWeek ? ' hero-band-edge-l' : ''}`}
                    aria-hidden="true"
                  />
                )}
                {showBandRight && (
                  <div
                    className={`hero-band hero-band-r${isLastOfWeek ? ' hero-band-edge-r' : ''}`}
                    aria-hidden="true"
                  />
                )}
                {/* Endpoint coral pill */}
                {isEndpoint && <div className="hero-endpoint-pill" aria-hidden="true" />}
                {/* Day number */}
                <span
                  data-testid={`hero-date-${toCalendarISO(day)}`}
                  className={`hero-date-text ${textClass}`}
                >
                  {format(day, 'd')}
                </span>
              </div>
            );
          }}
        />
        </div>

        <GuestTypeSelector
          value={guestCounts}
          onChange={(counts) => {
            markHeroInteraction();
            setGuestCounts(counts);
            const totalGuests = counts.adults + counts.children;
            setGuestError(validateGuests(totalGuests));
            trackEvent('hero_guests_changed', { 
              surface: 'hero_form', 
              adults: counts.adults,
              children: counts.children,
              infants: counts.infants,
              pets: counts.pets,
              totalGuests 
            });
          }}
          maxCapacity={MAX_GUESTS}
          isOpen={isGuestsOpen}
          onToggle={() => {
            markHeroInteraction();
            setIsCalendarOpen(false);
            setActiveField(null);
            setIsGuestsOpen(!isGuestsOpen);
          }}
          onClose={() => setIsGuestsOpen(false)}
        />

        <div className={`${fieldShellClass} hf-cta-card min-w-0`}>
          <button
            type="submit"
            disabled={isSubmitDisabled || isSubmitting}
            data-testid="hero-search-submit"
            className="inline-flex min-h-11 h-auto w-full items-center justify-center rounded-xl bg-[var(--cta-primary)] px-4 py-2.5 text-center text-sm font-semibold leading-tight tracking-[0.01em] text-[var(--text-on-cta)] shadow-[var(--shadow-level-2)] transition-colors hover:bg-[var(--cta-primary-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cta-primary)] disabled:cursor-not-allowed disabled:opacity-60 disabled:shadow-none aria-busy:cursor-progress aria-busy:opacity-90 whitespace-normal sm:whitespace-nowrap"
            onClick={() => setStatusMessage(t('searchPage.checkingAvailability'))}
            aria-busy={isSubmitting}
          >
            {isSubmitting ? t('searchPage.checking') : t('searchPage.checkAvailability')}
          </button>
          <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5">
            <button
              type="button"
              data-testid="hero-browse-all"
              onClick={() => navigate('/search')}
              className="inline-flex min-h-11 items-center justify-center rounded-xl px-2 text-sm text-center text-[color:var(--text-muted)] underline underline-offset-2 hover:text-[color:var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cta-primary)] transition-colors"
            >
              {t('confirmation.browseAllHomes')}
            </button>
            {hasCustomDates && (
              <>
                <span aria-hidden="true" className="text-[color:var(--text-muted)] opacity-50 select-none">·</span>
                <button
                  type="button"
                  onClick={clearDates}
                  title={t('sweep.clearDates')}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl px-2 text-sm font-medium text-[color:var(--text-muted)] underline underline-offset-2 hover:text-[color:var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cta-primary)] transition-colors"
                  data-testid="hero-search-clear-dates"
                >
                  {t('searchPage.clear')}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {error && (
        <p role="alert" className="text-left text-sm font-semibold text-[var(--support-error)]">
          {error}
        </p>
      )}
      {!error && statusMessage && statusMessage !== 'Updated dates.' && (
        <p className="text-left text-sm font-semibold text-text-primary" aria-live="polite">
          {statusMessage}
        </p>
      )}

    </form>
  );
};

export default SearchAvailabilityWidget;
