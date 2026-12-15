import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { scanGuestIdImage } from './idScanApi';

const SENTENCE = 'The photo is too dark to read.';

async function refusedWith(status: number, body: unknown): Promise<string> {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
  return scanGuestIdImage(new File(['x'], 'id.png', { type: 'image/png' }), { bookingRef: 'ATL-1' }).then(
    () => 'accepted',
    (refusal: Error) => refusal.message,
  );
}

describe('a refused ID photo', () => {
  beforeEach(() => vi.stubGlobal('createImageBitmap', undefined));
  afterEach(() => vi.unstubAllGlobals());

  it.each([400, 413, 415, 503, 500])('%s: the reason reaches the guest from error or message', async (status) => {
    expect(await refusedWith(status, { error: SENTENCE })).toBe(SENTENCE);
    expect(await refusedWith(status, { error: 'TOO_DARK', message: SENTENCE })).toBe(SENTENCE);
  });

  it.each([400, 413, 415, 503, 500])('%s: a code or a developer sentence does not', async (status) => {
    for (const body of [{ error: 'TOO_DARK' }, { code: 'invalid_image', message: 'file is required.' }]) {
      expect(await refusedWith(status, body)).not.toMatch(/TOO_DARK|file is required/);
    }
  });
});
