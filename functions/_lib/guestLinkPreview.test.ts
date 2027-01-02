import { afterEach, describe, expect, it } from "vitest";
import { GUEST_LINK_DESCRIPTION, GUEST_LINK_TITLE, isGuestLinkPath } from "./guestLinkPreview";
import { onRequest } from "../_middleware";

class FakeHtmlRewriter {
  private readonly handlers: Array<{ selector: string; handler: { element(el: unknown): void } }> = [];

  on(selector: string, handler: { element(el: unknown): void }) {
    this.handlers.push({ selector, handler });
    return this;
  }

  transform(response: Response): Response {
    const applied: Record<string, string> = {};
    const removed: string[] = [];
    for (const { selector, handler } of this.handlers) {
      handler.element({
        setAttribute(name: string, value: string) {
          applied[`${selector}@${name}`] = value;
        },
        setInnerContent(content: string) {
          applied[selector] = content;
        },
        remove() {
          removed.push(selector);
        },
      });
    }
    return new Response(JSON.stringify({ applied, removed }), {
      status: response.status,
      headers: response.headers,
    });
  }
}

describe("guest link preview", () => {
  const originalRewriter = (globalThis as Record<string, unknown>).HTMLRewriter;

  afterEach(() => {
    if (originalRewriter === undefined) {
      delete (globalThis as Record<string, unknown>).HTMLRewriter;
    } else {
      (globalThis as Record<string, unknown>).HTMLRewriter = originalRewriter;
    }
  });

  it.each([
    "/booking/228637",
    "/booking/1/deposit",
    "/check-in/AT-1",
    "/pre-arrival",
    "/your-booking",
    "/your-booking/abc",
    "/find-booking",
    "/stay-extension",
    "/stay-extension/123",
    "/pay/abc",
    "/trip-summary/share-tok-123",
    "/guide/external-host/42",
  ])(
    "%s is a guest link",
    (path) => expect(isGuestLinkPath(path)).toBe(true),
  );

  it.each(["/", "/homes/12", "/homestays-in-goa", "/booking"])("%s is not", (path) =>
    expect(isGuestLinkPath(path)).toBe(false),
  );

  it("names no marketplace and no Atlas", () => {
    expect(`${GUEST_LINK_TITLE} ${GUEST_LINK_DESCRIPTION}`).not.toMatch(/atlas|direct|book with|browse/i);
  });

  it("middleware rewrites apple-mobile-web-app-title and strips og:site_name/og:image on guest stay & lookup routes", async () => {
    (globalThis as Record<string, unknown>).HTMLRewriter = FakeHtmlRewriter;
    for (const path of [
      "/booking/228637?t=tok",
      "/trip-summary/share-tok-123",
      "/your-booking",
      "/find-booking",
      "/stay-extension/228637?t=tok",
    ]) {
      const res = await onRequest({
        request: new Request(`https://atlastays.com${path}`),
        env: {},
        next: async () =>
          new Response("<html><head><title>Atlastays</title></head></html>", {
            status: 200,
            headers: { "content-type": "text/html; charset=utf-8" },
          }),
      });
      const body = (await res.json()) as { applied: Record<string, string>; removed: string[] };
      expect(body.applied["title"]).toBe(GUEST_LINK_TITLE);
      expect(body.applied['meta[name="apple-mobile-web-app-title"]@content']).toBe(GUEST_LINK_TITLE);
      expect(body.removed).toContain('meta[property="og:site_name"]');
      expect(body.removed).toContain('meta[property="og:image"]');
      expect(body.removed).toContain('meta[name="twitter:image"]');
    }
  });
});
