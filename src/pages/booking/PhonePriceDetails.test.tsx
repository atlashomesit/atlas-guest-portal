import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import PhonePriceDetails from './PhonePriceDetails';

describe('PhonePriceDetails', () => {
  it('leaves the rows where they are without a slot', () => {
    render(
      <PhonePriceDetails slot={null} heading="Price breakdown" total="₹100">
        <p>row</p>
      </PhonePriceDetails>,
    );
    expect(screen.getByText('row')).toBeInTheDocument();
    expect(screen.queryByTestId('gd-price-details')).not.toBeInTheDocument();
  });

  it('moves the same rows into a closed disclosure in the slot', () => {
    const slot = document.body.appendChild(document.createElement('div'));
    render(
      <PhonePriceDetails slot={slot} heading="Price breakdown" total="₹100">
        <p>row</p>
      </PhonePriceDetails>,
    );
    const details = screen.getByTestId('gd-price-details') as HTMLDetailsElement;
    expect(slot.contains(details)).toBe(true);
    expect(details.open).toBe(false);
    expect(details).toHaveTextContent('Price breakdown₹100row');
    slot.remove();
  });
});
