/**
 * @vitest-environment jsdom
 *
 * PAY-1130: Configurable custom checkout fields (text, number, dropdown, max 3)
 * with required/type validation and XSS-safe plain-text submission on PayLinkPage and direct checkout.
 */
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import PayLinkPage from './PayLinkPage';
import { settle } from '../test/settle';
import {
  normalizeCustomCheckoutFields,
  sanitizePlainText,
  validateCustomCheckoutFieldValues,
  type CustomCheckoutFieldDef,
} from '../api/customCheckoutFields';
import { fetchListingCheckoutInfo } from '../api/checkoutInfoClient';
import { CustomCheckoutFieldsSection } from '../components/checkout/CustomCheckoutFieldsSection';

vi.mock('../components/SEO', () => ({ default: () => null }));
vi.mock('qrcode.react', () => ({ QRCodeSVG: () => <svg data-testid="qr-svg" /> }));

const FIELDS: CustomCheckoutFieldDef[] = [
  { key: 'arrival_note', label: 'Arrival Note', fieldType: 'text', required: true },
  { key: 'po_number', label: 'PO Number', fieldType: 'number', required: false },
  { key: 'meal', label: 'Meal Preference', fieldType: 'dropdown', required: true, options: ['Veg', 'Non-Veg'] },
];

const SUMMARY_BASE = {
  bookingId: 88,
  propertyName: 'Hill Stay Villa',
  listingName: 'Garden Room',
  checkIn: '2026-12-20',
  checkOut: '2026-12-22',
  nights: 2,
  guestFirstName: 'Meera',
  hostName: 'Hill Stay',
  amountDueInr: 6400,
  currency: 'INR',
  mode: 'UPI_DEEPLINK',
  alreadyPaid: false,
  upiVpa: 'host@upi',
  payeeName: 'Hill Stay Homestay',
};

const UPI_ORDER = {
  mode: 'UPI_DEEPLINK',
  bookingId: 88,
  amountInr: 6400,
  paymentUrl: null,
  upiUri: 'upi://pay?pa=host%40upi&pn=Hill%20Stay&am=6400.00&cu=INR',
  upiVpa: 'host@upi',
  payeeName: 'Hill Stay Homestay',
  qrCodeUrl: 'data:image/svg+xml;base64,AAAA',
  txnRef: 'ATL-88-12345',
  bookingToken: 'tok88',
};

const json = (status: number, body: unknown) =>
  Promise.resolve({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) } as Response);

const renderPayLink = () =>
  render(
    <MemoryRouter initialEntries={['/pay/pay1130-token']}>
      <Routes>
        <Route path="/pay/:token" element={<PayLinkPage />} />
      </Routes>
    </MemoryRouter>,
  );

describe('PAY-1130 — Custom checkout fields sanitization, validation & UI', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('strips HTML tags, enforces max 3 fields, and validates text/number/dropdown rules', () => {
    expect(sanitizePlainText('<script>alert(1)</script><b>Veg</b>')).toBe('alert(1)Veg');
    expect(sanitizePlainText('<b>  Early check-in  </b>')).toBe('Early check-in');

    const normalized = normalizeCustomCheckoutFields([
      { key: 'a', label: '<b>Field 1</b>', fieldType: 'text', required: true },
      { key: 'b', label: 'Field 2', fieldType: 'number', required: false },
      { key: 'c', label: 'Field 3', fieldType: 'dropdown', required: true, options: ['<i>Veg</i>', 'Jain'] },
      { key: 'd', label: 'Field 4 Over Limit', fieldType: 'text', required: false },
    ]);
    expect(normalized).toHaveLength(3);
    expect(normalized[0].label).toBe('Field 1');
    expect(normalized[2].options).toEqual(['Veg', 'Jain']);

    const bad = validateCustomCheckoutFieldValues(FIELDS, {
      arrival_note: '   ',
      po_number: 'not-a-number',
      meal: 'Vegan',
    });
    expect(bad.valid).toBe(false);
    expect(bad.errors).toEqual({
      arrival_note: 'required',
      po_number: 'number',
      meal: 'dropdown',
    });

    const good = validateCustomCheckoutFieldValues(FIELDS, {
      arrival_note: '<b>Arriving at 2pm</b>',
      po_number: '4201',
      meal: 'veg',
    });
    expect(good.valid).toBe(true);
    expect(good.sanitized).toEqual({
      arrival_note: 'Arriving at 2pm',
      po_number: '4201',
      meal: 'Veg',
    });
  });

  it('PayLinkPage blocks payment on missing/invalid custom fields and submits XSS-safe plain-text answers', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      const s = String(url);
      if (s.includes('/api/payments/custom-fields/validate')) {
        const body = JSON.parse(String(init?.body ?? '{}'));
        return json(200, { referenceId: body.referenceId, values: body.values });
      }
      if (s.includes('/order')) return json(200, UPI_ORDER);
      return json(200, { ...SUMMARY_BASE, customFields: FIELDS, customFieldsScopeKey: 'default' });
    });

    renderPayLink();
    await settle();

    expect(screen.getByTestId('custom-checkout-fields-section')).toBeInTheDocument();

    // Missing required fields + bad number -> blocks order creation
    fireEvent.change(screen.getByTestId('custom-field-input-po_number'), { target: { value: 'abc' } });
    fireEvent.click(screen.getByTestId('pay-link-upi-start'));
    await settle();

    expect(screen.getByTestId('custom-field-error-arrival_note')).toHaveTextContent('Arrival Note is required.');
    expect(screen.getByTestId('custom-field-error-po_number')).toHaveTextContent('PO Number must be a valid number.');
    expect(screen.getByTestId('custom-field-error-meal')).toHaveTextContent('Meal Preference is required.');
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('/order'))).toBe(false);

    // Fill valid inputs including HTML markup -> sanitized plain text sent to validate + order
    fireEvent.change(screen.getByTestId('custom-field-input-arrival_note'), {
      target: { value: '<b>Late check-in 9pm</b>' },
    });
    fireEvent.change(screen.getByTestId('custom-field-input-po_number'), { target: { value: '9081' } });
    fireEvent.change(screen.getByTestId('custom-field-input-meal'), { target: { value: 'Veg' } });
    fireEvent.click(screen.getByTestId('pay-link-upi-start'));
    await settle();

    const validateCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('/api/payments/custom-fields/validate'));
    expect(validateCall).toBeDefined();
    expect(JSON.parse(String((validateCall![1] as RequestInit).body))).toEqual({
      scopeKey: 'default',
      referenceId: 'paylink:88',
      values: { arrival_note: 'Late check-in 9pm', po_number: '9081', meal: 'Veg' },
    });

    const orderCall = fetchMock.mock.calls.find((c) => String(c[0]).includes('/order'));
    expect(orderCall).toBeDefined();
    expect(JSON.parse(String((orderCall![1] as RequestInit).body))).toEqual({
      customFields: { arrival_note: 'Late check-in 9pm', po_number: '9081', meal: 'Veg' },
    });
    expect(screen.getByTestId('upi-pay-panel')).toBeInTheDocument();
  });

  it('PayLinkPage loads custom fields from GET /api/payments/custom-fields when customFieldsScopeKey is set and stops on server 400', async () => {
    fetchMock.mockImplementation((url: string) => {
      const s = String(url);
      if (s.includes('/api/payments/custom-fields?scopeKey=corp')) {
        return json(200, {
          scopeKey: 'corp',
          fields: [{ key: 'dept', label: 'Department', fieldType: 'text', required: true }],
        });
      }
      if (s.includes('/api/payments/custom-fields/validate')) {
        return json(400, { error: "Field 'Department' is required." });
      }
      if (s.includes('/order')) return json(200, UPI_ORDER);
      return json(200, { ...SUMMARY_BASE, customFieldsScopeKey: 'corp' });
    });

    renderPayLink();
    await settle();

    expect(screen.getByTestId('custom-field-input-dept')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('custom-field-input-dept'), { target: { value: 'Finance' } });
    fireEvent.click(screen.getByTestId('pay-link-upi-start'));
    await settle();

    expect(screen.getByTestId('pay-link-action-error')).toHaveTextContent("Field 'Department' is required.");
    expect(fetchMock.mock.calls.some((c) => String(c[0]).includes('/order'))).toBe(false);
  });

  it('checkoutInfoClient maps customFields and CustomCheckoutFieldsSection renders all 3 field types cleanly', async () => {
    fetchMock.mockResolvedValueOnce(
      json(200, {
        listingId: 42,
        hostName: 'Atlas Villa',
        hasHouseRules: false,
        onlinePaymentsAvailable: true,
        customFieldsScopeKey: 'listing-42',
        customFields: FIELDS,
      }),
    );

    const info = await fetchListingCheckoutInfo(42, 'atlas');
    expect(info?.customFieldsScopeKey).toBe('listing-42');
    expect(info?.customFields).toHaveLength(3);

    const onChange = vi.fn();
    render(
      <CustomCheckoutFieldsSection
        fields={info!.customFields!}
        values={{ arrival_note: '', po_number: '', meal: '' }}
        errors={{ meal: 'required' }}
        onChange={onChange}
      />,
    );

    expect(screen.getByTestId('custom-field-input-arrival_note')).toHaveAttribute('type', 'text');
    expect(screen.getByTestId('custom-field-input-po_number')).toHaveAttribute('inputmode', 'decimal');
    expect(screen.getByTestId('custom-field-input-meal').tagName).toBe('SELECT');
    expect(screen.getByTestId('custom-field-error-meal')).toHaveTextContent('Meal Preference is required.');
  });
});
