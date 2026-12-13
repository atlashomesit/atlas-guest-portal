import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { settle } from '@/test/settle';
import SelfCheckIn from '../../../pages/SelfCheckIn';

/** GUEST-137: a companion's private link shows only their own ID form (no booking lookup) and posts to guest-checkin-submit. */
describe('SelfCheckIn companion link (GUEST-137)', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    fetchMock.mockImplementation(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return { ok: true, json: async () => ({ guestName: 'Asha', status: 'Submitted', idDocumentType: 'aadhaar' }) };
      }
      return { ok: true, json: async () => ({ guestName: 'Asha', status: 'Pending', idDocumentType: null }) };
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  function renderAt(path: string) {
    return render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/check-in/:bookingRef" element={<SelfCheckIn />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('renders only the companion form and posts the ID with the guest token', async () => {
    renderAt('/check-in/77?guestToken=abc123');
    await settle();
    screen.getByTestId('companion-id-number');
    expect(fetchMock.mock.calls[0][0]).toContain('/api/public/bookings/77/guest-checkin-submit?guestToken=abc123');
    fireEvent.change(screen.getByTestId('companion-id-number'), { target: { value: '123412341234' } });
    fireEvent.click(screen.getByTestId('companion-id-consent'));
    fireEvent.click(screen.getByTestId('companion-id-submit'));
    await settle();
    expect(screen.getByTestId('companion-id-done')).toBeTruthy();
    const post = fetchMock.mock.calls.find((c) => c[1]?.method === 'POST')!;
    expect(JSON.parse(post[1].body)).toMatchObject({ guestToken: 'abc123', idDocumentType: 'aadhaar', idDocumentRef: '123412341234' });
  });

  it('shows a plain message when the link is not valid', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: async () => ({}) });
    renderAt('/check-in/77?guestToken=bad');
    await settle();
    expect(screen.getByTestId('companion-id-invalid')).toBeTruthy();
  });
});
