import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import BookingPaymentPlanCard from './BookingPaymentPlanCard';

describe('BookingPaymentPlanCard (GUEST-076 / GUEST-077)', () => {
  it('renders RNPL balance due and Pay remaining balance link', () => {
    render(
      <MemoryRouter>
        <BookingPaymentPlanCard
          paymentPlan="DepositNow"
          depositPercent={25}
          amountReceived={2500}
          balanceDue={7500}
          balanceDueAtUtc="2026-12-10T10:00:00Z"
          payLinkToken="tok_rnpl_1"
          isCancelled={false}
        />
      </MemoryRouter>,
    );
    const btn = screen.getByTestId('rnpl-pay-balance-btn') as HTMLAnchorElement;
    expect(btn.getAttribute('href')).toBe('/pay/tok_rnpl_1');
  });

  it('says the guest pays the unpaid balance themselves and nothing is cancelled automatically (MRP-097)', () => {
    const { container } = render(
      <MemoryRouter>
        <BookingPaymentPlanCard
          paymentPlan="DepositNow"
          depositPercent={25}
          amountReceived={2500}
          balanceDue={7500}
          balanceDueAtUtc="2026-12-10T10:00:00Z"
          payLinkToken="tok_rnpl_2"
          isCancelled={false}
        />
      </MemoryRouter>,
    );
    const text = container.textContent ?? '';
    expect(text).toContain('Please pay it yourself by then; nothing is charged automatically. Your host may contact you about an unpaid balance.');
    expect(text).not.toContain('cancel automatically');
  });

  it('renders Monthly instalments with Pay by UPI link carrying instalmentId', () => {
    render(
      <MemoryRouter>
        <BookingPaymentPlanCard
          paymentPlan="Monthly"
          payLinkToken="tok_base"
          isCancelled={false}
          instalments={[
            {
              id: 11,
              monthNumber: 1,
              periodStart: '2026-11-01',
              periodEnd: '2026-12-01',
              amount: 30000,
              payableFromDate: '2026-11-01',
              dueDate: '2026-11-01',
              status: 'Paid',
            },
            {
              id: 12,
              monthNumber: 2,
              periodStart: '2026-12-01',
              periodEnd: '2026-12-31',
              amount: 30000,
              payableFromDate: '2026-11-21',
              dueDate: '2026-11-28',
              status: 'Due',
              payLinkToken: 'tok_inst_12',
            },
          ]}
        />
      </MemoryRouter>,
    );
    expect(screen.queryByTestId('guest-instalment-pay-1')).toBeNull();
    const pay2 = screen.getByTestId('guest-instalment-pay-2') as HTMLAnchorElement;
    expect(pay2.getAttribute('href')).toBe('/pay/tok_inst_12?instalmentId=12');
  });

  it('DATA-006: hides Pay by UPI for Cancelled instalments, styles Payable as amber, and omits Invalid Date IST', () => {
    const { container } = render(
      <MemoryRouter>
        <BookingPaymentPlanCard
          paymentPlan="Monthly"
          payLinkToken="tok_base"
          isCancelled={false}
          instalments={[
            {
              id: 21,
              monthNumber: 1,
              periodStart: '2026-11-01',
              periodEnd: '2026-12-01',
              amount: 30000,
              payableFromDate: '2026-11-01',
              dueDate: '2026-11-01',
              status: 'Cancelled',
              payLinkToken: 'tok_inst_21',
            },
            {
              id: 22,
              monthNumber: 2,
              periodStart: '2026-12-01',
              periodEnd: '2026-12-31',
              amount: 30000,
              payableFromDate: '2026-11-21',
              dueDate: '2026-11-28',
              status: 'Payable',
              payLinkToken: 'tok_inst_22',
            },
          ]}
        />
      </MemoryRouter>,
    );

    expect(screen.queryByTestId('guest-instalment-pay-1')).toBeNull();
    expect(screen.getByTestId('guest-instalment-pay-2')).toBeTruthy();
    expect(screen.getByText('Payable').className).toContain('bg-amber-50');
    expect(screen.getByText('Cancelled').className).toContain('line-through');

    render(
      <MemoryRouter>
        <BookingPaymentPlanCard
          paymentPlan="DepositNow"
          depositPercent={25}
          amountReceived={2500}
          balanceDue={7500}
          balanceDueAtUtc="not-a-valid-date"
          payLinkToken="tok_rnpl_bad_date"
          isCancelled={false}
        />
      </MemoryRouter>,
    );
    expect(container.parentElement?.textContent).not.toContain('Invalid Date');
  });
});
