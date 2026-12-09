/**
 * MKT-112: the compare drawer shows each home's own facts, or says "Not stated" when the facts are unknown.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompareStaysDrawer, type CompareStayItem } from '../CompareStaysDrawer';

const noop = () => {};

function renderDrawer(items: CompareStayItem[]) {
  return render(
    <MemoryRouter>
      <CompareStaysDrawer items={items} open onOpen={noop} onClose={noop} onRemove={noop} onClear={noop} />
    </MemoryRouter>,
  );
}

function cellText(testId: string, column: number): string {
  const row = screen.getByTestId(testId);
  const cells = within(row).getAllByRole('cell');
  return cells[column].textContent ?? '';
}

describe('CompareStaysDrawer - MKT-112: real facts per home', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('two homes with different facts render different meals, cancellation and amenities', () => {
    renderDrawer([
      {
        id: 1,
        title: 'Hill House',
        imageUrl: '',
        allInTotalLabel: '₹4,000',
        breakfastIncluded: true,
        cancellationLabel: 'Free cancellation up to 48 hours before',
        amenities: ['Wifi', 'Hot water'],
        href: '/h/1',
      },
      {
        id: 2,
        title: 'Lake Cabin',
        imageUrl: '',
        allInTotalLabel: '₹3,000',
        breakfastIncluded: false,
        cancellationLabel: 'Non-refundable',
        amenities: ['Kitchen'],
        href: '/h/2',
      },
    ]);

    expect(cellText('compare-stays-row-meals', 0)).toBe('Breakfast included');
    expect(cellText('compare-stays-row-meals', 1)).toBe('Room only');
    expect(cellText('compare-stays-row-cancellation', 0)).toBe('Free cancellation up to 48 hours before');
    expect(cellText('compare-stays-row-cancellation', 1)).toBe('Non-refundable');
    expect(cellText('compare-stays-row-amenities', 0)).toBe('Wifi, Hot water');
    expect(cellText('compare-stays-row-amenities', 1)).toBe('Kitchen');
  });

  it('a home with unknown facts says "Not stated" instead of a default', () => {
    renderDrawer([
      { id: 1, title: 'Unknown A', imageUrl: '', allInTotalLabel: '₹4,000', href: '/h/1' },
      { id: 2, title: 'Unknown B', imageUrl: '', allInTotalLabel: '₹3,000', href: '/h/2' },
    ]);

    expect(cellText('compare-stays-row-meals', 0)).toBe('Not stated');
    expect(cellText('compare-stays-row-meals', 1)).toBe('Not stated');
    expect(cellText('compare-stays-row-cancellation', 0)).toBe('Not stated');
    expect(cellText('compare-stays-row-amenities', 0)).toBe('Not stated');
    expect(screen.queryByText('Standard essentials')).toBeNull();
    expect(screen.queryByText('Standard')).toBeNull();
  });
});
