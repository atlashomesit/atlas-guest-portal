import { AxiosError } from 'axios';
import { describe, expect, it } from 'vitest';
import {
  getOrderCreationGuestErrorMessage,
  PROVIDER_NOT_CONFIGURED_WHATSAPP_HINT,
} from './unitBookingPaymentOrderErrors';

function refused(status: number, data: unknown): AxiosError {
  return new AxiosError('Request failed with status code ' + status, 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    statusText: '',
    data,
    headers: {},
    config: {} as never,
  });
}

describe('the reserve widget tells the guest why the payment could not start', () => {
  it('shows a reason the server sent only under error', () => {
    const text = getOrderCreationGuestErrorMessage(refused(409, { error: 'Those dates have just been taken.' }), 'fallback');
    expect(text).toBe('Those dates have just been taken.');
  });

  it('shows the sentence, not the code beside it, and keeps the WhatsApp hint', () => {
    const text = getOrderCreationGuestErrorMessage(
      refused(422, { code: 'PAYMENT_PROVIDER_NOT_CONFIGURED_TENANT', error: 'Online payment is not configured for this property.' }),
      'fallback',
    );
    expect(text).toContain('Online payment is not configured for this property.');
    expect(text).toContain(PROVIDER_NOT_CONFIGURED_WHATSAPP_HINT);
    expect(text).not.toContain('PAYMENT_PROVIDER');
  });

  it.each([
    { error: 'CHECKOUT_FAILED' },
    { message: 'Object reference not set to an instance of an object.' },
    { error: 'Valid booking token is required.' },
    { title: 'Bad Request', status: 400 },
  ])('keeps developer text out of sight: %j', (data) => {
    expect(getOrderCreationGuestErrorMessage(refused(400, data), 'fallback')).toBe('fallback');
  });
});
