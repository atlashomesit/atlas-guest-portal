import { describe, expect, it, vi, afterEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { settle } from '@/test/settle';
import MarketplaceInquiryThreadPage from '../MarketplaceInquiryThreadPage';

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/marketplace/inquiries/:token" element={<MarketplaceInquiryThreadPage />} />
      </Routes>
    </MemoryRouter>,
  );
}

afterEach(() => vi.unstubAllGlobals());

describe('MKT-110 MarketplaceInquiryThreadPage', () => {
  it('shows the thread and posts a reply from the link', async () => {
    const calls: Array<{ url: string; method?: string }> = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), method: init?.method });
      return {
        ok: true, status: 200,
        json: async () => ({ messages: [{ id: '1', sender: 'guest', body: 'Is there parking?', createdAt: '2026-12-09T10:00:00Z' }, { id: '2', sender: 'host', body: 'Yes, free parking.', createdAt: '2026-12-09T10:05:00Z' }] }),
      } as Response;
    }));
    renderAt('/marketplace/inquiries/tok123');
    await settle();

    expect(screen.getByText('Yes, free parking.')).toBeInTheDocument();
    expect(calls[0].url).toContain('/marketplace/inquiries/tok123');

    fireEvent.change(screen.getByTestId('mkt-inquiry-reply'), { target: { value: 'Thanks!' } });
    fireEvent.click(screen.getByRole('button', { name: /send reply/i }));
    await settle();
    expect(calls.some((c) => c.method === 'POST' && c.url.endsWith('/marketplace/inquiries/tok123/messages'))).toBe(true);
  });

  it('shows "This conversation was not found" for an unknown token', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, json: async () => ({}) }) as Response));
    renderAt('/marketplace/inquiries/nope');
    await settle();
    expect(screen.getByText(/This conversation was not found/i)).toBeInTheDocument();
  });
});
