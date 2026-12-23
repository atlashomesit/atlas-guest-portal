/** GUEST-200: legal block, complaint contact, seller details and no crossed-out price on atlastays.com. */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import MarketplaceLegalBlock from './MarketplaceLegalBlock';
import ComplaintContact from './ComplaintContact';
import SellerDetailsBlock from './SellerDetailsBlock';
import DirectSavingRow from '../pricing/DirectSavingRow';
import { MARKETPLACE_LEGAL } from '../../config/marketplaceLegal';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '../../tenant/tenantResolver';
import { settle } from '../../test/settle';

const EMPTY = { ...MARKETPLACE_LEGAL };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.assign(MARKETPLACE_LEGAL, EMPTY);
  _resetTenantResolutionForTests();
});

const fill = () =>
  Object.assign(MARKETPLACE_LEGAL, {
    legalName: 'Test Legal Name',
    headOfficeAddress: 'Test Street 1',
    complaintsOfficerName: 'Test Officer',
  });

describe('GUEST-200: legal block', () => {
  it('ships empty and shows nothing until the facts are set', () => {
    setMarketplaceMode(true);
    expect(Object.values(EMPTY).every((v) => v === '')).toBe(true);
    const { container } = render(<MarketplaceLegalBlock />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows name, address, care and officer once filled', () => {
    setMarketplaceMode(true);
    fill();
    render(<MarketplaceLegalBlock />);
    const block = screen.getByTestId('marketplace-legal-block');
    expect(block).toHaveTextContent('Test Legal Name');
    expect(block).toHaveTextContent('Test Street 1');
    expect(block).toHaveTextContent('Test Officer');
    expect(block).toHaveTextContent('support@atlastays.com');
  });

  it("never shows on a host's own website", () => {
    fill();
    const { container } = render(<MarketplaceLegalBlock />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('GUEST-200: complaint', () => {
  it('gives the published support address and sends nothing to any host', () => {
    setMarketplaceMode(true);
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const { container } = render(<ComplaintContact />);
    expect(screen.getByRole('link', { name: 'support@atlastays.com' })).toHaveAttribute('href', 'mailto:support@atlastays.com');
    expect(container.querySelector('form')).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("is not on a host's own website", () => {
    const { container } = render(<ComplaintContact />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('GUEST-200: seller details', () => {
  const stubSeller = (body: unknown, ok = true) =>
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok, status: ok ? 200 : 404, json: async () => body })));
  const show = async () => {
    setMarketplaceMode(true);
    render(<SellerDetailsBlock tenantSlug="grove" />);
    await settle();
  };
  const pack = { displayName: 'Grove Stays', registeredAddress: '1 Hill Rd', city: 'Goa', contactPhone: '+910000000000' };

  it('shows what the host record holds', async () => {
    stubSeller({ tenantSlug: 'grove', brandName: 'Grove', legalContactPack: { ...pack, legalName: 'Grove Hospitality LLP', gstin: '29ABCDE1234F1Z5' } });
    await show();
    const block = screen.getByTestId('seller-details');
    expect(block).toHaveTextContent('Grove Stays');
    expect(block).toHaveTextContent('Legal name: Grove Hospitality LLP');
    expect(block).toHaveTextContent('1 Hill Rd, Goa');
    expect(block).toHaveTextContent('29ABCDE1234F1Z5');
  });

  it('never calls the brand name a legal name, and says nothing about a GST number it was not sent', async () => {
    stubSeller({ tenantSlug: 'grove', brandName: 'Grove', legalContactPack: { ...pack, legalName: 'Grove' } });
    await show();
    const block = screen.getByTestId('seller-details');
    expect(block).not.toHaveTextContent('Legal name');
    expect(block).not.toHaveTextContent('GST');
  });

  it('is hidden when the details cannot be read (404)', async () => {
    stubSeller({}, false);
    await show();
    expect(screen.queryByTestId('seller-details')).toBeNull();
  });

  it('never shows another business as the seller', async () => {
    stubSeller({ tenantSlug: 'someone-else', brandName: 'X', legalContactPack: pack });
    await show();
    expect(screen.queryByTestId('seller-details')).toBeNull();
  });
});

describe('GUEST-200: crossed-out price', () => {
  const display = { standardNightly: 6000, realNightly: 4500, savingsPercent: 25, total: 4500, nights: 1 };
  const row = () => render(<DirectSavingRow display={display} formatAmount={(n) => `Rs${n}`} />);

  it('is not shown on atlastays.com; the price stays', () => {
    setMarketplaceMode(true);
    row();
    expect(screen.queryByTestId('bw-standard-nightly')).toBeNull();
    expect(screen.getByTestId('bw-real-nightly')).toHaveTextContent('Rs4500');
  });

  const promo = () =>
    render(<DirectSavingRow display={{ ...display, appliedPromotionLabel: 'Monsoon (25% off)' }} formatAmount={(n) => `Rs${n}`} />);

  it('keeps the promotion name and drops its percentage on atlastays.com', () => {
    setMarketplaceMode(true);
    promo();
    expect(screen.getByTestId('merchandising-deal-badge')).toHaveTextContent(/^Monsoon$/);
  });

  it("keeps the percentage on a host's own website", () => {
    promo();
    expect(screen.getByTestId('merchandising-deal-badge')).toHaveTextContent('Monsoon (25% off)');
  });

  it("is unchanged on a host's own website", () => {
    row();
    expect(screen.getByTestId('bw-standard-nightly')).toHaveTextContent('Rs6000');
  });
});
