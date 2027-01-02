import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildShortLinkOgHtml,
  isSafeShortLinkTargetUrl,
  isSocialUnfurlerUserAgent,
} from "../functions/_lib/shortLinkEdge";
import { onRequestGet, onRequestHead } from "../functions/b/[code]";

describe("shortLinkEdge pure helpers", () => {
  describe("isSocialUnfurlerUserAgent", () => {
    it.each([
      "WhatsApp/2.24.14.79 A",
      "WhatsApp/2.23.20.0 i",
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      "Facebot/1.0",
      "TelegramBot (like TwitterBot)",
      "Twitterbot/1.0",
      "LinkedInBot/1.0 (compatible; Mozilla/5.0)",
      "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
      "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15 (Applebot/0.1)",
      "Mozilla/5.0 (compatible; Embedly/0.2; +http://support.embed.ly/)",
      "Mozilla/5.0 (Windows NT 6.1; WOW64) SkypeUriPreview Preview/0.5",
    ])("detects social unfurler UA: %s", (ua) => {
      expect(isSocialUnfurlerUserAgent(ua)).toBe(true);
    });

    it.each([
      null,
      undefined,
      "",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0",
    ])("returns false for human browser or empty UA: %s", (ua) => {
      expect(isSocialUnfurlerUserAgent(ua)).toBe(false);
    });
  });

  describe("isSafeShortLinkTargetUrl", () => {
    it("allows first-party hosts, *.atlastays.com subdomains, matching requestPublicHost (www-normalized), and loopback http", () => {
      expect(isSafeShortLinkTargetUrl("https://atlastays.com/homes/villa/12?src=ai_receptionist", "atlastays.com")).toBe(true);
      expect(isSafeShortLinkTargetUrl("https://starguesthouse.atlastays.com/homes/suite/5", "atlastays.com")).toBe(true);
      expect(isSafeShortLinkTargetUrl("https://atlashomestays.com/homes/room/1", "atlastays.com")).toBe(true);
      expect(isSafeShortLinkTargetUrl("https://www.atlashomestays.com/homes/room/1", "atlastays.com")).toBe(true);
      expect(isSafeShortLinkTargetUrl("https://stay.myvilla.in/homes/cottage/3", "stay.myvilla.in")).toBe(true);
      expect(isSafeShortLinkTargetUrl("https://myvilla.in/homes/cottage/3", "www.myvilla.in")).toBe(true);
      expect(isSafeShortLinkTargetUrl("https://www.myvilla.in/homes/cottage/3", "myvilla.in")).toBe(true);
      expect(isSafeShortLinkTargetUrl("http://localhost:5174/homes/suite/1", "localhost:5174")).toBe(true);
      expect(isSafeShortLinkTargetUrl("http://127.0.0.1:5174/homes/suite/1", "127.0.0.1:5174")).toBe(true);
    });

    it.each([
      ["external origin", "https://evil.com/phish", "atlastays.com"],
      ["javascript scheme", "javascript:alert(1)", "atlastays.com"],
      ["data scheme", "data:text/html,<script>alert(1)</script>", "atlastays.com"],
      ["userinfo spoof with @", "https://atlastays.com@evil.com/homes/1", "atlastays.com"],
      ["userinfo credentials", "https://user:pass@atlastays.com/homes/1", "atlastays.com"],
      ["empty userinfo @", "https://@atlastays.com/homes/1", "atlastays.com"],
      ["suffix confusion", "https://atlastays.com.evil.com/homes/1", "atlastays.com"],
      ["http on non-localhost", "http://atlastays.com/homes/1", "atlastays.com"],
      ["http on custom domain", "http://myvilla.in/homes/1", "myvilla.in"],
      ["localhost target from prod host", "http://localhost:5174/homes/1", "atlastays.com"],
      ["protocol-relative URL", "//evil.com/homes/1", "atlastays.com"],
      ["backslash authority bypass", "https://evil.com\\@atlastays.com/homes/1", "atlastays.com"],
      ["control characters", "https://atlastays.com/homes/1\r\nSet-Cookie: a=1", "atlastays.com"],
      ["subdomain of custom host without match", "https://sub.myvilla.in/homes/1", "myvilla.in"],
      ["empty string", "", "atlastays.com"],
    ])("rejects unsafe target (%s)", (_label, targetUrl, publicHost) => {
      expect(isSafeShortLinkTargetUrl(targetUrl, publicHost)).toBe(false);
    });
  });

  describe("buildShortLinkOgHtml", () => {
    it("escapes HTML special chars and scripts across OG tags, refresh meta, and fallback anchor", () => {
      const html = buildShortLinkOgHtml({
        codeUrl: "https://starguesthouse.atlastays.com/b/abc123",
        targetUrl: 'https://starguesthouse.atlastays.com/homes/villa/12?note="><script>alert(1)</script>&guests=2',
        og: {
          title: 'Lake View "Suite" <script>alert(1)</script>',
          description: 'Save & book "direct" <img src=x onerror=alert(2)>',
          image: "https://cdn.example.com/photos/villa.jpg",
          siteName: 'Star & "Co" <Guesthouse>',
        },
      });

      expect(html).not.toContain("<script>");
      expect(html).not.toContain("<img ");
      expect(html).toContain('content="noindex, nofollow"');
      expect(html).toContain('name="twitter:card" content="summary_large_image"');
      expect(html).toContain('property="og:title" content="Lake View &quot;Suite&quot; &lt;script&gt;alert(1)&lt;/script&gt;"');
      expect(html).toContain(
        'property="og:description" content="Save &amp; book &quot;direct&quot; &lt;img src=x onerror=alert(2)&gt;"',
      );
      expect(html).toContain('property="og:image" content="https://cdn.example.com/photos/villa.jpg"');
      expect(html).toContain('property="og:url" content="https://starguesthouse.atlastays.com/b/abc123"');
      expect(html).toContain('property="og:site_name" content="Star &amp; &quot;Co&quot; &lt;Guesthouse&gt;"');
      expect(html).toContain('<meta http-equiv="refresh" content="0;url=https://starguesthouse.atlastays.com/homes/villa/12?');
      expect(html).toContain('<a href="https://starguesthouse.atlastays.com/homes/villa/12?');
    });

    it("neutralizes unsafe javascript: targetUrl and og.image even if called directly", () => {
      const html = buildShortLinkOgHtml({
        codeUrl: "https://atlastays.com/b/test1",
        targetUrl: "javascript:alert(1)",
        og: {
          title: "Preview",
          image: "javascript:alert(2)",
        },
      });

      expect(html).not.toContain("javascript:");
      expect(html).not.toContain('property="og:image"');
      expect(html).toContain('<meta http-equiv="refresh" content="0;url=/" />');
      expect(html).toContain('<a href="/">Preview</a>');
    });
  });
});

describe("functions/b/[code] Cloudflare Pages Function", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("returns 302 with private no-store and noindex for human browser UAs and forwards edge headers", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          targetUrl: "https://starguesthouse.atlastays.com/homes/lake-villa/42?src=ai_receptionist",
          og: {
            title: "Lake Villa",
            description: "Direct booking",
            image: "https://cdn.example.com/villa.jpg",
            siteName: "Star Guesthouse",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const request = new Request("https://atlas-guest-portal.pages.dev/b/x9K2mP", {
      headers: {
        "user-agent":
          "Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1",
        "cf-connecting-ip": "203.0.113.42",
        "x-forwarded-host": "starguesthouse.atlastays.com",
        "x-atlas-worker-proxy": "worker-secret-123",
      },
    });

    const res = await onRequestGet({
      request,
      params: { code: "x9K2mP" },
      env: {
        ATLAS_API_BASE_URL: "https://api.atlaspms.in/",
        ATLAS_WORKER_PROXY_SECRET: "worker-secret-123",
      },
    });

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(
      "https://starguesthouse.atlastays.com/homes/lake-villa/42?src=ai_receptionist",
    );
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).toBe("https://api.atlaspms.in/api/public/b/x9K2mP");
    const forwardedHeaders = init.headers as Record<string, string>;
    expect(forwardedHeaders["X-Atlas-Public-Host"]).toBe("starguesthouse.atlastays.com");
    expect(forwardedHeaders["X-Atlas-Request-Method"]).toBe("GET");
    expect(forwardedHeaders["X-Atlas-Client-UA"]).toContain("Safari/604.1");
    expect(forwardedHeaders["X-Atlas-Client-IP"]).toBe("203.0.113.42");
  });

  it("returns 200 text/html OG preview card with public cache and escaped markup for WhatsApp/Meta unfurlers", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          targetUrl: "https://starguesthouse.atlastays.com/homes/lake-villa/42?src=ai_receptionist",
          og: {
            title: 'Lake Villa "2BHK" <script>alert(1)</script>',
            description: "Book directly for instant confirmation.",
            imageUrl: "https://cdn.example.com/villa.jpg",
            siteName: "Star Guesthouse",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const request = new Request("https://atlas-guest-portal.pages.dev/b/x9K2mP", {
      headers: {
        "user-agent": "WhatsApp/2.24.14.79 A",
        "x-forwarded-host": "starguesthouse.atlastays.com",
        "x-atlas-worker-proxy": "worker-secret-123",
      },
    });

    const res = await onRequestGet({
      request,
      params: { code: "x9K2mP" },
      env: {
        ATLAS_API_BASE_URL: "https://api.atlaspms.in",
        ATLAS_WORKER_PROXY_SECRET: "worker-secret-123",
      },
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");

    const html = await res.text();
    expect(html).not.toContain("<script>");
    expect(html).toContain('property="og:title" content="Lake Villa &quot;2BHK&quot; &lt;script&gt;alert(1)&lt;/script&gt;"');
    expect(html).toContain('property="og:url" content="https://starguesthouse.atlastays.com/b/x9K2mP"');
    expect(html).toContain('property="og:image" content="https://cdn.example.com/villa.jpg"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
    expect(html).toContain('name="robots" content="noindex, nofollow"');
  });

  it.each([
    "https://evil.com/steal",
    "javascript:alert(1)",
    "https://atlastays.com@evil.com/steal",
  ])("fails closed with 302 redirect to / when API returns malicious targetUrl: %s", async (maliciousUrl) => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ targetUrl: maliciousUrl }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      ),
    );

    const res = await onRequestGet({
      request: new Request("https://atlastays.com/b/bad1", {
        headers: { "user-agent": "Mozilla/5.0 Chrome/124.0" },
      }),
      params: { code: "bad1" },
      env: { ATLAS_API_BASE_URL: "https://api.atlaspms.in" },
    });

    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe("/");
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(res.headers.get("x-robots-tag")).toBe("noindex, nofollow");
  });

  it("gracefully redirects to / on upstream 404 or network failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "not_found" }), { status: 404 })),
    );

    const notFoundRes = await onRequestGet({
      request: new Request("https://atlastays.com/b/missing"),
      params: { code: "missing" },
      env: { ATLAS_API_BASE_URL: "https://api.atlaspms.in" },
    });

    expect(notFoundRes.status).toBe(302);
    expect(notFoundRes.headers.get("location")).toBe("/");
    expect(notFoundRes.headers.get("cache-control")).toBe("private, no-store");
    expect(notFoundRes.headers.get("x-robots-tag")).toBe("noindex, nofollow");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network error");
      }),
    );

    const errorRes = await onRequestGet({
      request: new Request("https://atlastays.com/b/boom"),
      params: { code: "boom" },
      env: { ATLAS_API_BASE_URL: "https://api.atlaspms.in" },
    });

    expect(errorRes.status).toBe(302);
    expect(errorRes.headers.get("location")).toBe("/");
  });

  it("handles HEAD requests cleanly with an empty body and forwards X-Atlas-Request-Method=HEAD", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          targetUrl: "https://atlastays.com/homes/villa/10",
          og: { title: "Villa 10" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await onRequestHead({
      request: new Request("https://atlastays.com/b/head1", {
        method: "HEAD",
        headers: { "user-agent": "facebookexternalhit/1.1" },
      }),
      params: { code: "head1" },
      env: { ATLAS_API_BASE_URL: "https://api.atlaspms.in" },
    });

    expect(res.status).toBe(200);
    expect(await res.text()).toBe("");
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect((init.headers as Record<string, string>)["X-Atlas-Request-Method"]).toBe("HEAD");
  });
});

describe("public/sw.js /b/ bypass guard", () => {
  it("skips /b/ before navigation interception and bumps CACHE_VERSION beyond v2", () => {
    const swSource = readFileSync(resolve(__dirname, "../public/sw.js"), "utf8");
    const bypassIdx = swSource.indexOf("url.pathname.startsWith('/b/')");
    const navigateIdx = swSource.indexOf("req.mode === 'navigate'");

    expect(bypassIdx).toBeGreaterThan(-1);
    expect(navigateIdx).toBeGreaterThan(bypassIdx);
    expect(swSource).toMatch(/const CACHE_VERSION = 'v3';/);
  });
});
