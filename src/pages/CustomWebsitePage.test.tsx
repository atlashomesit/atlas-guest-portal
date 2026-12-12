import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CustomWebsitePage } from './CustomWebsitePage';

vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({ slug: 'misty-hills', name: 'Misty Hills B&B' }),
}));

vi.mock('@/tenant/tenantResolver', () => ({
  getTenantSlug: () => 'misty-hills',
}));

vi.mock('@/hooks/useTranslation', () => ({
  useTranslation: () => ({ language: 'en' }),
}));

describe('CustomWebsitePage (BNB-116)', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('extracts :slug from App.tsx route /p/:slug, passes pageSlug query param, and renders hero, title, and body', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 42,
          slug: 'dining-guide',
          title: 'Estate Dining Guide',
          bodyMarkdown: 'Fresh coffee brewed at 7 AM every morning.',
          heroPhotoUrl: 'https://cdn.example.com/dining.jpg',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/p/dining-guide']}>
        <Routes>
          <Route path="/p/:slug" element={<CustomWebsitePage tenantSlug="misty-hills" />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Estate Dining Guide' })).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const requestedUrl = String(fetchMock.mock.calls[0][0]);
    expect(requestedUrl).toContain('/api/public/website-pages?');
    expect(requestedUrl).toContain('tenantSlug=misty-hills');
    expect(requestedUrl).toContain('pageSlug=dining-guide');

    expect(screen.getByText('Fresh coffee brewed at 7 AM every morning.')).toBeInTheDocument();
    const img = screen.getByRole('img', { name: 'Estate Dining Guide' });
    expect(img).toHaveAttribute('src', 'https://cdn.example.com/dining.jpg');
    expect(document.title).toContain('Estate Dining Guide');
  });

  it('rejects array responses defensively and renders Page not found.', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify([{ id: 1, slug: 'dining-guide', title: 'List Response', bodyMarkdown: 'oops' }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    render(
      <MemoryRouter initialEntries={['/p/dining-guide']}>
        <Routes>
          <Route path="/p/:slug" element={<CustomWebsitePage tenantSlug="misty-hills" />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Page not found.')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('custom-website-page')).not.toBeInTheDocument();
  });

  it('renders Page not found. on 404 without crashing', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ error: 'page_not_found' }), { status: 404 }),
    );

    render(
      <MemoryRouter initialEntries={['/p/unpublished-page']}>
        <Routes>
          <Route path="/p/:slug" element={<CustomWebsitePage tenantSlug="misty-hills" />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Page not found.')).toBeInTheDocument();
    });
  });

  it('renders Page not found. without fetching when slug is absent', async () => {
    render(
      <MemoryRouter initialEntries={['/p']}>
        <Routes>
          <Route path="/p" element={<CustomWebsitePage tenantSlug="misty-hills" />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Page not found.')).toBeInTheDocument();
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
