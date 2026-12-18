/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FamilyHomestayPolicyNotice } from './FamilyHomestayPolicyNotice';

describe('FamilyHomestayPolicyNotice', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders the empathetic small family-run homestay policy notice with all approved expectation points', () => {
    render(<FamilyHomestayPolicyNotice />);

    const card = screen.getByTestId('checkout-family-homestay-policy-notice');
    expect(card).toBeVisible();
    expect(card).toHaveTextContent(/small family-run homestay before you pay/i);
    expect(card).toHaveTextContent(/flight cancellations, weather or natural calamities, or personal and family emergencies/i);
    expect(card).toHaveTextContent(/refund whatever amount we recover if another guest books those nights/i);
    expect(card).toHaveTextContent(/minus payment gateway fees/i);
    expect(card).toHaveTextContent(/travel insurance/i);
  });

  it('is strictly non-blocking and adds no required checkboxes or form inputs', () => {
    render(<FamilyHomestayPolicyNotice />);

    const card = screen.getByTestId('checkout-family-homestay-policy-notice');
    expect(card.querySelectorAll('input, button, select, textarea')).toHaveLength(0);
  });
});
