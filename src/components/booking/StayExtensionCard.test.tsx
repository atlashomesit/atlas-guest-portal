import { settle } from '@/test/settle';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import StayExtensionCard from './StayExtensionCard';

vi.mock('@/runtime-config', () => ({
  getApiBaseUrl: () => 'https://api.test',
  hasRuntimeConfig: () => false,
  getRuntimeConfig: () => ({}),
}));

describe('StayExtensionCard (DATA-007)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('ignores a slower earlier extend-quote response so the displayed price matches the latest checkout date', async () => {
    let resolveFirst!: (res: Response) => void;
    let resolveSecond!: (res: Response) => void;

    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (url.includes('2026-12-22')) {
        return new Promise<Response>((r) => {
          resolveFirst = r;
        });
      }
      return new Promise<Response>((r) => {
        resolveSecond = r;
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <StayExtensionCard
        bookingId={99}
        token="tok_ext"
        currentCheckoutDateIso="2026-12-20"
        currentCheckoutDisplay="20 Dec 2026"
        currency="INR"
        guestName="Asha"
        propertyName="Sea View Villa"
      />,
    );

    fireEvent.click(screen.getByTestId('extend-stay-trigger'));
    const input = screen.getByTestId('extend-stay-date-input');

    // First select 2026-12-22 (slower response: ₹9,000)
    fireEvent.change(input, { target: { value: '2026-12-22' } });
    // Then quickly select 2026-12-21 (faster response: ₹4,500)
    fireEvent.change(input, { target: { value: '2026-12-21' } });

    resolveSecond({
      ok: true,
      status: 200,
      json: async () => ({ available: true, extraNights: 1, extraTotalAmount: 4500, currency: 'INR' }),
    } as Response);

    await settle();
      expect(screen.getByTestId('extend-stay-price-diff').textContent).toContain('4,500');
    ;

    // Now the stale first response resolves — it must NOT overwrite ₹4,500 with ₹9,000
    resolveFirst({
      ok: true,
      status: 200,
      json: async () => ({ available: true, extraNights: 2, extraTotalAmount: 9000, currency: 'INR' }),
    } as Response);

    await Promise.resolve();
    await Promise.resolve();

    expect(screen.getByTestId('extend-stay-price-diff').textContent).toContain('4,500');
    expect(screen.getByTestId('extend-stay-price-diff').textContent).not.toContain('9,000');
  });
});
