/** GUEST-200: legal block, complaint ticket, seller details and no crossed-out price on atlastays.com. */
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import MarketplaceLegalBlock from './MarketplaceLegalBlock';
import ComplaintForm from './ComplaintForm';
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
  it('shows the ticket number the grievance endpoint returns and alerts the team with it', async () => {
    setMarketplaceMode(true);
    const calls: Array<[string, string]> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: unknown, init?: RequestInit) => {
      calls.push([String(url), String(init?.body ?? '')]);
      return { ok: true, status: 201, json: async () => ({ ticketReference: 'GRV-20261223-1234' }) };
    }));
    render(<ComplaintForm />);
    fireEvent.change(screen.getByLabelText('Your name'), { target: { value: 'Asha' } });
    fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'asha@example.com' } });
    fireEvent.change(screen.getByLabelText('What went wrong'), { target: { value: 'No hot water' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send complaint' }));
    await settle();

    expect(screen.getByTestId('complaint-ticket')).toHaveTextContent('GRV-20261223-1234');
    expect(calls.map(([u]) => u.replace(/^.*\/api\//, ''))).toEqual(['grievances', 'contact']);
    expect(calls[1]![1]).toContain('GRV-20261223-1234');
  });
});

describe('GUEST-200: seller details', () => {
  const stubSeller = (tenantSlug: string) =>
    vi.stubGlobal('fetch', vi.fn(async () => ({
      ok: true,
      json: async () => ({ tenantSlug, legalContactPack: { displayName: 'Grove Stays', registeredAddress: '1 Hill Rd', city: 'Goa', contactPhone: '+910000000000' } }),
    })));

  it('shows what the host record holds and says when no GST number was given', async () => {
    setMarketplaceMode(true);
    stubSeller('grove');
    render(<SellerDetailsBlock tenantSlug="grove" />);
    await settle();
    const block = screen.getByTestId('seller-details');
    expect(block).toHaveTextContent('Grove Stays');
    expect(block).toHaveTextContent('1 Hill Rd, Goa');
    expect(block).toHaveTextContent('not given by the seller');
  });

  it('never shows another business as the seller', async () => {
    setMarketplaceMode(true);
    stubSeller('someone-else');
    render(<SellerDetailsBlock tenantSlug="grove" />);
    await settle();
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

  it("is unchanged on a host's own website", () => {
    row();
    expect(screen.getByTestId('bw-standard-nightly')).toHaveTextContent('Rs6000');
  });
});
