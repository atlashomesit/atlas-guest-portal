import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { AtlasBookingCalendar } from './AtlasBookingCalendar';

describe('AtlasBookingCalendar stay rule hints (MRP-082)', () => {
  it('puts the rule on the day and writes it out for the picked check-in', () => {
    const anchor = document.createElement('button');
    document.body.appendChild(anchor);
    render(
      <AtlasBookingCalendar
        open
        onClose={vi.fn()}
        anchorRef={{ current: anchor }}
        value={{ startDate: new Date(2026, 8, 18), endDate: null }}
        onChange={vi.fn()}
        today={new Date(2026, 8, 16)}
        minDate={new Date(2026, 8, 15)}
        maxDate={new Date(2027, 8, 16)}
        disabledDay={() => false}
        dateStatusMap={new Map()}
        calendarDailyPrices={new Map()}
        fallbackPrice={null}
        pricingLoading={false}
        shownDate={new Date(2026, 8, 1)}
        onShownDateChange={vi.fn()}
        dayHints={new Map([['2026-09-18', '3 nights minimum if you check in on this day']])}
      />,
    );

    expect(screen.getByTitle('3 nights minimum if you check in on this day')).toBeDefined();
    expect(screen.getByTestId('booking-calendar-day-hint').textContent).toBe(
      '18 September: 3 nights minimum if you check in on this day',
    );
  });
});
