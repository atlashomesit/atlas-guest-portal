import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { settle } from '@/test/settle';
import LlmsTxtPage from './LlmsTxtPage';

vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({
    slug: 'hillview-bnb',
    brandName: 'Hillview Heritage B&B',
    legalContactPack: {
      registeredAddress: '12 Pine Road',
      city: 'Ooty',
      state: 'Tamil Nadu',
      pincode: '643001',
    },
  }),
}));

vi.mock('@/tenant/displayBrand', () => ({
  getTenantBrandName: () => 'Hillview Heritage B&B',
}));

vi.mock('@/config/contact', () => ({
  getContactPhone: () => '9876543210',
  getContactEmail: () => 'stay@hillviewbnb.in',
}));

describe('LlmsTxtPage (BNB-060)', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => [
        {
          id: 101,
          name: 'Garden Suite',
          propertyName: 'Hillview',
          type: 'Suite',
          maxGuests: 3,
          baseNightlyRate: 4500,
          city: 'Ooty',
        },
      ],
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('renders plain-text brand overview, contact info, and live listings', async () => {
    render(<LlmsTxtPage />);

    await settle();
    const content = screen.getByTestId('llms-txt-content').textContent ?? '';
    expect(content).toContain('# Hillview Heritage B&B');
    expect(content).toContain('stay@hillviewbnb.in');
    expect(content).toContain('+919876543210');
    expect(content).toContain('Garden Suite');
    expect(content).toContain('from INR 4500/night');
  });
});
