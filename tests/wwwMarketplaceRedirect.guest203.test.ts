/** GUEST-203: www.atlastays.com 301s to the apex, directly and through the router Worker; the CSP lets Google Analytics load. */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequest } from "../functions/_middleware";
import worker from "../workers/tenant-subdomain-router/src/index";

const next = vi.fn(async () => new Response("ok", { headers: { "content-type": "text/plain" } }));
const call = (url: string, headers: Record<string, string> = {}) =>
  onRequest({ request: new Request(url, { headers }), env: {}, next });

afterEach(() => {
  vi.unstubAllGlobals();
  next.mockClear();
});

describe("GUEST-203: www.atlastays.com", () => {
  const path = "/homes/a/3?tenant=atlas";

  it("301s a direct request to the same path", async () => {
    const res = await call(`https://www.atlastays.com${path}`);
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`https://atlastays.com${path}`);
  });

  it("301s a request arriving through the router Worker on the Pages origin", async () => {
    const res = await call(`https://atlas-guest-portal.pages.dev${path}`, { "x-forwarded-host": "www.atlastays.com" });
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`https://atlastays.com${path}`);
    expect(next).not.toHaveBeenCalled();
  });

  it("leaves a host subdomain alone", async () => {
    const res = await call("https://atlas-guest-portal.pages.dev/", { "x-forwarded-host": "grove.atlastays.com" });
    expect(res.status).toBe(200);
  });

  it("is also redirected by the Worker itself, without fetching the origin", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const res = await worker.fetch(new Request(`https://www.atlastays.com${path}`));
    expect(res.status).toBe(301);
    expect(res.headers.get("location")).toBe(`https://atlastays.com${path}`);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

describe("GUEST-203: CSP allows the Google tag", () => {
  const headers = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../public/_headers"), "utf8");
  const policies = headers.split("\n").filter((l) => l.includes("Content-Security-Policy:"));

  it.each(policies.map((p, i) => [i, p]))("policy %i loads gtag and lets it report", (_i, policy) => {
    const directive = (name: string) => policy.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) ?? "";
    expect(directive("script-src")).toContain("https://www.googletagmanager.com");
    expect(directive("script-src-elem")).toContain("https://www.googletagmanager.com");
    expect(directive("connect-src")).toContain("https://*.google-analytics.com");
  });
});
