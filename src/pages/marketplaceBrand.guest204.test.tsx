/** GUEST-204: atlastays.com speaks as Atlastays although its API record still names Atlas Homes; host sites do not change. */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import AboutPage from './AboutPage';
import Terms from './Terms';
import Policies from './Policies';
import PrivacyPage from './PrivacyPage';
import FaqPage from './FaqPage';
import BlogHome from './blog/BlogHome';
import ContactUs from './contactus/ContactUs';
import { getContactEmail } from '../config/contact';
import { applyMarketplaceBrand, getTenantBrandName } from '../tenant/displayBrand';
import { _resetTenantContextForTests, _setTenantContextForTests, type TenantInfo } from '../tenant/tenantContext';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '../tenant/tenantResolver';
import { settle } from '../test/settle';

vi.mock('@/hooks/useTenantListings', () => ({ useTenantListings: () => ({ properties: [], listings: [], state: 'success', refetch: vi.fn() }) }));
vi.mock('../hooks/useTenantListings', () => ({ useTenantListings: () => ({ properties: [], listings: [], state: 'success', refetch: vi.fn() }) }));

const ATLAS_HOMES_RECORD: TenantInfo = {
  slug: 'marketplace',
  name: 'Atlas',
  brandName: 'Atlas',
  brandNameLong: 'Atlas homes',
  isMarketplaceRoot: true,
  logoUrl: 'https://cdn.example.com/atlas-homes.jpg',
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

afterEach(() => {
  cleanup();
  _resetTenantContextForTests();
  _resetTenantResolutionForTests();
});

const PAGES: Array<[string, () => React.ReactElement]> = [
  ['About', () => <AboutPage />],
  ['Terms', () => <Terms />],
  ['Policies', () => <Policies />],
  ['Privacy', () => <PrivacyPage />],
  ['FAQ', () => <FaqPage />],
  ['Blog', () => <BlogHome />],
  ['Contact', () => <ContactUs />],
];

describe('GUEST-204: marketplace brand', () => {
  it.each(PAGES)('%s page and title do not say Atlas Homes', async (_name, page) => {
    setMarketplaceMode(true);
    _setTenantContextForTests(applyMarketplaceBrand(ATLAS_HOMES_RECORD));

    const { container } = render(<MemoryRouter>{page()}</MemoryRouter>);
    await settle();

    expect(`${document.title} ${container.textContent}`).not.toMatch(/atlas ?homes(?!tays\.com)/i);
    expect(document.title).toContain('Atlastays');
    expect(container.innerHTML).not.toContain('owner@atlashomes.example');
  });

  it('drops the Atlas Homes name, email, address and logo from the marketplace record', () => {
    _setTenantContextForTests(applyMarketplaceBrand(ATLAS_HOMES_RECORD));
    expect(getTenantBrandName()).toBe('Atlastays');
    expect(getContactEmail()).toBe('support@atlastays.com');
    expect(applyMarketplaceBrand(ATLAS_HOMES_RECORD).logoUrl).toBeUndefined();
    expect(applyMarketplaceBrand(ATLAS_HOMES_RECORD).legalContactPack?.registeredAddress).toBeUndefined();
  });

  it("leaves a host's own website in the host's name", async () => {
    const host: TenantInfo = { ...ATLAS_HOMES_RECORD, slug: 'atlas', isMarketplaceRoot: false };
    expect(applyMarketplaceBrand(host)).toBe(host);
    _setTenantContextForTests(host);
    render(<MemoryRouter><AboutPage /></MemoryRouter>);
    await settle();
    expect(document.title).toContain('Atlas homes');
    expect(screen.getByTestId('team-section')).toBeInTheDocument();
  });
});
