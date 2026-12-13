import { settle } from '@/test/settle';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { CustomWebsitePage } from './CustomWebsitePage';

vi.mock('@/tenant/tenantContext', () => ({
  getTenantContext: () => ({ slug: 'misty-hills', name: 'Misty Hills B&B' }),
}));

vi.mock('@/tenant/tenantResolver', () => ({
  getTenantSlug: () => 'misty-hills',
}));

let mockLang = 'en';

vi.mock('@/hooks/useTranslation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/useTranslation')>();
  return {
    ...actual,
    useTranslation: () => ({ ...actual.useTranslation(), language: mockLang }),
  };
});

describe('CustomWebsitePage (BNB-116)', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    mockLang = 'en';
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

    await settle();
      expect(screen.getByRole('heading', { name: 'Estate Dining Guide' })).toBeInTheDocument();
    ;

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

    await settle();
      expect(screen.getByText('Page not found.')).toBeInTheDocument();
    ;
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

    await settle();
      expect(screen.getByText('Page not found.')).toBeInTheDocument();
    ;
  });

  it('renders Page not found. without fetching when slug is absent', async () => {
    render(
      <MemoryRouter initialEntries={['/p']}>
        <Routes>
          <Route path="/p" element={<CustomWebsitePage tenantSlug="misty-hills" />} />
        </Routes>
      </MemoryRouter>,
    );

    await settle();
      expect(screen.getByText('Page not found.')).toBeInTheDocument();
    ;
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('BNB-118: passes locale query param on /p/:slug and shows Auto-translated indicator when isAutoTranslated is true', async () => {
    mockLang = 'hi';
    fetchMock.mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          id: 42,
          slug: 'dining-guide',
          title: 'एस्टेट डाइनिंग गाइड',
          bodyMarkdown: 'सुबह 7 बजे ताज़ा कॉफ़ी।',
          locale: 'hi',
          isAutoTranslated: true,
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

    await settle();
      expect(screen.getByRole('heading', { name: 'एस्टेट डाइनिंग गाइड' })).toBeInTheDocument();
    ;

    const requestedUrl = String(fetchMock.mock.calls[0][0]);
    expect(requestedUrl).toContain('pageSlug=dining-guide');
    expect(requestedUrl).toContain('locale=hi');
    expect(screen.getByText('सुबह 7 बजे ताज़ा कॉफ़ी।')).toBeInTheDocument();
    expect(screen.getByTestId('custom-page-auto-translated')).toHaveTextContent(/auto-translated/i);
  });

  it('hides broken hero image on error and exposes role="status" while loading (UI-004)', async () => {
    let resolveFetch!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        resolveFetch = resolve;
      }),
    );

    render(
      <MemoryRouter initialEntries={['/p/broken-hero']}>
        <Routes>
          <Route path="/p/:slug" element={<CustomWebsitePage tenantSlug="misty-hills" />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('status')).toHaveTextContent(/loading page/i);

    resolveFetch(
      new Response(
        JSON.stringify({
          id: 99,
          slug: 'broken-hero',
          title: 'Broken Hero Page',
          bodyMarkdown: 'Content stays readable.',
          heroPhotoUrl: 'https://cdn.example.com/missing.jpg',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const img = (await settle(), screen.getByRole('img', { name: 'Broken Hero Page' }));
    fireEvent.error(img);
    expect(screen.queryByRole('img', { name: 'Broken Hero Page' })).not.toBeInTheDocument();
    expect(screen.getByText('Content stays readable.')).toBeInTheDocument();
  });
});
