import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import MandatoryMealExtrasSummary, {
  calculateMandatoryMealExtrasTotal,
  type MandatoryMealExtra,
} from './MandatoryMealExtras';

describe('MandatoryMealExtras (BNB-083)', () => {
  const extras: MandatoryMealExtra[] = [
    {
      id: 'bfast',
      name: 'Weekend Mandatory Breakfast',
      isMandatoryPerGuest: true,
      adultPriceInr: 450,
      childPriceInr: 250,
      appliesPerNight: true,
    },
    {
      id: 'gala',
      name: 'Festive Dinner Surcharge',
      isMandatoryPerGuest: true,
      adultPriceInr: 1200,
      childPriceInr: 600,
      appliesPerNight: false,
    },
    {
      id: 'optional-tea',
      name: 'Optional High Tea',
      isMandatoryPerGuest: false,
      adultPriceInr: 300,
      childPriceInr: 150,
      appliesPerNight: true,
    },
  ];

  it('calculates exact adult/child totals and kitchen headcount parity for mandatory meal extras', () => {
    const calc = calculateMandatoryMealExtrasTotal(extras, {
      adults: 2,
      children: 1,
      nights: 2,
    });

    // Breakfast: (2*450 + 1*250) * 2 nights = 1150 * 2 = 2300
    // Gala (once): 2*1200 + 1*600 = 3000
    // Optional tea ignored
    expect(calc.items).toHaveLength(2);
    expect(calc.items[0].totalInr).toBe(2300);
    expect(calc.items[1].totalInr).toBe(3000);
    expect(calc.totalInr).toBe(5300);
    expect(calc.kitchenHeadcount).toEqual({ adults: 2, children: 1, totalGuests: 3 });
  });

  it('renders mandatory meal line items clearly for guests', () => {
    const calc = calculateMandatoryMealExtrasTotal(extras, {
      adults: 2,
      children: 1,
      nights: 2,
    });

    render(<MandatoryMealExtrasSummary calculation={calc} />);

    expect(screen.getByTestId('mandatory-meal-extras-summary')).toHaveTextContent(
      'Mandatory meal extras (included in total)',
    );
    expect(screen.getByTestId('mandatory-meal-line-bfast')).toHaveTextContent('2 adults, 1 child × 2 nights');
    expect(screen.getByTestId('mandatory-meal-line-bfast')).toHaveTextContent('2,300');
    expect(screen.getByTestId('mandatory-meal-line-gala')).toHaveTextContent('3,000');
  });
});
