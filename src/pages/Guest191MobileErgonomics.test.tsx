/** @vitest-environment jsdom */
import fs from 'node:fs';
import path from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AtlasBookingCalendar } from '@/components/availability/AtlasBookingCalendar';
import ListingHouseRules from '@/components/listing/ListingHouseRules';
import HouseRulesAcceptance from '@/components/checkout/HouseRulesAcceptance';
import PropertyQaSection from '@/components/property/PropertyQaSection';
import BookDirectPerks from '@/components/trust/BookDirectPerks';
import { settle } from '@/test/settle';

const readRepo = (relPath: string) =>
  fs.readFileSync(path.resolve(__dirname, '../..', relPath), 'utf8').replace(/\r\n/g, '\n');

const extractMobileBlock = (css: string): string => {
  const blocks: string[] = [];
  const marker = '@media (max-width: 767px)';
  let idx = css.indexOf(marker);
  while (idx !== -1) {
    const start = css.indexOf('{', idx);
    if (start === -1) break;
    let depth = 0;
    let end = start;
    for (let i = start; i < css.length; i += 1) {
      if (css[i] === '{') depth += 1;
      else if (css[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    blocks.push(css.slice(start + 1, end));
    idx = css.indexOf(marker, end + 1);
  }
  return blocks.join('\n');
};

describe('GUEST-191: Listing date picker whole-rupee rates, mobile >=44px controls, and BookDirectPerks spacing', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('rounds sub-₹10,000 calendar day-cell nightly rates to whole rupees (never ₹6,362.15)', () => {
    const btn = document.createElement('button');
    document.body.appendChild(btn);

    render(
      <AtlasBookingCalendar
        open
        onClose={vi.fn()}
        anchorRef={{ current: btn }}
        value={{ startDate: null, endDate: null }}
        onChange={vi.fn()}
        today={new Date(2026, 8, 15)}
        minDate={new Date(2026, 8, 15)}
        maxDate={new Date(2027, 8, 15)}
        disabledDay={() => false}
        dateStatusMap={new Map()}
        calendarDailyPrices={
          new Map([
            ['2026-09-16', 6362.15],
            ['2026-09-17', 6362.75],
            ['2026-09-18', 9999.6],
            ['2026-09-19', 12500],
          ])
        }
        fallbackPrice={null}
        pricingLoading={false}
        shownDate={new Date(2026, 8, 1)}
        onShownDateChange={vi.fn()}
      />,
    );

    const day16 = screen.getByRole('gridcell', { name: /^16 September/i });
    expect(day16.querySelector('.bc-price')?.textContent).toBe('₹6,362');
    expect(day16.getAttribute('aria-label')).toContain('₹6,362');
    expect(day16.getAttribute('aria-label')).not.toContain('6,362.15');

    const day17 = screen.getByRole('gridcell', { name: /^17 September/i });
    expect(day17.querySelector('.bc-price')?.textContent).toBe('₹6,363');

    const day18 = screen.getByRole('gridcell', { name: /^18 September/i });
    expect(day18.querySelector('.bc-price')?.textContent).toBe('₹10.0K');

    const day19 = screen.getByRole('gridcell', { name: /^19 September/i });
    expect(day19.querySelector('.bc-price')?.textContent).toBe('₹12.5K');

    btn.remove();
  });

  it('gives ListingHouseRules "Read all the rules" toggle a >=44px mobile tap target', () => {
    const longRules = 'Quiet hours after 10 pm. '.repeat(25);
    render(<ListingHouseRules houseRulesText={longRules} />);

    const toggle = screen.getByTestId('listing-house-rules-toggle');
    expect(toggle.style.minHeight).toBe('44px');
    expect(toggle.style.display).toBe('inline-flex');
    expect(toggle.className).toContain('min-h-[44px]');
  });

  it('gives HouseRulesAcceptance "Read all the rules" toggle >=44px tap sizing in both details and embed variants', () => {
    const info = {
      hasHouseRules: true,
      houseRulesText: 'Please keep noise low after 10 pm. '.repeat(20),
      houseRulesPdfUrl: null,
      houseRulesStructuredJson: null,
      hostName: 'Atlas Homes',
    };

    const { unmount } = render(
      <HouseRulesAcceptance info={info} accepted={false} onChange={vi.fn()} variant="details" />,
    );
    const detailsToggle = screen.getByTestId('house-rules-toggle');
    expect(detailsToggle.className).toContain('gd-rules-more');
    expect(detailsToggle.className).toContain('min-h-[44px]');
    unmount();

    render(<HouseRulesAcceptance info={info} accepted={false} onChange={vi.fn()} variant="embed" />);
    const embedToggle = screen.getByTestId('house-rules-toggle');
    expect(embedToggle.className).toContain('inline-flex');
    expect(embedToggle.className).toContain('min-h-[44px]');
  });

  it('gives PropertyQaSection search input >=44px tap height while keeping 16px mobile font-size (text-base)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () =>
          JSON.stringify([{ id: 'qa-1', question: 'Is Wi-Fi fast?', answer: 'Yes, 200 Mbps fiber.', isPublished: true }]),
      }),
    );

    render(<PropertyQaSection listingId={42} />);
    await settle();

    const searchInput = screen.getByTestId('property-qa-search');
    expect(searchInput.className).toContain('min-h-[44px]');
    expect(searchInput.className).toContain('text-base');
  });

  it('enforces >=44px mobile sizing for checkout .gd-hold-back, .gd-rules-more, listing Back to Results, and rating anchor across classic & heritage', () => {
    const guestDetailsSrc = readRepo('src/pages/booking/GuestDetailsPage.tsx');
    expect(guestDetailsSrc).toMatch(/\.gd-hold-back\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;/);
    expect(guestDetailsSrc).toMatch(/\.gd-hold-back\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;/);
    expect(guestDetailsSrc).toMatch(/\.gd-rules-more\s*\{[^}]*display:\s*inline-flex;[^}]*min-height:\s*44px;/);
    expect(guestDetailsSrc).not.toMatch(/\.gd-rules-more\s*\{[^}]*padding:\s*0;/);

    for (const cssPath of [
      'src/components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.css',
      'src/themes/heritage/PropertyDetails.css',
    ]) {
      const mobileCss = extractMobileBlock(readRepo(cssPath));
      expect(mobileCss, `${cssPath} mobile block must size .pp-submeta .pp-rating >= 44px`).toMatch(
        /\.pp-submeta\s+\.pp-rating\s*\{[^}]*display:\s*inline-flex;[^}]*min-height:\s*44px;/,
      );
    }

    for (const tsxPath of [
      'src/components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.tsx',
      'src/themes/heritage/PropertyDetails.tsx',
    ]) {
      const src = readRepo(tsxPath);
      expect(src, `${tsxPath} back-to-results-btn must include min-h-[44px]`).toMatch(
        /data-testid="back-to-results-btn"[\s\S]{0,220}min-h-\[44px\]/,
      );
      expect(src, `${tsxPath} property-header-rating must include min-h-[44px]`).toMatch(
        /className="[^"]*pp-rating[^"]*min-h-\[44px\][^"]*"[\s\S]{0,120}data-testid="property-header-rating"/,
      );
    }
  });

  it('renders BookDirectPerks communication perk with clean single-space separation and no duplicate ml-1.5 margin', () => {
    render(<BookDirectPerks />);
    const container = screen.getByTestId('book-direct-perks');
    expect(container.textContent).toContain('Direct host communication & priority check-in assistance');
    expect(container.textContent).not.toContain('Direct host communication  &');

    const secondarySpan = screen.getByText('& priority check-in assistance');
    expect(secondarySpan.className).not.toContain('ml-1.5');
  });
});
