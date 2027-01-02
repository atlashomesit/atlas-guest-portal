import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { onRequest } from "../functions/_middleware";
import { clearMarketplaceListingsCache } from "../functions/_lib/marketplaceSiteMeta";

class FakeHTMLRewriter {
  private handlers: Array<{ selector: string; handlers: { element(el: unknown): void } }> = [];

  on(selector: string, handlers: { element(el: unknown): void }) {
    this.handlers.push({ selector, handlers });
    return this;
  }

  transform(response: Response) {
    const appliedAttrs: Record<string, string> = {};
    const innerContents: Record<string, string> = {};
    const appended: Record<string, string[]> = {};
    const afterContent: Record<string, string[]> = {};

    for (const { selector, handlers } of this.handlers) {
      const el = {
        setAttribute: (name: string, value: string) => {
          appliedAttrs[`${selector}::${name}`] = value;
        },
        setInnerContent: (content: string) => {
          innerContents[selector] = content;
        },
        append: (content: string) => {
          appended[selector] = appended[selector] || [];
          appended[selector].push(content);
        },
        after: (content: string) => {
          afterContent[selector] = afterContent[selector] || [];
          afterContent[selector].push(content);
        },
      };
      handlers.element(el);
    }

    return new Response(
      JSON.stringify({ appliedAttrs, innerContents, appended, afterContent }),
      {
        status: response.status,
        headers: { "content-type": "application/json", "x-fake-rewritten": "true" },
      },
    );
  }
}

function makeHtmlResponse(): Response {
  return new Response(
    "<!doctype html><html><head><title>Atlastays</title><link rel='canonical' href='' /></head><body></body></html>",
    {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8" },
    },
  );
}

describe("marketplaceSiteMetaMiddleware (MKT-013)", () => {
  beforeEach(() => {
    vi.stubGlobal("HTMLRewriter", FakeHTMLRewriter);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("rewrites head tags on marketplace host for homepage /", async () => {
    const request = new Request("https://atlastays.com/", {
      headers: { Accept: "text/html" },
    });
    const env = {
      ATLAS_API_BASE_URL: "https://api.test.in",
    };

    const res = await onRequest({
      request,
      env,
      next: async () => makeHtmlResponse(),
    });

    expect(res.headers.get("x-fake-rewritten")).toBe("true");
    const body = (await res.json()) as {
      appliedAttrs: Record<string, string>;
      innerContents: Record<string, string>;
    };

    expect(body.innerContents["title"]).toBe("Atlastays — Book Homestays Directly with Hosts");
    expect(body.innerContents["title"]).not.toMatch(/verified/i);
    expect(body.appliedAttrs['link[rel="canonical"]::href']).toBe("https://atlastays.com/");
    expect(body.appliedAttrs['meta[property="og:url"]::content']).toBe("https://atlastays.com/");
    expect(body.appliedAttrs['meta[property="og:image"]::content']).toBe("https://atlastays.com/icons/logo512.png");
  });

  it("rewrites head tags on marketplace host for city landing /homestays-in-bengaluru", async () => {
    const request = new Request("https://atlastays.com/homestays-in-bengaluru", {
      headers: { Accept: "text/html" },
    });
    const env = {
      ATLAS_API_BASE_URL: "https://api.test.in",
    };

    const res = await onRequest({
      request,
      env,
      next: async () => makeHtmlResponse(),
    });

    expect(res.headers.get("x-fake-rewritten")).toBe("true");
    const body = (await res.json()) as {
      appliedAttrs: Record<string, string>;
      innerContents: Record<string, string>;
    };

    expect(body.innerContents["title"]).toContain("Bengaluru");
    expect(body.appliedAttrs['link[rel="canonical"]::href']).toBe("https://atlastays.com/homestays-in-bengaluru");
    expect(body.appliedAttrs['meta[property="og:url"]::content']).toBe("https://atlastays.com/homestays-in-bengaluru");
    expect(body.appliedAttrs['meta[property="og:image"]::content']).toBe("https://atlastays.com/icons/logo512.png");
  });

  it("rewrites head tags and injects LodgingBusiness JSON-LD on marketplace host for /homes/*", async () => {
    const mockListings = [
      {
        id: 676,
        title: "The Estate by Grove & Co.",
        city: "Hyderabad",
        coverPhotoUrl: "https://imagedelivery.net/abc/hero.jpg",
        tenantSlug: "grove-and-co",
        pricePerNight: 15000,
      },
    ];

    const globalFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ items: mockListings }),
    });
    vi.stubGlobal("fetch", globalFetch);

    const request = new Request(
      "https://atlastays.com/homes/the-estate-by-grove-co/676?tenant=grove-and-co",
      { headers: { Accept: "text/html" } },
    );
    const env = {
      ATLAS_API_BASE_URL: "https://api.test.in",
    };

    const res = await onRequest({
      request,
      env,
      next: async () => makeHtmlResponse(),
    });

    expect(res.headers.get("x-fake-rewritten")).toBe("true");
    const body = (await res.json()) as {
      appliedAttrs: Record<string, string>;
      innerContents: Record<string, string>;
      appended: Record<string, string[]>;
    };

    expect(body.innerContents["title"]).toContain("The Estate by Grove & Co.");
    expect(body.appliedAttrs['link[rel="canonical"]::href']).toBe(
      "https://atlastays.com/homes/the-estate-by-grove-co/676?tenant=grove-and-co",
    );
    expect(body.appliedAttrs['meta[property="og:image"]::content']).toBe("https://imagedelivery.net/abc/hero.jpg");

    // Check JSON-LD injection
    const headAppended = body.appended["head"] || [];
    expect(
      headAppended.some(
        (s) =>
          s.includes("LodgingBusiness") &&
          (s.includes("The Estate by Grove & Co.") || s.includes("The Estate by Grove \\u0026 Co.")),
      ),
    ).toBe(true);
  });

  it("TASK-1040071: a home ranked 101+ gets its own title, not 'Home not found' (115 listings over 2 pages)", async () => {
    clearMarketplaceListingsCache();
    const all = Array.from({ length: 115 }, (_, i) => ({
      id: 500 + i,
      title: `Rank ${i + 1} Villa`,
      city: "Goa",
      tenantSlug: "t1",
      pricePerNight: 4000,
    }));
    const globalFetch = vi.fn(async (url: string) => {
      const u = new URL(String(url));
      const page = Number(u.searchParams.get("page"));
      const pageSize = Number(u.searchParams.get("pageSize"));
      const effective = pageSize <= 0 || pageSize > 100 ? 20 : pageSize;
      return new Response(
        JSON.stringify({ items: all.slice((page - 1) * effective, page * effective), total: all.length }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    });
    vi.stubGlobal("fetch", globalFetch);

    const request = new Request("https://atlastays.com/homes/rank-115-villa/614?tenant=t1", {
      headers: { Accept: "text/html" },
    });
    const res = await onRequest({
      request,
      env: { ATLAS_API_BASE_URL: "https://api.test.in" },
      next: async () => makeHtmlResponse(),
    });
    const body = (await res.json()) as { innerContents: Record<string, string> };
    expect(body.innerContents["title"]).toContain("Rank 115 Villa");
    expect(body.innerContents["title"]).not.toMatch(/not found/i);
    clearMarketplaceListingsCache();
  });

  it("fails open if HTMLRewriter throws", async () => {
    class ThrowingHTMLRewriter {
      on() {
        return this;
      }
      transform(): Response {
        throw new Error("simulated failure");
      }
    }
    vi.stubGlobal("HTMLRewriter", ThrowingHTMLRewriter);

    const request = new Request("https://atlastays.com/homestays-in-goa", {
      headers: { Accept: "text/html" },
    });
    const env = {
      ATLAS_API_BASE_URL: "https://api.test.in",
    };

    const res = await onRequest({
      request,
      env,
      next: async () => makeHtmlResponse(),
    });

    // Should return original framed response, not throw a 500
    expect(res.status).toBe(200);
    expect(res.headers.get("x-fake-rewritten")).toBeNull();
  });

  it("bypasses /b/{code} short links without invoking HTMLRewriter for both 302 redirects and OG HTML", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    const redirectRes = await onRequest({
      request: new Request("https://atlastays.com/b/x9K2mP", {
        headers: { Accept: "text/html" },
      }),
      env: { ATLAS_API_BASE_URL: "https://api.test.in" },
      next: async () =>
        new Response(null, {
          status: 302,
          headers: {
            Location: "https://atlastays.com/homes/villa/12",
            "Cache-Control": "private, no-store",
            "X-Robots-Tag": "noindex, nofollow",
          },
        }),
    });

    expect(redirectRes.status).toBe(302);
    expect(redirectRes.headers.get("location")).toBe("https://atlastays.com/homes/villa/12");
    expect(redirectRes.headers.get("cache-control")).toBe("private, no-store");
    expect(redirectRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");
    expect(redirectRes.headers.get("x-fake-rewritten")).toBeNull();

    const ogHtml =
      '<!doctype html><html><head><title>Villa Preview</title><meta property="og:title" content="Villa Preview" /></head><body></body></html>';
    const ogRes = await onRequest({
      request: new Request("https://starguesthouse.atlastays.com/b/x9K2mP", {
        headers: { Accept: "text/html", "User-Agent": "WhatsApp/2.24.14.79 A" },
      }),
      env: { ATLAS_API_BASE_URL: "https://api.test.in" },
      next: async () =>
        new Response(ogHtml, {
          status: 200,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "public, max-age=300",
            "X-Robots-Tag": "noindex, nofollow",
          },
        }),
    });

    expect(ogRes.status).toBe(200);
    expect(ogRes.headers.get("x-fake-rewritten")).toBeNull();
    expect(ogRes.headers.get("cache-control")).toBe("public, max-age=300");
    expect(await ogRes.text()).toBe(ogHtml);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
