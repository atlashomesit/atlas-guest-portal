import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mergeListingAndExternalReviews,
  stripReviewScraperBoilerplate,
} from '@/components/property/reviewMerge';
import SupportWidgetTrigger from '@/components/support-drawer/SupportWidgetTrigger';
import { AtlasDateRangePicker, type AtlasDateRangePickerValue } from '@/components/date/AtlasDateRangePicker';

vi.mock('@/components/homepage_components/hotelBooking_form/DateRangePickerPopover', () => ({
  DateRangePickerPopover: ({ children, open }: { children: React.ReactNode; open: boolean }) =>
    open ? <div data-testid="date-picker-popover">{children}</div> : null,
}));

const readSrc = (relPath: string) =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

describe('Mystery-Guest Track-A Visual, Copy & Interaction Polish (2026-12-28)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('1. Empty Review "Title: Body:" Literal Leak', () => {
    it('strips empty Title:/Body: prefixes and omits empty Expedia reviews across Classic & Heritage detail + verified reviews', () => {
      expect(stripReviewScraperBoilerplate('Title: \r\nBody:')).toBe('');
      expect(stripReviewScraperBoilerplate('Title: Body:')).toBe('');
      expect(stripReviewScraperBoilerplate('Title: Warm host\r\nBody: Spotless studio')).toBe(
        'Warm host\nSpotless studio',
      );

      const merged = mergeListingAndExternalReviews(
        [],
        [
          {
            guestName: 'Saishankar Rayudu',
            rating: 5,
            body: 'Title: \r\nBody:',
            reviewDate: '2026-11-24',
            source: 'Expedia',
          },
          {
            guestName: 'Priya',
            rating: 5,
            body: 'Great stay and hospitality.',
            reviewDate: '2026-11-20',
            source: 'Airbnb',
          },
        ],
      );
      expect(merged).toHaveLength(1);
      expect(merged[0].guestName).toBe('Priya');

      for (const rel of [
        'components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.tsx',
        'themes/heritage/PropertyDetails.tsx',
        'hooks/useVerifiedReviews.ts',
      ]) {
        expect(readSrc(rel)).toContain('stripReviewScraperBoilerplate');
      }
    });
  });

  describe('2. Hero Headline Initial Paint Contrast (No Near-White Fade-In Flash)', () => {
    it('renders .ahv2-hero-h1, .ahv2-hero-sub, .ahv2-hero-widget, and .ahv2-chip immediately visible at full contrast', () => {
      const heroCss = readSrc('components/homepage_components/atlas-home-v2.css');
      const h1Block = heroCss.match(/\.ahv2-hero-h1\s*\{[^}]*\}/)?.[0] ?? '';
      const subBlock = heroCss.match(/\.ahv2-hero-sub\s*\{[^}]*\}/)?.[0] ?? '';
      const widgetBlock = heroCss.match(/\.ahv2-hero-widget\s*\{[^}]*\}/)?.[0] ?? '';
      const chipBlock = heroCss.match(/\.ahv2-chip\s*\{[^}]*\}/)?.[0] ?? '';

      expect(h1Block).toContain('opacity: 1;');
      expect(h1Block).not.toContain('opacity: 0;');
      expect(h1Block).not.toContain('ahv2-headline-in');

      expect(subBlock).not.toContain('opacity: 0;');
      expect(subBlock).not.toContain('ahv2-subtitle-in');

      expect(widgetBlock).toContain('opacity: 1;');
      expect(widgetBlock).not.toContain('opacity: 0;');
      expect(widgetBlock).not.toContain('ahv2-widget-in');

      expect(chipBlock).toContain('opacity: 1;');
      expect(chipBlock).not.toContain('opacity: 0;');
      expect(chipBlock).not.toContain('ahv2-chip-in');
    });
  });

  describe('3. /search Chat with us Placement & Elevation Clearance', () => {
    it('renders search-placed SupportWidgetTrigger statically with calm shadow-level1 (no floating shadow-level3 bleed over .search-filters)', () => {
      render(<SupportWidgetTrigger bottomSpacing="1rem" placement="search" onOpen={() => {}} />);
      const trigger = screen.getByTestId('support-widget-trigger');
      expect(trigger).toHaveAttribute('data-placement', 'search');
      expect(trigger.className).toContain('static');
      expect(trigger.className).toContain('search-support-trigger');
      expect(trigger.className).toContain('shadow-level1');
      expect(trigger.className).not.toContain('shadow-level3');
      expect(trigger.className).not.toContain('fixed');

      const appTsx = readSrc('App.tsx');
      expect(appTsx).toContain("const isSearchRoute = isSearchConsentRoute || (location.pathname.replace(/\\/+$/, '') || '/') === '/search';");

      const supportWidgetTsx = readSrc('components/support-drawer/SupportWidget.tsx');
      expect(supportWidgetTsx).toContain('.search-filters');

      const searchCss = readSrc('pages/search-page.css');
      expect(searchCss).toMatch(/\.search-support-group:not\(\.search-support-group--empty\)\s*\{[\s\S]*?gap:\s*16px;/);

      const appCss = readSrc('App.css');
      expect(appCss).toContain('.search-support-trigger { max-width: 100%; min-height: 44px;');
    });
  });

  describe('4. Dual-Month Date Picker Stability (No Right-Month Jump Mid-Selection)', () => {
    it('keeps the visible 2-month pair stable when clicking check-in in the second (right-hand) month', () => {
      const Harness: React.FC = () => {
        const anchorRef = React.useRef<HTMLDivElement | null>(null);
        const [value, setValue] = React.useState<AtlasDateRangePickerValue>({
          startDate: new Date(2026, 11, 28),
          endDate: new Date(2026, 11, 29),
        });
        return (
          <div ref={anchorRef}>
            <AtlasDateRangePicker
              anchorRef={anchorRef}
              open
              onClose={() => {}}
              value={value}
              onChange={setValue}
              months={2}
              minDate={new Date(2026, 11, 28)}
              shownDate={new Date(2026, 11, 1)}
            />
          </div>
        );
      };

      const { container } = render(<Harness />);
      const getMonthNames = () =>
        Array.from(container.querySelectorAll('.rdrMonthName')).map((el) => el.textContent?.trim());

      expect(getMonthNames()).toEqual(['Dec 2026', 'Jan 2027']);

      const months = container.querySelectorAll('.rdrMonth');
      expect(months).toHaveLength(2);

      // Click day 11 in the second (right-hand) month (Jan 2027)
      const secondMonthDays = Array.from(
        months[1].querySelectorAll('.rdrDay:not(.rdrDayPassive):not(.rdrDayDisabled)'),
      );
      const jan11 = secondMonthDays.find((d) => d.textContent?.trim() === '11') as HTMLElement;
      expect(jan11).toBeTruthy();
      fireEvent.mouseDown(jan11);
      fireEvent.mouseUp(jan11);

      // The visible 2-month pair MUST remain Dec 2026 / Jan 2027 (must NOT snap to Jan 2027 / Feb 2027)
      expect(getMonthNames()).toEqual(['Dec 2026', 'Jan 2027']);
      expect(screen.getByTestId('search-calendar-selection')).toHaveTextContent('11 Jan 2027');

      // Clicking Next month arrow still advances normally
      const nextBtn = container.querySelector('.rdrNextButton') as HTMLElement;
      fireEvent.click(nextBtn);
      expect(getMonthNames()).toEqual(['Jan 2027', 'Feb 2027']);
    });
  });
});
