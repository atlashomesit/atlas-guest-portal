/**
 * GUEST-184 (P1): Enforce 16px mobile font-size on Listing Detail & Checkout
 * <input>, <textarea>, and <select> controls at <768px (iPhone 390px WebKit)
 * so tapping any control never triggers iOS Safari auto-zoom.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import PropertyQaSection from '@/components/property/PropertyQaSection';
import { PrivatePromoAndBlendedStayCard } from '@/components/availability/PrivatePromoAndBlendedStayCard';
import ReviewFilterSortControls from '@/components/property/ReviewFilterSort';
import { IndianPinAddressFields } from '@/components/forms/IndianPinAddressFields';
import GuestGroupAndQuoteForms from '@/components/inquiries/GuestGroupAndQuoteForms';

const SRC_ROOT = resolve(__dirname, '..');

function readSrc(relPath: string): string {
  return readFileSync(resolve(SRC_ROOT, relPath), 'utf8');
}

describe('GUEST-184: iOS Safari 16px mobile font-size enforcement on Listing Detail & Checkout', () => {
  it('enforces font-size: 16px in @media (max-width: 767px) for both heritage and classic PropertyDetails CSS', () => {
    for (const rel of [
      'themes/heritage/PropertyDetails.css',
      'components/homepage_components/homepage_Propertydetails/Homepage_PropertyDetails.css',
    ]) {
      const css = readSrc(rel);
      expect(css, `${rel} must scope 16px rule inside @media (max-width: 767px)`).toMatch(
        /@media\s*\(max-width:\s*767px\)\s*\{[\s\S]*?\.pp-root\s+input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\),\s*[\s\S]*?\.pp-root\s+textarea,\s*[\s\S]*?\.pp-root\s+select\s*\{[^}]*font-size:\s*16px;/,
      );
    }
  });

  it('enforces font-size: 16px in @media (max-width: 767px) and base input rules in GuestDetailsPage Checkout', () => {
    const src = readSrc('pages/booking/GuestDetailsPage.tsx');
    expect(src).toMatch(
      /@media\s*\(max-width:\s*767px\)\s*\{[\s\S]*?\.gd-page\s+input:not\(\[type="checkbox"\]\):not\(\[type="radio"\]\),\s*[\s\S]*?\.gd-page\s+textarea,\s*[\s\S]*?\.gd-page\s+select\s*\{[^}]*font-size:\s*16px;/,
    );
    expect(src).toMatch(/\.gd-input\s*\{[^}]*font-size:\s*16px;/);
    expect(src).toMatch(/\.gd-dial\s+select\s*\{[^}]*font-size:\s*16px;/);
    expect(src).toMatch(/\.gd-inline-input\s+input\s*\{[^}]*font-size:\s*16px;/);
    // Inline OTP input and primary guest age input must also be >=16px so inline styles never override mobile CSS
    expect(src).not.toMatch(/checkout-phone-otp-input[\s\S]{0,400}fontSize:\s*1[0-5]\b/);
  });

  it('keeps Listing Detail Q&A textarea, voucher input, and review sort select at >=16px on mobile (<768px)', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        text: async () => '[]',
        json: async () => [],
      }),
    );

    const { unmount } = render(<PropertyQaSection listingId={7} />);
    const textarea = screen.getByTestId('property-qa-ask');
    expect(textarea.className).toContain('text-base');
    expect(textarea.className).not.toMatch(/(?:^|\s)text-sm(?:\s|$)/);
    unmount();

    const { unmount: unmountPromo } = render(<PrivatePromoAndBlendedStayCard listingId={7} />);
    const voucherInput = screen.getByLabelText('Private offer voucher code');
    expect(voucherInput.className).toContain('text-base');
    expect(voucherInput.className).not.toContain('sm:text-sm');
    unmountPromo();

    const { unmount: unmountReview } = render(
      <ReviewFilterSortControls
        starFilter={null}
        sort="recent"
        onStarFilterChange={() => {}}
        onSortChange={() => {}}
        counts={{ all: 3, five: 2, four: 1 }}
      />,
    );
    const sortSelect = screen.getByTestId('review-sort-select') as HTMLSelectElement;
    expect(parseFloat(sortSelect.style.fontSize)).toBeGreaterThanOrEqual(16);
    unmountReview();

    vi.unstubAllGlobals();
  });

  it('keeps Checkout IndianPinAddressFields inputs and state select at >=16px on mobile (<768px)', () => {
    render(
      <IndianPinAddressFields
        pinCode=""
        city=""
        state=""
        onPinCodeChange={() => {}}
        onCityChange={() => {}}
        onStateChange={() => {}}
        idPrefix="gd-billing"
        testIdPrefix="checkout-address"
      />,
    );

    for (const id of ['checkout-address-pin-input', 'checkout-address-city-input', 'checkout-address-state-select']) {
      const el = screen.getByTestId(id);
      expect(el.className, `${id} should use text-base on mobile`).toContain('text-base');
      expect(el.className, `${id} should not set bare text-sm`).not.toMatch(/(?:^|\s)text-sm(?:\s|$)/);
    }
  });

  it('keeps Listing Detail group inquiry and quote modal inputs/textareas at >=16px', () => {
    const { unmount } = render(<GuestGroupAndQuoteForms listingId={7} listingName="Penthouse 501" showGroupTrigger showQuoteTrigger />);
    fireEvent.click(screen.getByTestId('booking-for-group-trigger'));
    const groupForm = screen.getByTestId('group-inquiry-form');
    const groupControls = groupForm.querySelectorAll<HTMLElement>('input:not([type="checkbox"]):not([type="radio"]), textarea, select');
    expect(groupControls.length).toBeGreaterThan(0);
    for (const el of groupControls) {
      expect(parseFloat(el.style.fontSize)).toBeGreaterThanOrEqual(16);
    }
    unmount();

    render(<GuestGroupAndQuoteForms listingId={7} listingName="Penthouse 501" showGroupTrigger showQuoteTrigger />);
    fireEvent.click(screen.getByTestId('send-me-quote-trigger'));
    const quoteForm = screen.getByTestId('send-quote-form');
    const quoteControls = quoteForm.querySelectorAll<HTMLElement>('input:not([type="checkbox"]):not([type="radio"]), textarea, select');
    expect(quoteControls.length).toBeGreaterThan(0);
    for (const el of quoteControls) {
      expect(parseFloat(el.style.fontSize)).toBeGreaterThanOrEqual(16);
    }
  });
});
