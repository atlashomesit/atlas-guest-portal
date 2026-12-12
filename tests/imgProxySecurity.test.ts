import { onRequest } from "../functions/img";

const ALLOWED_URL = "https://atlashomestorage.blob.core.windows.net/photos/room-1.jpg";

describe("/img proxy security (SEC-002)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("rejects image/svg+xml responses from upstream to prevent same-origin SVG XSS", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>", {
          status: 200,
          headers: { "Content-Type": "image/svg+xml; charset=utf-8" },
        }),
      ),
    );

    const res = await onRequest({
      request: new Request(`https://atlastays.com/img?u=${encodeURIComponent(ALLOWED_URL)}&w=800`),
    });

    expect(res.status).toBe(502);
    expect(await res.text()).toMatch(/safe raster image/i);
  });

  it("attaches nosniff and sandbox CSP headers on valid raster image responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(new Uint8Array([0xff, 0xd8, 0xff]), {
          status: 200,
          headers: { "Content-Type": "image/jpeg" },
        }),
      ),
    );

    const res = await onRequest({
      request: new Request(`https://atlastays.com/img?u=${encodeURIComponent(ALLOWED_URL)}&w=800`),
    });

    expect(res.status).toBe(200);
    expect(res.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(res.headers.get("Content-Security-Policy")).toBe("default-src 'none'; sandbox");
  });
});
