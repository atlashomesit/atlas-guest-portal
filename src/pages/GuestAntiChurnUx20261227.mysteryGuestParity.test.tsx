import fs from 'node:fs';
import path from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DateRangePickerPopover } from '@/components/homepage_components/hotelBooking_form/DateRangePickerPopover';
import { resolvePropertyAmenityLabel } from '@/utils/amenityCodes';

const readSrc = (relPath: string) =>
  fs.readFileSync(path.resolve(__dirname, '..', relPath), 'utf8');

describe('Mystery-Guest Parity Track A / P0 Visual & Label Fixes (2026-12-27)', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  describe('1. P0 — Date Picker Popover Viewport Clamping (1280x800 & 1366x768)', () => {
    it('positions desktop DateRangePickerPopover with fixed viewport clamping so footer CTAs never clip offscreen', () => {
      const origW = window.innerWidth;
      const origH = window.innerHeight;
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 });
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });

      const anchor = document.createElement('div');
      anchor.getBoundingClientRect = () =>
        ({ left: 320, right: 640, top: 185, bottom: 255, width: 320, height: 70, x: 320, y: 185, toJSON: () => ({}) }) as DOMRect;
      document.body.appendChild(anchor);

      const offsetHeightSpy = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('booking-calendar-popover')) return 560;
        return 0;
      });
      const offsetWidthSpy = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
        if (this.classList.contains('booking-calendar-popover')) return 704;
        return 0;
      });

      try {
        const anchorRef = { current: anchor };
        const calRef = { current: null };
        render(
          <DateRangePickerPopover
            anchorRef={anchorRef}
            calendarRef={calRef}
            contentId="parity-cal"
            heading="When is your trip?"
            labelId="parity-cal-label"
            loadingLabel="Loading"
            onClose={() => {}}
            open
            footer={<div className="adr-footer"><button type="button">Clear dates</button><button type="button">Use dates</button></div>}
          >
            <div>Calendar grid</div>
          </DateRangePickerPopover>,
        );

        const pop = document.querySelector('.booking-calendar-popover') as HTMLElement;
        expect(pop).not.toBeNull();
        expect(pop.getAttribute('data-fixed-positioned')).toBe('true');
        expect(pop.style.position).toBe('fixed');

        const top = parseInt(pop.style.top, 10);
        const left = parseInt(pop.style.left, 10);
        const maxHeight = parseInt(pop.style.maxHeight, 10);
        expect(top).toBeGreaterThanOrEqual(12);
        expect(left).toBeGreaterThanOrEqual(12);
        expect(left + 704).toBeLessThanOrEqual(1280 - 12);
        expect(top + maxHeight).toBeLessThanOrEqual(800 - 12);
        expect(pop.className).toContain('flex-col');
        expect(pop.className).toContain('fixed');
        expect(pop.className).not.toContain('top-full');
      } finally {
        offsetHeightSpy.mockRestore();
        offsetWidthSpy.mockRestore();
        anchor.remove();
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: origW });
        Object.defineProperty(window, 'innerHeight', { configurable: true, value: origH });
      }
    });

    it('removes overflow-hidden on AirbnbSearchBar pill wrapper and keeps compact desktop calendar rhythm with >=44px mobile touch targets', () => {
      const searchBarSrc = readSrc('components/marketplace/airbnbSearch/AirbnbSearchBar.tsx');
      expect(searchBarSrc).toContain('overflow-visible rounded-3xl');
      expect(searchBarSrc).not.toContain('flex-col overflow-hidden rounded-3xl');

      const pickerCss = readSrc('components/date/AtlasDateRangePicker.css');
      expect(pickerCss).toMatch(/@media\s*\(\s*min-width:\s*769px\s*\)[\s\S]*?\.rdrDays\s*\{\s*grid-auto-rows:\s*36px\s*!important;/);
      expect(pickerCss).toMatch(/@media\s*\(\s*max-width:\s*768px\s*\)[\s\S]*?\.rdrDay\s*\{\s*height:\s*44px\s*!important;\s*min-height:\s*44px\s*!important;/);
    });
  });

  describe('2. P0 — Floating Widget Rail Clears Hero Photo on Listing Detail Pages', () => {
    it('places Ask the host inline inside .pp-title-actions instead of a colliding fixed bottom-left pill', () => {
      const detailsSrc = readSrc('components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.tsx');
      const actionsIdx = detailsSrc.indexOf('className="pp-title-actions"');
      const askHostIdx = detailsSrc.indexOf('data-testid="ask-host-button"');
      const galleryIdx = detailsSrc.indexOf('data-testid="property-photo-gallery"');
      expect(actionsIdx).toBeGreaterThan(-1);
      expect(askHostIdx).toBeGreaterThan(actionsIdx);
      expect(askHostIdx).toBeLessThan(galleryIdx);
      expect(detailsSrc).not.toMatch(/data-testid="ask-host-button"[\s\S]{0,240}fixed left-4/);
    });

    it('docks desktop listing floaters in a compact 48x48 right-gutter rail with zero collisions and near-footer hiding', () => {
      const stickyCss = readSrc('components/property/PropertyMobileStickyBar.css');
      expect(stickyCss).toContain('right: 12px !important;');
      expect(stickyCss).toContain('left: auto !important;');
      expect(stickyCss).toContain('[data-testid="guest-voice-widget"]');
      expect(stickyCss).toMatch(/@media\s*\(\s*min-width:\s*768px\s*\)\s*and\s*\(\s*max-width:\s*1599px\s*\)[\s\S]*?width:\s*48px\s*!important;/);
      expect(stickyCss).toContain('body[data-pp-sticky-chat][data-pp-near-footer] [data-testid="guest-voice-widget"]:not(:has([role="dialog"]))');
    });
  });

  describe('3. P0 — Zero Raw Snake_Case Amenity Tokens on Listing Detail Pages', () => {
    it('uses resolvePropertyAmenityLabel in both Classic and Heritage listing detail pages (no naive charAt(0) formatter)', () => {
      for (const rel of [
        'components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.tsx',
        'themes/heritage/PropertyDetails.tsx',
      ]) {
        const src = readSrc(rel);
        expect(src).toContain('resolvePropertyAmenityLabel');
        expect(src).not.toContain('return name.charAt(0).toUpperCase() + name.slice(1);');
      }

      const rawCodes = ['ceiling_fan', 'kitchen_full', 'hot_water', 'power_backup', 'workspace_dedicated', 'dishes_utensils', 'hair_dryer', 'first_aid_kit'];
      for (const code of rawCodes) {
        const label = resolvePropertyAmenityLabel(code);
        expect(label).not.toMatch(/[a-zA-Z]_[a-zA-Z]/);
      }
    });
  });
});
