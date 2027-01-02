import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * TASK-7705 addendum (found 2026-08-08 while verifying the QA guest surface live): public/_headers
 * ships the SAME Content-Security-Policy to every Cloudflare Pages environment built from this
 * repo - prod, dev, and now qa. connect-src is a hardcoded host allowlist, not derived from
 * ATLAS_API_BASE_URL, so a host absent from this list is invisible to app code: the browser blocks
 * the fetch at the CSP layer before it reaches the network, and the SPA's error handling cannot
 * distinguish that from a genuine network failure ("Failed to fetch" — the exact symptom hit live
 * on qa.atlashomestays.com despite /.well-known/atlas-runtime-config.json itself returning 200).
 *
 * This guards the allowlist directly against the raw file so a future qaapi rename/removal reds
 * here instead of shipping a portal that can build, deploy, and pass every other check while every
 * live API call silently fails.
 */
describe("public/_headers Content-Security-Policy connect-src (TASK-7705)", () => {
  const headersFile = readFileSync(join(__dirname, "../public/_headers"), "utf-8");
  const cspLine = headersFile.split("\n").find((l) => l.includes("Content-Security-Policy"));

  if (!cspLine) throw new Error("public/_headers has no Content-Security-Policy line");
  const connectSrcMatch = cspLine.match(/connect-src ([^;]+);/);
  if (!connectSrcMatch) throw new Error("Content-Security-Policy has no connect-src directive");
  const connectSrc = connectSrcMatch[1];

  it("allows the QA API host", () => {
    expect(connectSrc).toContain("https://qaapi.atlaspms.in");
  });

  it("still allows the production API host", () => {
    expect(connectSrc).toContain("https://api.atlaspms.in");
  });

  // 2026-09-17: the dev API moved to the free App Service tier, which cannot hold a custom domain,
  // so dev portals now call its azurewebsites host and devapi.atlaspms.in is retired.
  it("still allows the dev API host", () => {
    expect(connectSrc).toContain(
      "https://atlas-homes-api-dev-lx.azurewebsites.net",
    );
  });

  it("sets object-src 'none' and base-uri 'self' on every CSP rule (SEC-008)", () => {
    const cspLines = headersFile
      .split(/\r?\n/)
      .filter((l) => l.includes("Content-Security-Policy"));
    expect(cspLines.length).toBeGreaterThanOrEqual(2);
    for (const line of cspLines) {
      expect(line).toContain("object-src 'none'");
      expect(line).toContain("base-uri 'self'");
    }
  });

  it("allows Meta Pixel script and event hosts on every CSP rule when DPDP cookie consent is granted (MKTG-127)", () => {
    const cspLines = headersFile
      .split(/\r?\n/)
      .filter((l) => l.includes("Content-Security-Policy"));
    expect(cspLines.length).toBeGreaterThanOrEqual(2);
    for (const line of cspLines) {
      const scriptSrc = line.match(/script-src ([^;]+);/)?.[1] ?? "";
      const scriptSrcElem = line.match(/script-src-elem ([^;]+);/)?.[1] ?? "";
      const ruleConnectSrc = line.match(/connect-src ([^;]+);/)?.[1] ?? "";

      expect(scriptSrc).toContain("https://connect.facebook.net");
      expect(scriptSrcElem).toContain("https://connect.facebook.net");
      expect(ruleConnectSrc).toContain("https://www.facebook.com");
      expect(ruleConnectSrc).toContain("https://connect.facebook.net");
    }
  });

  it("allows WeatherWidget's Open-Meteo origin on every CSP rule in public/_headers and vite.config.ts (TASK-1040771)", () => {
    const weatherSrc = readFileSync(
      join(__dirname, "../src/components/WeatherWidget.tsx"),
      "utf-8",
    );
    const weatherUrlMatch = weatherSrc.match(/fetch\(\s*[`"'](https:\/\/[^/'"`]+)/);
    expect(weatherUrlMatch, "WeatherWidget.tsx should declare its forecast fetch origin").not.toBeNull();
    const weatherOrigin = weatherUrlMatch![1];
    expect(weatherOrigin).toBe("https://api.open-meteo.com");

    const cspLines = headersFile
      .split(/\r?\n/)
      .filter((l) => l.includes("Content-Security-Policy"));
    expect(cspLines.length).toBeGreaterThanOrEqual(2);
    for (const line of cspLines) {
      const ruleConnectSrc = line.match(/connect-src ([^;]+);/)?.[1] ?? "";
      expect(ruleConnectSrc).toContain(weatherOrigin);
    }

    const viteConfig = readFileSync(join(__dirname, "../vite.config.ts"), "utf-8");
    const viteConnectSrcMatches = [...viteConfig.matchAll(/connect-src 'self'([^;]+);/g)];
    expect(viteConnectSrcMatches.length).toBeGreaterThanOrEqual(2);
    for (const match of viteConnectSrcMatches) {
      expect(match[1]).toContain(weatherOrigin);
    }
  });
});
