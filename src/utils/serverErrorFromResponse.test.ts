/** The text most guest pages show when a call is refused: the server's reason, else plain words of ours. Never a status number or a raw page. */
import { describe, expect, it } from 'vitest';
import { messageFromApiResponse } from './serverErrorFromResponse';

const refused = (status: number, body: unknown = '') =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });

describe('messageFromApiResponse', () => {
  it.each([
    [{ error: 'Booking is already Cancelled.' }],
    [{ error: 'INVALID_DATES', message: 'Booking is already Cancelled.' }],
    [{ title: 'Conflict', status: 409, detail: 'Booking is already Cancelled.' }],
    [{ title: 'One or more validation errors occurred.', errors: { Status: ['Booking is already Cancelled.'] } }],
  ])('shows the reason in %j', async (body) => {
    expect(await messageFromApiResponse(refused(409, body))).toBe('Booking is already Cancelled.');
  });

  it.each([
    [400, { error: 'checkoutDate must be after checkinDate.' }],
    [404, { title: 'Not Found', status: 404 }],
    [409, { code: 'SLOT_TAKEN', details: 'Slot guard rejected the write for this listing.' }],
    [500, '<!DOCTYPE html><html><head><title>500 - Internal server error</title></head></html>'],
    [500, { error: 'An error occurred. Please try again later, or contact support@atlaspms.in if this keeps happening.' }],
    [502, ''],
    [503, 'upstream connect error'],
  ])('answers %i %j in our own words', async (status, body) => {
    const text = await messageFromApiResponse(refused(status, body));
    expect(text).toMatch(/^[A-Z].*\.$/);
    expect(text).not.toMatch(/checkoutDate|SLOT_TAKEN|Slot guard|Not Found|html|upstream|atlaspms|HTTP|\b[45]\d\d\b/i);
  });

  it('asks a guest who tried too often to wait, without the server counting seconds at them', async () => {
    const text = await messageFromApiResponse(refused(429, 'Rate limit exceeded. Please retry after 30 seconds.'));
    expect(text).toMatch(/too many/i);
    expect(text).not.toMatch(/rate limit|429/i);
  });

  it('leaves the answer readable for the caller', async () => {
    const res = refused(409, { code: 'X', error: 'Booking is already Cancelled.' });
    await messageFromApiResponse(res);
    expect(await res.json()).toEqual({ code: 'X', error: 'Booking is already Cancelled.' });
  });
});
