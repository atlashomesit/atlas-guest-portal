import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  buildSitemapXml,
  citySlugsWithMarketplaceSupply,
  listingPathSlug,
  marketplaceListingPath,
  onRequestGet,
  resolveSitemapTenantSlug,
  SHARED_SITEMAP_PATHS,
  SITEMAP_PATHS,
} from './sitemap.xml';
import { _resetTenantSlugCacheForTests } from './_lib/tenantSlug';
// MKT-010: assert against the SAME helpers the marketplace card calls (src/utils/navigation.ts),
// not a hand-typed literal — that way the sitemap path cannot drift from the card path again.
import { buildHomeUnitPath, getPropertySlug } from '../src/utils/navigation';

describe('sitemap.xml', () => {
  afterEach(() => {
    _resetTenantSlugCacheForTests();
  });

  // TASK-7430 / TASK-7194: white-label hosts must not advertise Atlas SEO city guides in sitemap.xml
  it('TASK-7194: SHARED_SITEMAP_PATHS omits Atlas city landing pages', () => {
    expect(SHARED_SITEMAP_PATHS).not.toContain('/homestays-in-hyderabad');
    expect(SITEMAP_PATHS).toContain('/homestays-in-hyderabad');
  });

  it('includes city landing pages for all city slugs in the full marketplace sitemap', () => {
    // MKT-014 / MKT-017: include the city slugs (bengaluru, gurugram, nashik, guwahati, jalandhar) that the
    // CityLandingPage now serves alongside the original four.
    const cityLandingSlugs = ["goa", "coorg", "hyderabad", "manali", "bengaluru", "gurugram", "nashik", "guwahati", "jalandhar"];
    const expectedPaths = cityLandingSlugs.map((slug) => `/homestays-in-${slug}`);

    expectedPaths.forEach((path) => {
      expect(SITEMAP_PATHS).toContain(path);
    });
  });

  it('builds valid sitemap XML with city landing pages', () => {
    const paths = ["/", "/blog", "/homestays-in-goa", "/homestays-in-hyderabad"];
    const xml = buildSitemapXml("https://example.com", paths);

    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
    expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain('<loc>https://example.com/</loc>');
    expect(xml).toContain('<loc>https://example.com/homestays-in-goa</loc>');
    expect(xml).toContain('<loc>https://example.com/homestays-in-hyderabad</loc>');
    expect(xml).toContain('</urlset>');
  });

  // TASK-7430: never emit /homes/atlas-homes/... for a non-Atlas host
  it('TASK-7430: listingPathSlug rejects atlas-homes fallback on white-label hosts', () => {
    expect(
      listingPathSlug({ id: 42, propertyName: '' }, { allowAtlasHomesFallback: false }),
    ).toBe('home-42');
    expect(
      listingPathSlug({ id: 42, propertyName: 'Atlas Homes' }, { allowAtlasHomesFallback: false }),
    ).toBe('home-42');
    expect(
      listingPathSlug({ id: 42, propertyName: 'Sunrise Villa' }, { allowAtlasHomesFallback: false }),
    ).toBe('sunrise-villa');
  });

  it('TASK-7430: resolveSitemapTenantSlug uses from-domain for custom hosts', async () => {
    const fetchSpy = vi.fn(async () =>
      new Response(JSON.stringify({ tenantSlug: 'sunrise' }), { status: 200 }),
    );

    const result = await resolveSitemapTenantSlug(
      'stay.sunrise.example',
      'https://api.example.com',
      'atlas',
      fetchSpy as unknown as typeof fetch,
    );

    expect(result.tenantSlug).toBe('sunrise');
    expect(result.allowAtlasHomesFallback).toBe(false);
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain('/tenants/from-domain');
  });

  it('TASK-7430: tenant sitemap paths are exactly the N real listing URLs (no atlas-homes)', () => {
    const listings = [
      { id: 180, propertyName: 'Stay by City Focus' },
      { id: 191, propertyName: 'Elsiya loft' },
      { id: 62, propertySlug: 'stay-by-city-focus' },
    ];
    const listingPaths = listings.map((l) => {
      const slug = listingPathSlug(l, { allowAtlasHomesFallback: false });
      return `/homes/${slug}/${l.id}`;
    });

    expect(listingPaths).toHaveLength(3);
    expect(listingPaths).toEqual([
      '/homes/stay-by-city-focus/180',
      '/homes/elsiya-loft/191',
      '/homes/stay-by-city-focus/62',
    ]);
    expect(listingPaths.every((p) => !p.includes('atlas-homes'))).toBe(true);

    const xml = buildSitemapXml('https://staybycf.atlastays.com', listingPaths);
    for (const path of listingPaths) {
      expect(xml).toContain(`<loc>https://staybycf.atlastays.com${path}</loc>`);
    }
    expect(xml).not.toContain('atlas-homes');
  });

  // MKT-006: a homestays-in-<city> URL is offered only when the marketplace has ≥1 matching listing.
  it('MKT-006: citySlugsWithMarketplaceSupply drops cities with zero live listings', () => {
    const listings = [
      { id: 1, tenantSlug: 'atlas', title: 'KPHB 7th Phase 2BHK', city: null },
      { id: 2, tenantSlug: 'sahil-goyal', title: 'Calangute Beach Villa', city: 'Goa' },
    ];
    expect(citySlugsWithMarketplaceSupply(listings)).toEqual(
      expect.arrayContaining(['hyderabad', 'goa']),
    );
    expect(citySlugsWithMarketplaceSupply(listings)).not.toContain('coorg');
    expect(citySlugsWithMarketplaceSupply(listings)).not.toContain('manali');
  });

  it('MKT-006: marketplaceListingPath carries ?tenant= for the cross-tenant listing', () => {
    const path = marketplaceListingPath(
      { id: 191, tenantSlug: 'staybycf', title: 'Elsiya loft' },
      { allowAtlasHomesFallback: true },
    );
    expect(path).toBe('/homes/elsiya-loft/191?tenant=staybycf');
  });

  // MKT-010: when /marketplace/listings returns slug == String(id) (the current bug — 28/28 rows),
  // the sitemap URL must still point at the title slug the marketplace card emits, so the soft-404
  // /homes/<id>/<id> URL stops being handed to Google. Asserted against the card helpers
  // (getPropertySlug + buildHomeUnitPath), NOT a hand-typed literal — the whole point of the
  // import-the-same-helper fix is that these cannot drift apart.
  it('MKT-010: marketplaceListingPath uses the title slug, not the API slug field', () => {
    const row = { id: 676, tenantSlug: 'grove-and-co', title: 'The Estate by Grove & Co.', slug: '676' };
    const path = marketplaceListingPath(row, { allowAtlasHomesFallback: true });
    const expectedCardPath = `${buildHomeUnitPath(getPropertySlug({ property_name: row.title }), row.id)}?tenant=${encodeURIComponent(row.tenantSlug)}`;
    expect(path).toBe(expectedCardPath);
    expect(path).toBe('/homes/the-estate-by-grove-co/676?tenant=grove-and-co');
    expect(path).not.toContain('/homes/676/');
  });

  // MKT-006: the marketplace host previously advertised 0 /homes/ URLs and offered
  // /homestays-in-coorg + /homestays-in-manali with zero supply — this reproduces the RED state
  // before the fix (tenantSlug: null skipped listing enumeration entirely) and asserts the fix.
  it('MKT-006: marketplace host sitemap enumerates cross-tenant listings and drops empty cities', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/marketplace/listings')) {
        return new Response(
          JSON.stringify({
            items: [
              { id: 1, tenantSlug: 'atlas', title: 'KPHB 7th Phase 2BHK', city: null },
              { id: 2, tenantSlug: 'sahil-goyal', title: 'Calangute Beach Villa', city: 'Goa' },
            ],
            total: 2,
          }),
          { status: 200 },
        );
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const res = await onRequestGet({
        request: new Request('https://atlastays.com/sitemap.xml'),
        env: { ATLAS_API_BASE_URL: 'https://api.example.com' },
      });
      const xml = await res.text();

      expect(xml).toContain('<loc>https://atlastays.com/homes/kphb-7th-phase-2bhk/1?tenant=atlas</loc>');
      expect(xml).toContain(
        '<loc>https://atlastays.com/homes/calangute-beach-villa/2?tenant=sahil-goyal</loc>',
      );
      expect(xml).toContain('<loc>https://atlastays.com/homestays-in-hyderabad</loc>');
      expect(xml).toContain('<loc>https://atlastays.com/homestays-in-goa</loc>');
      expect(xml).not.toContain('/homestays-in-coorg');
      expect(xml).not.toContain('/homestays-in-manali');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  // MKT-040: the /destinations hub (MKT-034) is Atlas marketplace content, so the Atlas sitemaps list it and a white-label tenant
  // sitemap never does (the page itself sends a white-label domain home).
  it('MKT-040: the full Atlas sitemap lists /destinations and every city guide; the shared (tenant) paths list neither', () => {
    expect(SITEMAP_PATHS).toContain('/destinations');
    expect(SHARED_SITEMAP_PATHS).not.toContain('/destinations');
    for (const slug of ['goa', 'coorg', 'hyderabad', 'manali', 'bengaluru', 'gurugram', 'nashik', 'guwahati', 'jalandhar']) {
      expect(SITEMAP_PATHS).toContain(`/homestays-in-${slug}`);
    }
    // /explore is an alias of /destinations; one canonical URL per page.
    expect(SITEMAP_PATHS).not.toContain('/explore');
    expect(buildSitemapXml('https://atlastays.com', SITEMAP_PATHS)).toContain('<loc>https://atlastays.com/destinations</loc>');
  });

  it('MKT-040: the marketplace host sitemap lists /destinations, with supply known and with the supply lookup failing', async () => {
    const listingsOk = vi.fn(async (url: string) =>
      String(url).includes('/marketplace/listings')
        ? new Response(
            JSON.stringify({
              items: [{ id: 2, tenantSlug: 'sahil-goyal', title: 'Calangute Beach Villa', city: 'Goa' }],
              total: 1,
            }),
            { status: 200 },
          )
        : new Response('not found', { status: 404 }),
    );
    vi.stubGlobal('fetch', listingsOk);
    try {
      const res = await onRequestGet({
        request: new Request('https://atlastays.com/sitemap.xml'),
        env: { ATLAS_API_BASE_URL: 'https://api.example.com' },
      });
      const xml = await res.text();
      expect(xml).toContain('<loc>https://atlastays.com/destinations</loc>');
      expect(xml).toContain('<loc>https://atlastays.com/homestays-in-goa</loc>');
    } finally {
      vi.unstubAllGlobals();
    }

    // Supply unknown (the listings call throws): no city guide is advertised (unchanged), but the hub does not depend on supply.
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network down'); }));
    try {
      const res = await onRequestGet({
        request: new Request('https://atlastays.com/sitemap.xml'),
        env: { ATLAS_API_BASE_URL: 'https://api.example.com' },
      });
      const xml = await res.text();
      expect(xml).toContain('<loc>https://atlastays.com/destinations</loc>');
      expect(xml).not.toContain('/homestays-in-');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('MKT-040: a white-label tenant host sitemap does not list /destinations', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) =>
      String(url).includes('/tenants/from-domain')
        ? new Response(JSON.stringify({ tenantSlug: 'sunrise' }), { status: 200 })
        : new Response('[]', { status: 200 }),
    ));
    try {
      const res = await onRequestGet({
        request: new Request('https://stay.sunrise.example/sitemap.xml'),
        env: { ATLAS_API_BASE_URL: 'https://api.example.com' },
      });
      const xml = await res.text();
      expect(xml).not.toContain('/destinations');
      expect(xml).not.toContain('/homestays-in-');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('escapes XML special characters in sitemap <loc> entries (SEC-009)', () => {
    const xml = buildSitemapXml('https://atlastays.com', [
      '/homes/villa/1?tenant=a&ref=b',
      '/homes/evil</loc></url><url><loc>https://evil.example',
    ]);
    expect(xml).toContain('<loc>https://atlastays.com/homes/villa/1?tenant=a&amp;ref=b</loc>');
    expect(xml).not.toContain('</loc></url><url><loc>https://evil.example');
    expect(xml).toContain('&lt;/loc&gt;&lt;/url&gt;');
  });

  it('PERF-009: fetches /listings/public and gift-certificates config in parallel', async () => {
    const started: string[] = [];
    let releaseListings!: () => void;
    let releaseGiftCerts!: () => void;

    const listingsReady = new Promise<void>((resolve) => {
      releaseListings = resolve;
    });
    const giftCertsReady = new Promise<void>((resolve) => {
      releaseGiftCerts = resolve;
    });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.includes('/tenants/from-domain')) {
        return new Response(JSON.stringify({ slug: 'coastalvilla', tenantSlug: 'coastalvilla' }), { status: 200 });
      }
      if (url.includes('/listings/public')) {
        started.push('listings');
        await listingsReady;
        return new Response(JSON.stringify([{ id: 42, propertyName: 'Coastal Villa', status: 'Active', isPublished: true }]), { status: 200 });
      }
      if (url.includes('/api/public/gift-certificates/config')) {
        started.push('gift-certs');
        await giftCertsReady;
        return new Response(JSON.stringify({ onlinePurchaseEnabled: true }), { status: 200 });
      }
      return new Response(null, { status: 404 });
    });

    try {
      const pending = onRequestGet({
        request: new Request('https://coastalvilla.atlastays.com/sitemap.xml'),
        env: { ATLAS_API_BASE_URL: 'https://api.test', ATLAS_TENANT_KEY: 'coastalvilla' },
      });

      // Wait for tenant lookup to settle and both upstream fetches to be dispatched concurrently.
      await vi.waitFor(() => {
        expect(started).toContain('listings');
        expect(started).toContain('gift-certs');
      });

      releaseListings();
      releaseGiftCerts();
      const response = await pending;
      const xml = await response.text();
      expect(xml).toContain('/homes/coastal-villa/42');
      expect(xml).toContain('/gift-certificates');
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it('GUEST-203: stale static public/sitemap.xml is absent so Cloudflare Pages Function always serves live sitemaps', () => {
    const publicSitemap = resolve(dirname(fileURLToPath(import.meta.url)), '../public/sitemap.xml');
    expect(existsSync(publicSitemap)).toBe(false);
  });

  it('GUEST-203: Worker-proxied atlastays.com emits https://atlastays.com/... URLs and never *.pages.dev', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/marketplace/listings')) {
        return new Response(
          JSON.stringify({
            items: [{ id: 12, tenantSlug: 'palm', title: 'Palm Beach Villa', city: 'Goa' }],
            total: 1,
          }),
          { status: 200 },
        );
      }
      return new Response('not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const res = await onRequestGet({
        request: new Request('https://atlas-guest-portal.pages.dev/sitemap.xml', {
          headers: {
            'x-forwarded-host': 'atlastays.com',
            'x-atlas-worker-proxy': 'worker-secret-203',
          },
        }),
        env: {
          ATLAS_API_BASE_URL: 'https://api.example.com',
          ATLAS_WORKER_PROXY_SECRET: 'worker-secret-203',
        },
      });
      const xml = await res.text();

      expect(xml).toContain('<loc>https://atlastays.com/</loc>');
      expect(xml).toContain('<loc>https://atlastays.com/destinations</loc>');
      expect(xml).toContain('<loc>https://atlastays.com/homes/palm-beach-villa/12?tenant=palm</loc>');
      expect(xml).not.toContain('pages.dev');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('GUEST-203: Worker-proxied custom domains and subdomains emit https://<host>/... and never *.pages.dev', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (String(url).includes('/tenants/from-domain')) {
        return new Response(JSON.stringify({ tenantSlug: 'sunrise' }), { status: 200 });
      }
      if (String(url).includes('/listings/public')) {
        return new Response(
          JSON.stringify([{ id: 77, propertyName: 'Sunrise Retreat', isPublished: true, isActive: true }]),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ onlinePurchaseEnabled: false }), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    try {
      const customRes = await onRequestGet({
        request: new Request('https://atlas-guest-portal.pages.dev/sitemap.xml', {
          headers: {
            'x-forwarded-host': 'stay.sunrise.example:443, cf-edge.internal',
            'x-atlas-worker-proxy': 'worker-secret-203',
          },
        }),
        env: {
          ATLAS_API_BASE_URL: 'https://api.example.com',
          ATLAS_WORKER_PROXY_SECRET: 'worker-secret-203',
        },
      });
      const customXml = await customRes.text();

      expect(customXml).toContain('<loc>https://stay.sunrise.example/</loc>');
      expect(customXml).toContain('<loc>https://stay.sunrise.example/homes/sunrise-retreat/77</loc>');
      expect(customXml).not.toContain('pages.dev');
      expect(customXml).not.toContain(':443');

      const subRes = await onRequestGet({
        request: new Request('https://atlas-guest-portal.pages.dev/sitemap.xml', {
          headers: {
            'x-forwarded-host': 'sunrise.atlastays.com',
            'x-atlas-worker-proxy': 'worker-secret-203',
          },
        }),
        env: {
          ATLAS_API_BASE_URL: 'https://api.example.com',
          ATLAS_WORKER_PROXY_SECRET: 'worker-secret-203',
        },
      });
      const subXml = await subRes.text();
      expect(subXml).toContain('<loc>https://sunrise.atlastays.com/</loc>');
      expect(subXml).not.toContain('pages.dev');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('GUEST-203: blocks untrusted and injected X-Forwarded-Host headers', async () => {
    const untrustedRes = await onRequestGet({
      request: new Request('https://atlas-guest-portal.pages.dev/sitemap.xml', {
        headers: {
          'x-forwarded-host': 'evil.example',
          'x-atlas-worker-proxy': 'wrong-secret',
        },
      }),
      env: {
        ATLAS_WORKER_PROXY_SECRET: 'worker-secret-203',
      },
    });
    const untrustedXml = await untrustedRes.text();
    expect(untrustedXml).not.toContain('evil.example');

    for (const badHost of ['evil.example/injected', 'evil.example@atlastays.com', 'evil.example<script>', 'bad host.com']) {
      const injectedRes = await onRequestGet({
        request: new Request('https://atlas-guest-portal.pages.dev/sitemap.xml', {
          headers: {
            'x-forwarded-host': badHost,
            'x-atlas-worker-proxy': 'worker-secret-203',
          },
        }),
        env: {
          ATLAS_WORKER_PROXY_SECRET: 'worker-secret-203',
        },
      });
      const injectedXml = await injectedRes.text();
      expect(injectedXml, `must reject injected host "${badHost}"`).not.toContain('evil.example');
      expect(injectedXml, `must reject injected host "${badHost}"`).not.toContain('bad host');
    }
  });
});
