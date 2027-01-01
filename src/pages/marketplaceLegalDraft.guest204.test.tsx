/**
 * GUEST-204 (Change #2): Draft atlastays.com marketplace Terms, Refund/Policies, and Privacy
 * notice behind one single flag, default OFF.
 *
 * Verifies:
 *  1. Flag ships OFF by default so unpublished legal text never shows on atlastays.com.
 *  2. Enabling the single flag switches Terms, Policies, and Privacy on atlastays.com to
 *     marketplace copy covering who sells the stay, who holds the money, refunds, and complaints.
 *  3. Host white-label websites and guest stay-context links (?stayHost=...) are never changed
 *     even when the flag is enabled.
 *  4. All draft policy -> terms and FAQ cross-references pass validateLegalContent().
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';

import Terms from './Terms';
import Policies from './Policies';
import PrivacyPage from './PrivacyPage';
import {
  isMarketplaceLegalDraftEnabled,
  MARKETPLACE_LEGAL_DRAFT_FLAGS,
} from '../config/marketplaceLegal';
import {
  marketplacePolicySections,
  marketplaceTermsSections,
} from '../content/legal/marketplaceLegalDraft';
import { validateLegalContent } from '../content/legal/validateLegalContent';
import { faqItems } from '../content/legal/faqs';
import { applyMarketplaceBrand } from '../tenant/displayBrand';
import { _resetTenantContextForTests, _setTenantContextForTests, type TenantInfo } from '../tenant/tenantContext';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '../tenant/tenantResolver';
import { clearStoredGuestStayMeta } from '../contexts/GuestStayContext';

const INITIAL_FLAG_STATE = MARKETPLACE_LEGAL_DRAFT_FLAGS.enabled;

const MARKETPLACE_RECORD: TenantInfo = {
  slug: 'marketplace',
  name: 'Atlas',
  brandName: 'Atlas',
  brandNameLong: 'Atlas homes',
  isMarketplaceRoot: true,
  guestCommsBrandingMode: 'Platform',
  legalContactPack: {
    legalName: 'Atlas homes',
    displayName: 'Atlas homes',
    contactEmail: 'owner@atlashomes.example',
    registeredAddress: 'KPHB',
    showAtlasFooterCredit: true,
    isCustomDomain: false,
  },
};

const WHITE_LABEL_HOST: TenantInfo = {
  slug: 'sunrise-villa',
  name: 'Sunrise Villa',
  brandName: 'Sunrise Villa',
  brandNameLong: 'Sunrise Villa Hospitality',
  isMarketplaceRoot: false,
  guestCommsBrandingMode: 'Neutral',
  legalContactPack: {
    legalName: 'Sunrise Villa Hospitality',
    displayName: 'Sunrise Villa',
    contactEmail: 'hello@sunrisevilla.example',
    isCustomDomain: true,
    showAtlasFooterCredit: false,
  },
};

afterEach(() => {
  cleanup();
  MARKETPLACE_LEGAL_DRAFT_FLAGS.enabled = INITIAL_FLAG_STATE;
  clearStoredGuestStayMeta();
  _resetTenantContextForTests();
  _resetTenantResolutionForTests();
});

describe('GUEST-204: draft marketplace terms, refund and privacy text behind one default-off flag', () => {
  it('ships default OFF so unpublished draft legal text is hidden on atlastays.com', () => {
    expect(INITIAL_FLAG_STATE).toBe(false);
    expect(isMarketplaceLegalDraftEnabled()).toBe(false);

    setMarketplaceMode(true);
    _setTenantContextForTests(applyMarketplaceBrand(MARKETPLACE_RECORD));

    const termsRender = render(<MemoryRouter><Terms /></MemoryRouter>);
    expect(termsRender.container.textContent).not.toContain('Who Sells the Stay');
    expect(termsRender.container.textContent).not.toContain('PENDING FOUNDER CONFIRMATION');
    expect(termsRender.container.textContent).toContain('January 10, 2025');
    cleanup();

    const policiesRender = render(<MemoryRouter><Policies /></MemoryRouter>);
    expect(policiesRender.container.textContent).not.toContain('Who Sells the Stay & Who Holds the Money');
    expect(policiesRender.container.textContent).toContain('January 10, 2025');
    cleanup();

    const privacyRender = render(<MemoryRouter><PrivacyPage /></MemoryRouter>);
    expect(privacyRender.container.textContent).not.toContain('About this marketplace privacy notice');
    expect(privacyRender.container.textContent).toContain('April 22, 2026');
  });

  it('shows marketplace Terms (seller, money holding, refunds, complaints) on atlastays.com when flag is enabled', () => {
    MARKETPLACE_LEGAL_DRAFT_FLAGS.enabled = true;
    setMarketplaceMode(true);
    _setTenantContextForTests(applyMarketplaceBrand(MARKETPLACE_RECORD));

    const { container } = render(<MemoryRouter><Terms /></MemoryRouter>);
    const text = container.textContent ?? '';

    expect(text).toContain('Who Sells the Stay (Marketplace Role & Independent Hosts)');
    expect(text).toContain('independent host');
    expect(text).toContain('24 hours after the booked checkout time');
    expect(text).toContain('PENDING FOUNDER CONFIRMATION OF MONEY ROUTE');
    expect(text).toContain('original payment method');
    expect(text).toContain('Complaints, Payout Holds & Grievance Redressal');
    expect(text).toContain('48 hours');
    expect(text).toContain('support@atlastays.com');
    expect(text).toContain('Atlastays, operated by Atlas Homes');
    expect(document.title).not.toMatch(/atlas ?homes(?!tays\.com)/i);
    expect(text).not.toContain('owner@atlashomes.example');
  });

  it('shows marketplace Refund/Policies (seller, money holding, refunds, complaints) on atlastays.com when flag is enabled', () => {
    MARKETPLACE_LEGAL_DRAFT_FLAGS.enabled = true;
    setMarketplaceMode(true);
    _setTenantContextForTests(applyMarketplaceBrand(MARKETPLACE_RECORD));

    const { container } = render(<MemoryRouter><Policies /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'Who Sells the Stay & Who Holds the Money' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Complaints & Grievance Redressal' })).toBeInTheDocument();

    // Cancellation & Refunds is expanded by default so refund timelines are visible immediately on load.
    expect(container.textContent ?? '').toContain('original payment method');

    fireEvent.click(screen.getByRole('button', { name: /read details.*who sells the stay/i }));
    fireEvent.click(screen.getByRole('button', { name: /read details.*complaints & grievance/i }));

    const text = container.textContent ?? '';
    expect(text).toContain('original payment method');
    expect(text).toContain('24 hours after the booked checkout time');
    expect(text).toContain('48 hours');
    expect(text).toContain('PENDING FOUNDER CONFIRMATION OF MONEY ROUTE');
    expect(`${document.title} ${text}`).not.toMatch(/atlas ?homes(?!tays\.com)/i);
  });

  it('shows marketplace Privacy Notice (marketplace vs independent host Data Fiduciaries) on atlastays.com when flag is enabled', () => {
    MARKETPLACE_LEGAL_DRAFT_FLAGS.enabled = true;
    setMarketplaceMode(true);
    _setTenantContextForTests(applyMarketplaceBrand(MARKETPLACE_RECORD));

    const { container } = render(<MemoryRouter><PrivacyPage /></MemoryRouter>);
    expect(screen.getByRole('heading', { name: 'About this marketplace privacy notice' })).toBeInTheDocument();

    const expandButtons = screen.getAllByRole('button', { name: /read details/i });
    expandButtons.forEach((btn) => fireEvent.click(btn));

    const text = container.textContent ?? '';
    expect(text).toContain('independent Data Fiduciary');
    expect(text).toContain('Independent property hosts (Sellers)');
    expect(text).toContain("stored in that host's Atlas inbox");
    expect(text).toContain('no deletion period is set');
    expect(text).toContain('support@atlastays.com');
    expect(text).toContain('Atlastays, operated by Atlas Homes');
    expect(document.title).not.toMatch(/atlas ?homes(?!tays\.com)/i);
    expect(text).not.toContain('owner@atlashomes.example');
  });

  it("never alters a host's own website or stay-context links even when the flag is enabled", () => {
    MARKETPLACE_LEGAL_DRAFT_FLAGS.enabled = true;

    // 1. White-label host site
    setMarketplaceMode(false);
    _setTenantContextForTests(WHITE_LABEL_HOST);

    const hostTerms = render(<MemoryRouter><Terms /></MemoryRouter>);
    expect(hostTerms.container.textContent).not.toContain('Who Sells the Stay');
    expect(hostTerms.container.textContent).toContain('January 10, 2025');
    cleanup();

    const hostPolicies = render(<MemoryRouter><Policies /></MemoryRouter>);
    expect(hostPolicies.container.textContent).not.toContain('Who Sells the Stay & Who Holds the Money');
    expect(hostPolicies.container.textContent).toContain('January 10, 2025');
    cleanup();

    const hostPrivacy = render(<MemoryRouter><PrivacyPage /></MemoryRouter>);
    expect(hostPrivacy.container.textContent).not.toContain('About this marketplace privacy notice');
    expect(hostPrivacy.container.textContent).toContain('Sunrise Villa Hospitality');
    cleanup();

    // 2. Guest stay-context links on atlastays.com
    setMarketplaceMode(true);
    _setTenantContextForTests(applyMarketplaceBrand(MARKETPLACE_RECORD));

    const stayTerms = render(
      <MemoryRouter initialEntries={['/terms?stayHost=Destiny%20Leisure']}>
        <Routes>
          <Route path="/terms" element={<Terms />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(stayTerms.container.textContent).not.toContain('Who Sells the Stay');
    expect(stayTerms.container.textContent).toContain('Destiny Leisure');
    cleanup();

    const stayPrivacy = render(
      <MemoryRouter initialEntries={['/privacy?stayHost=Destiny%20Leisure']}>
        <Routes>
          <Route path="/privacy" element={<PrivacyPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(stayPrivacy.container.textContent).not.toContain('About this marketplace privacy notice');
    expect(stayPrivacy.container.textContent).toContain('Destiny Leisure');
    expect(stayPrivacy.container.textContent).not.toContain('Atlastays');
  });

  it('passes validateLegalContent() cross-reference checks for marketplace Terms, Policies, and FAQs', () => {
    const result = validateLegalContent({
      terms: marketplaceTermsSections,
      policies: marketplacePolicySections,
      faqs: faqItems,
    });
    expect(result).toEqual({ valid: true, errors: [] });
  });
});
