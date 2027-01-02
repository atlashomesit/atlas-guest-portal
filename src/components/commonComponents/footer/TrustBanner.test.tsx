/**
 * TASK-1040653 / TASK-1040676: TrustBanner never renders an unmeasured "Best Rate Guarantee" claim.
 * On 0%-fee direct host sites it renders factual "Transparent direct pricing"; on 3%-fee, unknown fee,
 * marketplace root, and ?brand=atlastays surfaces it hides that 4th badge cleanly.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';

const feeMock = vi.hoisted(() => ({
  fee: vi.fn(),
  ctx: vi.fn(),
  atlastaysSurface: vi.fn(() => false),
}));
vi.mock('@/hooks/useTenantProcessingFee', () => ({ useTenantProcessingFee: () => feeMock.fee() }));
vi.mock('@/tenant/tenantContext', () => ({ getTenantContext: () => feeMock.ctx() }));
vi.mock('@/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/client')>()),
  isMarketplacePricingSurface: () => feeMock.atlastaysSurface(),
}));

import { TrustBanner } from './TrustBanner';

describe('TrustBanner factual direct-pricing badge (TASK-1040653 / TASK-1040676)', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    feeMock.atlastaysSurface.mockReturnValue(false);
  });

  it('shows factual Transparent direct pricing (four items) and never Best Rate Guarantee when add-on fee is 0 on a direct host site', () => {
    feeMock.fee.mockReturnValue(0);
    feeMock.ctx.mockReturnValue({ slug: 'a', name: 'A' });
    feeMock.atlastaysSurface.mockReturnValue(false);
    render(<TrustBanner />);
    expect(screen.queryByText(/Best Rate Guarantee/i)).toBeNull();
    expect(screen.getByText('Transparent direct pricing')).toBeTruthy();
    expect(screen.getAllByTestId('trust-banner-item')).toHaveLength(4);
  });

  it('hides the badge (three items) when the add-on applies', () => {
    feeMock.fee.mockReturnValue(3);
    feeMock.ctx.mockReturnValue({ slug: 'a', name: 'A' });
    render(<TrustBanner />);
    expect(screen.queryByText(/Best Rate Guarantee/i)).toBeNull();
    expect(screen.queryByText('Transparent direct pricing')).toBeNull();
    expect(screen.getAllByTestId('trust-banner-item')).toHaveLength(3);
  });

  it('hides the badge when the site cannot tell (fee unknown)', () => {
    feeMock.fee.mockReturnValue(null);
    feeMock.ctx.mockReturnValue({ slug: 'a', name: 'A' });
    render(<TrustBanner />);
    expect(screen.queryByText(/Best Rate Guarantee/i)).toBeNull();
    expect(screen.queryByText('Transparent direct pricing')).toBeNull();
    expect(screen.getAllByTestId('trust-banner-item')).toHaveLength(3);
  });

  it('hides the badge on the marketplace root even when the fee reads zero', () => {
    feeMock.fee.mockReturnValue(0);
    feeMock.ctx.mockReturnValue({ slug: 'm', name: 'M', isMarketplaceRoot: true });
    render(<TrustBanner />);
    expect(screen.queryByText(/Best Rate Guarantee/i)).toBeNull();
    expect(screen.queryByText('Transparent direct pricing')).toBeNull();
    expect(screen.getAllByTestId('trust-banner-item')).toHaveLength(3);
  });

  it('TASK-1040676: suppresses Best Rate Guarantee and 4th badge under ?brand=atlastays (isAtlastaysSurface=true, isMarketplaceRoot=false)', () => {
    feeMock.fee.mockReturnValue(0);
    feeMock.ctx.mockReturnValue({ slug: 'atlas', name: 'Atlas', isMarketplaceRoot: false });
    feeMock.atlastaysSurface.mockReturnValue(true);
    render(<TrustBanner />);
    expect(screen.getByText('100% Verified reservation guarantee')).toBeTruthy();
    expect(screen.queryByText(/Best Rate Guarantee/i)).toBeNull();
    expect(screen.queryByText('Transparent direct pricing')).toBeNull();
    expect(screen.getAllByTestId('trust-banner-item')).toHaveLength(3);
  });
});
