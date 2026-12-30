/** GUEST-200: legal block, complaint contact, seller details and no crossed-out price on atlastays.com. */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import MarketplaceLegalBlock from './MarketplaceLegalBlock';
import ComplaintContact from './ComplaintContact';
import SellerDetailsBlock from './SellerDetailsBlock';
import DirectSavingRow from '../pricing/DirectSavingRow';
import { MARKETPLACE_LEGAL } from '../../config/marketplaceLegal';
import { _resetTenantResolutionForTests, setMarketplaceMode } from '../../tenant/tenantResolver';
import { settle } from '../../test/settle';

const INITIAL = { ...MARKETPLACE_LEGAL };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Object.assign(MARKETPLACE_LEGAL, INITIAL);
  _resetTenantResolutionForTests();
});

const clearLegal = () =>
  Object.assign(MARKETPLACE_LEGAL, {
    legalName: '',
    headOfficeAddress: '',
    complaintsOfficerName: '',
    complaintsOfficerEmail: '',
    complaintsOfficerPhone: '',
    customerCarePhone: '',
    secondaryPhone: '',
  });

const fill = () =>
  Object.assign(MARKETPLACE_LEGAL, {
    legalName: 'Test Legal Name',
    headOfficeAddress: 'Test Street 1',
    complaintsOfficerName: 'Test Officer',
  });

describe('GUEST-200: legal block', () => {
  it('ships with founder-confirmed Atlas Homes marketplace legal facts, primary 7032431991 and secondary 7032493290 phones', () => {
    setMarketplaceMode(true);
    expect(INITIAL.legalName).toBe('Atlas Homes');
    expect(INITIAL.headOfficeAddress).toContain('LIG 165, KPHB 7th Phase');
    expect(INITIAL.complaintsOfficerName).toBe('Sreekar Atla');
    expect(INITIAL.complaintsOfficerEmail).toBe('privacy@atlastays.com');
    expect(INITIAL.customerCarePhone).toBe('+91-70324-31991');
    expect(INITIAL.secondaryPhone).toBe('+91-70324-93290');
    expect(INITIAL.complaintsOfficerPhone).toBe('+91-70324-93290');
    expect(JSON.stringify(INITIAL)).not.toContain('9502244053');

    render(<MarketplaceLegalBlock />);
    const block = screen.getByTestId('marketplace-legal-block');
    expect(block).toHaveTextContent('Atlas Homes');
    expect(block).toHaveTextContent('LIG 165, KPHB 7th Phase');
    expect(block).toHaveTextContent('Sreekar Atla');
    expect(block).toHaveTextContent('support@atlastays.com');
    expect(block).toHaveTextContent('+91-70324-31991');
    expect(block).toHaveTextContent('+91-70324-93290');
    expect(block.textContent!.indexOf('+91-70324-31991')).toBeLessThan(block.textContent!.indexOf('+91-70324-93290'));
    expect(block.textContent).not.toContain('95022');
  });

  it('shows nothing when required legal facts are cleared', () => {
    setMarketplaceMode(true);
    clearLegal();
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
  it('sends to the platform route only and shows the ticket number', async () => {
    setMarketplaceMode(true);
    const spy = vi.fn(async () => ({ ok: true, status: 201, json: async () => ({ ticketReference: 'CMP-20261224-ABCD1234' }) }));
    vi.stubGlobal('fetch', spy);
    const { container } = render(<ComplaintContact />);
    expect(screen.getByRole('link', { name: 'support@atlastays.com' })).toHaveAttribute('href', 'mailto:support@atlastays.com');
    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'Asha' } });
    fireEvent.change(screen.getByLabelText(/e-?mail/i), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByLabelText(/message/i), { target: { value: 'Not as shown' } });
    fireEvent.submit(container.querySelector('form')!);
    await settle();
    expect(screen.getByRole('status')).toHaveTextContent('CMP-20261224-ABCD1234');
    expect(spy).toHaveBeenCalledTimes(1);
    const [url, init] = spy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain('/api/platform/complaints');
    expect(JSON.parse(String(init.body))).toMatchObject({ kind: 'complaint', email: 'asha@example.com' });
  });

  it("is not on a host's own website", () => {
    const { container } = render(<ComplaintContact />);
    expect(container).toBeEmptyDOMElement();
  });
});

// GUEST-207: the block reads the listing's saved seller details, which carry no brand-name fallback.
describe('GUEST-200/207: seller details', () => {
  const stubSeller = (body: unknown, ok = true) => {
    const spy = vi.fn(async () => ({ ok, status: ok ? 200 : 404, json: async () => body }));
    vi.stubGlobal('fetch', spy);
    return spy;
  };
  const show = async () => {
    setMarketplaceMode(true);
    render(<SellerDetailsBlock listingId={70} />);
    await settle();
  };
  const seller = { listingId: 70, tradeName: 'Grove Stays', registeredAddress: '1 Hill Rd', city: 'Goa', contactPhone: '+910000000000' };

  it('shows what the host record holds, read by listing', async () => {
    const spy = stubSeller({ ...seller, legalName: 'Grove Hospitality LLP', gstin: '29ABCDE1234F1Z5', gstinVerified: true });
    await show();
    expect(String((spy.mock.calls[0] as unknown[])[0])).toContain('/api/public/listings/70/seller');
    const block = screen.getByTestId('seller-details');
    expect(block).toHaveTextContent('Grove Stays');
    expect(block).toHaveTextContent('Legal name: Grove Hospitality LLP');
    expect(block).toHaveTextContent('1 Hill Rd, Goa');
    expect(block).toHaveTextContent('29ABCDE1234F1Z5');
    expect(block).not.toHaveTextContent('not verified');
  });

  it('says when a GST number is not verified', async () => {
    stubSeller({ ...seller, gstin: '29ABCDE1234F1Z5', gstinVerified: false });
    await show();
    expect(screen.getByTestId('seller-details')).toHaveTextContent('29ABCDE1234F1Z5 (not verified)');
  });

  it('says nothing about a value that was not saved', async () => {
    stubSeller(seller);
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

  it('is hidden when nothing was saved', async () => {
    stubSeller({ listingId: 70 });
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
