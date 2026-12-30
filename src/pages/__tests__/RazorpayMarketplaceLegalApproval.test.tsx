/**
 * Razorpay website-approval & Meta OBA compliance suite for `https://atlastays.com` (operated by `Atlas Homes`).
 *
 * Covers:
 * 1. `MarketplaceLegalBlock` renders `"Atlas Homes"` + `"LIG 165, KPHB 7th Phase"` + `"+91-70324-31991"` (Primary)
 *    and `"+91-70324-93290"` (Secondary) on marketplace Footer and `/contact`, and returns `null` on a non-marketplace white-label tenant site.
 * 2. Marketplace phone hygiene: `9502244053` NEVER appears on marketplace Footer, `/contact`, `/policies`, `/privacy`, or `/location`
 *    (even when the marketplace root tenant API record returns it); `7032431991` (Primary) appears first and `7032493290` (Secondary)
 *    appears second, while non-marketplace host sites preserve their own phone numbers intact.
 * 3. `/policies` expands `"Cancellation & Refunds"` by default so `"7–10 business days"` and
 *    `"initiated within 24 hours"` are visible immediately on load without clicking `"Read details"`,
 *    and uses `7032431991` as primary WhatsApp/support phone with `7032493290` as secondary.
 * 4. `/refund` and `/refund-policy` redirect cleanly to `/policies` preserving query string (`?brand=atlastays`).
 * 5. `/terms` and `/privacy` state `"Atlastays, operated by Atlas Homes"` and `"Hyderabad, Telangana, India"`
 *    ONLY in marketplace browsing mode (never on white-label host sites or `?stayHost=` links), and `/privacy`
 *    uses `7032431991` as primary WhatsApp/support with `7032493290` as secondary/grievance.
 * 6. `/location?brand=atlastays` renders cleanly and immediately without hanging on `"Loading page..."`
 *    with `7032431991` (Primary) first and `7032493290` (Secondary) second.
 */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import App from '../../App';
import Footer from '../../components/commonComponents/footer/Footer';
import MarketplaceLegalBlock from '../../components/marketplace/MarketplaceLegalBlock';
import ContactUs from '../contactus/ContactUs';
import Policies from '../Policies';
import Terms from '../Terms';
import PrivacyPage from '../PrivacyPage';
import { MARKETPLACE_LEGAL } from '../../config/marketplaceLegal';
import { _resetTenantContextForTests, _setTenantContextForTests, type TenantInfo } from '../../tenant/tenantContext';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '../../tenant/tenantResolver';
import { clearStoredGuestStayMeta } from '../../contexts/GuestStayContext';
import { settle } from '../../test/settle';

vi.mock('../../hooks/useTenantListings', () => ({
  useTenantListings: () => ({ properties: [], listings: [], state: 'success', fetchErrorMessage: null, refetch: vi.fn() }),
}));

const LEGACY_PHONE = ['95022', '44053'].join('');

const MARKETPLACE_ROOT_WITH_LEGACY_PHONE: TenantInfo = {
  slug: 'marketplace',
  name: 'Atlastays',
  brandName: 'Atlastays',
  isMarketplaceRoot: true,
  whatsappBookingPhone: `91${LEGACY_PHONE}`,
  guestCommsBrandingMode: 'Platform',
  legalContactPack: {
    legalName: 'Atlastays',
    displayName: 'Atlastays',
    contactPhone: `+91 ${LEGACY_PHONE}`,
    showAtlasFooterCredit: true,
    isCustomDomain: false,
  },
};

const WHITE_LABEL_HOST: TenantInfo = {
  slug: 'sunrise-villa',
  name: 'Sunrise Villa',
  brandName: 'Sunrise Villa',
  brandNameLong: 'Sunrise Villa Hospitality Pvt Ltd',
  isMarketplaceRoot: false,
  whatsappBookingPhone: '919876543210',
  guestCommsBrandingMode: 'Neutral',
  legalContactPack: {
    legalName: 'Sunrise Villa Hospitality Pvt Ltd',
    displayName: 'Sunrise Villa',
    contactEmail: 'stay@sunrisevilla.example',
    contactPhone: '+919876543210',
    grievanceOfficerName: 'Meera Nair',
    isCustomDomain: true,
    showAtlasFooterCredit: false,
  },
};

describe('Razorpay website-approval compliance for atlastays.com', () => {
  beforeAll(async () => {
    await import('../Policies');
  }, 60_000);

  beforeEach(() => {
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    window.localStorage.clear();
    window.sessionStorage.clear();
    clearStoredGuestStayMeta();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    clearStoredGuestStayMeta();
    _resetTenantContextForTests();
    _resetTenantResolutionForTests();
    window.history.replaceState({}, '', '/');
    vi.restoreAllMocks();
  });

  it('MarketplaceLegalBlock renders Atlas Homes + KPHB address + primary 7032431991 and secondary 7032493290 on marketplace Footer and /contact, and never renders 9502244053', () => {
    expect(MARKETPLACE_LEGAL.customerCarePhone).toBe('+91-70324-31991');
    expect(MARKETPLACE_LEGAL.complaintsOfficerPhone).toBe('+91-70324-93290');
    expect(JSON.stringify(MARKETPLACE_LEGAL)).not.toContain(LEGACY_PHONE);

    setMarketplaceMode(true);
    _setTenantContextForTests(MARKETPLACE_ROOT_WITH_LEGACY_PHONE);

    // 1. Marketplace Footer
    const footerRender = render(
      <MemoryRouter initialEntries={['/?brand=atlastays']}>
        <Footer />
      </MemoryRouter>,
    );
    const footerLegal = screen.getByTestId('marketplace-legal-block');
    expect(footerLegal).toHaveTextContent('Atlas Homes');
    expect(footerLegal).toHaveTextContent('LIG 165, KPHB 7th Phase');
    expect(footerLegal).toHaveTextContent('Sreekar Atla');
    expect(footerLegal).toHaveTextContent('privacy@atlastays.com');
    expect(footerLegal).toHaveTextContent('+91-70324-31991');
    expect(footerLegal).toHaveTextContent('+91-70324-93290');
    expect(footerLegal.textContent!.indexOf('+91-70324-31991')).toBeLessThan(footerLegal.textContent!.indexOf('+91-70324-93290'));
    const footerText = footerRender.container.textContent ?? '';
    expect(footerText).toContain('7032431991');
    expect(footerText).toContain('7032493290');
    expect(footerText.indexOf('7032431991')).toBeLessThan(footerText.indexOf('7032493290'));
    expect(footerRender.container.innerHTML).toContain('tel:+917032431991');
    expect(footerRender.container.innerHTML).toContain('tel:+917032493290');
    expect(footerText).not.toContain('95022');
    expect(footerRender.container.innerHTML).not.toContain(LEGACY_PHONE);
    cleanup();

    // 2. Marketplace /contact
    const contactRender = render(
      <MemoryRouter initialEntries={['/contact?brand=atlastays']}>
        <ContactUs />
      </MemoryRouter>,
    );
    const contactLegal = screen.getByTestId('marketplace-legal-block');
    expect(contactLegal).toHaveTextContent('Atlas Homes');
    expect(contactLegal).toHaveTextContent('LIG 165, KPHB 7th Phase');
    expect(contactLegal).toHaveTextContent('+91-70324-31991');
    expect(contactLegal).toHaveTextContent('+91-70324-93290');
    expect(screen.getByTestId('contact-marketplace-registered-office')).toHaveTextContent('Atlas Homes');
    expect(screen.getByTestId('contact-marketplace-registered-office')).toHaveTextContent('LIG 165, KPHB 7th Phase');
    const contactText = contactRender.container.textContent ?? '';
    expect(contactText).toContain('7032431991');
    expect(contactText).toContain('7032493290');
    expect(contactText.indexOf('7032431991')).toBeLessThan(contactText.indexOf('7032493290'));
    expect(contactRender.container.innerHTML).toContain('tel:+917032431991');
    expect(contactRender.container.innerHTML).toContain('https://wa.me/917032431991');
    expect(contactRender.container.innerHTML).toContain('tel:+917032493290');
    expect(contactRender.container.innerHTML).toContain('https://wa.me/917032493290');
    expect(contactText).not.toContain('95022');
    expect(contactRender.container.innerHTML).not.toContain(LEGACY_PHONE);
  });

  it('MarketplaceLegalBlock returns null and preserves host phone on a non-marketplace white-label tenant site', () => {
    setMarketplaceMode(false);
    _setTenantContextForTests(WHITE_LABEL_HOST);

    const direct = render(<MarketplaceLegalBlock />);
    expect(direct.container).toBeEmptyDOMElement();
    cleanup();

    const footerRender = render(
      <MemoryRouter initialEntries={['/']}>
        <Footer />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('marketplace-legal-block')).toBeNull();
    expect(footerRender.container.textContent).not.toContain('Atlas Homes');
    expect(footerRender.container.textContent).not.toContain('LIG 165, KPHB 7th Phase');
    expect(footerRender.container.textContent).toContain('9876543210');
    expect(footerRender.container.textContent).not.toContain('7032431991');
    expect(footerRender.container.textContent).not.toContain('7032493290');
    cleanup();

    const contactRender = render(
      <MemoryRouter initialEntries={['/contact']}>
        <ContactUs />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('marketplace-legal-block')).toBeNull();
    expect(screen.queryByTestId('contact-marketplace-registered-office')).toBeNull();
    expect(contactRender.container.textContent).not.toContain('Atlas Homes');
    expect(contactRender.container.textContent).not.toContain('LIG 165, KPHB 7th Phase');
    expect(contactRender.container.textContent).toContain('9876543210');
    expect(contactRender.container.textContent).not.toContain('7032431991');
    expect(contactRender.container.textContent).not.toContain('7032493290');
  });

  it('/policies expands Cancellation & Refunds by default and uses primary 7032431991 + secondary 7032493290 in marketplace mode', () => {
    setMarketplaceMode(true);
    _setTenantContextForTests(MARKETPLACE_ROOT_WITH_LEGACY_PHONE);

    const { container } = render(
      <MemoryRouter initialEntries={['/policies?brand=atlastays']}>
        <Policies />
      </MemoryRouter>,
    );

    const cancelDetails = document.getElementById('cancellation-refunds-details');
    expect(cancelDetails).not.toBeNull();
    expect(cancelDetails).toHaveTextContent('within 24 hours');
    expect(cancelDetails).toHaveTextContent('7–10 business days');
    expect(cancelDetails).toHaveTextContent('original payment method');
    expect(container.innerHTML).toContain('https://wa.me/917032431991');
    expect(container.innerHTML).toContain('tel:+917032431991');
    expect(container.innerHTML).toContain('tel:+917032493290');
    expect(container.innerHTML).not.toContain(LEGACY_PHONE);
  });

  it('/refund and /refund-policy redirect cleanly to /policies preserving ?brand=atlastays without hanging', async () => {
    setMarketplaceMode(true);
    _setTenantContextForTests(MARKETPLACE_ROOT_WITH_LEGACY_PHONE);

    for (const startPath of ['/refund?brand=atlastays', '/refund-policy?brand=atlastays']) {
      window.history.pushState({}, '', startPath);
      render(<App />);
      await settle();
      await settle();

      expect(window.location.pathname).toBe('/policies');
      expect(window.location.search).toBe('?brand=atlastays');
      expect(screen.queryByTestId('lazy-route-fallback')).toBeNull();
      expect(screen.getByRole('heading', { name: /^Guest Policies$/i })).toBeInTheDocument();
      expect(document.getElementById('cancellation-refunds-details')).toHaveTextContent('7–10 business days');
      cleanup();
    }
  });

  it('/terms and /privacy state "Atlastays, operated by Atlas Homes" and "Hyderabad, Telangana, India" ONLY in marketplace mode', () => {
    // 1. Marketplace mode
    setMarketplaceMode(true);
    _setTenantContextForTests(MARKETPLACE_ROOT_WITH_LEGACY_PHONE);

    const marketTerms = render(
      <MemoryRouter initialEntries={['/terms?brand=atlastays']}>
        <Routes>
          <Route path="/terms" element={<Terms />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(marketTerms.container.textContent).toContain('Atlastays, operated by Atlas Homes');
    expect(marketTerms.container.textContent).toContain('Hyderabad, Telangana, India');
    cleanup();

    const marketPrivacy = render(
      <MemoryRouter initialEntries={['/privacy?brand=atlastays']}>
        <Routes>
          <Route path="/privacy" element={<PrivacyPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(marketPrivacy.container.textContent).toContain('Atlastays, operated by Atlas Homes');
    expect(marketPrivacy.container.textContent).toContain('Hyderabad, Telangana, India');
    expect(marketPrivacy.container.innerHTML).toContain('https://wa.me/917032431991');
    expect(marketPrivacy.container.innerHTML).toContain('tel:+917032431991');
    expect(marketPrivacy.container.innerHTML).toContain('tel:+917032493290');
    expect(marketPrivacy.container.textContent).toContain('+91-70324-93290');
    expect(marketPrivacy.container.innerHTML).not.toContain(LEGACY_PHONE);
    cleanup();

    // 2. Non-marketplace white-label host site must NOT be modified
    setMarketplaceMode(false);
    _setTenantContextForTests(WHITE_LABEL_HOST);

    const hostTerms = render(
      <MemoryRouter initialEntries={['/terms']}>
        <Routes>
          <Route path="/terms" element={<Terms />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(hostTerms.container.textContent).not.toContain('Atlas Homes');
    expect(hostTerms.container.textContent).not.toContain('Hyderabad, Telangana, India');
    cleanup();

    const hostPrivacy = render(
      <MemoryRouter initialEntries={['/privacy']}>
        <Routes>
          <Route path="/privacy" element={<PrivacyPage />} />
        </Routes>
      </MemoryRouter>,
    );
    expect(hostPrivacy.container.textContent).not.toContain('Atlas Homes');
    expect(hostPrivacy.container.textContent).not.toContain('Hyderabad, Telangana, India');
    expect(hostPrivacy.container.textContent).not.toContain('7032431991');
    expect(hostPrivacy.container.textContent).not.toContain('7032493290');
    expect(hostPrivacy.container.textContent).toContain('Sunrise Villa Hospitality Pvt Ltd');
  });

  it('/location?brand=atlastays renders cleanly without hanging on "Loading page..." with primary 7032431991 first and secondary 7032493290 second', async () => {
    setMarketplaceMode(true);
    _setTenantContextForTests(MARKETPLACE_ROOT_WITH_LEGACY_PHONE);
    window.history.pushState({}, '', '/location?brand=atlastays');

    const { container } = render(<App />);
    await settle();

    expect(screen.queryByTestId('lazy-route-fallback')).toBeNull();
    expect(container.textContent).not.toContain('Loading page...');
    const view = screen.getByTestId('marketplace-location-view');
    expect(view).toBeInTheDocument();
    expect(view).toHaveTextContent('Atlas Homes');
    expect(view).toHaveTextContent('LIG 165, KPHB 7th Phase');
    expect(view).toHaveTextContent('+91-7032431991');
    expect(view).toHaveTextContent('+91-7032493290');
    expect(view.textContent!.indexOf('7032431991')).toBeLessThan(view.textContent!.indexOf('7032493290'));
    expect(view.innerHTML).toContain('tel:+917032431991');
    expect(view.innerHTML).toContain('https://wa.me/917032431991');
    expect(view.innerHTML).toContain('tel:+917032493290');
    expect(view.innerHTML).toContain('https://wa.me/917032493290');
    expect(view.innerHTML).not.toContain(LEGACY_PHONE);
  });
});
